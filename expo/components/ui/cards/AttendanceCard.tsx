/**
 * AttendanceCard — daily check-in/out summary row.
 * Shows date, check-in time, check-out time, duration, status badge.
 */
import React from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ViewStyle,
} from "react-native";
import { Colors, Spacing, Radius, Typography, Shadow } from "@/constants/theme";
import Badge from "../Badge";
import { Clock, LogIn, LogOut, MapPin } from "lucide-react-native";
import { Animated } from "react-native";
import { usePressScale } from "@/utils/animations";

export interface AttendanceRecord {
  id: number | string;
  date: string;        // "T2, 23/06"
  checkIn?: string;    // "08:02"
  checkOut?: string;   // "17:15"
  duration?: string;   // "9h 13m"
  location?: string;
  status: "present" | "absent" | "late" | "early_out" | "leave" | "holiday";
  isOvertime?: boolean;
  notes?: string;
}

const STATUS_META = {
  present:   { label: "Đủ công",   variant: "success"   as const },
  absent:    { label: "Vắng",      variant: "danger"    as const },
  late:      { label: "Trễ giờ",   variant: "warning"   as const },
  early_out: { label: "Về sớm",    variant: "warning"   as const },
  leave:     { label: "Nghỉ phép", variant: "info"      as const },
  holiday:   { label: "Nghỉ lễ",   variant: "secondary" as const },
};

interface AttendanceCardProps {
  record: AttendanceRecord;
  onPress?: () => void;
  style?: ViewStyle;
  compact?: boolean;
}

export default function AttendanceCard({ record, onPress, style, compact }: AttendanceCardProps) {
  const { scale, onPressIn, onPressOut, animStyle } = usePressScale(0.98);
  const meta = STATUS_META[record.status] ?? STATUS_META.present;

  const inner = (
    <View style={[styles.card, compact && styles.compact, style]}>
      {/* Left: date */}
      <View style={styles.dateCol}>
        <Text style={styles.dateText}>{record.date.split(",")[0]}</Text>
        <Text style={styles.dateNum}>{record.date.split(",")[1]?.trim() ?? record.date}</Text>
      </View>

      {/* Divider */}
      <View style={styles.vLine} />

      {/* Center: times */}
      <View style={styles.timesCol}>
        <View style={styles.timeRow}>
          <LogIn size={13} color={Colors.success} />
          <Text style={styles.timeText}>{record.checkIn ?? "—"}</Text>
        </View>
        <View style={styles.timeRow}>
          <LogOut size={13} color={Colors.danger} />
          <Text style={styles.timeText}>{record.checkOut ?? "—"}</Text>
        </View>
        {record.location && !compact && (
          <View style={styles.timeRow}>
            <MapPin size={11} color={Colors.textMuted} />
            <Text style={styles.locText} numberOfLines={1}>{record.location}</Text>
          </View>
        )}
      </View>

      {/* Right: duration + status */}
      <View style={styles.rightCol}>
        {record.duration && (
          <View style={styles.durationRow}>
            <Clock size={11} color={Colors.textMuted} />
            <Text style={styles.duration}>{record.duration}</Text>
          </View>
        )}
        <Badge label={meta.label} variant={meta.variant} size="sm" />
        {record.isOvertime && (
          <Badge label="OT" variant="secondary" size="sm" />
        )}
      </View>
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
        accessibilityLabel={`Chấm công ${record.date}`}
      >
        {inner}
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    flexDirection: "row",
    alignItems: "center",
    padding: Spacing.md,
    gap: Spacing.md,
    ...Shadow.xs,
  },
  compact: { paddingVertical: Spacing.sm },
  dateCol: { width: 44, alignItems: "center" },
  dateText: { ...Typography.caption, color: Colors.textMuted, textTransform: "uppercase" },
  dateNum:  { fontSize: 18, fontWeight: "700", color: Colors.text, letterSpacing: -0.3 },
  vLine: { width: 1, height: 40, backgroundColor: Colors.divider },
  timesCol: { flex: 1, gap: 4 },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  timeText: { ...Typography.bodySmallMedium, color: Colors.textSecond },
  locText:  { ...Typography.caption, color: Colors.textMuted, flex: 1 },
  rightCol: { alignItems: "flex-end", gap: 4 },
  durationRow: { flexDirection: "row", alignItems: "center", gap: 3 },
  duration: { ...Typography.caption, color: Colors.textMuted, fontWeight: "600" },
});
