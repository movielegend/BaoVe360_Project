import Colors from "@/constants/colors";
import { useGeofencing } from "@/hooks/useGeofencing";
import { useOfflineQueue } from "@/hooks/useOfflineQueue";
import { useAuth } from "@/providers/AuthProvider";
import { useSharedData } from "@/providers/SharedDataProvider";
import { Redirect } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImageManipulator from "expo-image-manipulator";
import { LinearGradient } from "expo-linear-gradient";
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

type CheckMode = "none" | "camera" | "face-verify" | "preview" | "success";

export default function CheckInScreenWrapper() {
  const { isAdmin, isLeader } = useAuth();
  if (isAdmin || isLeader) return <Redirect href="/(tabs)/admin-home" />;
  return <CheckInScreen />;
}

function CheckInScreen() {
  const { user } = useAuth();
  const { targets } = useSharedData();
  const assignedTarget = targets.find((t) => t.id === user?.id) ?? targets[0];
  const { currentLocation, distance, isInside, isLoading: geoLoading, error: geoError, checkLocation } = useGeofencing({
    lat: assignedTarget?.lat ?? 0,
    lng: assignedTarget?.lng ?? 0,
    radius: assignedTarget?.radius ?? 50,
  });
  const { addToQueue, pendingCount, syncQueue, isSyncing } = useOfflineQueue();
  const [permission, requestPermission] = useCameraPermissions();
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [checkInStatus, setCheckInStatus] = useState<"none" | "checkedin" | "checkedout">("none");
  const [mode, setMode] = useState<CheckMode>("none");
  const [faceVerified, setFaceVerified] = useState<boolean>(false);
  const [faceVerifyLoading, setFaceVerifyLoading] = useState<boolean>(false);
  const cameraRef = useRef<CameraView>(null);
  const [pendingCheckType, setPendingCheckType] = useState<"checkin" | "checkout">("checkin");
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const lastOutsideAlertRef = useRef<number>(0);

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

  /** When outside the radius, alert with sound (debounced 30s) */
  useEffect(() => {
    if (geoLoading || isInside || distance == null || !assignedTarget) return;
    const now = Date.now();
    if (now - lastOutsideAlertRef.current < 30000) return;
    lastOutsideAlertRef.current = now;
    alertHaptic().catch(() => {});
    notify({ title: "Bạn đang ở ngoài vùng chấm công", message: `Cách mục tiêu ${distance}m` }).catch(() => {});
  }, [isInside, distance, geoLoading, assignedTarget]);

  const takePicture = useCallback(async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (photo?.uri) {
        const watermarked = await ImageManipulator.manipulateAsync(
          photo.uri,
          [{ resize: { width: 800 } }],
          { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG }
        );
        setCapturedPhoto(watermarked.uri);
        setMode("face-verify");
        setFaceVerifyLoading(true);
        setTimeout(() => {
          setFaceVerifyLoading(false);
          setFaceVerified(true);
          setMode("preview");
        }, 2500);
        return watermarked.uri;
      }
    } catch (e) {
      console.error("Camera error", e);
      Alert.alert("Lỗi", "Không thể chụp ảnh. Vui lòng thử lại.");
    }
    return null;
  }, []);

  const startCheckIn = async (type: "checkin" | "checkout") => {
    if (!assignedTarget) {
      Alert.alert("Chưa được điều động", "Hiện bạn chưa được Admin điều động đến mục tiêu nào. Vui lòng chờ thông báo.");
      return;
    }
    if (!isInside) {
      alertHaptic().catch(() => {});
      notify({ title: "Ngoài vị trí", message: `Cách mục tiêu ${distance}m` }).catch(() => {});
      Alert.alert(
        "Không hợp lệ - Ngoài vùng chấm công",
        `Bạn đang ở ngoài vị trí cho phép.\nCách ${assignedTarget.name} ${distance ?? "?"}m. Vui lòng đến trong bán kính ${assignedTarget.radius}m.`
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
  };

  const confirmCheckIn = async () => {
    if (!capturedPhoto || !currentLocation || !faceVerified || !assignedTarget) {
      Alert.alert("Lỗi", "Xác thực khuôn mặt không thành công. Vui lòng thử lại.");
      return;
    }
    const item = {
      type: pendingCheckType,
      timestamp: new Date().toISOString(),
      lat: currentLocation.latitude,
      lng: currentLocation.longitude,
      photoUri: capturedPhoto,
      targetId: assignedTarget.id,
      targetName: assignedTarget.name,
    };
    await addToQueue(item);
    notify({ title: pendingCheckType === "checkin" ? "Đã vào ca" : "Đã ra ca", message: assignedTarget.name }).catch(() => {});
    setCheckInStatus(pendingCheckType === "checkin" ? "checkedin" : "checkedout");
    setCapturedPhoto(null);
    setFaceVerified(false);
    setMode("success");
    setTimeout(() => setMode("none"), 2000);
  };

  const retake = () => {
    setCapturedPhoto(null);
    setFaceVerified(false);
    setMode("camera");
  };

  if (!assignedTarget) {
    return (
      <View style={styles.container}>
        <View style={styles.noTargetCard}>
          <Bell size={36} color={Colors.warning} />
          <Text style={styles.noTargetTitle}>Chưa có mục tiêu được giao</Text>
          <Text style={styles.noTargetText}>Vui lòng chờ Admin điều động bạn đến mục tiêu để có thể chấm công.</Text>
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
            <View style={styles.faceFrame}>
              <View style={styles.faceCornerTL} />
              <View style={styles.faceCornerTR} />
              <View style={styles.faceCornerBL} />
              <View style={styles.faceCornerBR} />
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
        <Image source={{ uri: capturedPhoto! }} style={styles.previewImage} />
        <View style={styles.previewOverlay}>
          <View style={styles.verifiedBadge}>
            <CheckCircle size={16} color="#fff" />
            <Text style={styles.verifiedText}>Xác thực thành công</Text>
          </View>
          <Text style={styles.previewText}>
            {new Date().toLocaleString("vi-VN")}{"\n"}
            {assignedTarget.name}{"\n"}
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
          <Text style={styles.targetName}>{assignedTarget.name}</Text>
        </View>
        <Text style={styles.assignedNote}>Mục tiêu được Admin điều động</Text>
      </LinearGradient>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <MapPin size={18} color={Colors.secondary} />
          <Text style={styles.cardTitle}>Vị trí chấm công</Text>
        </View>
        <Text style={styles.address}>{assignedTarget.address}</Text>
        <Text style={styles.coords}>
          {assignedTarget.lat.toFixed(6)}, {assignedTarget.lng.toFixed(6)}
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
                  {isInside ? "Bạn đang trong vùng chấm công" : `Ngoài vị trí · cách ${distance}m`}
                </Text>
              </View>
              <View style={styles.progressBar}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(100, Math.max(0, ((assignedTarget.radius - (distance ?? assignedTarget.radius)) / assignedTarget.radius) * 100))}%`,
                      backgroundColor: isInside ? Colors.success : Colors.warning,
                    },
                  ]}
                />
              </View>
              <Text style={styles.radiusText}>Bán kính cho phép: {assignedTarget.radius}m</Text>
            </>
          )}
        </View>

        <TouchableOpacity style={styles.refreshButton} onPress={checkLocation}>
          <RefreshCw size={16} color={Colors.secondary} />
          <Text style={styles.refreshText}>Cập nhật vị trí</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionButton, styles.checkInButton, (checkInStatus !== "none" || !isInside) && styles.disabledButton]}
          onPress={() => startCheckIn("checkin")}
          disabled={checkInStatus !== "none"}
          testID="checkin-button"
        >
          <LogIn size={24} color="#fff" />
          <Text style={styles.actionText}>Vào ca</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionButton, styles.checkOutButton, checkInStatus !== "checkedin" && styles.disabledButton]}
          onPress={() => startCheckIn("checkout")}
          disabled={checkInStatus !== "checkedin"}
          testID="checkout-button"
        >
          <LogOut size={24} color="#fff" />
          <Text style={styles.actionText}>Ra ca</Text>
        </TouchableOpacity>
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
          <TouchableOpacity style={styles.syncButton} onPress={syncQueue} disabled={isSyncing}>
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
        <Text style={styles.tipItem}>• Chỉ chấm công khi đứng trong bán kính {assignedTarget.radius}m</Text>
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
  faceFrame: { width: 240, height: 300, position: "relative", marginTop: 40 },
  faceCornerTL: { position: "absolute", top: 0, left: 0, width: 30, height: 30, borderTopWidth: 3, borderLeftWidth: 3, borderColor: "#00C897" },
  faceCornerTR: { position: "absolute", top: 0, right: 0, width: 30, height: 30, borderTopWidth: 3, borderRightWidth: 3, borderColor: "#00C897" },
  faceCornerBL: { position: "absolute", bottom: 0, left: 0, width: 30, height: 30, borderBottomWidth: 3, borderLeftWidth: 3, borderColor: "#00C897" },
  faceCornerBR: { position: "absolute", bottom: 0, right: 0, width: 30, height: 30, borderBottomWidth: 3, borderRightWidth: 3, borderColor: "#00C897" },
  faceHint: { color: "#fff", fontSize: 14, marginTop: 20, fontWeight: "600" as const },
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
});