/**
 * StatisticCard — KPI / metric display card.
 * Supports trend indicator, mini progress bar, icon.
 */
import React from "react";
import {
  View, Text, StyleSheet, ViewStyle, TouchableOpacity,
} from "react-native";
import { Colors, Spacing, Radius, Typography, Shadow } from "@/constants/theme";
import { TrendingUp, TrendingDown, Minus } from "lucide-react-native";
import { Animated } from "react-native";
import { usePressScale } from "@/utils/animations";

type Trend = "up" | "down" | "flat";

export interface StatisticData {
  label: string;
  value: string | number;
  unit?: string;
  trend?: Trend;
  trendValue?: string; // e.g. "+12%"
  icon?: React.ReactNode;
  iconBg?: string;
  color?: string;
  progress?: number; // 0–1
  subLabel?: string;
}

interface StatisticCardProps {
  data: StatisticData;
  onPress?: () => void;
  style?: ViewStyle;
  /** compact = no progress bar, smaller padding */
  compact?: boolean;
}

const TREND_ICON: Record<Trend, any> = {
  up: TrendingUp, down: TrendingDown, flat: Minus,
};
const TREND_COLOR: Record<Trend, string> = {
  up: Colors.success, down: Colors.danger, flat: Colors.textMuted,
};

export default function StatisticCard({ data, onPress, style, compact }: StatisticCardProps) {
  const { animStyle, onPressIn, onPressOut } = usePressScale(0.97);
  const TrendIcon = data.trend ? TREND_ICON[data.trend] : null;
  const trendColor = data.trend ? TREND_COLOR[data.trend] : Colors.textMuted;
  const accentColor = data.color ?? Colors.primary;

  const inner = (
    <View style={[styles.card, compact && styles.compact, style]}>
      {/* Header */}
      <View style={styles.header}>
        {data.icon && (
          <View style={[styles.iconWrap, { backgroundColor: data.iconBg ?? Colors.primaryLight }]}>
            {data.icon}
          </View>
        )}
        <Text style={styles.label}>{data.label}</Text>
        {TrendIcon && (
          <View style={[styles.trendChip, { backgroundColor: trendColor + "18" }]}>
            <TrendIcon size={11} color={trendColor} />
            {data.trendValue && (
              <Text style={[styles.trendTxt, { color: trendColor }]}>{data.trendValue}</Text>
            )}
          </View>
        )}
      </View>

      {/* Value */}
      <View style={styles.valueRow}>
        <Text style={[styles.value, { color: accentColor }]}>
          {data.value}
        </Text>
        {data.unit && <Text style={styles.unit}>{data.unit}</Text>}
      </View>

      {/* Sub label */}
      {data.subLabel && (
        <Text style={styles.subLabel}>{data.subLabel}</Text>
      )}

      {/* Progress bar */}
      {data.progress !== undefined && !compact && (
        <View style={styles.progressTrack}>
          <View style={[
            styles.progressFill,
            { width: `${Math.round(data.progress * 100)}%` as any, backgroundColor: accentColor },
          ]} />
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
        accessibilityLabel={`${data.label}: ${data.value}`}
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
    padding: Spacing.md,
    gap: Spacing.sm,
    ...Shadow.sm,
  },
  compact: { paddingVertical: Spacing.sm },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  iconWrap: {
    width: 32, height: 32, borderRadius: Radius.sm,
    alignItems: "center", justifyContent: "center",
  },
  label: { ...Typography.bodySmallMedium, color: Colors.textMuted, flex: 1 },
  trendChip: {
    flexDirection: "row", alignItems: "center", gap: 2,
    paddingHorizontal: Spacing.xs, paddingVertical: 2,
    borderRadius: Radius.full,
  },
  trendTxt: { ...Typography.caption, fontWeight: "700" },
  valueRow: { flexDirection: "row", alignItems: "flex-end", gap: 4 },
  value: { fontSize: 28, fontWeight: "700", letterSpacing: -0.5 },
  unit:  { ...Typography.bodySmallMedium, color: Colors.textMuted, marginBottom: 4 },
  subLabel: { ...Typography.caption, color: Colors.textMuted },
  progressTrack: {
    height: 4, backgroundColor: Colors.surface, borderRadius: 2, overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 2 },
});
