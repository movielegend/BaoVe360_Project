import Colors from "@/constants/colors";
import { API } from "@/constants/api";
import { useAuth } from "@/providers/AuthProvider";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator } from "react-native";
import { Wallet, Clock, TrendingUp, TrendingDown, Calendar } from "lucide-react-native";

interface PayrollRow {
  id: number;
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
  bonus?: number;
  deduction?: number;
  totalSalary: number;
  status: string;
}

export default function SalaryScreen() {
  const { user } = useAuth();
  const [overview, setOverview] = useState<PayrollRow | null>(null);
  const [history, setHistory] = useState<PayrollRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const fetchSalary = useCallback(async () => {
    try {
      setIsLoading(true);
      const [ovRes, detailRes] = await Promise.all([
        fetch(API.SALARY.OVERVIEW, { headers: { Authorization: `Bearer ${user?.token}` } }),
        fetch(API.SALARY.DETAIL, { headers: { Authorization: `Bearer ${user?.token}` } }),
      ]);
      if (ovRes.ok) setOverview((await ovRes.json()) || null);
      if (detailRes.ok) setHistory((await detailRes.json()) || []);
    } catch (e) {
    } finally {
      setIsLoading(false);
    }
  }, [user?.token]);

  useFocusEffect(
    useCallback(() => {
      fetchSalary();
    }, [fetchSalary])
  );

  const monthLabel = overview?.monthYear || `${String(new Date().getMonth() + 1).padStart(2, "0")}/${new Date().getFullYear()}`;
  const totalSalary = overview?.totalSalary || 0;
  const totalHours = overview?.totalHours || 0;
  const normalHours = overview?.normalHours || 0;
  const otHours = overview?.otHours || 0;
  const nightHours = overview?.nightHours || 0;
  const lateMinutes = overview?.lateMinutes || 0;
  const earlyMinutes = overview?.earlyMinutes || 0;
  const avgRate = totalHours > 0 ? Math.round((overview?.baseSalary || 0) / totalHours) : 0;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Bảng lương</Text>
        <Text style={styles.headerSubtitle}>Tháng {monthLabel}</Text>
      </View>

      <View style={styles.overviewCard}>
        <View style={styles.overviewHeader}>
          <Wallet size={22} color={Colors.secondary} />
          <Text style={styles.overviewTitle}>Tạm tính lương</Text>
        </View>
        <Text style={styles.salaryAmount}>
          {totalSalary.toLocaleString("vi-VN")} <Text style={styles.currency}>VNĐ</Text>
        </Text>
        <View style={styles.rateRow}>
          <Text style={styles.rateLabel}>Đơn giá giờ:</Text>
          <Text style={styles.rateValue}>{avgRate.toLocaleString("vi-VN")}đ/h</Text>
        </View>
      </View>

      {isLoading && (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={Colors.secondary} />
          <Text style={styles.loadingText}>Đang tải dữ liệu...</Text>
        </View>
      )}

      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Clock size={18} color={Colors.secondary} />
          <Text style={styles.statValue}>{totalHours}h</Text>
          <Text style={styles.statLabelSmall}>Tổng giờ</Text>
        </View>
        <View style={styles.statCard}>
          <TrendingUp size={18} color={Colors.success} />
          <Text style={styles.statValue}>{otHours}h</Text>
          <Text style={styles.statLabelSmall}>Tăng ca</Text>
        </View>
        <View style={styles.statCard}>
          <TrendingDown size={18} color={Colors.warning} />
          <Text style={styles.statValue}>{lateMinutes}p</Text>
          <Text style={styles.statLabelSmall}>Đi trễ</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Chi tiết giờ làm</Text>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Giờ làm thường</Text>
          <Text style={styles.detailValue}>{normalHours} giờ</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Tăng ca (OT)</Text>
          <Text style={styles.detailValue}>{otHours} giờ</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Ca đêm</Text>
          <Text style={styles.detailValue}>{nightHours} giờ</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Trừ đi trễ</Text>
          <Text style={[styles.detailValue, styles.negative]}>-{lateMinutes} phút</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Trừ về sớm</Text>
          <Text style={[styles.detailValue, styles.negative]}>-{earlyMinutes} phút</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Lịch sử lương</Text>
        {history.slice(0, 6).map((item) => (
          <View key={item.id} style={styles.historyRow}>
            <View style={styles.historyDate}>
              <Calendar size={14} color={Colors.secondary} />
              <Text style={styles.historyDateText}>{item.monthYear}</Text>
            </View>
            <Text style={styles.historyTime}>{item.totalHours}h · OT {item.otHours}h</Text>
            <Text style={styles.historyHours}>{(item.totalSalary || 0).toLocaleString("vi-VN")}đ</Text>
          </View>
        ))}
      </View>

      <Text style={styles.disclaimer}>
        Số liệu trên là tạm tính. Lương thực tế sẽ được chốt vào cuối tháng.
      </Text>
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
  loading: { marginHorizontal: 16, marginBottom: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  loadingText: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const },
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
  overviewCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    marginHorizontal: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 16,
  },
  overviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  overviewTitle: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: Colors.textMuted,
  },
  salaryAmount: {
    fontSize: 32,
    fontWeight: "800" as const,
    color: Colors.secondary,
  },
  currency: {
    fontSize: 16,
    color: Colors.textMuted,
  },
  rateRow: {
    flexDirection: "row",
    gap: 6,
    marginTop: 8,
  },
  rateLabel: {
    fontSize: 13,
    color: Colors.textMuted,
  },
  rateValue: {
    fontSize: 13,
    color: Colors.text,
    fontWeight: "700" as const,
  },
  statsGrid: {
    flexDirection: "row",
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statValue: {
    fontSize: 18,
    fontWeight: "800" as const,
    color: Colors.text,
    marginTop: 6,
  },
  statLabelSmall: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 2,
  },
  section: {
    marginHorizontal: 16,
    marginBottom: 16,
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700" as const,
    color: Colors.text,
    marginBottom: 12,
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  detailLabel: {
    fontSize: 14,
    color: Colors.textMuted,
  },
  detailValue: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  negative: {
    color: Colors.danger,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 8,
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  historyDate: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    width: 70,
  },
  historyDateText: {
    fontSize: 13,
    color: Colors.text,
    fontWeight: "600" as const,
  },
  historyTime: {
    fontSize: 12,
    color: Colors.textMuted,
    flex: 1,
    textAlign: "center",
  },
  historyHours: {
    fontSize: 13,
    color: Colors.secondary,
    fontWeight: "700" as const,
    width: 60,
    textAlign: "right",
  },
  disclaimer: {
    fontSize: 12,
    color: Colors.textMuted,
    textAlign: "center",
    marginHorizontal: 24,
    marginTop: 4,
    lineHeight: 18,
  },
});
