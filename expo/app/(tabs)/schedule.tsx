import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  Modal,
} from "react-native";
import { CalendarDays, Clock, MapPin, FileText, Send, X } from "lucide-react-native";
import { useSharedData } from "@/providers/SharedDataProvider";

interface Shift {
  id: string;
  date: string;
  name: string;
  start: string;
  end: string;
  target: string;
  status: "pending" | "confirmed" | "completed";
}

const SHIFTS: Shift[] = [
  { id: "1", date: "29/04", name: "Ca đêm", start: "22:00", end: "06:00", target: "Ngân hàng TPBank", status: "pending" },
  { id: "2", date: "30/04", name: "Ca ngày", start: "06:00", end: "14:00", target: "Ngân hàng TPBank", status: "confirmed" },
  { id: "3", date: "01/05", name: "Ca chiều", start: "14:00", end: "22:00", target: "Kho bãi Quận 7", status: "confirmed" },
  { id: "4", date: "02/05", name: "Ca đêm", start: "22:00", end: "06:00", target: "Ngân hàng TPBank", status: "confirmed" },
  { id: "5", date: "03/05", name: "Ca ngày", start: "06:00", end: "14:00", target: "Ngân hàng TPBank", status: "pending" },
];

type RequestType = "leave" | "swap" | "ot";

export default function ScheduleScreen() {
  const { user } = useAuth();
  const { submitLeaveRequest, leaveRequests } = useSharedData();
  const myRequests = leaveRequests.filter((r) => r.userId === user?.id);
  const [modalVisible, setModalVisible] = useState(false);
  const [requestType, setRequestType] = useState<RequestType>("leave");
  const [reason, setReason] = useState("");
  const [selectedDate, setSelectedDate] = useState("");

  const handleSubmitRequest = () => {
    if (!reason.trim() || !selectedDate.trim()) {
      Alert.alert("Lỗi", "Vui lòng nhập ngày và lý do.");
      return;
    }
    if (!user) return;
    submitLeaveRequest({ userId: user.id, userName: user.name, type: requestType, date: selectedDate.trim(), reason: reason.trim() });
    Alert.alert("Đã gửi", "Yêu cầu đã được gửi tới quản lý. Bạn sẽ nhận thông báo khi có quyết định.");
    setModalVisible(false);
    setReason("");
    setSelectedDate("");
  };

  const openRequest = (type: RequestType) => {
    setRequestType(type);
    setModalVisible(true);
  };

  const getRequestTitle = () => {
    switch (requestType) {
      case "leave": return "Xin nghỉ phép";
      case "swap": return "Đổi ca trực";
      case "ot": return "Đăng ký OT";
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Lịch làm việc</Text>
        <Text style={styles.headerSubtitle}>{user?.team}</Text>
      </View>

      <View style={styles.requestButtons}>
        <TouchableOpacity style={[styles.requestBtn, styles.leaveBtn]} onPress={() => openRequest("leave")}>
          <FileText size={18} color="#fff" />
          <Text style={styles.requestBtnText}>Xin nghỉ</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.requestBtn, styles.swapBtn]} onPress={() => openRequest("swap")}>
          <Clock size={18} color="#fff" />
          <Text style={styles.requestBtnText}>Đổi ca</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.requestBtn, styles.otBtn]} onPress={() => openRequest("ot")}>
          <CalendarDays size={18} color="#fff" />
          <Text style={styles.requestBtnText}>Đăng ký OT</Text>
        </TouchableOpacity>
      </View>

      {myRequests.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Yêu cầu của tôi</Text>
          {myRequests.slice(0, 5).map((r) => (
            <View key={r.id} style={[styles.shiftCard, { paddingVertical: 12 }]}>
              <Text style={styles.shiftName}>{r.type === "leave" ? "Nghỉ phép" : r.type === "swap" ? "Đổi ca" : "OT"} · {r.date}</Text>
              <Text style={styles.shiftTarget}>{r.reason}</Text>
              <View style={[styles.statusBadge, r.status === "pending" ? styles.statusPending : r.status === "approved" ? styles.statusConfirmed : { backgroundColor: "rgba(230,57,70,0.15)" }, { alignSelf: "flex-start", marginTop: 6 }]}>
                <Text style={styles.statusText}>{r.status === "pending" ? "Chờ duyệt" : r.status === "approved" ? "Đã duyệt" : "Từ chối"}</Text>
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Ca trực sắp tới</Text>
        {SHIFTS.map((shift) => (
          <View key={shift.id} style={styles.shiftCard}>
            <View style={styles.shiftRow}>
              <View style={[styles.dateBadge, shift.status === "pending" ? styles.pendingBadge : styles.confirmedBadge]}>
                <Text style={styles.dateText}>{shift.date}</Text>
              </View>
              <View style={styles.shiftInfo}>
                <Text style={styles.shiftName}>{shift.name}</Text>
                <View style={styles.shiftDetail}>
                  <Clock size={12} color={Colors.textMuted} />
                  <Text style={styles.shiftTime}>{shift.start} - {shift.end}</Text>
                </View>
                <View style={styles.shiftDetail}>
                  <MapPin size={12} color={Colors.textMuted} />
                  <Text style={styles.shiftTarget}>{shift.target}</Text>
                </View>
              </View>
              <View style={[styles.statusBadge, shift.status === "pending" ? styles.statusPending : styles.statusConfirmed]}>
                <Text style={styles.statusText}>
                  {shift.status === "pending" ? "Chờ" : "Xác nhận"}
                </Text>
              </View>
            </View>
          </View>
        ))}
      </View>

      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{getRequestTitle()}</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <X size={24} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalLabel}>Ngày áp dụng</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="VD: 29/04/2026"
              placeholderTextColor={Colors.textMuted}
              value={selectedDate}
              onChangeText={setSelectedDate}
            />

            <Text style={styles.modalLabel}>Lý do / Ghi chú</Text>
            <TextInput
              style={[styles.modalInput, styles.textArea]}
              placeholder="Nhập lý do chi tiết..."
              placeholderTextColor={Colors.textMuted}
              multiline
              numberOfLines={4}
              value={reason}
              onChangeText={setReason}
            />

            <TouchableOpacity style={styles.submitButton} onPress={handleSubmitRequest}>
              <Send size={18} color="#fff" />
              <Text style={styles.submitText}>Gửi yêu cầu</Text>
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
  requestButtons: {
    flexDirection: "row",
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 16,
  },
  requestBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
  },
  leaveBtn: {
    backgroundColor: Colors.danger,
  },
  swapBtn: {
    backgroundColor: Colors.warning,
  },
  otBtn: {
    backgroundColor: Colors.secondary,
  },
  requestBtnText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700" as const,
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
  shiftCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  shiftRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  dateBadge: {
    width: 52,
    height: 52,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  pendingBadge: {
    backgroundColor: "rgba(244,162,97,0.15)",
  },
  confirmedBadge: {
    backgroundColor: "rgba(42,157,143,0.15)",
  },
  dateText: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  shiftInfo: {
    flex: 1,
    gap: 4,
  },
  shiftName: {
    fontSize: 15,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  shiftDetail: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  shiftTime: {
    fontSize: 13,
    color: Colors.textMuted,
  },
  shiftTarget: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusPending: {
    backgroundColor: "rgba(244,162,97,0.15)",
  },
  statusConfirmed: {
    backgroundColor: "rgba(42,157,143,0.15)",
  },
  statusText: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: Colors.text,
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
  modalLabel: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: Colors.text,
    marginBottom: 6,
    marginTop: 10,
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
    height: 100,
    textAlignVertical: "top",
  },
  submitButton: {
    backgroundColor: Colors.secondary,
    borderRadius: 12,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 20,
  },
  submitText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700" as const,
  },
});