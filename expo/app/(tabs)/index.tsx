import MLWatermark from "@/components/MLWatermark";
import Colors from "@/constants/colors";
import { useGeofencing } from "@/hooks/useGeofencing";
import { useGps } from "@/hooks/useGps";
import { useAuth } from "@/providers/AuthProvider";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { LinearGradient } from "expo-linear-gradient";
import * as FileSystem from "expo-file-system/legacy";
import { notify, alertHaptic } from "@/utils/notify";
import React, { useState, useRef, useCallback, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  ScrollView,
  Image,
  Animated,
  Modal,
  TextInput,
} from "react-native";
import {
  MapPin,
  RefreshCw,
  LogIn,
  LogOut,
  CheckCircle,
  XCircle,
  ShieldAlert,
  Bell,
  Navigation,
  AlertTriangle,
} from "lucide-react-native";
import { API, TARGETS } from "@/constants/api";
import TapImage from "@/components/TapImage";
import {
  FACE_HOLD_MS,
  FACE_CAPTURE_TICK_MS,
  prepareFacePreview,
  syncFaceEmbeddingToServer,
} from "@/utils/faceEmbedding";
import { getVietnamTodayKey, parseShiftDateKey } from "@/utils/dateTime";

type CheckMode = "none" | "camera" | "preview" | "success";

export default function CheckInScreenWrapper() {
  const { isAdmin } = useAuth();
  if (isAdmin) return <Redirect href="/(tabs)/admin-home" />;
  return <CheckInScreen />;
}

function CheckInScreen() {
  const { user, startLocationTracking, stopLocationTracking, refreshShiftStatusFromServer } = useAuth();
  const router = useRouter();
  // GPS warm-up hook — must be called before useFocusEffect to avoid hook-order issues.
  const { refreshIfStale: gpsRefreshIfStale } = useGps();

const [targets, setTargets] = useState<any[]>([]);
const [isLoadingTargets, setIsLoadingTargets] = useState(true);

const [assignedTargetId, setAssignedTargetId] = useState<number | null>(null);
const [selectedTargetId, setSelectedTargetId] = useState<number | null>(null);
const [shifts, setShifts] = useState<any[]>([]);
const [isLoadingShifts, setIsLoadingShifts] = useState(true);

  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  
  // Lấy Targets từ API và mục tiêu được điều động từ server
  const fetchData = async (showLoading = true) => {
  if (!user?.token) return;
  try {
    if (showLoading) setIsLoadingTargets(true);

    console.log("Fetching targets...");
    const targetsRes = await fetch(API.TARGETS.LIST, {
      headers: { Authorization: `Bearer ${user.token}` },
    });

    let fetchedTargets: any[] = [];
    if (targetsRes.ok) {
      fetchedTargets = await targetsRes.json();
      console.log("Targets received:", fetchedTargets);
      console.log("First target id type:", typeof fetchedTargets[0]?.id, "value:", fetchedTargets[0]?.id);
      const seenTarget = new Set<number>();
      setTargets(fetchedTargets.filter((t: { id: number }) => {
        if (seenTarget.has(t.id)) return false;
        seenTarget.add(t.id);
        return true;
      }));
    } else {
      console.error("Targets response not ok:", targetsRes.status, targetsRes.statusText);
    }

    console.log("Fetching assignments...");
    const assignRes = await fetch(API.ASSIGNMENTS.ME, {
      headers: { Authorization: `Bearer ${user.token}` },
    });

    if (assignRes.ok) {
      const a = await assignRes.json();
      console.log("Assignments received:", a);
      const tid = a?.assignedTargetId ?? null;
      console.log("Assigned target id type:", typeof tid, "value:", tid);
      setAssignedTargetId(tid);

      if (tid) {
        setSelectedTargetId(tid);
      } else if (fetchedTargets.length > 0 && !selectedTargetId) {
        console.log("Setting selected target to first target id:", fetchedTargets[0].id);
        setSelectedTargetId(fetchedTargets[0].id);
      }
    } else {
      console.error("Assignments response not ok:", assignRes.status, assignRes.statusText);
      setAssignedTargetId(null);
      if (fetchedTargets.length > 0 && !selectedTargetId) {
        setSelectedTargetId(fetchedTargets[0].id);
      }
    }
  } catch (e) {
    console.error("fetchData error:", e);
  } finally {
    if (showLoading) {
      setIsLoadingTargets(false);
      setHasLoadedOnce(true);
    }
  }
};

  // Lấy Shifts (ca làm) của nhân viên từ API
  const fetchShifts = async (showLoading = true) => {
    if (!user?.token) return;
    try {
      if (showLoading) setIsLoadingShifts(true);
      const response = await fetch(API.SCHEDULE.LIST, {
        headers: { "Authorization": `Bearer ${user.token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setShifts(data);
      }
    } catch (e) {
      console.error("Lỗi lấy shifts:", e);
    } finally {
      if (showLoading) setIsLoadingShifts(false);
    }
  };

  const syncTodayCheckInStatus = useCallback(async () => {
    if (!user?.token) return;
    const status = await refreshShiftStatusFromServer();
    if (status === "checkedin") setCheckInStatus("checkedin");
    else if (status === "checkedout") setCheckInStatus("checkedout");
    else setCheckInStatus("none");
  }, [user?.token, refreshShiftStatusFromServer]);

  // Gọi fetch khi màn hình mở và khi focus lại.
  // GPS preload: refresh nếu cache cũ trước khi người dùng bấm Check-In.
  useFocusEffect(
    useCallback(() => {
      fetchData(!hasLoadedOnce);
      fetchShifts(!hasLoadedOnce);
      syncTodayCheckInStatus();
      gpsRefreshIfStale(); // warm-up GPS cache before user taps Check-In
    }, [user?.token, hasLoadedOnce, syncTodayCheckInStatus, gpsRefreshIfStale])
  );
  const selectedTarget = selectedTargetId ? targets.find((t) => t.id === selectedTargetId) : targets[0];
  const assignedTarget = assignedTargetId ? targets.find((t) => t.id === assignedTargetId) : null;

  const {
    currentLocation,
    distance,
    isInside,
    isLoading: geoLoading,
    error: geoError,
    checkLocation,
    forceRefresh: gpsForceRefresh,
    gpsStatus,
    gpsStatusText,
    gpsAccuracyText,
  } = useGeofencing({
    lat: selectedTarget?.lat ?? 0,
    lng: selectedTarget?.lng ?? 0,
    radius: selectedTarget?.radius ?? 50,
  });
  const [permission, requestPermission] = useCameraPermissions();
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [checkInStatus, setCheckInStatus] = useState<"none" | "checkedin" | "checkedout">("none");
  const [mode, setMode] = useState<CheckMode>("none");
  const [activeShiftId, setActiveShiftId] = useState<number | null>(null);
  const cameraRef = useRef<CameraView>(null);
  const [pendingCheckType, setPendingCheckType] = useState<"checkin" | "checkout">("checkin");
  const lastOutsideAlertRef = useRef<number>(0);
  const [faceHoldProgress, setFaceHoldProgress] = useState(0);
  const [isFaceAutoCaptureActive, setIsFaceAutoCaptureActive] = useState(false);
  const progressAnim = useRef(new Animated.Value(0)).current;

  // Checkout task review state
  const [checkoutPendingTasks, setCheckoutPendingTasks] = useState<any[]>([]);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [checkoutUpdates, setCheckoutUpdates] = useState<Record<number, { status: string; note: string; newDeadline: string }>>({});
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);

  useEffect(() => {
    if (geoLoading || isInside || distance == null || !selectedTarget) return;
    const now = Date.now();
    if (now - lastOutsideAlertRef.current < 30000) return;
    lastOutsideAlertRef.current = now;
    alertHaptic().catch(() => {});
    notify({ title: "Bạn đang ở ngoài vùng chấm công", message: `Cách mục tiêu ${distance}m` }).catch(() => {});
  }, [isInside, distance, geoLoading, selectedTarget]);

  const ensureRegisteredFace = useCallback(async (): Promise<boolean> => {
    if (!user?.token) return false;
    try {
      const res = await fetch(API.FACE.ME, { headers: { Authorization: `Bearer ${user.token}` } });
      if (!res.ok) return false;
      const data = await res.json().catch(() => ({}));
      const uri = data?.photoUri ? String(data.photoUri) : null;
      if (!uri) {
        return false;
      }
      if ((!data?.hasEmbedding || !String(data?.embeddingModel || "").startsWith("face-api")) && uri) {
        const synced = await syncFaceEmbeddingToServer(user.token);
        if (!synced) return false;
      }
      return !!uri;
    } catch {
      return false;
    }
  }, [user?.token]);

  useEffect(() => {
    if (!user?.token) return;
    ensureRegisteredFace().catch(() => {});
  }, [user?.token, ensureRegisteredFace]);

  const takePicture = useCallback(async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (photo?.uri) {
        const previewUri = await prepareFacePreview(photo.uri);
        if (!previewUri) {
          Alert.alert("Lỗi", "Không thể xử lý ảnh. Vui lòng thử lại.");
          return;
        }
        setIsFaceAutoCaptureActive(false);
        setFaceHoldProgress(0);
        progressAnim.setValue(0);
        setCapturedPhoto(previewUri);
        setMode("preview");
        return previewUri;
      }
    } catch (e) {
      console.error("Camera error", e);
      Alert.alert("Lỗi", "Không thể chụp ảnh. Vui lòng thử lại.");
    }
    return null;
  }, [progressAnim]);

  const handleCheckoutPress = async () => {
    try {
      const res = await fetch(API.TASKS.CHECKOUT_PENDING, {
        headers: { Authorization: `Bearer ${user?.token}` },
      });
      if (res.ok) {
        const pending = await res.json();
        if (Array.isArray(pending) && pending.length > 0) {
          setCheckoutPendingTasks(pending);
          const defaults: Record<number, { status: string; note: string; newDeadline: string }> = {};
          pending.forEach((t: any) => {
            defaults[t.id] = { status: "incomplete", note: "", newDeadline: "" };
          });
          setCheckoutUpdates(defaults);
          setShowCheckoutModal(true);
          return;
        }
      }
    } catch {}
    startCheckIn("checkout");
  };

  const submitCheckoutTasks = async () => {
    setCheckoutSubmitting(true);
    try {
      const updates = Object.entries(checkoutUpdates).map(([id, u]) => ({
        id: parseInt(id),
        status: u.status,
        note: u.note || undefined,
        newDeadline: u.status === "extended" && u.newDeadline
          ? new Date(Date.now() + parseFloat(u.newDeadline) * 3600000).toISOString()
          : undefined,
      }));
      await fetch(API.TASKS.CHECKOUT_SUBMIT, {
        method: "POST",
        headers: { Authorization: `Bearer ${user?.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
    } catch {}
    setShowCheckoutModal(false);
    setCheckoutSubmitting(false);
    startCheckIn("checkout");
  };

  const startCheckIn = async (type: "checkin" | "checkout") => {
    if (!selectedTargetId || !selectedTarget) return;
    const okFace = await ensureRegisteredFace();
    if (!okFace) {
      Alert.alert("Chưa có khuôn mặt", "Bạn chưa có dữ liệu khuôn mặt hoặc chưa được admin duyệt.");
      return;
    }

    const today = getVietnamTodayKey();
    const todayShift = shifts.find(
      (s) => parseShiftDateKey(s.shiftDate) === today && (s.status === "scheduled" || s.status === "confirmed")
    );
    if (todayShift) {
      setActiveShiftId(todayShift.id);
      if (todayShift.targetId && targets.some((t) => t.id === todayShift.targetId)) {
        setSelectedTargetId(todayShift.targetId);
      }
    } else {
      setActiveShiftId(null);
    }
    if (assignedTargetId && selectedTargetId !== assignedTargetId) {
      Alert.alert("Không thể chấm công", `Bạn chỉ được chấm công tại vị trí được điều động: ${assignedTarget?.name ?? assignedTargetId}.`);
      return;
    }
    if (!isInside) {
      alertHaptic().catch(() => {});
      notify({ title: "Ngoài vùng chấm công", message: `Cách mục tiêu ${distance}m` }).catch(() => {});
      Alert.alert(
        "Không hợp lệ - Ngoài vùng chấm công",
        `Bạn đang ở ngoài vị trí cho phép.\nCách ${selectedTarget.name} ${distance ?? "?"}m. Vui lòng đến trong bán kính ${selectedTarget.radius}m.`
      );
      return;
    }
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert("Cần quyền truy cập", "Vui lòng cấp quyền camera để chấm công.");
        return;
      }
    }
    setPendingCheckType(type);
    setCapturedPhoto(null);
    setMode("camera");
    setIsFaceAutoCaptureActive(true);
    setFaceHoldProgress(0);
    progressAnim.setValue(0);
  };

  useEffect(() => {
    let interval: any = null;
    if (isFaceAutoCaptureActive && mode === "camera") {
      interval = setInterval(() => {
        setFaceHoldProgress((prev) => {
          const next = prev + FACE_CAPTURE_TICK_MS;
          if (next >= FACE_HOLD_MS) {
            takePicture();
            return 0;
          }
          return next;
        });
      }, FACE_CAPTURE_TICK_MS);
      Animated.timing(progressAnim, {
        toValue: 1,
        duration: FACE_HOLD_MS,
        useNativeDriver: false,
      }).start();
    } else {
      setFaceHoldProgress(0);
      progressAnim.setValue(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isFaceAutoCaptureActive, mode, takePicture]);

  const toBase64ImageDataUrl = useCallback(async (uri: string): Promise<string | null> => {
    try {
      const clean = uri.trim();
      if (clean.startsWith("data:image/")) return clean;
      if (!clean.startsWith("file://")) return null;

      const base64 = await FileSystem.readAsStringAsync(clean, { encoding: "base64" as any });
      const lower = clean.toLowerCase();
      const mime = lower.endsWith(".png") ? "image/png" : "image/jpeg";
      return `data:${mime};base64,${base64}`;
    } catch (e) {
      console.log("photo to base64 failed", e);
      return null;
    }
  }, []);

  const confirmCheckIn = async () => {
    if (!capturedPhoto || !currentLocation || !selectedTarget) {
      Alert.alert("Lỗi", "Chưa có ảnh chấm công.");
      return;
    }

    const photoDataUrl = await toBase64ImageDataUrl(capturedPhoto);
    if (!photoDataUrl) {
      Alert.alert("Lỗi", "Không thể xử lý ảnh chấm công. Vui lòng thử lại.");
      return;
    }

    try {
      const response = await fetch(API.CHECK_IN.CREATE, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${user?.token}`,
        },
        body: JSON.stringify({
          targetId: selectedTarget.id,
          checkType: pendingCheckType,
          lat: currentLocation.latitude,
          lng: currentLocation.longitude,
          distanceMeters: distance || 0,
          photoUri: photoDataUrl,
          shiftId: activeShiftId,
        }),
      });

      if (response.ok) {
        if (pendingCheckType === "checkin") {
          await startLocationTracking();
          setCheckInStatus("checkedin");
        } else {
          await stopLocationTracking();
          setCheckInStatus("checkedout");
        }
        notify({ title: pendingCheckType === "checkin" ? "Đã vào ca" : "Đã ra ca", message: selectedTarget.name }).catch(() => {});
        setCapturedPhoto(null);
        setActiveShiftId(null);
        setMode("success");
        const wasCheckin = pendingCheckType === "checkin";
        setTimeout(() => {
          setMode("none");
          if (wasCheckin) router.push("/(tabs)/tasks");
        }, 2000);
        return;
      } else {
        const data = await response.json().catch(() => ({}));
        if (data?.retake) {
          // Gray zone / low-confidence: send user back to camera without hard-rejecting.
          Alert.alert(
            "Cần chụp lại",
            data?.error || "Khuôn mặt chưa đủ rõ nét. Vui lòng chụp lại.",
            [{ text: "Chụp lại", onPress: retake }]
          );
          return;
        }
        setMode("none");
        setCapturedPhoto(null);
        Alert.alert("Xác thực bị từ chối", data?.error || "Chấm công thất bại. Vui lòng thử lại.");
        return;
      }
    } catch (e) {
      console.log("Secure attendance requires network", e);
      setMode("none");
      setCapturedPhoto(null);
      Alert.alert(
        "Cần kết nối mạng",
        "Chấm công chưa được ghi nhận vì xác thực phải được máy chủ xử lý trực tiếp."
      );
      return;
    }
  };

  const retake = () => {
    setCapturedPhoto(null);
    setFaceHoldProgress(0);
    progressAnim.setValue(0);
    setMode("camera");
    setIsFaceAutoCaptureActive(true);
  };

  if (isLoadingTargets) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.greeting}>Xin chào, {user?.name?.split(" ").pop() ?? "Bạn"}</Text>
          <ActivityIndicator size="small" color={Colors.secondary} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.secondary} />
          <Text style={styles.loadingText}>Đang tải dữ liệu...</Text>
        </View>
      </View>
    );
  }

  if (!selectedTarget) {
    return (
      <View style={styles.container}>
        <View style={styles.noTargetCard}>
          <Bell size={36} color={Colors.warning} />
          <Text style={styles.noTargetTitle}>Chưa có mục tiêu</Text>
          <Text style={styles.noTargetText}>Admin chưa tạo mục tiêu nào hoặc chưa tải được dữ liệu mục tiêu.</Text>
        </View>
      </View>
    );
  }

  if (mode === "camera") {
    return (
      <View style={styles.cameraContainer}>
        <CameraView style={styles.camera} ref={cameraRef} facing="front">
          <View style={styles.cameraOverlay}>
            <View style={styles.cameraHeader}>
              <TouchableOpacity onPress={() => setMode("none")}>
                <XCircle size={28} color="#fff" />
              </TouchableOpacity>
              <Text style={styles.cameraTitle}>Ảnh xác thực</Text>
              <View style={{ width: 28 }} />
            </View>
            <View style={styles.faceFrameContainer}>
              <View style={styles.faceFrame}>
                <View style={styles.faceCornerTL} />
                <View style={styles.faceCornerTR} />
                <View style={styles.faceCornerBL} />
                <View style={styles.faceCornerBR} />
              </View>
              {isFaceAutoCaptureActive && (
                <View style={styles.progressContainer}>
                  <Animated.View style={[styles.faceProgressBar, {
                    width: progressAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: ["0%", "100%"]
                    })
                  }]} />
                  <Text style={styles.progressText}>
                    {`Giữ yên ${Math.ceil((FACE_HOLD_MS - faceHoldProgress) / 1000)}s để tự động chụp`}
                  </Text>
                </View>
              )}
            </View>
            <Text style={styles.faceHint}>Nhìn thẳng và đặt đúng một khuôn mặt vào khung</Text>
            <TouchableOpacity style={styles.captureButton} onPress={takePicture}>
              <View style={styles.captureInner} />
            </TouchableOpacity>
          </View>
        </CameraView>
      </View>
    );
  }

  if (mode === "preview") {
    return (
      <View style={styles.fullContainer}>
        <Image source={{ uri: capturedPhoto || "" }} style={styles.previewImage} resizeMode="cover" />
        <View style={styles.previewOverlay}>
          <View style={styles.verifiedBadge}>
            <CheckCircle size={16} color="#fff" />
            <Text style={styles.verifiedText}>Sẵn sàng xác thực trên máy chủ</Text>
          </View>
          <Text style={styles.previewText}>
            {new Date().toLocaleString("vi-VN")}{"\n"}
            {selectedTarget?.name ?? ""}{"\n"}
            {currentLocation ? `${currentLocation.latitude.toFixed(6)}, ${currentLocation.longitude.toFixed(6)}` : ""}
          </Text>
        </View>
        <View style={styles.previewActions}>
          <TouchableOpacity style={styles.retakeButton} onPress={retake}>
            <Text style={styles.retakeText}>Chụp lại</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.confirmButton} onPress={confirmCheckIn}>
            <CheckCircle size={20} color="#fff" />
            <Text style={styles.confirmText}>{pendingCheckType === "checkin" ? "Vào ca" : "Ra ca"}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (mode === "success") {
    return (
      <View style={styles.fullContainer}>
        <LinearGradient colors={[Colors.primary, Colors.surface]} style={styles.successGradient}>
          <View style={styles.successCircle}>
            <CheckCircle size={64} color="#fff" />
          </View>
          <Text style={styles.successTitle}>{pendingCheckType === "checkin" ? "Vào ca thành công!" : "Ra ca thành công!"}</Text>
          <Text style={styles.successSubtitle}>Dữ liệu đã được ghi nhận</Text>
        </LinearGradient>
      </View>
    );
  }

  return (
    <View style={styles.container}>
    <MLWatermark />
    <ScrollView contentContainerStyle={styles.scroll}>
      <LinearGradient colors={[Colors.surface, Colors.primary]} style={styles.header}>
        <Text style={styles.greeting}>Xin chào, {user?.name?.split(" ").pop() ?? "Bạn"}</Text>
        <View style={styles.targetSelector}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
            {targets.map((t, idx) => {
              const active = selectedTargetId === t.id;
              const isAssigned = assignedTargetId === t.id;
              return (
                <TouchableOpacity
                  key={`target-chip-${t.id}-${idx}`}
                  style={[styles.targetChip, active && styles.targetChipActive]}
                  onPress={() => setSelectedTargetId(t.id)}
                >
                  <Text style={[styles.targetChipText, active && styles.targetChipTextActive]}>{t.name}</Text>
                  {isAssigned ? <Text style={styles.assignedBadge}>Được điều động</Text> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
        <Text style={styles.assignedNote}>
          {assignedTargetId && selectedTargetId !== assignedTargetId
            ? `Bạn chỉ được chấm công tại: ${assignedTarget?.name ?? assignedTargetId}`
            : "Chọn mục tiêu để chấm công"}
        </Text>
      </LinearGradient>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <MapPin size={18} color={Colors.secondary} />
          <Text style={styles.cardTitle}>Vị trí chấm công</Text>
        </View>
        <Text style={styles.address}>{selectedTarget.address}</Text>
        <Text style={styles.coords}>
          {selectedTarget.lat ? selectedTarget.lat.toFixed(6) : "0.000000"}, {selectedTarget.lng ? selectedTarget.lng.toFixed(6) : "0.000000"}
        </Text>

        {/* GPS status badge */}
        <View style={styles.gpsBadge}>
          <Navigation
            size={13}
            color={
              gpsStatus === "ready" ? Colors.success :
              gpsStatus === "weak"  ? Colors.warning :
              gpsStatus === "error" ? Colors.danger  : Colors.secondary
            }
          />
          <Text style={[
            styles.gpsBadgeText,
            gpsStatus === "ready" && { color: Colors.success },
            gpsStatus === "weak"  && { color: Colors.warning },
            gpsStatus === "error" && { color: Colors.danger },
          ]}>
            {gpsStatusText}
          </Text>
          {gpsAccuracyText ? (
            <Text style={styles.gpsAccText}>{gpsAccuracyText}</Text>
          ) : null}
          {(gpsStatus === "init" || gpsStatus === "stale") ? (
            <ActivityIndicator size="small" color={Colors.secondary} style={{ marginLeft: 4 }} />
          ) : null}
        </View>

        <View style={styles.geoStatus}>
          {geoLoading ? (
            <ActivityIndicator color={Colors.secondary} />
          ) : geoError ? (
            <View style={styles.statusRow}>
              <XCircle size={20} color={Colors.danger} />
              <Text style={styles.errorText}>{geoError}</Text>
            </View>
          ) : (
            <>
              <View style={styles.statusRow}>
                {isInside ? (
                  <CheckCircle size={20} color={Colors.success} />
                ) : (
                  <ShieldAlert size={20} color={Colors.danger} />
                )}
                <Text style={[styles.statusText, isInside ? styles.inside : styles.outside]}>
                  {isInside
                    ? `Trong vùng chấm công${distance != null ? ` — cách ${distance}m` : ""}`
                    : `Ngoài vùng — cách ${distance ?? "?"}m`}
                </Text>
              </View>
              <View style={styles.progressBar}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(100, Math.max(0, ((selectedTarget.radius - (distance ?? selectedTarget.radius)) / selectedTarget.radius) * 100))}%`,
                      backgroundColor: isInside ? Colors.success : Colors.warning,
                    },
                  ]}
                />
              </View>
              <Text style={styles.radiusText}>Bán kính cho phép: {selectedTarget.radius}m</Text>
            </>
          )}
        </View>

        <TouchableOpacity style={styles.refreshButton} onPress={gpsForceRefresh}>
          <RefreshCw size={16} color={Colors.secondary} />
          <Text style={styles.refreshText}>Cập nhật vị trí</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.actions}>
        {(() => {
          const canCheckIn =
            checkInStatus === "none" &&
            (!assignedTargetId || selectedTargetId === assignedTargetId) &&
            isInside;
          const canCheckOut =
            checkInStatus === "checkedin" &&
            (!assignedTargetId || selectedTargetId === assignedTargetId) &&
            isInside;
          return (
            <>
        <TouchableOpacity
          style={[styles.actionButton, styles.checkInButton, !canCheckIn && styles.disabledButton]}
          onPress={() => startCheckIn("checkin")}
          disabled={!canCheckIn}
          testID="checkin-button"
        >
          <LogIn size={24} color="#fff" />
          <Text style={styles.actionText}>Vào ca</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionButton, styles.checkOutButton, !canCheckOut && styles.disabledButton]}
          onPress={handleCheckoutPress}
          disabled={!canCheckOut}
          testID="checkout-button"
        >
          <LogOut size={24} color="#fff" />
          <Text style={styles.actionText}>Ra ca</Text>
        </TouchableOpacity>
            </>
          );
        })()}
      </View>

      {/* Checkout Task Review Modal */}
      <Modal visible={showCheckoutModal} transparent animationType="slide">
        <View style={styles.checkoutModalOverlay}>
          <View style={styles.checkoutModalBox}>
            <View style={styles.checkoutModalHeader}>
              <AlertTriangle size={20} color={Colors.warning} />
              <Text style={styles.checkoutModalTitle}>Xem lại công việc chưa xong</Text>
            </View>
            <Text style={styles.checkoutModalSub}>
              Có {checkoutPendingTasks.length} công việc chưa hoàn thành. Vui lòng cập nhật trạng thái trước khi ra ca.
            </Text>
            <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
              {checkoutPendingTasks.map((task: any) => {
                const upd = checkoutUpdates[task.id] || { status: "incomplete", note: "", newDeadline: "" };
                return (
                  <View key={task.id} style={styles.checkoutTaskCard}>
                    <Text style={styles.checkoutTaskTitle}>{task.title}</Text>
                    <View style={styles.checkoutStatusRow}>
                      {["completed", "incomplete", "extended"].map((s) => (
                        <TouchableOpacity
                          key={s}
                          style={[
                            styles.checkoutStatusBtn,
                            upd.status === s && {
                              backgroundColor: s === "completed" ? Colors.success + "33"
                                : s === "extended" ? "#9B59B622"
                                : Colors.danger + "22",
                              borderColor: s === "completed" ? Colors.success
                                : s === "extended" ? "#9B59B6"
                                : Colors.danger,
                            },
                          ]}
                          onPress={() =>
                            setCheckoutUpdates((prev) => ({ ...prev, [task.id]: { ...upd, status: s } }))
                          }
                        >
                          <Text style={[
                            styles.checkoutStatusBtnText,
                            upd.status === s && {
                              color: s === "completed" ? Colors.success
                                : s === "extended" ? "#9B59B6"
                                : Colors.danger,
                              fontWeight: "700" as const,
                            },
                          ]}>
                            {s === "completed" ? "Hoàn thành" : s === "extended" ? "Gia hạn" : "Chưa xong"}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    {upd.status === "extended" && (
                      <TextInput
                        style={styles.checkoutExtInput}
                        placeholder="Số giờ gia hạn (VD: 2)"
                        placeholderTextColor={Colors.textMuted}
                        value={upd.newDeadline}
                        onChangeText={(v) =>
                          setCheckoutUpdates((prev) => ({ ...prev, [task.id]: { ...upd, newDeadline: v } }))
                        }
                        keyboardType="numeric"
                      />
                    )}
                    <TextInput
                      style={styles.checkoutNoteInput}
                      placeholder="Ghi chú (không bắt buộc)..."
                      placeholderTextColor={Colors.textMuted}
                      value={upd.note}
                      onChangeText={(v) =>
                        setCheckoutUpdates((prev) => ({ ...prev, [task.id]: { ...upd, note: v } }))
                      }
                    />
                  </View>
                );
              })}
            </ScrollView>
            <View style={styles.checkoutModalBtns}>
              <TouchableOpacity style={styles.checkoutSkipBtn} onPress={() => { setShowCheckoutModal(false); startCheckIn("checkout"); }}>
                <Text style={styles.checkoutSkipText}>Bỏ qua</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.checkoutConfirmBtn}
                onPress={submitCheckoutTasks}
                disabled={checkoutSubmitting}
              >
                {checkoutSubmitting
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Text style={styles.checkoutConfirmText}>Lưu &amp; Ra ca</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <View style={styles.tipsCard}>
        <Text style={styles.tipsTitle}>Lưu ý chấm công</Text>
        <Text style={styles.tipItem}>• Chỉ chấm công khi đứng trong bán kính {selectedTarget.radius}m</Text>
        <Text style={styles.tipItem}>• GPS theo dõi chỉ bật sau khi vào ca thành công; ra ca sẽ tắt trên bản đồ admin</Text>
        <Text style={styles.tipItem}>• Bắt buộc selfie bằng camera trước</Text>
        <Text style={styles.tipItem}>• Ảnh được đóng dấu thời gian và tọa độ</Text>
        <Text style={styles.tipItem}>• Nếu ngoài vùng, hệ thống sẽ phát âm báo</Text>
      </View>
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scroll: { paddingBottom: 24 },
  header: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 24 },
  greeting: { fontSize: 14, color: Colors.textMuted, marginBottom: 4 },
  targetSelector: { flexDirection: "row", alignItems: "center", gap: 8 },
  targetName: { fontSize: 22, fontWeight: "800" as const, color: Colors.text, flexShrink: 1 },
  assignedNote: { fontSize: 12, color: Colors.secondary, marginTop: 4, fontWeight: "600" as const },
  noTargetCard: { margin: 16, marginTop: 80, padding: 20, backgroundColor: Colors.surface, borderRadius: 16, borderWidth: 1, borderColor: Colors.border, alignItems: "center", gap: 8 },
  noTargetTitle: { fontSize: 16, fontWeight: "800" as const, color: Colors.text, marginTop: 8 },
  noTargetText: { fontSize: 13, color: Colors.textMuted, textAlign: "center", lineHeight: 18 },
  card: { backgroundColor: Colors.surface, borderRadius: 16, marginHorizontal: 16, padding: 16, borderWidth: 1, borderColor: Colors.border, marginBottom: 16 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  cardTitle: { fontSize: 16, fontWeight: "700" as const, color: Colors.text },
  address: { fontSize: 14, color: Colors.textMuted, marginBottom: 4 },
  coords: { fontSize: 12, color: Colors.textMuted, marginBottom: 12 },
  geoStatus: { gap: 8 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusText: { fontSize: 14, fontWeight: "600" as const },
  inside: { color: Colors.success },
  outside: { color: Colors.danger },
  errorText: { color: Colors.danger, fontSize: 14 },
  progressBar: { height: 8, backgroundColor: Colors.surfaceLight, borderRadius: 4, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 4 },
  radiusText: { fontSize: 12, color: Colors.textMuted, textAlign: "right" },
  gpsBadge: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 10, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: Colors.surfaceLight, borderRadius: 20, alignSelf: "flex-start", borderWidth: 1, borderColor: Colors.border },
  gpsBadgeText: { fontSize: 12, fontWeight: "600" as const, color: Colors.textMuted },
  gpsAccText: { fontSize: 11, color: Colors.textMuted, fontWeight: "500" as const },
  refreshButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border },
  refreshText: { color: Colors.secondary, fontSize: 14, fontWeight: "600" as const },
  actions: { flexDirection: "row", gap: 12, marginHorizontal: 16, marginBottom: 16 },
  actionButton: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 18, borderRadius: 14 },
  checkInButton: { backgroundColor: Colors.success },
  checkOutButton: { backgroundColor: Colors.accent },
  disabledButton: { opacity: 0.4 },
  actionText: { color: "#fff", fontSize: 16, fontWeight: "700" as const },
  tipsCard: { backgroundColor: Colors.surface, borderRadius: 16, marginHorizontal: 16, padding: 16, borderWidth: 1, borderColor: Colors.border },
  tipsTitle: { fontSize: 15, fontWeight: "700" as const, color: Colors.text, marginBottom: 8 },
  tipItem: { fontSize: 13, color: Colors.textMuted, lineHeight: 20 },
  cameraContainer: { flex: 1, backgroundColor: "#000" },
  camera: { flex: 1 },
  cameraOverlay: { flex: 1, justifyContent: "space-between", padding: 20, paddingTop: 60, paddingBottom: 40, alignItems: "center" },
  cameraHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", width: "100%" },
  cameraTitle: { color: "#fff", fontSize: 16, fontWeight: "700" as const },
  faceFrameContainer: { width: 240, height: 340, position: "relative", marginTop: 40, alignItems: "center" },
  faceFrame: { width: 240, height: 300, position: "relative" },
  faceCornerTL: { position: "absolute", top: 0, left: 0, width: 30, height: 30, borderTopWidth: 3, borderLeftWidth: 3, borderColor: "#2563EB" },
  faceCornerTR: { position: "absolute", top: 0, right: 0, width: 30, height: 30, borderTopWidth: 3, borderRightWidth: 3, borderColor: "#2563EB" },
  faceCornerBL: { position: "absolute", bottom: 0, left: 0, width: 30, height: 30, borderBottomWidth: 3, borderLeftWidth: 3, borderColor: "#2563EB" },
  faceCornerBR: { position: "absolute", bottom: 0, right: 0, width: 30, height: 30, borderBottomWidth: 3, borderRightWidth: 3, borderColor: "#2563EB" },
  faceHint: { color: "#fff", fontSize: 14, marginTop: 20, fontWeight: "600" as const },
  progressContainer: { width: 240, marginTop: 10, alignItems: "center" },
  faceProgressBar: { height: 8, backgroundColor: "#2563EB", borderRadius: 4, alignSelf: "stretch" },
  progressText: { color: "#fff", fontSize: 12, marginTop: 8, fontWeight: "600" },
  captureButton: { width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(255,255,255,0.3)", alignItems: "center", justifyContent: "center", borderWidth: 4, borderColor: "#fff", marginBottom: 20 },
  captureInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#fff" },
  fullContainer: { flex: 1, backgroundColor: Colors.primary },
  previewImage: { flex: 1, resizeMode: "cover" },
  previewOverlay: { position: "absolute", top: 60, left: 16, right: 16 },
  verifiedBadge: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: Colors.success, alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, marginBottom: 10 },
  verifiedText: { color: "#fff", fontSize: 13, fontWeight: "700" as const },
  previewText: { color: "#fff", fontSize: 11, fontWeight: "700" as const, lineHeight: 16, backgroundColor: "rgba(0,0,0,0.5)", padding: 10, borderRadius: 8, alignSelf: "flex-start" },
  previewActions: { position: "absolute", bottom: 40, left: 16, right: 16, flexDirection: "row", gap: 12 },
  retakeButton: { flex: 1, backgroundColor: Colors.surfaceLight, paddingVertical: 16, borderRadius: 12, alignItems: "center", borderWidth: 1, borderColor: Colors.border },
  retakeText: { color: Colors.text, fontSize: 16, fontWeight: "700" as const },
  confirmButton: { flex: 1, backgroundColor: Colors.secondary, paddingVertical: 16, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  confirmText: { color: "#fff", fontSize: 16, fontWeight: "700" as const },
  successGradient: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  successCircle: { width: 120, height: 120, borderRadius: 60, backgroundColor: Colors.success, alignItems: "center", justifyContent: "center", marginBottom: 24 },
  successTitle: { fontSize: 24, fontWeight: "800" as const, color: Colors.text, marginBottom: 8 },
  successSubtitle: { fontSize: 14, color: Colors.textMuted },
  targetChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border },
  targetChipActive: { borderColor: Colors.secondary, backgroundColor: "rgba(37,99,235,0.1)" },
  targetChipDisabled: { opacity: 0.45 },
  targetChipText: { fontSize: 14, color: Colors.textMuted, fontWeight: "600" as const },
  targetChipTextActive: { color: Colors.secondary },
  targetChipTextDisabled: { color: Colors.textMuted },
  assignedBadge: { marginTop: 2, fontSize: 11, color: Colors.secondary, fontWeight: "800" as const },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
  checkoutModalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  checkoutModalBox: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: "85%",
    gap: 12,
    paddingBottom: 30,
  },
  checkoutModalHeader: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
  checkoutModalTitle: { fontSize: 17, fontWeight: "800" as const, color: Colors.text },
  checkoutModalSub: { fontSize: 13, color: Colors.textMuted, lineHeight: 18 },
  checkoutTaskCard: {
    backgroundColor: Colors.surfaceLight,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  checkoutTaskTitle: { fontSize: 14, fontWeight: "700" as const, color: Colors.text },
  checkoutStatusRow: { flexDirection: "row" as const, gap: 6 },
  checkoutStatusBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center" as const,
    backgroundColor: Colors.primary,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  checkoutStatusBtnText: { fontSize: 11, color: Colors.textMuted, fontWeight: "600" as const },
  checkoutExtInput: {
    backgroundColor: Colors.primary,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: Colors.text,
    borderWidth: 1,
    borderColor: Colors.border,
    fontSize: 13,
  },
  checkoutNoteInput: {
    backgroundColor: Colors.primary,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: Colors.text,
    borderWidth: 1,
    borderColor: Colors.border,
    fontSize: 13,
  },
  checkoutModalBtns: { flexDirection: "row" as const, gap: 10, marginTop: 4 },
  checkoutSkipBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: Colors.surfaceLight,
    alignItems: "center" as const,
  },
  checkoutSkipText: { color: Colors.textMuted, fontWeight: "700" as const, fontSize: 14 },
  checkoutConfirmBtn: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: Colors.accent,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  checkoutConfirmText: { color: "#fff", fontWeight: "700" as const, fontSize: 14 },
});
