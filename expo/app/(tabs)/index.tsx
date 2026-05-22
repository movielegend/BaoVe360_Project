import Colors from "@/constants/colors";
import { useGeofencing } from "@/hooks/useGeofencing";
import { useOfflineQueue } from "@/hooks/useOfflineQueue";
import { useAuth } from "@/providers/AuthProvider";
import { Redirect, useFocusEffect } from "expo-router";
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
} from "react-native";
import {
  MapPin,
  WifiOff,
  RefreshCw,
  LogIn,
  LogOut,
  CheckCircle,
  XCircle,
  ShieldAlert,
  Fingerprint,
  Bell,
} from "lucide-react-native";
import { API, TARGETS } from "@/constants/api";
import TapImage from "@/components/TapImage";
import {
  FACE_HOLD_MS,
  FACE_CAPTURE_TICK_MS,
  prepareFacePreview,
  verifyFaceOnServer,
  syncFaceEmbeddingToServer,
} from "@/utils/faceEmbedding";
import { getVietnamTodayKey, parseShiftDateKey } from "@/utils/dateTime";

type CheckMode = "none" | "camera" | "face-verify" | "preview" | "success";

export default function CheckInScreenWrapper() {
  const { isAdmin } = useAuth();
  if (isAdmin) return <Redirect href="/(tabs)/admin-home" />;
  return <CheckInScreen />;
}

function CheckInScreen() {
  const { user, startLocationTracking, stopLocationTracking, refreshShiftStatusFromServer } = useAuth();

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

  // Gọi fetch khi màn hình mở và khi focus lại
  useFocusEffect(
    useCallback(() => {
      fetchData(!hasLoadedOnce);
      fetchShifts(!hasLoadedOnce);
      syncTodayCheckInStatus();
    }, [user?.token, hasLoadedOnce, syncTodayCheckInStatus])
  );
  const selectedTarget = selectedTargetId ? targets.find((t) => t.id === selectedTargetId) : targets[0];
  const assignedTarget = assignedTargetId ? targets.find((t) => t.id === assignedTargetId) : null;

  const { currentLocation, distance, isInside, isLoading: geoLoading, error: geoError, checkLocation } = useGeofencing({
    lat: selectedTarget?.lat ?? 0,
    lng: selectedTarget?.lng ?? 0,
    radius: selectedTarget?.radius ?? 50,
  });
  const { addToQueue, pendingCount, syncQueue, isSyncing } = useOfflineQueue();
  const [permission, requestPermission] = useCameraPermissions();
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [checkInStatus, setCheckInStatus] = useState<"none" | "checkedin" | "checkedout">("none");
  const [mode, setMode] = useState<CheckMode>("none");
  const [faceVerified, setFaceVerified] = useState<boolean>(false);
  const [faceVerifyLoading, setFaceVerifyLoading] = useState<boolean>(false);
  const [registeredFacePhotoUri, setRegisteredFacePhotoUri] = useState<string | null>(null);
  const [activeShiftId, setActiveShiftId] = useState<number | null>(null);
  const cameraRef = useRef<CameraView>(null);
  const [pendingCheckType, setPendingCheckType] = useState<"checkin" | "checkout">("checkin");
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const lastOutsideAlertRef = useRef<number>(0);
  const [faceHoldProgress, setFaceHoldProgress] = useState(0);
  const [isFaceAutoCaptureActive, setIsFaceAutoCaptureActive] = useState(false);
  const progressAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (faceVerifyLoading) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.3, duration: 800, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
        ])
      ).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [faceVerifyLoading, pulseAnim]);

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
      setRegisteredFacePhotoUri(uri);
      if (!uri) {
        return false;
      }
      if (!data?.hasEmbedding && uri) {
        await syncFaceEmbeddingToServer(user.token);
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
        setCapturedPhoto(previewUri);
        setIsFaceAutoCaptureActive(false);
        setFaceHoldProgress(0);
        progressAnim.setValue(0);
        setMode("face-verify");
        setFaceVerifyLoading(true);
        void (async () => {
          if (!user?.token) return;
          const result = await verifyFaceOnServer(user.token, previewUri);
          console.log("Face verification:", result);

          setFaceVerifyLoading(false);
          if (!result.ok) {
            setFaceVerified(false);
            setCapturedPhoto(null);
            setMode("camera");
            Alert.alert(
              "Khuôn mặt không khớp",
              result.error || `Điểm khớp ${(result.score * 100).toFixed(0)}%. Vui lòng chụp lại.`
            );
            return;
          }
          setFaceVerified(true);
          setMode("preview");
        })();
        return previewUri;
      }
    } catch (e) {
      console.error("Camera error", e);
      Alert.alert("Lỗi", "Không thể chụp ảnh. Vui lòng thử lại.");
    }
    return null;
  }, [user?.token, progressAnim]);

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
    if (!capturedPhoto || !currentLocation || !faceVerified || !selectedTarget) {
      Alert.alert("Lỗi", "Xác thực khuôn mặt không thành công. Vui lòng thử lại.");
      return;
    }

    const photoDataUrl = await toBase64ImageDataUrl(capturedPhoto);
    if (!photoDataUrl) {
      Alert.alert("Lỗi", "Không thể xử lý ảnh chấm công. Vui lòng thử lại.");
      return;
    }

    const timestamp = new Date().toISOString();
    const item = {
      type: pendingCheckType,
      timestamp,
      lat: currentLocation.latitude,
      lng: currentLocation.longitude,
      distanceMeters: distance || 0,
      photoUri: photoDataUrl,
      shiftId: activeShiftId,
      targetId: selectedTarget.id,
      targetName: selectedTarget.name,
    };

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
          checkTime: timestamp,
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
        setFaceVerified(false);
        setActiveShiftId(null);
        setMode("success");
        setTimeout(() => setMode("none"), 2000);
        return;
      } else {
        const data = await response.json().catch(() => ({}));
        Alert.alert("Lỗi", data?.error || "Chấm công thất bại. Vui lòng thử lại.");
        return;
      }
    } catch (e) {
      console.log("Network error, using offline queue");
    }

    await addToQueue(item);
    if (pendingCheckType === "checkin") {
      await startLocationTracking();
      setCheckInStatus("checkedin");
    } else {
      await stopLocationTracking();
      setCheckInStatus("checkedout");
    }
    notify({ title: pendingCheckType === "checkin" ? "Đã vào ca (chờ đồng bộ)" : "Đã ra ca (chờ đồng bộ)", message: selectedTarget.name }).catch(() => {});
    setCapturedPhoto(null);
    setFaceVerified(false);
    setActiveShiftId(null);
    setMode("success");
    setTimeout(() => setMode("none"), 2000);
  };

  const retake = () => {
    setCapturedPhoto(null);
    setFaceVerified(false);
    setIsFaceAutoCaptureActive(true);
    setFaceHoldProgress(0);
    progressAnim.setValue(0);
    setMode("camera");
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
              <Text style={styles.cameraTitle}>Selfie xác thực · Camera trước</Text>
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
                    Giữ yên {Math.ceil((FACE_HOLD_MS - faceHoldProgress) / 1000)}s để tự động chụp
                  </Text>
                </View>
              )}
            </View>
            <Text style={styles.faceHint}>Đặt khuôn mặt vào khung hình</Text>
            <TouchableOpacity style={styles.captureButton} onPress={takePicture}>
              <View style={styles.captureInner} />
            </TouchableOpacity>
          </View>
        </CameraView>
      </View>
    );
  }

  if (mode === "face-verify") {
    return (
      <View style={styles.fullContainer}>
        <LinearGradient colors={[Colors.primary, Colors.surface]} style={styles.verifyGradient}>
          <Animated.View style={[styles.pulseCircle, { transform: [{ scale: pulseAnim }] }]}>
            <Fingerprint size={64} color={Colors.secondary} />
          </Animated.View>
          <Text style={styles.verifyTitle}>Đang xác thực khuôn mặt...</Text>
          <Text style={styles.verifySubtitle}>Vui lòng giữ yên</Text>
          <ActivityIndicator color={Colors.secondary} style={{ marginTop: 24 }} />
        </LinearGradient>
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
            <Text style={styles.verifiedText}>Xác thực thành công</Text>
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
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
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
                  {isInside ? "Bạn đang trong vùng chấm công" : "Bạn đang ở ngoài vùng chấm công"}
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

        <TouchableOpacity style={styles.refreshButton} onPress={checkLocation}>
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
          onPress={() => startCheckIn("checkout")}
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

      {pendingCount > 0 && (
        <View style={styles.offlineCard}>
          <View style={styles.offlineHeader}>
            <WifiOff size={18} color={Colors.warning} />
            <Text style={styles.offlineTitle}>Chế độ ngoại tuyến</Text>
          </View>
          <Text style={styles.offlineText}>
            Có {pendingCount} bản ghi chưa đồng bộ. Dữ liệu sẽ tự động gửi khi có mạng.
          </Text>
          <TouchableOpacity
            style={styles.syncButton}
            onPress={async () => {
              await syncQueue();
              await syncTodayCheckInStatus();
            }}
            disabled={isSyncing}
          >
            {isSyncing ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <>
                <RefreshCw size={16} color="#fff" />
                <Text style={styles.syncText}>Đồng bộ ngay</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.tipsCard}>
        <Text style={styles.tipsTitle}>Lưu ý chấm công</Text>
        <Text style={styles.tipItem}>• Chỉ chấm công khi đứng trong bán kính {selectedTarget.radius}m</Text>
        <Text style={styles.tipItem}>• GPS theo dõi chỉ bật sau khi vào ca thành công; ra ca sẽ tắt trên bản đồ admin</Text>
        <Text style={styles.tipItem}>• Bắt buộc selfie bằng camera trước</Text>
        <Text style={styles.tipItem}>• Ảnh được đóng dấu thời gian và tọa độ</Text>
        <Text style={styles.tipItem}>• Nếu ngoài vùng, hệ thống sẽ phát âm báo</Text>
      </View>
    </ScrollView>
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
  refreshButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border },
  refreshText: { color: Colors.secondary, fontSize: 14, fontWeight: "600" as const },
  actions: { flexDirection: "row", gap: 12, marginHorizontal: 16, marginBottom: 16 },
  actionButton: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 18, borderRadius: 14 },
  checkInButton: { backgroundColor: Colors.success },
  checkOutButton: { backgroundColor: Colors.accent },
  disabledButton: { opacity: 0.4 },
  actionText: { color: "#fff", fontSize: 16, fontWeight: "700" as const },
  offlineCard: { backgroundColor: Colors.surface, borderRadius: 16, marginHorizontal: 16, padding: 16, borderWidth: 1, borderColor: Colors.border, marginBottom: 16 },
  offlineHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  offlineTitle: { fontSize: 15, fontWeight: "700" as const, color: Colors.warning },
  offlineText: { fontSize: 14, color: Colors.textMuted, marginBottom: 12 },
  syncButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: Colors.secondary, paddingVertical: 12, borderRadius: 10 },
  syncText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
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
  faceCornerTL: { position: "absolute", top: 0, left: 0, width: 30, height: 30, borderTopWidth: 3, borderLeftWidth: 3, borderColor: "#00C897" },
  faceCornerTR: { position: "absolute", top: 0, right: 0, width: 30, height: 30, borderTopWidth: 3, borderRightWidth: 3, borderColor: "#00C897" },
  faceCornerBL: { position: "absolute", bottom: 0, left: 0, width: 30, height: 30, borderBottomWidth: 3, borderLeftWidth: 3, borderColor: "#00C897" },
  faceCornerBR: { position: "absolute", bottom: 0, right: 0, width: 30, height: 30, borderBottomWidth: 3, borderRightWidth: 3, borderColor: "#00C897" },
  faceHint: { color: "#fff", fontSize: 14, marginTop: 20, fontWeight: "600" as const },
  progressContainer: { width: 240, marginTop: 10, alignItems: "center" },
  faceProgressBar: { height: 8, backgroundColor: "#00C897", borderRadius: 4, alignSelf: "stretch" },
  progressText: { color: "#fff", fontSize: 12, marginTop: 8, fontWeight: "600" },
  captureButton: { width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(255,255,255,0.3)", alignItems: "center", justifyContent: "center", borderWidth: 4, borderColor: "#fff", marginBottom: 20 },
  captureInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#fff" },
  fullContainer: { flex: 1, backgroundColor: Colors.primary },
  verifyGradient: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  pulseCircle: { width: 120, height: 120, borderRadius: 60, backgroundColor: "rgba(0,200,151,0.15)", alignItems: "center", justifyContent: "center", marginBottom: 24 },
  verifyTitle: { fontSize: 20, fontWeight: "800" as const, color: Colors.text, marginBottom: 8 },
  verifySubtitle: { fontSize: 14, color: Colors.textMuted },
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
  targetChipActive: { borderColor: Colors.secondary, backgroundColor: "rgba(0,200,151,0.1)" },
  targetChipDisabled: { opacity: 0.45 },
  targetChipText: { fontSize: 14, color: Colors.textMuted, fontWeight: "600" as const },
  targetChipTextActive: { color: Colors.secondary },
  targetChipTextDisabled: { color: Colors.textMuted },
  assignedBadge: { marginTop: 2, fontSize: 11, color: Colors.secondary, fontWeight: "800" as const },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
});
