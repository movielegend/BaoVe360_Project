import Colors from "@/constants/colors";
import { MOCK_DATA } from "@/constants/api";
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
} from "react-native";
import { Package, Wrench, CheckCircle, AlertTriangle, X, Camera } from "lucide-react-native";

interface EquipmentItem {
  id: string;
  name: string;
  status: "active" | "damaged" | "returned";
  issuedDate: string;
}

const EQUIPMENT_LIST: EquipmentItem[] = MOCK_DATA.EQUIPMENT;

export default function EquipmentScreen() {
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedItem, setSelectedItem] = useState<EquipmentItem | null>(null);
  const [reportType, setReportType] = useState<"damage" | "lost">("damage");
  const [reportNote, setReportNote] = useState("");

  const openReport = (item: EquipmentItem) => {
    setSelectedItem(item);
    setReportType("damage");
    setReportNote("");
    setModalVisible(true);
  };

  const submitReport = () => {
    Alert.alert("Thành công", `Báo cáo ${selectedItem?.name} đã được gửi đến quản lý.`);
    setModalVisible(false);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Tủ đồ & Tài sản</Text>
        <Text style={styles.headerSubtitle}>Công cụ hỗ trợ đang được giao</Text>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statNumber}>{EQUIPMENT_LIST.length}</Text>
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
        {EQUIPMENT_LIST.map((item) => (
          <View key={item.id} style={styles.itemCard}>
            <View style={styles.itemRow}>
              <View style={styles.itemIcon}>
                <Package size={22} color={Colors.secondary} />
              </View>
              <View style={styles.itemInfo}>
                <Text style={styles.itemName}>{item.name}</Text>
                <Text style={styles.itemId}>Mã: {item.id}</Text>
                <Text style={styles.itemDate}>Ngày cấp: {item.issuedDate}</Text>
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
        ))}
      </View>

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

            <TouchableOpacity style={styles.cameraBtn} onPress={() => Alert.alert("Camera", "Chụp ảnh tình trạng tài sản tại mục tiêu.")}>
              <Camera size={18} color={Colors.text} />
              <Text style={styles.cameraBtnText}>Chụp ảnh minh chứng</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.submitButton} onPress={submitReport}>
              <Text style={styles.submitText}>Gửi báo cáo</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.primary,
  },
  scroll: {
    paddingBottom: 24,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "800" as const,
    color: Colors.text,
  },
  headerSubtitle: {
    fontSize: 14,
    color: Colors.textMuted,
    marginTop: 2,
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 16,
  },
  statBox: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statNumber: {
    fontSize: 20,
    fontWeight: "800" as const,
    color: Colors.secondary,
  },
  statLabel: {
    fontSize: 12,
    color: Colors.textMuted,
    marginTop: 2,
  },
  section: {
    marginHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700" as const,
    color: Colors.text,
    marginBottom: 12,
  },
  itemCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  itemIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.surfaceLight,
    alignItems: "center",
    justifyContent: "center",
  },
  itemInfo: {
    flex: 1,
    gap: 2,
  },
  itemName: {
    fontSize: 15,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  itemId: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  itemDate: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "rgba(42,157,143,0.15)",
  },
  activeBadge: {},
  statusLabel: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: Colors.success,
  },
  reportBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "rgba(230,57,70,0.1)",
    borderWidth: 1,
    borderColor: "rgba(230,57,70,0.2)",
  },
  reportText: {
    color: Colors.danger,
    fontSize: 13,
    fontWeight: "600" as const,
  },
  receiveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: Colors.secondary,
    marginHorizontal: 16,
    marginTop: 8,
    paddingVertical: 16,
    borderRadius: 14,
  },
  receiveText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700" as const,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 40,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "800" as const,
    color: Colors.text,
  },
  itemLabel: {
    fontSize: 14,
    color: Colors.textMuted,
    marginBottom: 12,
  },
  itemHighlight: {
    color: Colors.text,
    fontWeight: "700" as const,
  },
  typeRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
  },
  typeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.surfaceLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  typeBtnActive: {
    backgroundColor: Colors.danger,
    borderColor: Colors.danger,
  },
  typeText: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: Colors.text,
  },
  typeTextActive: {
    color: "#fff",
  },
  modalLabel: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: Colors.text,
    marginBottom: 6,
    marginTop: 4,
  },
  modalInput: {
    backgroundColor: Colors.surfaceLight,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: Colors.text,
    fontSize: 15,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  textArea: {
    height: 80,
    textAlignVertical: "top",
  },
  cameraBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: Colors.surfaceLight,
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cameraBtnText: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: "600" as const,
  },
  submitButton: {
    backgroundColor: Colors.danger,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 16,
  },
  submitText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700" as const,
  },
});
