/**
 * ListItem — Standard list row with icon, title, subtitle, right accessories.
 * Min height 56pt (accessibility). Animated press scale.
 */
import React from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ViewStyle, Animated,
} from "react-native";
import { Colors, Spacing, Radius, Typography, Shadow, Layout, HitSlop } from "@/constants/theme";
import { ChevronRight } from "lucide-react-native";
import { usePressScale } from "@/utils/animations";

interface ListItemProps {
  /** Left: colored icon container */
  iconBg?: string;
  icon?: React.ReactNode;
  /** Content */
  title: string;
  subtitle?: string;
  /** Right */
  rightLabel?: string;
  rightIcon?: React.ReactNode;
  showChevron?: boolean;
  /** Style */
  onPress?: () => void;
  disabled?: boolean;
  style?: ViewStyle;
  /** Show bottom divider */
  divider?: boolean;
  /** Compact removes icon container */
  compact?: boolean;
}

export default function ListItem({
  iconBg, icon, title, subtitle, rightLabel, rightIcon,
  showChevron = true, onPress, disabled, style, divider, compact,
}: ListItemProps) {
  const { scale, onPressIn, onPressOut, animStyle } = usePressScale(0.98);

  const inner = (
    <View style={[styles.inner, compact && styles.innerCompact, style]}>
      {/* Left */}
      {icon && (
        <View style={[
          styles.iconWrap,
          compact ? styles.iconCompact : styles.iconFull,
          iconBg ? { backgroundColor: iconBg } : styles.iconDefault,
        ]}>
          {icon}
        </View>
      )}

      {/* Content */}
      <View style={styles.content}>
        <Text
          style={[styles.title, disabled && styles.disabled]}
          numberOfLines={1}
          accessibilityRole="text"
        >
          {title}
        </Text>
        {subtitle && (
          <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text>
        )}
      </View>

      {/* Right */}
      <View style={styles.right}>
        {rightLabel && (
          <Text style={styles.rightLabel}>{rightLabel}</Text>
        )}
        {rightIcon ?? (onPress && showChevron && (
          <ChevronRight size={16} color={Colors.textLight} />
        ))}
      </View>
    </View>
  );

  if (!onPress) {
    return (
      <>
        {inner}
        {divider && <View style={styles.divider} />}
      </>
    );
  }

  return (
    <>
      <Animated.View style={animStyle}>
        <TouchableOpacity
          onPress={onPress}
          onPressIn={onPressIn}
          onPressOut={onPressOut}
          disabled={disabled}
          activeOpacity={1}
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityHint={subtitle}
          accessibilityState={{ disabled }}
        >
          {inner}
        </TouchableOpacity>
      </Animated.View>
      {divider && <View style={styles.divider} />}
    </>
  );
}

const styles = StyleSheet.create({
  inner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Spacing.md,
    minHeight: Layout.listItemHeight,
    gap: Spacing.md,
  },
  innerCompact: { minHeight: 44 },
  iconWrap: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: Radius.sm,
  },
  iconFull: { width: 40, height: 40 },
  iconCompact: { width: 32, height: 32 },
  iconDefault: { backgroundColor: Colors.surface },
  content: { flex: 1, gap: 2 },
  title: { ...Typography.bodyMedium, color: Colors.text },
  subtitle: { ...Typography.caption, color: Colors.textMuted },
  disabled: { color: Colors.textDisabled },
  right: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
  rightLabel: { ...Typography.bodySmallMedium, color: Colors.textMuted },
  divider: {
    height: 1,
    backgroundColor: Colors.divider,
    marginLeft: Spacing.md + 40 + Spacing.md,
  },
});
