/**
 * Checkbox — Animated check with indeterminate state.
 * Touch target: ≥44pt.
 */
import React, { useRef, useEffect } from "react";
import {
  View, Text, TouchableOpacity, Animated, StyleSheet, ViewStyle,
} from "react-native";
import { Colors, Spacing, Radius, Typography, Animation, HitSlop } from "@/constants/theme";
import { Check, Minus } from "lucide-react-native";

interface CheckboxProps {
  checked: boolean;
  onPress: (next: boolean) => void;
  indeterminate?: boolean;
  label?: string;
  subtitle?: string;
  disabled?: boolean;
  color?: string;
  size?: "sm" | "md" | "lg";
  style?: ViewStyle;
}

const SIZE_MAP = { sm: 18, md: 22, lg: 26 };
const ICON_MAP = { sm: 11, md: 14, lg: 16 };

export default function Checkbox({
  checked, onPress, indeterminate, label, subtitle,
  disabled, color = Colors.primary, size = "md", style,
}: CheckboxProps) {
  const scaleAnim = useRef(new Animated.Value(checked ? 1 : 0)).current;
  const boxColor  = useRef(new Animated.Value(checked || indeterminate ? 1 : 0)).current;
  const dim = SIZE_MAP[size];
  const iconSize = ICON_MAP[size];

  useEffect(() => {
    const active = checked || !!indeterminate;
    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: active ? 1 : 0,
        ...Animation.springSnappy,
      }),
      Animated.timing(boxColor, {
        toValue: active ? 1 : 0,
        duration: Animation.fast,
        useNativeDriver: false,
      }),
    ]).start();
  }, [checked, indeterminate]);

  const bgInterp = boxColor.interpolate({
    inputRange: [0, 1],
    outputRange: [Colors.card, color],
  });
  const borderInterp = boxColor.interpolate({
    inputRange: [0, 1],
    outputRange: [Colors.border, color],
  });

  return (
    <TouchableOpacity
      onPress={() => !disabled && onPress(!checked)}
      style={[styles.row, style]}
      hitSlop={HitSlop.standard}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
    >
      <Animated.View style={[
        styles.box,
        { width: dim, height: dim, borderRadius: Radius.xs - 2, backgroundColor: bgInterp, borderColor: borderInterp },
        disabled && styles.disabled,
      ]}>
        <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
          {indeterminate
            ? <Minus size={iconSize} color="#fff" strokeWidth={3} />
            : <Check size={iconSize} color="#fff" strokeWidth={3} />}
        </Animated.View>
      </Animated.View>

      {(label || subtitle) && (
        <View style={styles.labelBlock}>
          {label    && <Text style={[styles.label,    disabled && styles.textDisabled]}>{label}</Text>}
          {subtitle && <Text style={[styles.subtitle, disabled && styles.textDisabled]}>{subtitle}</Text>}
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    minHeight: 44,
  },
  box: {
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.4 },
  labelBlock: { flex: 1, gap: 2 },
  label: { ...Typography.bodyMedium, color: Colors.text },
  subtitle: { ...Typography.caption, color: Colors.textMuted },
  textDisabled: { color: Colors.textDisabled },
});
