import MLWatermark from "@/components/MLWatermark";
import { Colors } from "@/constants/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  Alert,
  ActivityIndicator,
  Linking,
  Platform,
} from "react-native";
import {
  ChevronLeft,
  Home,
  Wallet,
  Calendar,
  DollarSign,
  Download,
  FileText,
  CheckCircle,
  XCircle,
} from "lucide-react-native";
import { API } from "@/constants/api";
import { useAuth } from "@/providers/AuthProvider";
import * as WebBrowser from "expo-web-browser";

interface EmployeePayroll {
  id: number;
  name: string;
  userCode: string;
  basicSalaryFixed: number;
  standardWorkDays: number;
  actualWorkDays: number;
  allowedLeaveDays: number;
  unapprovedLeaveDays: number;
  allowance: number;
  nightShiftAllowance: number;
  attendanceBonus: number;
  overtimePay: number;
  lateDeduction: number;
  unapprovedLeaveDeduction: number;
  totalSalary: number;
  status: "pending" | "calculated" | "paid" | "unpaid";
  lateMinutes: number;
  otHours: number;
}

export default function AdminPayrollScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [monthYear, setMonthYear] = useState(`${String(new Date().getMonth() + 1).padStart(2, "0")}/${new Date().getFullYear()}`);
  const [selected, setSelected] = useState<EmployeePayroll | null>(null);
  const [payrolls, setPayrolls] = useState<EmployeePayroll[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [detailVisible, setDetailVisible] = useState(false);

  const fetchPayrolls = useCallback(async () => {
    if (!user?.token) return;
    setIsLoading(true);
    try {
      console.log("📡 [ADMIN PAYROLL FRONTEND] Fetching payrolls for month:", monthYear);
      const res = await fetch(`${API.ADMIN.PAYROLL}?month=${encodeURIComponent(monthYear)}`, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      const data = await res.json();

      console.log("========== PAYROLL DEBUG ==========");
      console.log("DATA:", data);
      console.log("TYPE:", typeof data);
      console.log("IS ARRAY:", Array.isArray(data));

      if (Array.isArray(data)) {
        setPayrolls(data);
      } else {
        console.log("❌ API KHÔNG TRẢ VỀ MẢNG");
        setPayrolls([]);
      }
    } catch (err) {
      console.error("❌ [ADMIN PAYROLL FRONTEND] Error fetching payrolls:", err);
    } finally {
      setIsLoading(false);
    }
  }, [monthYear, user?.token]);

  useFocusEffect(
    useCallback(() => {
      fetchPayrolls();
    }, [fetchPayrolls])
  );

  const handleGenerate = async () => {
    try {
      setIsGenerating(true);
      const response = await fetch(API.ADMIN.GENERATE_PAYROLL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${user?.token}`,
        },
        body: JSON.stringify({ monthYear }),
      });
      if (response.ok) {
        Alert.alert("Thành công", "Đã tính lương cho tất cả nhân viên");
        fetchPayrolls();
      }
    } catch (e) {
      console.error(e);
      Alert.alert("Lỗi", "Không thể tính lương");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleUpdateStatus = async (id: number, status: "paid" | "unpaid") => {
    try {
      const response = await fetch(API.ADMIN.UPDATE_PAYROLL_STATUS(id), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${user?.token}`,
        },
        body: JSON.stringify({ status }),
      });
      if (response.ok) {
        setPayrolls(payrolls.map(p => p.id === id ? { ...p, status } : p));
        if (selected?.id === id) setSelected({ ...selected, status });
        Alert.alert("Thành công", `Đã cập nhật trạng thái: ${status === "paid" ? "Đã trả lương" : "Chưa trả lương"}`);
      }
    } catch (e) {
      console.error(e);
      Alert.alert("Lỗi", "Không thể cập nhật trạng thái");
    }
  };

  const handleExportIndividual = async (payrollId: number) => {
    try {
      const url = API.ADMIN.EXPORT_PAYROLL_INDIVIDUAL(payrollId);
      const urlWithToken = `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(user?.token || '')}`;
      
      if (Platform.OS === "web") {
        const link = document.createElement('a');
        link.href = urlWithToken;
        link.target = '_blank';
        link.download = `bang_luong_${payrollId}.xlsx`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return;
      }
      
      await WebBrowser.openBrowserAsync(urlWithToken);
    } catch (e) {
      console.error(e);
      Alert.alert("Lỗi", "Không thể xuất file Excel");
    }
  };

  const handleExportAll = async () => {
    try {
      const url = `${API.ADMIN.EXPORT_PAYROLL}?monthYear=${encodeURIComponent(monthYear)}`;
      const urlWithToken = `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(user?.token || '')}`;
      
      if (Platform.OS === "web") {
        const link = document.createElement('a');
        link.href = urlWithToken;
        link.target = '_blank';
        link.download = `bang_luong_${monthYear.replace('/', '_')}.xlsx`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return;
      }
      
      await WebBrowser.openBrowserAsync(urlWithToken);
    } catch (e) {
      console.error(e);
      Alert.alert("Lỗi", "Không thể xuất file Excel");
    }
  };

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient colors={[Colors.secondary, Colors.secondaryDark]} style={[styles.header, { paddingTop: insets.top + 12 }]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}><ChevronLeft size={24} color="#fff" /></TouchableOpacity>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={styles.headerTitle}>Bảng lương</Text>
          <Text style={styles.headerSubtitle}>Tháng {monthYear}</Text>
        </View>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}><Home size={22} color="#fff" /></TouchableOpacity>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.generateBtn} onPress={handleGenerate} disabled={isGenerating}>
            {isGenerating ? <ActivityIndicator color="#fff" /> : <><Wallet size={20} color="#fff" /><Text style={styles.generateText}>Tính lương</Text></>}
          </TouchableOpacity>
          <TouchableOpacity style={styles.exportAllBtn} onPress={handleExportAll}>
            <Download size={20} color={Colors.secondary} />
            <Text style={styles.exportAllText}>Xuất tất cả</Text>
          </TouchableOpacity>
        </View>
        
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={Colors.secondary} />
            <Text style={styles.loadingText}>Đang tải dữ liệu...</Text>
          </View>
        ) : (
          <>
            <Text style={styles.sectionTitle}>Danh sách bảng lương</Text>
            {payrolls.map((p) => (
              <View key={p.id} style={styles.card}>
                <TouchableOpacity style={styles.cardContent} onPress={() => { setSelected(p); setDetailVisible(true); }}>
                  <View style={styles.cardHeader}>
                    <View>
                      <Text style={styles.name}>{p.name}</Text>
                      <Text style={styles.code}>{p.userCode}</Text>
                    </View>
                    <View style={[styles.statusBadge,
                      p.status === "paid" ? styles.badgePaid :
                      p.status === "calculated" ? styles.badgeCalculated : styles.badgePending
                    ]}>
                      <Text style={styles.statusText}>
                        {p.status === "paid" ? "Đã trả lương" : p.status === "unpaid" ? "Chưa trả lương" : p.status === "calculated" ? "Đã tính" : "Chờ tính"}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.salaryRow}>
                    
                    <View style={styles.salaryItem}>
                      <Text style={styles.totalLabel}>Tổng lương</Text>
                      <Text style={styles.totalValue}>{(p.totalSalary || 0).toLocaleString("vi-VN")}đ</Text>
                    </View>
                  </View>
                </TouchableOpacity>

                <View style={styles.cardActions}>
                  <TouchableOpacity style={styles.exportBtnSmall} onPress={() => handleExportIndividual(p.id)}>
                    <FileText size={16} color={Colors.secondary} />
                    <Text style={styles.exportBtnSmallText}>Xuất Excel</Text>
                  </TouchableOpacity>
                  <View style={styles.statusToggleRow}>
                    <TouchableOpacity
                      style={[styles.statusToggle, p.status === "unpaid" && styles.statusToggleActive]}
                      onPress={() => handleUpdateStatus(p.id, "unpaid")}
                    >
                      <XCircle size={16} color={p.status === "unpaid" ? "#fff" : Colors.textMuted} />
                      <Text style={[styles.statusToggleText, p.status === "unpaid" && styles.statusToggleTextActive]}>Chưa trả</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.statusToggle, p.status === "paid" && styles.statusToggleActivePaid]}
                      onPress={() => handleUpdateStatus(p.id, "paid")}
                    >
                      <CheckCircle size={16} color={p.status === "paid" ? "#fff" : Colors.success} />
                      <Text style={[styles.statusToggleText, p.status === "paid" && styles.statusToggleTextActive]}>Đã trả</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      <Modal visible={detailVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chi tiết lương</Text>
              <TouchableOpacity onPress={() => setDetailVisible(false)}><ChevronLeft size={24} color={Colors.text} style={{ transform: [{ rotate: "180deg" }] }} /></TouchableOpacity>
            </View>
            {selected && (
              <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
                <View style={styles.empInfo}>
                  <Text style={styles.empName}>{selected.name}</Text>
                  <Text style={styles.empCode}>{selected.userCode}</Text>
                </View>

                <View style={styles.detailSection}>
                  <Text style={styles.detailTitle}>Thông tin công</Text>
                  <DetailRow label="Công chuẩn" value={`${selected.standardWorkDays} công`} />
                  <DetailRow label="Ngày làm thực tế" value={`${selected.actualWorkDays} công`} />
                  <DetailRow label="Ngày nghỉ ngoài quy định" value={`${selected.unapprovedLeaveDays} ngày`} isRed />
                  <DetailRow label="Số phút đi trễ" value={`${selected.lateMinutes} phút`} isRed />
                  <DetailRow label="Số giờ tăng ca" value={`${selected.otHours} giờ`} isGreen />
                </View>

                <View style={styles.detailSection}>
                  <Text style={styles.detailTitle}>Thành tiền</Text>
                  <DetailRow label="Lương cứng" value={`${(selected.basicSalaryFixed || 0).toLocaleString("vi-VN")}đ`} />
                  <DetailRow label="Phụ cấp" value={`${(selected.allowance || 0).toLocaleString("vi-VN")}đ`} isGreen />
                  {selected.nightShiftAllowance > 0 && (
                    <DetailRow label="Phụ cấp ca đêm" value={`${selected.nightShiftAllowance.toLocaleString("vi-VN")}đ`} isGreen />
                  )}
                  {selected.attendanceBonus > 0 && (
                    <DetailRow label="Chuyên cần" value={`${selected.attendanceBonus.toLocaleString("vi-VN")}đ`} isGreen />
                  )}
                  {selected.overtimePay > 0 && (
                    <DetailRow label="Tăng ca" value={`${selected.overtimePay.toLocaleString("vi-VN")}đ`} isGreen />
                  )}
                  <View style={styles.divider} />
                  {selected.lateDeduction > 0 && (
                    <DetailRow label="Phạt đi trễ" value={`-${selected.lateDeduction.toLocaleString("vi-VN")}đ`} isRed />
                  )}
                  {selected.unapprovedLeaveDeduction > 0 && (
                    <DetailRow label="Phạt nghỉ ngoài quy định" value={`-${selected.unapprovedLeaveDeduction.toLocaleString("vi-VN")}đ`} isRed />
                  )}
                  <View style={styles.totalRow}>
                    <Text style={styles.totalRowLabel}>Tổng cộng</Text>
                    <Text style={styles.totalRowValue}>{(selected.totalSalary || 0).toLocaleString("vi-VN")}đ</Text>
                  </View>
                </View>

                <View style={styles.statusToggleRow}>
                  <TouchableOpacity
                    style={[styles.statusToggle, selected.status === "unpaid" && styles.statusToggleActive]}
                    onPress={() => handleUpdateStatus(selected.id, "unpaid")}
                  >
                    <XCircle size={16} color={selected.status === "unpaid" ? "#fff" : Colors.textMuted} />
                    <Text style={[styles.statusToggleText, selected.status === "unpaid" && styles.statusToggleTextActive]}>Chưa trả lương</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.statusToggle, selected.status === "paid" && styles.statusToggleActivePaid]}
                    onPress={() => handleUpdateStatus(selected.id, "paid")}
                  >
                    <CheckCircle size={16} color={selected.status === "paid" ? "#fff" : Colors.success} />
                    <Text style={[styles.statusToggleText, selected.status === "paid" && styles.statusToggleTextActive]}>Đã trả lương</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity style={styles.exportBtn} onPress={() => handleExportIndividual(selected.id)}>
                  <FileText size={18} color={Colors.secondary} />
                  <Text style={styles.exportText}>Xuất file Excel</Text>
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function DetailRow({ label, value, isGreen, isRed }: { label: string; value: string; isGreen?: boolean; isRed?: boolean }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailRowLabel}>{label}</Text>
      <Text style={[
        styles.detailRowValue,
        isGreen && { color: Colors.success },
        isRed && { color: Colors.danger }
      ]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingBottom: 14 },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: "#fff" },
  headerSubtitle: { fontSize: 13, color: "rgba(255,255,255,0.75)", marginTop: 2 },
  scroll: { padding: 16, paddingBottom: 32 },
  loadingContainer: { padding: 48, alignItems: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
  actionRow: { flexDirection: "row", gap: 12, marginBottom: 16 },
  generateBtn: { flex: 1, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: Colors.secondary, paddingVertical: 14, borderRadius: 12 },
  generateText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
  exportAllBtn: { flex: 1, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: Colors.secondaryLight, borderWidth: 1, borderColor: Colors.secondary, paddingVertical: 14, borderRadius: 12 },
  exportAllText: { color: Colors.secondary, fontSize: 14, fontWeight: "700" as const },
  sectionTitle: { fontSize: 14, fontWeight: "700" as const, color: Colors.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.5, marginBottom: 10 },
  card: { backgroundColor: Colors.card, borderRadius: 18, marginBottom: 10, borderWidth: 1, borderColor: Colors.border, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 2 },
  cardContent: { padding: 14 },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  name: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  code: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  badgePending: { backgroundColor: Colors.surface },
  badgeCalculated: { backgroundColor: Colors.secondaryLight },
  badgePaid: { backgroundColor: Colors.primaryLight },
  statusText: { fontSize: 11, fontWeight: "700" as const, color: Colors.text },
  salaryRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  salaryItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  salaryLabel: { fontSize: 12, color: Colors.textMuted },
  salaryValue: { fontSize: 12, fontWeight: "700" as const, color: Colors.text },
  totalLabel: { fontSize: 12, fontWeight: "700" as const, color: Colors.secondary },
  totalValue: { fontSize: 16, fontWeight: "800" as const, color: Colors.secondary },
  cardActions: { flexDirection: "row", justifyContent: "space-between", gap: 10, paddingHorizontal: 14, paddingBottom: 14, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 10 },
  exportBtnSmall: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: Colors.secondaryLight, borderWidth: 1, borderColor: Colors.secondary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  exportBtnSmallText: { color: Colors.secondary, fontSize: 12, fontWeight: "700" as const },
  statusToggleRow: { flexDirection: "row", gap: 8, flex: 1 },
  statusToggle: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, paddingVertical: 8, borderRadius: 10 },
  statusToggleActive: { borderColor: Colors.danger, backgroundColor: Colors.dangerLight },
  statusToggleActivePaid: { borderColor: Colors.success, backgroundColor: Colors.success },
  statusToggleText: { fontSize: 12, fontWeight: "700" as const, color: Colors.text },
  statusToggleTextActive: { color: "#fff" },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalCard: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "90%" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle: { fontSize: 16, fontWeight: "800" as const, color: Colors.text },
  empInfo: { alignItems: "center", paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  empName: { fontSize: 16, fontWeight: "700" as const, color: Colors.text },
  empCode: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  detailSection: { gap: 6 },
  detailTitle: { fontSize: 13, fontWeight: "700" as const, color: Colors.text, marginBottom: 6, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  detailRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  detailRowLabel: { fontSize: 13, color: Colors.textMuted },
  detailRowValue: { fontSize: 13, fontWeight: "700" as const, color: Colors.text },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: 8 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingTop: 10, marginTop: 8, borderTopWidth: 1, borderTopColor: Colors.border },
  totalRowLabel: { fontSize: 14, fontWeight: "700" as const, color: Colors.text },
  totalRowValue: { fontSize: 18, fontWeight: "800" as const, color: Colors.secondary },
  exportBtn: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: Colors.secondaryLight, borderWidth: 1, borderColor: Colors.secondary, paddingVertical: 14, borderRadius: 12, marginTop: 8 },
  exportText: { color: Colors.secondary, fontSize: 14, fontWeight: "700" as const },
  negative: { color: Colors.danger },
  positive: { color: Colors.success },
});
