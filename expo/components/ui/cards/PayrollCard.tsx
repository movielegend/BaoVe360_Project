/**
 * PayrollCard — monthly payslip summary card.
 * Shows month, gross, deductions, net pay, status.
 */
import React from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ViewStyle,
} from "react-native";
import { Colors, Spacing, Radius, Typography, Shadow } from "@/constants/theme";
import Badge from "../Badge";
import { Wallet, TrendingUp, TrendingDown, FileText } from "lucide-react-native";
import { Animated } from "react-native";
import { usePressScale } from "@/utils/animations";

export type PayrollStatus = "paid" | "pending" | "processing" | "error";

const STATUS_META: Record<PayrollStatus, { label: string; variant: any }> = {
  paid:       { label: "Đã thanh toán", variant: "success"  },
  pending:    { label: "Chờ xử lý",     variant: "warning"  },
  processing: { label: "Đang xử lý",    variant: "info"     },
  error:      { label: "Có lỗi",        variant: "danger"   },
};

function formatVND(amount: number): string {
  return amount.toLocaleString("vi-VN") + "đ";
}

export interface PayrollData {
  id: number | string;
  monthLabel: string;       // "Tháng 6/2026"
  grossPay: number;
  deductions: number;
  netPay: number;
  status: PayrollStatus;
  workDays: number;
  totalDays: number;
  overtimeHours?: number;
}

interface PayrollCardProps {
  data: PayrollData;
  onPress?: () => void;
  style?: ViewStyle;
  compact?: boolean;
}

export default function PayrollCard({ data, onPress, style, compact }: PayrollCardProps) {
  const { animStyle, onPressIn, onPressOut } = usePressScale(0.98);
  const meta = STATUS_META[data.status] ?? STATUS_META.pending;

  const inner = (
    <View style={[styles.card, compact && styles.compact, style]}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.walletIcon}>
          <Wallet size={20} color={Colors.success} />
        </View>
        <View style={styles.monthInfo}>
          <Text style={styles.month}>{data.monthLabel}</Text>
          <Text style={styles.workDays}>
            {data.workDays}/{data.totalDays} ngày công
            {data.overtimeHours ? ` · ${data.overtimeHours}h OT` : ""}
          </Text>
        </View>
        <Badge label={meta.label} variant={meta.variant} size="sm" />
      </View>

      {/* Net pay — hero */}
      <View style={styles.netWrap}>
        <Text style={styles.netLabel}>Thực nhận</Text>
        <Text style={styles.netAmount}>{formatVND(data.netPay)}</Text>
      </View>

      {/* Breakdown row */}
      {!compact && (
        <View style={styles.breakdown}>
          <View style={styles.breakItem}>
            <View style={styles.breakLabel}>
              <TrendingUp size={13} color={Colors.success} />
              <Text style={styles.breakLabelTxt}>Tổng lương</Text>
            </View>
            <Text style={[styles.breakValue, { color: Colors.success }]}>
              {formatVND(data.grossPay)}
            </Text>
          </View>
          <View style={styles.breakDivider} />
          <View style={styles.breakItem}>
            <View style={styles.breakLabel}>
              <TrendingDown size={13} color={Colors.danger} />
              <Text style={styles.breakLabelTxt}>Khấu trừ</Text>
            </View>
            <Text style={[styles.breakValue, { color: Colors.danger }]}>
              -{formatVND(data.deductions)}
            </Text>
          </View>
        </View>
      )}
    </View>
  );

  if (!onPress) return inner;

  return (
    <Animated.View style={animStyle}>
      <TouchableOpacity
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        activeOpacity={1}
        accessibilityRole="button"
        accessibilityLabel={`Phiếu lương ${data.monthLabel}: ${formatVND(data.netPay)}`}
      >
        {inner}
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    gap: Spacing.md,
    ...Shadow.sm,
  },
  compact: { gap: Spacing.sm },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
  },
  walletIcon: {
    width: 44, height: 44, borderRadius: Radius.md,
    backgroundColor: Colors.successLight,
    alignItems: "center", justifyContent: "center",
  },
  monthInfo: { flex: 1 },
  month:    { ...Typography.bodyMedium, color: Colors.text, fontWeight: "700" },
  workDays: { ...Typography.caption, color: Colors.textMuted, marginTop: 2 },
  netWrap: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: 2,
  },
  netLabel:  { ...Typography.caption, color: Colors.textMuted },
  netAmount: { fontSize: 26, fontWeight: "800", color: Colors.success, letterSpacing: -0.5 },
  breakdown: {
    flexDirection: "row",
    gap: Spacing.md,
  },
  breakItem: { flex: 1, gap: 4 },
  breakLabel: { flexDirection: "row", alignItems: "center", gap: 4 },
  breakLabelTxt: { ...Typography.caption, color: Colors.textMuted },
  breakValue: { ...Typography.bodySmallMedium, fontWeight: "700" },
  breakDivider: { width: 1, backgroundColor: Colors.divider },
});
