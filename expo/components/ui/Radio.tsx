/**
 * Radio / RadioGroup — single-selection control.
 */
import React, { useRef, useEffect } from "react";
import {
  View, Text, TouchableOpacity, Animated, StyleSheet, ViewStyle,
} from "react-native";
import { Colors, Spacing, Typography, Animation, HitSlop } from "@/constants/theme";

// ── Single Radio ──────────────────────────────────────────
interface RadioProps {
  selected: boolean;
  onPress: () => void;
  label?: string;
  subtitle?: string;
  disabled?: boolean;
  color?: string;
  style?: ViewStyle;
}

export function Radio({
  selected, onPress, label, subtitle, disabled,
  color = Colors.primary, style,
}: RadioProps) {
  const scale = useRef(new Animated.Value(selected ? 1 : 0)).current;
  const border = useRef(new Animated.Value(selected ? 1 : 0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: selected ? 1 : 0,
        ...Animation.springSnappy,
      }),
      Animated.timing(border, {
        toValue: selected ? 1 : 0,
        duration: Animation.fast,
        useNativeDriver: false,
      }),
    ]).start();
  }, [selected]);

  const borderColor = border.interpolate({
    inputRange: [0, 1],
    outputRange: [Colors.border, color],
  });

  return (
    <TouchableOpacity
      onPress={() => !disabled && onPress()}
      style={[styles.row, style]}
      hitSlop={HitSlop.standard}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, disabled }}
    >
      <Animated.View style={[
        styles.outer,
        { borderColor },
        disabled && styles.disabled,
      ]}>
        <Animated.View style={[
          styles.inner,
          { backgroundColor: color, transform: [{ scale }] },
        ]} />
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

// ── RadioGroup ────────────────────────────────────────────
interface RadioOption {
  value: string;
  label: string;
  subtitle?: string;
  disabled?: boolean;
}

interface RadioGroupProps {
  options: RadioOption[];
  value: string;
  onChange: (value: string) => void;
  color?: string;
  style?: ViewStyle;
  /** card = each option in a card, plain = bare rows */
  variant?: "plain" | "card";
}

export function RadioGroup({
  options, value, onChange, color, style, variant = "plain",
}: RadioGroupProps) {
  return (
    <View style={[styles.group, style]}>
      {options.map((opt) => (
        <View
          key={opt.value}
          style={variant === "card" ? styles.optCard : undefined}
        >
          <Radio
            selected={value === opt.value}
            onPress={() => onChange(opt.value)}
            label={opt.label}
            subtitle={opt.subtitle}
            disabled={opt.disabled}
            color={color}
          />
        </View>
      ))}
    </View>
  );
}

export default Radio;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    minHeight: 44,
  },
  outer: {
    width: 22, height: 22, borderRadius: 11,
    borderWidth: 2,
    alignItems: "center", justifyContent: "center",
  },
  inner: {
    width: 11, height: 11, borderRadius: 6,
  },
  disabled: { opacity: 0.4 },
  labelBlock: { flex: 1, gap: 2 },
  label: { ...Typography.bodyMedium, color: Colors.text },
  subtitle: { ...Typography.caption, color: Colors.textMuted },
  textDisabled: { color: Colors.textDisabled },
  group: { gap: Spacing.xs },
  optCard: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderWidth: 1,
    borderColor: Colors.border,
  },
});
