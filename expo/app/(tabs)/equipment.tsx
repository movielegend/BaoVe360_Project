import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import { LinearGradient } from "expo-linear-gradient";
import { API } from "@/constants/api";
import TapImage from "@/components/TapImage";
import { useFocusEffect } from "expo-router";
import React, { useState, useCallback } from "react";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImageManipulator from "expo-image-manipulator";
import { Platform } from "react-native";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  Image,
  ActivityIndicator,
} from "react-native";
import { Package, Wrench, CheckCircle, AlertTriangle, X, Camera, ChevronLeft } from "lucide-react-native";
import { useAuth } from "@/providers/AuthProvider";
import MLWatermark from "@/components/MLWatermark";

interface EquipmentItem {
  id: string;
  equipmentCode: string;
  name: string;
  description: string | null;
  status: "available" | "assigned" | "damaged" | "lost";
  assignedAt: string | null;
  assignStatus: string | null;
  imageUrl: string | null;
}

type CaptureMode = null | "equipment";

export default function EquipmentScreen() {
  const { user } = useAuth();
  const [equipmentList, setEquipmentList] = useState<EquipmentItem[]>([]);
  const [isLoadingEquipment, setIsLoadingEquipment] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedItem, setSelectedItem] = useState<EquipmentItem | null>(null);
  const [reportType, setReportType] = useState<"damage" | "lost">("damage");
  const [reportNote, setReportNote] = useState("");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [captureMode, setCaptureMode] = useState<CaptureMode>(null);
  const [isLoading, setIsLoading] = useState(false);
  const cameraRef = React.useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();

  const fetchEquipment = useCallback(async () => {
    try {
      setIsLoadingEquipment(true);
      const response = await fetch(API.EQUIPMENT.LIST, {
        headers: { "Authorization": `Bearer ${user?.token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setEquipmentList(data.filter((item: EquipmentItem) => item.assignStatus === "active"));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingEquipment(false);
    }
  }, [user?.token]);

  useFocusEffect(
    useCallback(() => {
      fetchEquipment();
    }, [fetchEquipment])
  );

  const openReport = (item: EquipmentItem) => {
    setSelectedItem(item);
    setReportType("damage");
    setReportNote("");
    setPhotoUri(null);
    setModalVisible(true);
  };

  const takePicture = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (photo?.uri) {
        const compressed = await ImageManipulator.manipulateAsync(
          photo.uri,
          [{ resize: { width: 800 } }],
          { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG }
        );
        setPhotoUri(compressed.uri);
        setCaptureMode(null);
      }
    } catch {
      Alert.alert("Lỗi", "Không thể chụp ảnh.");
    }
  };

  const openCamera = async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert("Cần quyền truy cập", "Vui lòng cấp quyền camera.");
        return;
      }
    }
    setCaptureMode("equipment");
  };

  const submitReport = async () => {
    if (!selectedItem) return;
    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append("equipmentId", selectedItem.id);
      formData.append("equipmentName", selectedItem.name);
      formData.append("reportType", reportType);
      if (reportNote.trim()) formData.append("note", reportNote.trim());

      if (photoUri) {
        const file = {
          uri: photoUri,
          name: `equipment_${selectedItem.id}_${Date.now()}.jpg`,
          type: "image/jpeg",
        } as any;
        formData.append("photo", file);
      }

      const response = await fetch(API.EQUIPMENT.REPORT, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${user?.token}`,
        },
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Gửi báo cáo thất bại");

      Alert.alert("Thành công", `Báo cáo ${selectedItem.name} đã được gửi đến quản lý.`);
      setModalVisible(false);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Gửi báo cáo thất bại, vui lòng thử lại.");
    } finally {
      setIsLoading(false);
    }
  };

  if (captureMode) {
    return (
      <View style={styles.cameraContainer}>
        <CameraView style={styles.camera} ref={cameraRef} facing="back">
          <View style={styles.cameraOverlay}>
            <TouchableOpacity style={styles.backBtn} onPress={() => setCaptureMode(null)}>
              <ChevronLeft size={28} color="#fff" />
              <Text style={styles.backText}>Quay lại</Text>
            </TouchableOpacity>
            <Text style={styles.captureTitle}>Chụp ảnh thiết bị</Text>
            <TouchableOpacity style={styles.captureButton} onPress={takePicture}>
              <View style={styles.captureInner} />
            </TouchableOpacity>
          </View>
        </CameraView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
    <MLWatermark />
    <ScrollView contentContainerStyle={styles.scroll}>
      <LinearGradient colors={Colors.gradientPrimary} style={styles.header}>
        <Text style={styles.headerTitle}>Tủ đồ & Tài sản</Text>
        <Text style={styles.headerSubtitle}>Công cụ hỗ trợ đang được giao</Text>
      </LinearGradient>

      {isLoadingEquipment ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.secondary} />
          <Text style={styles.loadingText}>Đang tải tài sản...</Text>
        </View>
      ) : (
        <>
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statNumber}>{equipmentList.length}</Text>
              <Text style={styles.statLabel}>Đang giữ</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statNumber}>0</Text>
              <Text style={styles.statLabel}>Báo hỏng</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statNumber}>0</Text>
              <Text style={styles.statLabel}>Chờ duyệt</Text>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Danh sách tài sản</Text>
            {equipmentList.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Package size={36} color={Colors.textMuted} />
                <Text style={styles.emptyText}>Chưa có tài sản nào được cấp</Text>
              </View>
            ) : (
              equipmentList.map((item) => (
                <View key={item.id} style={styles.itemCard}>
                  <View style={styles.itemRow}>
                    {item.imageUrl ? (
                    <TapImage uri={item.imageUrl} style={styles.itemImage} label={item.name} />
                  ) : (
                    <View style={styles.itemIcon}>
                      <Package size={22} color={Colors.secondary} />
                    </View>
                  )}
                    <View style={styles.itemInfo}>
                      <Text style={styles.itemName}>{item.name}</Text>
                      <Text style={styles.itemId}>Mã: {item.equipmentCode}</Text>
                      {item.assignedAt && <Text style={styles.itemDate}>Ngày cấp: {item.assignedAt.split('T')[0]}</Text>}
                    </View>
                    <View style={[styles.statusBadge, styles.activeBadge]}>
                      <CheckCircle size={12} color={Colors.success} />
                      <Text style={styles.statusLabel}>Tốt</Text>
                    </View>
                  </View>
                  <TouchableOpacity style={styles.reportBtn} onPress={() => openReport(item)}>
                    <Wrench size={14} color={Colors.danger} />
                    <Text style={styles.reportText}>Báo hỏng / Mất</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>
        </>
      )}

      <TouchableOpacity style={styles.receiveBtn} onPress={() => Alert.alert("Thông báo", "Tính năng xác nhận nhận đồ từ kho sẽ được kích hoạt khi có yêu cầu mới.")}>
        <Package size={18} color="#fff" />
        <Text style={styles.receiveText}>Xác nhận nhận đồ từ kho</Text>
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Báo cáo tài sản</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <X size={24} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={styles.itemLabel}>Tài sản: <Text style={styles.itemHighlight}>{selectedItem?.name}</Text></Text>

            <View style={styles.typeRow}>
              <TouchableOpacity
                style={[styles.typeBtn, reportType === "damage" && styles.typeBtnActive]}
                onPress={() => setReportType("damage")}
              >
                <AlertTriangle size={16} color={reportType === "damage" ? "#fff" : Colors.danger} />
                <Text style={[styles.typeText, reportType === "damage" && styles.typeTextActive]}>Hư hỏng</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.typeBtn, reportType === "lost" && styles.typeBtnActive]}
                onPress={() => setReportType("lost")}
              >
                <Package size={16} color={reportType === "lost" ? "#fff" : Colors.warning} />
                <Text style={[styles.typeText, reportType === "lost" && styles.typeTextActive]}>Mất mát</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.modalLabel}>Mô tả chi tiết</Text>
            <TextInput
              style={[styles.modalInput, styles.textArea]}
              placeholder="Mô tả tình trạng..."
              placeholderTextColor={Colors.textMuted}
              multiline
              numberOfLines={3}
              value={reportNote}
              onChangeText={setReportNote}
            />

            <Text style={styles.modalLabel}>Ảnh minh chứng</Text>
            {photoUri ? (
              <View style={styles.photoPreview}>
                <TapImage uri={photoUri} style={styles.photoImage} showZoomHint label="Ảnh minh chứng" />
                <TouchableOpacity style={styles.photoDelete} onPress={() => setPhotoUri(null)}>
                  <X size={16} color="#fff" />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.cameraBtn} onPress={openCamera}>
                <Camera size={18} color={Colors.text} />
                <Text style={styles.cameraBtnText}>Chụp ảnh minh chứng</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.submitButton} onPress={submitReport} disabled={isLoading}>
              {isLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Gửi báo cáo</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: { paddingBottom: 24 },
  loadingContainer: { padding: 48, alignItems: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
  emptyContainer: { padding: 32, alignItems: "center" },
  emptyText: { color: Colors.textMuted, marginTop: 12, textAlign: "center" },
  header: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 12 },
  headerTitle: { fontSize: 22, fontWeight: "800" as const, color: Colors.textInvert },
  headerSubtitle: { fontSize: 14, color: "rgba(255,255,255,0.75)", marginTop: 2 },
  statsRow: { flexDirection: "row", gap: 10, marginHorizontal: 16, marginBottom: 16, marginTop: 16 },
  statBox: { flex: 1, backgroundColor: Colors.card, borderRadius: Radius.md, paddingVertical: 14, alignItems: "center", borderWidth: 1, borderColor: Colors.border, ...Shadow.sm },
  statNumber: { fontSize: 20, fontWeight: "800" as const, color: Colors.secondary },
  statLabel: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  section: { marginHorizontal: 16 },
  sectionTitle: { fontSize: 16, fontWeight: "700" as const, color: Colors.text, marginBottom: 12 },
  itemCard: { backgroundColor: Colors.card, borderRadius: Radius.md, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border, ...Shadow.sm },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  itemIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: Colors.surface, alignItems: "center", justifyContent: "center" },
  itemImage: { width: 44, height: 44, borderRadius: 12, resizeMode: "cover" },
  itemInfo: { flex: 1, gap: 2 },
  itemName: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  itemId: { fontSize: 12, color: Colors.textMuted },
  itemDate: { fontSize: 12, color: Colors.textMuted },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: "rgba(42,157,143,0.15)" },
  activeBadge: {},
  statusLabel: { fontSize: 11, fontWeight: "700" as const, color: Colors.success },
  reportBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 12, paddingVertical: 10, borderRadius: Radius.sm, backgroundColor: "rgba(230,57,70,0.1)", borderWidth: 1, borderColor: "rgba(230,57,70,0.2)" },
  reportText: { color: Colors.danger, fontSize: 13, fontWeight: "600" as const },
  receiveBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: Colors.secondary, marginHorizontal: 16, marginTop: 8, paddingVertical: 16, borderRadius: Radius.md },
  receiveText: { color: "#fff", fontSize: 15, fontWeight: "700" as const },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalContent: { backgroundColor: Colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 40 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  itemLabel: { fontSize: 14, color: Colors.textMuted, marginBottom: 12 },
  itemHighlight: { color: Colors.text, fontWeight: "700" as const },
  typeRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  typeBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 12, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  typeBtnActive: { backgroundColor: Colors.danger, borderColor: Colors.danger },
  typeText: { fontSize: 14, fontWeight: "600" as const, color: Colors.text },
  typeTextActive: { color: "#fff" },
  modalLabel: { fontSize: 14, fontWeight: "600" as const, color: Colors.text, marginBottom: 6, marginTop: 4 },
  modalInput: { backgroundColor: Colors.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: Colors.text, fontSize: 15, borderWidth: 1, borderColor: Colors.border },
  textArea: { height: 80, textAlignVertical: "top" },
  cameraBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: Colors.surface, paddingVertical: 14, borderRadius: 12, marginTop: 12, borderWidth: 1, borderColor: Colors.border },
  cameraBtnText: { color: Colors.text, fontSize: 14, fontWeight: "600" as const },
  photoPreview: { width: "100%", height: 200, borderRadius: 12, marginTop: 12, overflow: "hidden", position: "relative" },
  photoImage: { width: "100%", height: "100%", resizeMode: "cover" },
  photoDelete: { position: "absolute", top: 8, right: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  submitButton: { backgroundColor: Colors.danger, borderRadius: 12, paddingVertical: 16, alignItems: "center", marginTop: 16 },
  submitText: { color: "#fff", fontSize: 16, fontWeight: "700" as const },
  cameraContainer: { flex: 1, backgroundColor: "#000" },
  camera: { flex: 1 },
  cameraOverlay: { flex: 1, justifyContent: "space-between", padding: 20, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 40, alignItems: "center" },
  backBtn: { position: "absolute", top: Platform.OS === "ios" ? 60 : 40, left: 16, flexDirection: "row", alignItems: "center", gap: 4 },
  backText: { color: "#fff", fontSize: 14 },
  captureTitle: { color: "#fff", fontSize: 18, fontWeight: "700" as const, marginTop: 60 },
  captureButton: { width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(255,255,255,0.3)", alignItems: "center", justifyContent: "center", borderWidth: 4, borderColor: "#fff", marginBottom: 20 },
  captureInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#fff" },
});
