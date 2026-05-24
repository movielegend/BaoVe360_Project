import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useFocusEffect } from "expo-router";
import React, { useState, useCallback, useRef, useMemo } from "react";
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
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { CalendarDays, Clock, MapPin, FileText, Send, X, ChevronDown } from "lucide-react-native";
import { API } from "@/constants/api";
import { notify } from "@/utils/notify";
import VnCalendarPicker from "@/components/VnCalendarPicker";
import { useRealtimeData } from "@/hooks/useRealtimeData";
import {
  formatSqlTime,
  formatRequestApplyDate,
  formatVietnamDateTime,
  formatShiftDateLong,
  formatVietnamTimeNow,
  formatDateKeyDisplay,
  parseShiftDateKey,
  compareDateKeysDesc,
  compareDateTimeDesc,
} from "@/utils/dateTime";

interface Shift {
  id: number;
  shiftCode: string;
  name: string;
  startTime: string;
  endTime: string;
  shiftDate: string;
  targetName: string | null;
  status: "scheduled" | "confirmed" | "cancelled";
}

interface Request {
  id: number;
  userId?: number;
  requestType: "leave" | "swap" | "ot";
  title: string | null;
  description: string | null;
  requestDate: string | null;
  createdAt?: string | null;
  status: "pending" | "approved" | "rejected";
}

type RequestType = "leave" | "swap" | "ot";

const REQUEST_LABEL: Record<RequestType, string> = {
  leave: "Xin nghỉ phép",
  swap: "Đổi ca trực",
  ot: "Đăng ký OT",
};

const STATUS_LABEL: Record<string, { text: string; style: "pending" | "ok" | "reject" }> = {
  pending: { text: "Chờ duyệt", style: "pending" },
  approved: { text: "Đã duyệt", style: "ok" },
  rejected: { text: "Từ chối", style: "reject" },
};

export default function ScheduleScreen() {
  const { user } = useAuth();
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [isLoadingShifts, setIsLoadingShifts] = useState(true);
  const [isLoadingRequests, setIsLoadingRequests] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [requestType, setRequestType] = useState<RequestType>("leave");
  const [reason, setReason] = useState("");
  const [selectedDateKey, setSelectedDateKey] = useState("");
  const [selectedDateDisplay, setSelectedDateDisplay] = useState("");
  const [selectedShift, setSelectedShift] = useState<Shift | null>(null);
  const [otHours, setOtHours] = useState("");

  useRealtimeData({
    onShiftCreated: (newShift) => {
      setShifts(prev => {
        const exists = prev.some(s => s.id === newShift.id);
        if (exists) return prev;
        return [newShift as Shift, ...prev];
      });
    },
    onShiftUpdated: (updatedShift) => {
      setShifts(prev => prev.map(s => s.id === updatedShift.id ? updatedShift as Shift : s));
    },
    onShiftDeleted: (data) => {
      setShifts(prev => prev.filter(s => s.id !== data.id));
    },
    onRequestCreated: (newRequest) => {
      console.log('📡 Realtime: request:created received:', newRequest);
      if (String(newRequest.userId) === String(user?.id)) {
        setRequests(prev => {
          const exists = prev.some(r => r.id === newRequest.id);
          if (exists) return prev;
          const reqToAdd: Request = {
            id: newRequest.id,
            userId: newRequest.userId,
            requestType: newRequest.requestType as any,
            title: newRequest.title,
            description: newRequest.description,
            requestDate: newRequest.requestDate,
            status: newRequest.status as any,
            createdAt: newRequest.createdAt,
          };
          return [reqToAdd, ...prev];
        });
      }
    },
    onRequestUpdated: (updatedRequest) => {
      console.log('📡 Realtime: request:updated received:', updatedRequest);
      if (String(updatedRequest.userId) === String(user?.id)) {
        setRequests(prev => prev.map(r => {
          if (r.id === updatedRequest.id) {
            return {
              id: updatedRequest.id,
              userId: updatedRequest.userId,
              requestType: updatedRequest.requestType as any,
              title: updatedRequest.title,
              description: updatedRequest.description,
              requestDate: updatedRequest.requestDate,
              status: updatedRequest.status as any,
              createdAt: updatedRequest.createdAt,
            };
          }
          return r;
        }));
      }
    },
  });

  const fetchData = useCallback(async () => {
    if (!user?.token) return;
    try {
      setIsLoadingShifts(true);
      setIsLoadingRequests(true);

      const [shiftsRes, requestsRes] = await Promise.all([
        fetch(API.SCHEDULE.LIST, { headers: { Authorization: `Bearer ${user.token}` } }),
        fetch(API.SCHEDULE.REQUESTS, { headers: { Authorization: `Bearer ${user.token}` } }),
      ]);

      if (shiftsRes.ok) {
        const data: Shift[] = await shiftsRes.json();
        const seenShift = new Set<number>();
        const unique = data.filter((s) => {
          if (seenShift.has(s.id)) return false;
          seenShift.add(s.id);
          return true;
        });
        unique.sort((a, b) =>
          compareDateKeysDesc(parseShiftDateKey(a.shiftDate), parseShiftDateKey(b.shiftDate))
        );
        setShifts(unique);
      }

      if (requestsRes.ok) {
        const data: Request[] = await requestsRes.json();
        const seenReq = new Set<number>();
        const filtered = data
          .filter((r) => ["leave", "swap", "ot"].includes(r.requestType))
          .filter((r) => {
            if (seenReq.has(r.id)) return false;
            seenReq.add(r.id);
            return true;
          })
          .sort((a, b) =>
            compareDateTimeDesc(String(b.createdAt || b.requestDate), String(a.createdAt || a.requestDate))
          );
        setRequests(filtered);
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

  const handleSubmitRequest = async () => {
    if (!selectedDateKey) {
      Alert.alert("Lỗi", "Vui lòng chọn ngày áp dụng trên lịch.");
      return;
    }
    if (!reason.trim()) {
      Alert.alert("Lỗi", "Vui lòng nhập lý do.");
      return;
    }
    if (requestType === "swap" && !selectedShift) {
      Alert.alert("Lỗi", "Vui lòng chọn ca cần đổi.");
      return;
    }
    if (requestType === "ot" && !otHours.trim()) {
      Alert.alert("Lỗi", "Vui lòng nhập số giờ OT.");
      return;
    }
    if (!user?.token) return;

    setIsSubmitting(true);
    let description = reason.trim();
    if (requestType === "swap" && selectedShift) {
      description = `Đổi ca "${selectedShift.name}" ngày ${formatRequestApplyDate(selectedShift.shiftDate)} (${formatSqlTime(selectedShift.startTime)}–${formatSqlTime(selectedShift.endTime)}). Lý do: ${reason}`;
    } else if (requestType === "ot") {
      description = `OT ${otHours} giờ ngày ${selectedDateDisplay}. Lý do: ${reason}`;
    }

    try {
      const response = await fetch(API.SCHEDULE.REQUESTS, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({
          requestType,
          title: REQUEST_LABEL[requestType],
          description,
          requestDate: selectedDateKey,
        }),
      });

      if (response.ok) {
        await notify({ title: "Đã gửi yêu cầu", message: "Yêu cầu đã gửi tới quản lý" });
        Alert.alert("Đã gửi", `Yêu cầu ngày ${selectedDateDisplay} đã gửi lúc ${formatVietnamTimeNow()} (giờ VN).`);
        setModalVisible(false);
        setReason("");
        setSelectedDateKey("");
        setSelectedDateDisplay("");
        setSelectedShift(null);
        setOtHours("");
        fetchData();
      } else {
        const data = await response.text();
        Alert.alert("Lỗi", data || "Không thể gửi yêu cầu");
      }
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Không thể gửi yêu cầu");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openRequest = (type: RequestType) => {
    setRequestType(type);
    setReason("");
    setSelectedDateKey("");
    setSelectedDateDisplay("");
    setSelectedShift(null);
    setOtHours("");
    setModalVisible(true);
  };

  const sortedRequests = useMemo(() => requests, [requests]);

  return (
    <>
      <ScrollView style={styles.container} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Lịch làm việc</Text>
          <Text style={styles.headerSubtitle}>{user?.team}</Text>
          <Text style={styles.headerTime}>Giờ VN: {formatVietnamTimeNow()}</Text>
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

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Yêu cầu của tôi</Text>
          {isLoadingRequests ? (
            <ActivityIndicator color={Colors.secondary} style={{ marginVertical: 16 }} />
          ) : sortedRequests.length === 0 ? (
            <Text style={styles.emptyHint}>Chưa có yêu cầu nào</Text>
          ) : (
            sortedRequests.map((r) => {
              const st = STATUS_LABEL[r.status] || STATUS_LABEL.pending;
              return (
                <View key={`request-${r.id}`} style={styles.requestCard}>
                  <View style={styles.requestCardHeader}>
                    <Text style={styles.requestType}>{REQUEST_LABEL[r.requestType]}</Text>
                    <View style={[styles.statusBadge, st.style === "ok" ? styles.statusOk : st.style === "reject" ? styles.statusReject : styles.statusPending]}>
                      <Text style={styles.statusText}>{st.text}</Text>
                    </View>
                  </View>
                  <Text style={styles.requestMeta}>
                    Ngày áp dụng: <Text style={styles.requestMetaBold}>{formatRequestApplyDate(r.requestDate)}</Text>
                  </Text>
                  
                  {r.description ? <Text style={styles.requestDesc}>{r.description}</Text> : null}
                </View>
              );
            })
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Ca trực sắp tới</Text>
          {isLoadingShifts ? (
            <ActivityIndicator size="large" color={Colors.secondary} style={{ marginVertical: 24 }} />
          ) : shifts.length === 0 ? (
            <Text style={styles.emptyHint}>Chưa có ca trực được phân</Text>
          ) : (
            shifts.map((shift) => (
              <View key={`shift-${shift.id}`} style={styles.shiftCard}>
                <View style={styles.shiftRow}>
                  <View style={[styles.dateBadge, shift.status === "confirmed" ? styles.confirmedBadge : styles.pendingBadge]}>
                    <Text style={styles.dateDay}>{formatRequestApplyDate(shift.shiftDate).slice(0, 2)}</Text>
                    <Text style={styles.dateMonth}>{formatRequestApplyDate(shift.shiftDate).slice(3, 10)}</Text>
                  </View>
                  <View style={styles.shiftInfo}>
                    <Text style={styles.shiftName}>{shift.name}</Text>
                    <Text style={styles.shiftDateLine}>{formatShiftDateLong(shift.shiftDate)}</Text>
                    <View style={styles.shiftDetail}>
                      <Clock size={12} color={Colors.textMuted} />
                      <Text style={styles.shiftTime}>{formatSqlTime(shift.startTime)} – {formatSqlTime(shift.endTime)}</Text>
                    </View>
                    <View style={styles.shiftDetail}>
                      <MapPin size={12} color={Colors.textMuted} />
                      <Text style={styles.shiftTarget}>{shift.targetName || "Chưa có địa điểm"}</Text>
                    </View>
                  </View>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      <Modal visible={modalVisible} animationType="slide" transparent>
        <KeyboardAvoidingView 
          style={styles.modalOverlay} 
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 60 : 20}
        >
          <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{REQUEST_LABEL[requestType]}</Text>
                <TouchableOpacity onPress={() => setModalVisible(false)}>
                  <X size={24} color={Colors.textMuted} />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalLabel}>Ngày áp dụng</Text>
              <TouchableOpacity style={styles.datePickerBtn} onPress={() => {
                setModalVisible(false);
                setTimeout(() => setCalendarVisible(true), 300);
              }}>
                <CalendarDays size={20} color={Colors.secondary} />
                <Text style={[styles.datePickerText, !selectedDateDisplay && { color: Colors.textMuted }]}>
                  {selectedDateDisplay || "Chạm để mở lịch chọn ngày"}
                </Text>
                <ChevronDown size={18} color={Colors.textMuted} />
              </TouchableOpacity>

              {requestType === "swap" && (
                <>
                  <Text style={styles.modalLabel}>Ca cần đổi</Text>
                  <ScrollView style={styles.shiftSelector} nestedScrollEnabled>
                    {shifts.map((shift) => (
                      <TouchableOpacity
                        key={`pick-shift-${shift.id}`}
                        style={[styles.shiftOption, selectedShift?.id === shift.id && styles.shiftOptionSelected]}
                        onPress={() => setSelectedShift(shift)}
                      >
                        <Text style={styles.shiftOptionText}>
                          {shift.name} · {formatRequestApplyDate(shift.shiftDate)} · {formatSqlTime(shift.startTime)}–{formatSqlTime(shift.endTime)}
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
                {isSubmitting ? <ActivityIndicator color="#fff" /> : (
                  <>
                    <Send size={18} color="#fff" />
                    <Text style={styles.submitText}>Gửi yêu cầu</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <VnCalendarPicker
        visible={calendarVisible}
        value={selectedDateKey}
        title="Chọn ngày áp dụng"
        onClose={() => {
          setCalendarVisible(false);
          setTimeout(() => setModalVisible(true), 300);
        }}
        onSelect={(key, display) => {
          setSelectedDateKey(key);
          setSelectedDateDisplay(display);
          setCalendarVisible(false);
          setTimeout(() => setModalVisible(true), 300);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scroll: { paddingBottom: 32 },
  header: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 },
  headerTitle: { fontSize: 22, fontWeight: "800" as const, color: Colors.text },
  headerSubtitle: { fontSize: 14, color: Colors.textMuted, marginTop: 2 },
  headerTime: { fontSize: 12, color: Colors.secondary, marginTop: 4, fontWeight: "600" as const },
  requestButtons: { flexDirection: "row", gap: 10, marginHorizontal: 16, marginBottom: 16 },
  requestBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 12 },
  leaveBtn: { backgroundColor: Colors.danger },
  swapBtn: { backgroundColor: Colors.warning },
  otBtn: { backgroundColor: Colors.secondary },
  requestBtnText: { color: "#fff", fontSize: 12, fontWeight: "700" as const },
  section: { marginHorizontal: 16, marginBottom: 20 },
  sectionTitle: { fontSize: 16, fontWeight: "700" as const, color: Colors.text, marginBottom: 12 },
  emptyHint: { color: Colors.textMuted, fontSize: 14, textAlign: "center", paddingVertical: 16 },
  requestCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  requestCardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  requestType: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  requestMeta: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  requestMetaBold: { color: Colors.text, fontWeight: "600" as const },
  requestDesc: { fontSize: 12, color: Colors.textMuted, marginTop: 8, lineHeight: 18 },
  shiftCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  shiftRow: { flexDirection: "row", gap: 12 },
  dateBadge: { width: 56, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingVertical: 8 },
  pendingBadge: { backgroundColor: "rgba(244,162,97,0.15)" },
  confirmedBadge: { backgroundColor: "rgba(42,157,143,0.15)" },
  dateDay: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  dateMonth: { fontSize: 10, fontWeight: "600" as const, color: Colors.textMuted },
  shiftInfo: { flex: 1, gap: 4 },
  shiftName: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  shiftDateLine: { fontSize: 12, color: Colors.secondary, fontWeight: "600" as const },
  shiftDetail: { flexDirection: "row", alignItems: "center", gap: 4 },
  shiftTime: { fontSize: 13, color: Colors.textMuted },
  shiftTarget: { fontSize: 12, color: Colors.textMuted, flex: 1 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  statusPending: { backgroundColor: "rgba(244,162,97,0.2)" },
  statusOk: { backgroundColor: "rgba(42,157,143,0.2)" },
  statusReject: { backgroundColor: "rgba(230,57,70,0.15)" },
  statusText: { fontSize: 11, fontWeight: "700" as const, color: Colors.text },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalScroll: { flexGrow: 1, justifyContent: "flex-end" },
  modalContent: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 36,
  },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  modalTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  modalLabel: { fontSize: 14, fontWeight: "600" as const, color: Colors.text, marginTop: 12, marginBottom: 6 },
  datePickerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: Colors.surfaceLight,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  datePickerText: { flex: 1, fontSize: 15, color: Colors.text, fontWeight: "600" as const },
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
  textArea: { height: 100, textAlignVertical: "top" },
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
  submitText: { color: "#fff", fontSize: 16, fontWeight: "700" as const },
  shiftSelector: { maxHeight: 160, marginBottom: 8 },
  shiftOption: {
    backgroundColor: Colors.surfaceLight,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  shiftOptionSelected: { borderColor: Colors.secondary, backgroundColor: "rgba(42,157,143,0.12)" },
  shiftOptionText: { color: Colors.text, fontSize: 13 },
});
