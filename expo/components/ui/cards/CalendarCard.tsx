/**
 * CalendarCard — single-day or shift schedule card.
 * Shows date, shift name, time range, location, status.
 */
import React from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ViewStyle,
} from "react-native";
import { Colors, Spacing, Radius, Typography, Shadow } from "@/constants/theme";
import Badge from "../Badge";
import { Clock, MapPin, Users, Sun, Moon, Sunset } from "lucide-react-native";
import { Animated } from "react-native";
import { usePressScale } from "@/utils/animations";

export type ShiftPeriod = "morning" | "afternoon" | "night" | "all_day";
export type ShiftStatus  = "scheduled" | "confirmed" | "completed" | "absent" | "leave";

const PERIOD_META: Record<ShiftPeriod, { icon: any; color: string; label: string }> = {
  morning:   { icon: Sun,    color: Colors.warning,  label: "Sáng"  },
  afternoon: { icon: Sunset, color: Colors.primary,  label: "Chiều" },
  night:     { icon: Moon,   color: Colors.secondary,label: "Tối"   },
  all_day:   { icon: Sun,    color: Colors.success,  label: "Cả ngày"},
};

const SHIFT_STATUS_META: Record<ShiftStatus, { label: string; variant: any }> = {
  scheduled:  { label: "Đã xếp",     variant: "info"    },
  confirmed:  { label: "Đã xác nhận",variant: "primary" },
  completed:  { label: "Hoàn thành", variant: "success" },
  absent:     { label: "Vắng mặt",   variant: "danger"  },
  leave:      { label: "Nghỉ phép",  variant: "neutral" },
};

export interface ShiftData {
  id: number | string;
  dateLabel: string;     // "Thứ 2, 23/06"
  shiftName: string;
  timeStart: string;
  timeEnd: string;
  period: ShiftPeriod;
  status: ShiftStatus;
  location?: string;
  teamSize?: number;
  note?: string;
}

interface CalendarCardProps {
  data: ShiftData;
  onPress?: () => void;
  style?: ViewStyle;
  compact?: boolean;
  /** Highlight this card as "today" */
  isToday?: boolean;
}

export default function CalendarCard({ data, onPress, style, compact, isToday }: CalendarCardProps) {
  const { animStyle, onPressIn, onPressOut } = usePressScale(0.98);
  const period = PERIOD_META[data.period] ?? PERIOD_META.all_day;
  const statusMeta = SHIFT_STATUS_META[data.status] ?? SHIFT_STATUS_META.scheduled;
  const PeriodIcon = period.icon;

  const inner = (
    <View style={[
      styles.card,
      compact && styles.compact,
      isToday && styles.todayCard,
      style,
    ]}>
      {/* Left: period icon + date */}
      <View style={[styles.leftCol, { backgroundColor: period.color + "18" }]}>
        <PeriodIcon size={18} color={period.color} strokeWidth={1.8} />
        <Text style={[styles.periodTxt, { color: period.color }]}>{period.label}</Text>
      </View>

      {/* Content */}
      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text style={styles.shiftName}>{data.shiftName}</Text>
          <Badge label={statusMeta.label} variant={statusMeta.variant} size="sm" />
        </View>

        <View style={styles.metaRow}>
          <Clock size={12} color={Colors.textMuted} />
          <Text style={styles.metaTxt}>{data.timeStart} – {data.timeEnd}</Text>
        </View>

        {data.location && (
          <View style={styles.metaRow}>
            <MapPin size={12} color={Colors.textMuted} />
            <Text style={styles.metaTxt} numberOfLines={1}>{data.location}</Text>
          </View>
        )}

        {!compact && data.teamSize !== undefined && (
          <View style={styles.metaRow}>
            <Users size={12} color={Colors.textMuted} />
            <Text style={styles.metaTxt}>{data.teamSize} người</Text>
          </View>
        )}
      </View>

      {/* Today indicator */}
      {isToday && <View style={styles.todayDot} />}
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
        accessibilityLabel={`${data.shiftName} — ${data.dateLabel}`}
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
    overflow: "hidden",
    ...Shadow.xs,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  compact: {},
  todayCard: {
    borderColor: Colors.primary,
    borderWidth: 1.5,
    ...Shadow.primary,
  },
  leftCol: {
    width: 52,
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.sm,
    gap: 3,
  },
  periodTxt: { ...Typography.caption, fontWeight: "700" },
  content: { flex: 1, padding: Spacing.md, gap: 4 },
  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: Spacing.sm,
  },
  shiftName: { ...Typography.bodyMedium, color: Colors.text, fontWeight: "700", flex: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaTxt: { ...Typography.caption, color: Colors.textMuted },
  todayDot: {
    position: "absolute",
    top: 8, right: 8,
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: Colors.primary,
  },
});
