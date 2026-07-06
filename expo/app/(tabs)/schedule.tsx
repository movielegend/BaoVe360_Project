import { Colors } from "@/constants/theme";
import { useAuth } from "@/providers/AuthProvider";
import { useRealtimeData } from "@/hooks/useRealtimeData";
import { useFocusEffect } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { CalendarDays, Clock, FileText, Send, X, ChevronDown } from "lucide-react-native";
import { API } from "@/constants/api";
import MLWatermark from "@/components/MLWatermark";

interface Request {
  id: number;
  requestType: "leave" | "swap" | "ot";
  title: string | null;
  description: string | null;
  requestDate: string | null;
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

interface MonthlyAssignment {
  id: number;
  userId: number;
  shiftTemplateId: number;
  monthYear: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  isNightShift: boolean;
  overtimeHours?: number;
  targetName?: string;
}

export default function ScheduleScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [requests, setRequests] = useState<Request[]>([]);
  const [monthlyAssignment, setMonthlyAssignment] = useState<MonthlyAssignment | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [requestType, setRequestType] = useState<RequestType>("leave");
  const [reason, setReason] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [selectedYear, setSelectedYear] = useState("");

  useRealtimeData({
    onShiftAssignmentUpdated: (data) => {
      if (user && String(data.userId) === user.id && data.monthYear === `${selectedMonth}/${selectedYear}`) {
        fetchData();
      }
    }
  });

  const months = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => (currentYear - 2 + i).toString());

  useFocusEffect(
    useCallback(() => {
      const now = new Date();
      setSelectedMonth(String(now.getMonth() + 1).padStart(2, "0"));
      setSelectedYear(String(now.getFullYear()));
    }, [])
  );

  const formatTime = (timeStr: string) => {
    if (!timeStr) return '--:--';
    return timeStr.slice(0, 5);
  };

  const fetchData = useCallback(async () => {
    if (!selectedMonth || !selectedYear) return;
    try {
      setIsLoading(true);
      const monthYear = `${selectedMonth}/${selectedYear}`;
      console.log('📋 [SCHEDULE] Fetching data for monthYear:', monthYear);

      const shiftRes = await fetch(API.SHIFT_ASSIGNMENTS.ME(monthYear), {
        headers: { "Authorization": `Bearer ${user?.token}` },
      });

      console.log('📋 [SCHEDULE] Shift assignment response status:', shiftRes.status);
      
      if (shiftRes.ok) {
        const data = await shiftRes.json();
        console.log('📋 [SCHEDULE] Shift assignment data:', data);
        setMonthlyAssignment(data);
      } else {
        setMonthlyAssignment(null);
      }

      const requestsRes = await fetch(`${API.BASE_URL}/requests/my`, {
        headers: { "Authorization": `Bearer ${user?.token}` },
      });

      if (requestsRes.ok) {
        const data = await requestsRes.json();
        setRequests(data);
      }
    } catch (e) {
      console.error('📋 [SCHEDULE] Error fetching data:', e);
    } finally {
      setIsLoading(false);
    }
  }, [selectedMonth, selectedYear, user]);

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  const handleSubmitRequest = async () => {
    if (!reason.trim()) {
      Alert.alert("Lỗi", "Vui lòng nhập lý do.");
      return;
    }
    if (!user?.token) return;

    setIsSubmitting(true);
    try {
      const res = await fetch(`${API.BASE_URL}/requests`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${user?.token}`
        },
        body: JSON.stringify({
          requestType,
          title: REQUEST_LABEL[requestType],
          description: reason,
          requestDate: new Date().toISOString().split('T')[0]
        })
      });
      
      if (res.ok) {
        Alert.alert("Thành công", "Yêu cầu đã được gửi");
        setModalVisible(false);
        setReason("");
        fetchData();
      } else {
        Alert.alert("Lỗi", "Không thể gửi yêu cầu");
      }
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Đã xảy ra lỗi");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getShiftColor = (isNight: boolean) => {
    return isNight ? Colors.warning : Colors.secondary;
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.secondary} />
        <Text style={styles.loadingText}>Đang tải dữ liệu...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient
        colors={['#4F46E5', '#7C3AED']}
        style={[styles.header, { paddingTop: insets.top + 12 }]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      >
        <View style={styles.headerCircle} />
        <CalendarDays size={28} color="rgba(255,255,255,0.85)" />
        <Text style={styles.headerTitle}>Lịch làm việc</Text>
        <Text style={styles.headerTime}>Tháng {selectedMonth}/{selectedYear}</Text>
      </LinearGradient>
      <ScrollView contentContainerStyle={styles.scroll}>

        <View style={styles.monthSelector}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pickerScroll} contentContainerStyle={styles.pickerContent}>
            {years.map((year) => (
              <TouchableOpacity
                key={year}
                style={[styles.pickerItem, selectedYear === year && styles.pickerItemActive]}
                onPress={() => setSelectedYear(year)}
              >
                <Text style={[styles.pickerItemText, selectedYear === year && styles.pickerItemTextActive]}>{year}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pickerScroll} contentContainerStyle={styles.pickerContent}>
            {months.map((month) => (
              <TouchableOpacity
                key={month}
                style={[styles.pickerItem, selectedMonth === month && styles.pickerItemActive]}
                onPress={() => setSelectedMonth(month)}
              >
                <Text style={[styles.pickerItemText, selectedMonth === month && styles.pickerItemTextActive]}>T{month}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Ca làm của tôi tháng này</Text>
          {monthlyAssignment ? (
            <View 
              style={[
                styles.shiftCard, 
                { 
                  borderLeftWidth: 4, 
                  borderLeftColor: getShiftColor(!!monthlyAssignment.isNightShift),
                  backgroundColor: Colors.card
                }
              ]}
            >
              <View style={[styles.shiftIcon, { backgroundColor: getShiftColor(!!monthlyAssignment.isNightShift) + "20" }]}>
                <Clock size={28} color={getShiftColor(!!monthlyAssignment.isNightShift)} />
              </View>
              <View style={styles.shiftInfo}>
                <Text style={styles.shiftName}>{monthlyAssignment.shiftName || 'Chưa đặt tên ca'}</Text>
                <View style={styles.shiftDetail}>
                  <Clock size={14} color={Colors.textMuted} />
                  <Text style={styles.shiftTime}>
                    {formatTime(monthlyAssignment.startTime)} – {formatTime(monthlyAssignment.endTime)}
                  </Text>
                </View>
                {monthlyAssignment.targetName && (
                  <View style={styles.targetDetail}>
                    <FileText size={14} color={Colors.secondary} />
                    <Text style={styles.targetText}>{monthlyAssignment.targetName}</Text>
                  </View>
                )}
                <View style={styles.overtimeDetail}>
                  <Clock size={14} color={Colors.warning} />
                  <Text style={styles.overtimeText}>
                    Tăng ca: {monthlyAssignment.overtimeHours || 0} giờ/tháng
                  </Text>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>Chưa có phân ca cho tháng này</Text>
            </View>
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Yêu cầu của tôi</Text>
            <TouchableOpacity style={styles.addButton} onPress={() => setModalVisible(true)}>
              <Send size={16} color="#fff" />
              <Text style={styles.addButtonText}>Gửi yêu cầu</Text>
            </TouchableOpacity>
          </View>
          {requests.length > 0 ? (
            requests.map((request) => (
              <View key={request.id} style={styles.requestCard}>
                <View style={styles.requestHeader}>
                  <Text style={styles.requestType}>{REQUEST_LABEL[request.requestType as RequestType]}</Text>
                  <View style={[styles.statusBadge, styles[STATUS_LABEL[request.status].style]]}>
                    <Text style={styles.statusText}>{STATUS_LABEL[request.status].text}</Text>
                  </View>
                </View>
                {request.description && (
                  <Text style={styles.requestDesc}>{request.description}</Text>
                )}
                {request.requestDate && (
                  <Text style={styles.requestDate}>{request.requestDate}</Text>
                )}
              </View>
            ))
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>Chưa có yêu cầu nào</Text>
            </View>
          )}
        </View>
      </ScrollView>

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setModalVisible(false)}
      >
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setModalVisible(false)}>
          <KeyboardAvoidingView 
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={styles.modalContainer}
          >
            <TouchableOpacity activeOpacity={1} style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Gửi yêu cầu</Text>
                <TouchableOpacity onPress={() => setModalVisible(false)}>
                  <X size={24} color={Colors.text} />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalLabel}>Loại yêu cầu</Text>
              <View style={styles.requestTypeSelector}>
                {(Object.keys(REQUEST_LABEL) as RequestType[]).map((type) => (
                  <TouchableOpacity
                    key={type}
                    style={[
                      styles.requestTypeOption,
                      requestType === type && styles.requestTypeOptionActive
                    ]}
                    onPress={() => setRequestType(type)}
                  >
                    <Text style={[
                      styles.requestTypeOptionText,
                      requestType === type && styles.requestTypeOptionTextActive
                    ]}>
                      {REQUEST_LABEL[type]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.modalLabel}>Lý do</Text>
              <TextInput
                style={[styles.modalInput, styles.textArea]}
                placeholder="Nhập lý do..."
                placeholderTextColor={Colors.textMuted}
                value={reason}
                onChangeText={setReason}
                multiline
                numberOfLines={4}
              />

              <TouchableOpacity
                style={[styles.submitButton, isSubmitting && styles.submitButtonDisabled]}
                onPress={handleSubmitRequest}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <Send size={20} color="#fff" />
                    <Text style={styles.submitText}>Gửi yêu cầu</Text>
                  </>
                )}
              </TouchableOpacity>
            </TouchableOpacity>
          </KeyboardAvoidingView>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background},
  scroll: { paddingBottom: 32 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background},
  loadingText: { marginTop: 12, color: Colors.textMuted, fontSize: 15 },
  
  header: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    alignItems: 'center',
    gap: 4,
    overflow: 'hidden',
  },
  headerCircle: {
    position: 'absolute', top: -40, right: -40,
    width: 160, height: 160, borderRadius: 80,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800' as const,
    color: '#fff',
    marginTop: 6,
  },
  headerTime: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.75)',
    fontWeight: '600' as const,
  },

  monthSelector: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, marginBottom: 16 },
  pickerScroll: { flexGrow: 0 },
  pickerContent: { gap: 8 },
  pickerItem: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: Colors.surface,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: Colors.border
  },
  pickerItemActive: { backgroundColor: 'rgba(37,99,235,0.1)', borderColor: Colors.secondary },
  pickerItemText: { fontSize: 15, color: Colors.textMuted, fontWeight: '500' },
  pickerItemTextActive: { color: Colors.secondary, fontWeight: '700' },

  section: { marginHorizontal: 16, marginBottom: 20, backgroundColor: Colors.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: Colors.border },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '700' as const, color: Colors.text, marginBottom: 12 },

  shiftCard: {
    flexDirection: 'row',
    gap: 16,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center'
  },
  shiftIcon: { width: 64, height: 64, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  shiftInfo: { flex: 1, gap: 4 },
  shiftName: { fontSize: 18, fontWeight: '800' as const, color: Colors.text },
  shiftDetail: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shiftTime: { fontSize: 15, color: Colors.textMuted, fontWeight: '500' as const },
  targetDetail: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  targetText: { fontSize: 14, color: Colors.secondary, fontWeight: '600' as const },
  overtimeDetail: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: 'rgba(255, 152, 0, 0.1)', borderRadius: 8 },
  overtimeText: { fontSize: 14, color: Colors.warning, fontWeight: '700' as const },

  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center'
  },
  emptyText: { color: Colors.textMuted, fontSize: 15, textAlign: 'center' },

  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.secondary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12
  },
  addButtonText: { color: '#fff', fontSize: 14, fontWeight: '700' as const },

  requestCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 12
  },
  requestHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  requestType: { fontSize: 15, fontWeight: '700' as const, color: Colors.text },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  pending: { backgroundColor: 'rgba(255, 193, 7, 0.1)' },
  ok: { backgroundColor: 'rgba(76, 175, 80, 0.1)' },
  reject: { backgroundColor: 'rgba(244, 67, 54, 0.1)' },
  statusText: { fontSize: 12, fontWeight: '700' as const },
  requestDesc: { fontSize: 14, color: Colors.textMuted, marginBottom: 4 },
  requestDate: { fontSize: 12, color: Colors.textMuted },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContainer: { flex: 1, justifyContent: 'flex-end' },
  modalContent: {
    backgroundColor: Colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 36,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 18, fontWeight: '800' as const, color: Colors.text },
  modalLabel: { fontSize: 14, fontWeight: '600' as const, color: Colors.text, marginTop: 12, marginBottom: 6 },
  modalInput: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: Colors.text,
    fontSize: 15,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  textArea: { height: 100, textAlignVertical: 'top' },
  
  requestTypeSelector: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  requestTypeOption: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: Colors.surface,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: Colors.border
  },
  requestTypeOptionActive: {
    borderColor: Colors.secondary,
    backgroundColor: 'rgba(37,99,235,0.1)'
  },
  requestTypeOptionText: { fontSize: 13, color: Colors.textMuted, fontWeight: '700' },
  requestTypeOptionTextActive: { color: Colors.secondary, fontWeight: '800' },
  
  submitButton: {
    backgroundColor: Colors.secondary,
    borderRadius: 12,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
  },
  submitButtonDisabled: { backgroundColor: '#555' },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' as const },
});
