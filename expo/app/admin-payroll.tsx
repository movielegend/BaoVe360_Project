import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
} from "react-native";
import { ChevronLeft, Home, Wallet, Calculator, FileSpreadsheet, Clock, Moon, TrendingUp, TrendingDown, Users } from "lucide-react-native";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

interface PayrollItem {
  id: string;
  userCode: string;
  name: string;
  monthYear: string;
  totalHours: number;
  normalHours: number;
  otHours: number;
  nightHours: number;
  lateMinutes: number;
  earlyMinutes: number;
  baseSalary: number;
  otSalary: number;
  nightSalary: number;
  allowance: number;
  penalty: number;
  totalSalary: number;
  status: string;
}

const MOCK_PAYROLL: PayrollItem[] = [
  { id: "1", userCode: "NV001", name: "Nguyễn Văn An", monthYear: "04/2026", totalHours: 192, normalHours: 160, otHours: 24, nightHours: 8, lateMinutes: 15, earlyMinutes: 0, baseSalary: 4000000, otSalary: 900000, nightSalary: 260000, allowance: 200000, penalty: 0, totalSalary: 5280000, status: "confirmed" },
  { id: "2", userCode: "NV002", name: "Trần Văn Bình", monthYear: "04/2026", totalHours: 176, normalHours: 160, otHours: 16, nightHours: 0, lateMinutes: 0, earlyMinutes: 10, baseSalary: 3200000, otSalary: 480000, nightSalary: 0, allowance: 0, penalty: 50000, totalSalary: 3630000, status: "confirmed" },
  { id: "3", userCode: "NV003", name: "Lê Thị Cẩm", monthYear: "04/2026", totalHours: 200, normalHours: 160, otHours: 32, nightHours: 8, lateMinutes: 0, earlyMinutes: 0, baseSalary: 4000000, otSalary: 1200000, nightSalary: 260000, allowance: 800000, penalty: 0, totalSalary: 6260000, status: "confirmed" },
];

export default function AdminPayrollScreen() {
  const router = useRouter();
  const { isAdmin, isLeader } = useAuth();
  const [payroll] = useState(MOCK_PAYROLL);

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}>
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  const totalPay = payroll.reduce((sum, p) => sum + p.totalSalary, 0);

  const exportExcel = async () => {
    try {
      if (Platform.OS === "web") {
        const csv = buildCsv(payroll);
        const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = `bang-luong-${Date.now()}.csv`; a.click();
        URL.revokeObjectURL(url);
        Alert.alert("Xuất Excel", "Đã tải file CSV (mở bằng Excel).");
        return;
      }
      const file = new File(Paths.cache, `bang-luong-${Date.now()}.csv`);
      file.create({ overwrite: true });
      file.write("\uFEFF" + buildCsv(payroll));
      const can = await Sharing.isAvailableAsync();
      if (can) {
        await Sharing.shareAsync(file.uri, { mimeType: "text/csv", dialogTitle: "Bảng lương", UTI: "public.comma-separated-values-text" });
      } else {
        Alert.alert("Đã xuất", `File đã lưu tại: ${file.uri}`);
      }
    } catch (e) {
      console.error("export excel", e);
      Alert.alert("Lỗi", "Không thể xuất file. Vui lòng thử lại.");
    }
  };

  function buildCsv(rows: PayrollItem[]) {
    const header = ["Mã NV", "Họ tên", "Tháng", "Tổng giờ", "Giờ thường", "Tăng ca", "Ca đêm", "Đi trễ (phút)", "Về sớm (phút)", "Lương cơ bản", "Lương OT", "Lương ca đêm", "Phụ cấp", "Trừ phạt", "Tổng lương"];
    const lines = [header.join(",")];
    rows.forEach((r) => {
      lines.push([r.userCode, `"${r.name}"`, r.monthYear, r.totalHours, r.normalHours, r.otHours, r.nightHours, r.lateMinutes, r.earlyMinutes, r.baseSalary, r.otSalary, r.nightSalary, r.allowance, r.penalty, r.totalSalary].join(","));
    });
    return lines.join("\n");
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Tính lương tự động</Text>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.backBtn}><Home size={22} color={Colors.text} /></TouchableOpacity>
      </View>

      <View style={styles.summaryCard}>
        <View style={styles.summaryHeader}>
          <Calculator size={20} color={Colors.secondary} />
          <Text style={styles.summaryTitle}>Tổng quỹ lương tháng 04/2026</Text>
        </View>
        <Text style={styles.summaryAmount}>{totalPay.toLocaleString("vi-VN")} <Text style={styles.currency}>VNĐ</Text></Text>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>Nhân viên: {payroll.length}</Text>
          <Text style={styles.summaryLabel}>Đã chốt: {payroll.filter(p => p.status === "confirmed").length}</Text>
        </View>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => Alert.alert("Tính lương", "Hệ thống đã tự động chốt công và tính lương tháng này.")}>
          <Calculator size={18} color="#fff" />
          <Text style={styles.actionText}>Chốt công & Tính lương</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: Colors.success }]} onPress={exportExcel}>
          <FileSpreadsheet size={18} color="#fff" />
          <Text style={styles.actionText}>Xuất Excel</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {payroll.map((p) => (
          <View key={p.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.avatar}>
                <Users size={18} color={Colors.secondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{p.name}</Text>
                <Text style={styles.code}>{p.userCode}</Text>
              </View>
              <Text style={styles.amount}>{p.totalSalary.toLocaleString("vi-VN")}đ</Text>
            </View>

            <View style={styles.statsRow}>
              <StatBox icon={Clock} label="Giờ thường" value={`${p.normalHours}h`} color={Colors.text} />
              <StatBox icon={TrendingUp} label="Tăng ca" value={`${p.otHours}h`} color={Colors.accent} />
              <StatBox icon={Moon} label="Ca đêm" value={`${p.nightHours}h`} color={Colors.warning} />
            </View>

            <View style={styles.calcBox}>
              <CalcRow label="Lương cơ bản" value={p.baseSalary} />
              <CalcRow label="Lương tăng ca (x1.5)" value={p.otSalary} />
              <CalcRow label="Lương ca đêm (x1.3)" value={p.nightSalary} />
              <CalcRow label="Phụ cấp" value={p.allowance} />
              <CalcRow label="Trừ phạt" value={-p.penalty} negative />
              <View style={styles.divider} />
              <CalcRow label="Tổng lương" value={p.totalSalary} bold />
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function StatBox({ icon: Icon, label, value, color }: { icon: any; label: string; value: string; color: string }) {
  return (
    <View style={styles.statBox}>
      <Icon size={14} color={color} />
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function CalcRow({ label, value, negative, bold }: { label: string; value: number; negative?: boolean; bold?: boolean }) {
  return (
    <View style={styles.calcRow}>
      <Text style={[styles.calcLabel, bold && { fontWeight: "700" as const, color: Colors.text }]}>{label}</Text>
      <Text style={[styles.calcValue, negative && { color: Colors.danger }, bold && { fontWeight: "800" as const, color: Colors.secondary }]}>
        {negative ? "-" : ""}{value.toLocaleString("vi-VN")}đ
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  unauthorized: { flex: 1, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  unauthorizedText: { color: Colors.danger, fontSize: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 12 },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  summaryCard: { backgroundColor: Colors.surface, borderRadius: 16, marginHorizontal: 16, padding: 18, borderWidth: 1, borderColor: Colors.border, marginBottom: 12 },
  summaryHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  summaryTitle: { fontSize: 14, fontWeight: "600" as const, color: Colors.textMuted },
  summaryAmount: { fontSize: 28, fontWeight: "800" as const, color: Colors.secondary },
  currency: { fontSize: 14, color: Colors.textMuted },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 },
  summaryLabel: { fontSize: 12, color: Colors.textMuted },
  actions: { flexDirection: "row", gap: 10, marginHorizontal: 16, marginBottom: 12 },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.secondary, paddingVertical: 14, borderRadius: 12 },
  actionText: { color: "#fff", fontSize: 13, fontWeight: "700" as const },
  list: { padding: 16, paddingBottom: 24 },
  card: { backgroundColor: Colors.surface, borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: Colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  avatar: { width: 40, height: 40, borderRadius: 10, backgroundColor: Colors.surfaceLight, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  code: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  amount: { fontSize: 15, fontWeight: "800" as const, color: Colors.secondary },
  statsRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  statBox: { flex: 1, backgroundColor: Colors.surfaceLight, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  statValue: { fontSize: 14, fontWeight: "800" as const, marginTop: 4 },
  statLabel: { fontSize: 10, color: Colors.textMuted, marginTop: 2 },
  calcBox: { backgroundColor: Colors.surfaceLight, borderRadius: 12, padding: 12, gap: 8 },
  calcRow: { flexDirection: "row", justifyContent: "space-between" },
  calcLabel: { fontSize: 13, color: Colors.textMuted },
  calcValue: { fontSize: 13, fontWeight: "700" as const, color: Colors.text },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: 4 },
});
