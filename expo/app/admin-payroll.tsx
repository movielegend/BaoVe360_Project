import Colors from "@/constants/colors";
import { useRouter, useFocusEffect } from "expo-router";
import React, { useState, useCallback } from "react";
import { Platform } from "react-native";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  Alert,
  ActivityIndicator,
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
} from "lucide-react-native";
import { API } from "@/constants/api";
import { useAuth } from "@/providers/AuthProvider";

interface EmployeePayroll {
  id: string;
  name: string;
  userCode: string;
  totalHours: number;
  normalHours: number;
  otHours: number;
  lateMinutes: number;
  baseSalary: number;
  otSalary: number;
  bonus: number;
  deduction: number;
  totalSalary: number;
  status: "pending" | "calculated" | "paid";
}

// MOCK DATA - sau này nối API
const MOCK_PAYROLL: EmployeePayroll[] = [
  {
    id: "1",
    name: "Nguyễn Văn An",
    userCode: "NV001",
    totalHours: 192,
    normalHours: 160,
    otHours: 24,
    lateMinutes: 15,
    baseSalary: 4000000,
    otSalary: 1200000,
    bonus: 500000,
    deduction: 100000,
    totalSalary: 5600000,
    status: "calculated",
  },
  {
    id: "2",
    name: "Trần Thị Bình",
    userCode: "NV002",
    totalHours: 176,
    normalHours: 176,
    otHours: 0,
    lateMinutes: 0,
    baseSalary: 4400000,
    otSalary: 0,
    bonus: 300000,
    deduction: 0,
    totalSalary: 4700000,
    status: "pending",
  },
];

export default function AdminPayrollScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [monthYear, setMonthYear] = useState(`${new Date().getMonth() + 1}/${new Date().getFullYear()}`);
  const [selected, setSelected] = useState<EmployeePayroll | null>(null);
  const [payrolls, setPayrolls] = useState<EmployeePayroll[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [detailVisible, setDetailVisible] = useState(false);

  const fetchPayrolls = useCallback(async () => {
    try {
      setIsLoading(true);
      const response = await fetch(`${API.ADMIN.PAYROLL}?monthYear=${monthYear}`, {
        headers: { "Authorization": `Bearer ${user?.token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setPayrolls(data.map((p: any) => ({
          id: String(p.id),
          name: p.fullName,
          userCode: p.userCode,
          totalHours: parseFloat(p.totalHours) || 0,
          normalHours: parseFloat(p.normalHours) || 0,
          otHours: parseFloat(p.otHours) || 0,
          lateMinutes: parseInt(p.lateMinutes) || 0,
          baseSalary: parseFloat(p.baseSalary) || 0,
          otSalary: parseFloat(p.otSalary) || 0,
          bonus: parseFloat(p.bonus) || 0,
          deduction: parseFloat(p.deduction) || 0,
          totalSalary: parseFloat(p.totalSalary) || 0,
          status: p.status as "pending" | "calculated" | "paid",
        })));
      }
    } catch (e) {
      console.error(e);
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

  const handleMarkPaid = (id: string) => {
    setPayrolls(payrolls.map(p => p.id === id ? { ...p, status: "paid" } : p));
    if (selected?.id === id) setSelected({ ...selected, status: "paid" });
    Alert.alert("Thành công", "Đã đánh dấu đã thanh toán");
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}><ChevronLeft size={24} color={Colors.text} /></TouchableOpacity>
        <View>
          <Text style={styles.headerTitle}>Bảng lương</Text>
          <Text style={styles.headerSubtitle}>Tháng {monthYear}</Text>
        </View>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}><Home size={22} color={Colors.text} /></TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.generateBtn} onPress={handleGenerate} disabled={isGenerating}>
            <Wallet size={18} color="#fff" />
            <Text style={styles.generateText}>{isGenerating ? "Đang tính..." : "Tính lương tháng này"}</Text>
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
          <TouchableOpacity key={p.id} style={styles.card} onPress={() => { setSelected(p); setDetailVisible(true); }}>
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
                  {p.status === "paid" ? "Đã trả" : p.status === "calculated" ? "Đã tính" : "Chờ tính"}
                </Text>
              </View>
            </View>
            <View style={styles.salaryRow}>
              <View style={styles.salaryItem}>
                <DollarSign size={14} color={Colors.textMuted} />
                <Text style={styles.salaryLabel}>Tổng giờ</Text>
                <Text style={styles.salaryValue}>{p.totalHours}h</Text>
              </View>
              <View style={styles.salaryItem}>
                <Text style={styles.totalLabel}>Tổng lương</Text>
                <Text style={styles.totalValue}>{p.totalSalary.toLocaleString("vi-VN")}đ</Text>
              </View>
            </View>
          </TouchableOpacity>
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
                  <Text style={styles.detailTitle}>Giờ công</Text>
                  <DetailRow label="Giờ thường" value={`${selected.normalHours}h`} />
                  <DetailRow label="Giờ OT" value={`${selected.otHours}h`} />
                  <DetailRow label="Đi muộn" value={`${selected.lateMinutes}phút`} />
                </View>

                <View style={styles.detailSection}>
                  <Text style={styles.detailTitle}>Thành tiền</Text>
                  <DetailRow label="Lương cơ bản" value={`${selected.baseSalary.toLocaleString("vi-VN")}đ`} />
                  <DetailRow label="Lương OT" value={`${selected.otSalary.toLocaleString("vi-VN")}đ`} />
                  <DetailRow label="Thưởng" value={`${selected.bonus.toLocaleString("vi-VN")}đ`} isGreen />
                  <DetailRow label="Khấu trừ" value={`-${selected.deduction.toLocaleString("vi-VN")}đ`} isRed />
                  <View style={styles.totalRow}>
                    <Text style={styles.totalRowLabel}>Tổng cộng</Text>
                    <Text style={styles.totalRowValue}>{selected.totalSalary.toLocaleString("vi-VN")}đ</Text>
                  </View>
                </View>

                {selected.status !== "paid" && (
                  <TouchableOpacity style={styles.payBtn} onPress={() => handleMarkPaid(selected.id)}>
                    <CheckCircle size={18} color="#fff" />
                    <Text style={styles.payText}>Đánh dấu đã thanh toán</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity style={styles.exportBtn}>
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
  container: { flex: 1, backgroundColor: Colors.primary },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 12 },
  iconBtn: { padding: 6 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  headerSubtitle: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  scroll: { padding: 16, paddingBottom: 32 },
  loadingContainer: { padding: 48, alignItems: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
  actionRow: { marginBottom: 16 },
  generateBtn: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: Colors.secondary, paddingVertical: 14, borderRadius: 12 },
  generateText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
  sectionTitle: { fontSize: 14, fontWeight: "700" as const, color: Colors.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.5, marginBottom: 10 },
  card: { backgroundColor: Colors.surface, borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  name: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  code: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  badgePending: { backgroundColor: "rgba(107,114,128,0.15)" },
  badgeCalculated: { backgroundColor: "rgba(0,200,151,0.15)" },
  badgePaid: { backgroundColor: "rgba(16,185,129,0.2)" },
  statusText: { fontSize: 11, fontWeight: "700" as const, color: Colors.text },
  salaryRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  salaryItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  salaryLabel: { fontSize: 12, color: Colors.textMuted },
  salaryValue: { fontSize: 12, fontWeight: "700" as const, color: Colors.text },
  totalLabel: { fontSize: 12, fontWeight: "700" as const, color: Colors.secondary },
  totalValue: { fontSize: 16, fontWeight: "800" as const, color: Colors.secondary },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalCard: { backgroundColor: Colors.primary, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "90%" },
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
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingTop: 10, marginTop: 8, borderTopWidth: 1, borderTopColor: Colors.border },
  totalRowLabel: { fontSize: 14, fontWeight: "700" as const, color: Colors.text },
  totalRowValue: { fontSize: 18, fontWeight: "800" as const, color: Colors.secondary },
  payBtn: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: Colors.success, paddingVertical: 14, borderRadius: 12, marginTop: 4 },
  payText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
  exportBtn: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,200,151,0.1)", borderWidth: 1, borderColor: Colors.secondary, paddingVertical: 14, borderRadius: 12, marginTop: 8 },
  exportText: { color: Colors.secondary, fontSize: 14, fontWeight: "700" as const },
});