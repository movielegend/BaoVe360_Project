/**
 * Switch — Animated toggle. Min touch target 44pt.
 * Visually identical to iOS switch but works cross-platform.
 */
import React, { useRef, useEffect } from "react";
import {
  View, Text, TouchableOpacity, Animated, StyleSheet, ViewStyle,
} from "react-native";
import { Colors, Spacing, Animation, HitSlop, Typography } from "@/constants/theme";

interface SwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  label?: string;
  subtitle?: string;
  labelPosition?: "left" | "right";
  color?: string;
  style?: ViewStyle;
  accessibilityLabel?: string;
}

const TRACK_W = 50;
const TRACK_H = 28;
const THUMB_SIZE = 22;
const THUMB_PAD = 3;

export default function Switch({
  value, onValueChange, disabled, label, subtitle,
  labelPosition = "left", color = Colors.primary, style, accessibilityLabel,
}: SwitchProps) {
  const translateX = useRef(new Animated.Value(value ? TRACK_W - THUMB_SIZE - THUMB_PAD * 2 : 0)).current;
  const trackColor = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(translateX, {
        toValue: value ? TRACK_W - THUMB_SIZE - THUMB_PAD * 2 : 0,
        ...Animation.springSnappy,
      }),
      Animated.timing(trackColor, {
        toValue: value ? 1 : 0,
        duration: Animation.fast,
        useNativeDriver: false,
      }),
    ]).start();
  }, [value]);

  const bgInterp = trackColor.interpolate({
    inputRange: [0, 1],
    outputRange: [Colors.border, color],
  });

  const track = (
    <Animated.View style={[styles.track, { backgroundColor: bgInterp }, disabled && styles.trackDisabled]}>
      <Animated.View style={[styles.thumb, { transform: [{ translateX }] }]} />
    </Animated.View>
  );

  const labelBlock = (label || subtitle) ? (
    <View style={styles.labelBlock}>
      {label    && <Text style={[styles.label,    disabled && styles.textDisabled]}>{label}</Text>}
      {subtitle && <Text style={[styles.subtitle, disabled && styles.textDisabled]}>{subtitle}</Text>}
    </View>
  ) : null;

  return (
    <TouchableOpacity
      onPress={() => !disabled && onValueChange(!value)}
      style={[styles.row, style]}
      hitSlop={HitSlop.standard}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: value, disabled }}
    >
      {labelPosition === "left" && labelBlock}
      {track}
      {labelPosition === "right" && labelBlock}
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
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    padding: THUMB_PAD,
    justifyContent: "center",
  },
  trackDisabled: { opacity: 0.4 },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  labelBlock: { flex: 1, gap: 2 },
  label: { ...Typography.bodyMedium, color: Colors.text },
  subtitle: { ...Typography.caption, color: Colors.textMuted },
  textDisabled: { color: Colors.textDisabled },
});
