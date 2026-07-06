/**
 * Chip / Tag / Pill — versatile label component.
 * Supports selectable, dismissible, outlined modes.
 */
import React from "react";
import {
  View, Text, TouchableOpacity, Animated, StyleSheet, ViewStyle,
} from "react-native";
import { Colors, Spacing, Radius, Typography, HitSlop } from "@/constants/theme";
import { X } from "lucide-react-native";
import { usePressScale } from "@/utils/animations";

type ChipVariant = "filled" | "outlined" | "ghost";
type ChipColor   = "primary" | "secondary" | "success" | "warning" | "danger" | "info" | "neutral";

const BG: Record<ChipColor, string> = {
  primary: Colors.primaryLight, secondary: Colors.secondaryLight,
  success: Colors.successLight, warning: Colors.warningLight,
  danger: Colors.dangerLight,  info: Colors.infoLight, neutral: Colors.surface,
};
const FG: Record<ChipColor, string> = {
  primary: Colors.primary, secondary: Colors.secondary,
  success: Colors.success, warning: Colors.warning,
  danger: Colors.danger,   info: Colors.info, neutral: Colors.textMuted,
};

interface ChipProps {
  label: string;
  color?: ChipColor;
  variant?: ChipVariant;
  selected?: boolean;
  onPress?: () => void;
  onDismiss?: () => void;
  leftIcon?: React.ReactNode;
  disabled?: boolean;
  style?: ViewStyle;
  /** pill = fully-rounded, default = Radius.md */
  pill?: boolean;
}

export default function Chip({
  label, color = "neutral", variant = "filled",
  selected, onPress, onDismiss, leftIcon, disabled, style, pill = false,
}: ChipProps) {
  const { scale, onPressIn, onPressOut, animStyle } = usePressScale(0.95);
  const c = selected ? "primary" : color;
  const radius = pill ? Radius.full : Radius.md;

  const bg =
    variant === "outlined" ? "transparent" :
    variant === "ghost"    ? "transparent" : BG[c];

  const borderColor =
    variant === "filled"   ? "transparent" :
    variant === "outlined" ? FG[c] : "transparent";

  const content = (
    <View style={[
      styles.chip,
      { backgroundColor: bg, borderColor, borderRadius: radius },
      (variant === "outlined") && styles.bordered,
      disabled && styles.disabled,
      style,
    ]}>
      {leftIcon && <View style={styles.leftIcon}>{leftIcon}</View>}
      <Text style={[styles.label, { color: FG[c] }, disabled && styles.labelDisabled]}>
        {label}
      </Text>
      {onDismiss && (
        <TouchableOpacity
          onPress={onDismiss}
          hitSlop={HitSlop.standard}
          style={styles.dismiss}
          disabled={disabled}
          accessibilityLabel={`Xóa ${label}`}
        >
          <X size={12} color={FG[c]} />
        </TouchableOpacity>
      )}
    </View>
  );

  if (!onPress) return content;

  return (
    <Animated.View style={animStyle}>
      <TouchableOpacity
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={disabled}
        activeOpacity={1}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
      >
        {content}
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: Spacing.md - 4,
    paddingVertical: Spacing.xs + 2,
    gap: Spacing.xs,
  },
  bordered: { borderWidth: 1.5 },
  label: { ...Typography.caption, fontWeight: "600" },
  labelDisabled: { color: Colors.textDisabled },
  disabled: { opacity: 0.5 },
  leftIcon: {},
  dismiss: { marginLeft: 2 },
});
