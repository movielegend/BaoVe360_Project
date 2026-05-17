import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useFocusEffect } from "expo-router";
import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  Modal,
  ActivityIndicator,
} from "react-native";
import { CalendarDays, Clock, MapPin, FileText, Send, X } from "lucide-react-native";
import { API } from "@/constants/api";
import { notify } from "@/utils/notify";

interface Shift {
  id: number;
  shiftCode: string;
  name: string;
  startTime: string;
  endTime: string;
  shiftDate: string;
  targetName: string | null;
  status: "pending" | "confirmed" | "completed" | "scheduled";
}

interface Request {
  id: number;
  requestType: "leave" | "swap" | "ot";
  title: string | null;
  description: string | null;
  requestDate: string | null;
  status: "pending" | "approved" | "rejected";
}

type RequestType = "leave" | "swap" | "ot";

export default function ScheduleScreen() {
  const { user } = useAuth();
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [isLoadingShifts, setIsLoadingShifts] = useState(true);
  const [isLoadingRequests, setIsLoadingRequests] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [requestType, setRequestType] = useState<RequestType>("leave");
  const [reason, setReason] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedShift, setSelectedShift] = useState<Shift | null>(null);
  const [otHours, setOtHours] = useState("");

  const fetchData = useCallback(async () => {
    try {
      setIsLoadingShifts(true);
      setIsLoadingRequests(true);
      
      const [shiftsRes, requestsRes] = await Promise.all([
        fetch(API.SCHEDULE.LIST, {
          headers: { "Authorization": `Bearer ${user?.token}` },
        }),
        fetch(API.SCHEDULE.REQUESTS, {
          headers: { "Authorization": `Bearer ${user?.token}` },
        }),
      ]);
      
      if (shiftsRes.ok) {
        const data = await shiftsRes.json();
        setShifts(data);
      }
      
      if (requestsRes.ok) {
        const data = await requestsRes.json();
        setRequests(data.filter((r: Request) => r.requestType === "leave" || r.requestType === "swap" || r.requestType === "ot"));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingShifts(false);
      setIsLoadingRequests(false);
    }
  }, [user?.token]);

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  const convertDateFormat = (dateStr: string): string => {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      const day = parts[0];
      const month = parts[1];
      const year = parts[2];
      return `${year}-${month}-${day}`;
    }
    return dateStr;
  };

  const isValidDateFormat = (dateStr: string): boolean => {
    const regex = /^\d{2}\/\d{2}\/\d{4}$/;
    if (!regex.test(dateStr)) {
      return false;
    }
    const parts = dateStr.split('/');
    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    const year = parseInt(parts[2], 10);
    if (month < 1 || month > 12) return false;
    if (day < 1 || day > 31) return false;
    if (year < 2020 || year > 2100) return false;
    return true;
  };

  const handleSubmitRequest = async () => {
    if (!reason.trim() || !selectedDate.trim()) {
      Alert.alert("Lỗi", "Vui lòng nhập ngày và lý do.");
      return;
    }

    if (requestType === "swap" && !selectedShift) {
      Alert.alert("Lỗi", "Vui lòng chọn ca cần đổi!");
      return;
    }

    if (requestType === "ot" && !otHours.trim()) {
      Alert.alert("Lỗi", "Vui lòng nhập số giờ OT!");
      return;
    }

    if (!isValidDateFormat(selectedDate)) {
      Alert.alert("Lỗi", "Định dạng ngày không hợp lệ! Vui lòng nhập theo định dạng DD/MM/YYYY (ví dụ: 29/04/2026).");
      return;
    }

    if (!user) return;
    
    setIsSubmitting(true);
    const formattedDate = convertDateFormat(selectedDate);
    
    let description = reason;
    if (requestType === "swap" && selectedShift) {
      description = `Đổi ca: ${selectedShift.name} (${selectedShift.shiftDate}) - ${reason}`;
    } else if (requestType === "ot") {
      description = `OT ${otHours} giờ - ${reason}`;
    }
    
    try {
      console.log("Sending request with:", {
        requestType,
        title: requestType === "leave" ? "Xin nghỉ phép" : requestType === "swap" ? "Đổi ca trực" : "Đăng ký OT",
        description,
        requestDate: formattedDate,
      });

      const response = await fetch(API.SCHEDULE.REQUESTS, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${user.token}`,
        },
        body: JSON.stringify({
          requestType,
          title: requestType === "leave" ? "Xin nghỉ phép" : requestType === "swap" ? "Đổi ca trực" : "Đăng ký OT",
          description,
          requestDate: formattedDate,
        }),
      });
      
      console.log("Response status:", response.status);
      const responseData = await response.text();
      console.log("Response data:", responseData);

      if (response.ok) {
        await notify({ title: "Đã gửi yêu cầu", message: "Yêu cầu của bạn đã được gửi đến quản lý" });
        Alert.alert("Đã gửi", "Yêu cầu đã được gửi tới quản lý. Bạn sẽ nhận thông báo khi có quyết định.");
        setModalVisible(false);
        setReason("");
        setSelectedDate("");
        setSelectedShift(null);
        setOtHours("");
        fetchData();
      } else {
        Alert.alert("Lỗi", `Không thể gửi yêu cầu: ${response.status} - ${responseData}`);
      }
    } catch (e: any) {
      console.error("Error submitting request:", e);
      Alert.alert("Lỗi", `Không thể gửi yêu cầu: ${e.message || "Lỗi không xác định"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const openRequest = (type: RequestType) => {
    setRequestType(type);
    setReason("");
    setSelectedDate("");
    setSelectedShift(null);
    setOtHours("");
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

      {isLoadingRequests ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color={Colors.secondary} />
        </View>
      ) : requests.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Yêu cầu của tôi</Text>
          {requests.slice(0, 5).map((r) => (
            <View key={r.id} style={[styles.shiftCard, { paddingVertical: 12 }]}>
              <Text style={styles.shiftName}>{r.requestType === "leave" ? "Nghỉ phép" : r.requestType === "swap" ? "Đổi ca" : "OT"} · {r.requestDate}</Text>
              <Text style={styles.shiftTarget}>{r.description}</Text>
              <View style={[styles.statusBadge, r.status === "pending" ? styles.statusPending : r.status === "approved" ? styles.statusConfirmed : { backgroundColor: "rgba(230,57,70,0.15)" }, { alignSelf: "flex-start", marginTop: 6 }]}>
                <Text style={styles.statusText}>{r.status === "pending" ? "Chờ duyệt" : r.status === "approved" ? "Đã duyệt" : "Từ chối"}</Text>
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Ca trực sắp tới</Text>
        {isLoadingShifts ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={Colors.secondary} />
            <Text style={styles.loadingText}>Đang tải lịch...</Text>
          </View>
        ) : shifts.length === 0 ? (
          <View style={styles.emptyContainer}>
            <CalendarDays size={36} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có ca trực nào</Text>
          </View>
        ) : (
          shifts.map((shift) => (
            <View key={shift.id} style={styles.shiftCard}>
              <View style={styles.shiftRow}>
                <View style={[styles.dateBadge, (shift.status === "pending" || shift.status === "scheduled") ? styles.pendingBadge : styles.confirmedBadge]}>
                  <Text style={styles.dateText}>{shift.shiftDate.split("-")[2]}</Text>
                </View>
                <View style={styles.shiftInfo}>
                  <Text style={styles.shiftName}>{shift.name}</Text>
                  <View style={styles.shiftDetail}>
                    <Clock size={12} color={Colors.textMuted} />
                    <Text style={styles.shiftTime}>{shift.startTime} - {shift.endTime}</Text>
                  </View>
                  <View style={styles.shiftDetail}>
                    <MapPin size={12} color={Colors.textMuted} />
                    <Text style={styles.shiftTarget}>{shift.targetName || "Chưa có địa điểm"}</Text>
                  </View>
                </View>
                <View style={[styles.statusBadge, (shift.status === "pending" || shift.status === "scheduled") ? styles.statusPending : styles.statusConfirmed]}>
                  <Text style={styles.statusText}>
                    {shift.status === "pending" ? "Chờ" : shift.status === "confirmed" ? "Đã xác nhận" : "Đã lên lịch"}
                  </Text>
                </View>
              </View>
            </View>
          ))
        )}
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

            {requestType === "swap" && (
              <>
                <Text style={styles.modalLabel}>Chọn ca cần đổi</Text>
                <ScrollView style={styles.shiftSelector} showsVerticalScrollIndicator={false}>
                  {shifts.map((shift) => (
                    <TouchableOpacity
                      key={shift.id}
                      style={[styles.shiftOption, selectedShift?.id === shift.id && styles.shiftOptionSelected]}
                      onPress={() => setSelectedShift(shift)}
                    >
                      <Text style={styles.shiftOptionText}>
                        {shift.name} - {shift.shiftDate} ({shift.startTime}-{shift.endTime})
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            )}

            {requestType === "ot" && (
              <>
                <Text style={styles.modalLabel}>Số giờ OT</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="VD: 4"
                  placeholderTextColor={Colors.textMuted}
                  keyboardType="numeric"
                  value={otHours}
                  onChangeText={setOtHours}
                />
              </>
            )}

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

            <TouchableOpacity style={styles.submitButton} onPress={handleSubmitRequest} disabled={isSubmitting}>
              {isSubmitting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Send size={18} color="#fff" />
                  <Text style={styles.submitText}>Gửi yêu cầu</Text>
                </>
              )}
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
  loadingContainer: {
    padding: 48,
    alignItems: "center",
  },
  loadingText: {
    color: Colors.textMuted,
    marginTop: 12,
    fontSize: 14,
  },
  emptyContainer: {
    padding: 32,
    alignItems: "center",
  },
  emptyText: {
    color: Colors.textMuted,
    marginTop: 12,
    textAlign: "center",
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
  shiftSelector: {
    maxHeight: 150,
    marginBottom: 10,
  },
  shiftOption: {
    backgroundColor: Colors.surfaceLight,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  shiftOptionSelected: {
    borderColor: Colors.secondary,
    backgroundColor: "rgba(42,157,143,0.1)",
  },
  shiftOptionText: {
    color: Colors.text,
    fontSize: 14,
  },
});