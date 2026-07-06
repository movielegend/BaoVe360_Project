/**
 * FAB — Floating Action Button.
 * Animated entrance (slide-up + fade). Press scale feedback.
 * Supports mini, regular, and extended variants.
 */
import React, { useEffect, useRef } from "react";
import {
  View, Text, TouchableOpacity, Animated, StyleSheet, ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Colors, Radius, Spacing, Shadow, Typography, ZIndex, Animation } from "@/constants/theme";
import { Plus } from "lucide-react-native";
import { usePressScale } from "@/utils/animations";

type FABSize    = "mini" | "regular" | "extended";
type FABVariant = "primary" | "secondary" | "danger" | "neutral";

const BG_MAP: Record<FABVariant, string> = {
  primary:   Colors.primary,
  secondary: Colors.secondary,
  danger:    Colors.danger,
  neutral:   Colors.card,
};
const FG_MAP: Record<FABVariant, string> = {
  primary:   "#fff",
  secondary: "#fff",
  danger:    "#fff",
  neutral:   Colors.text,
};
const SHADOW_MAP: Record<FABVariant, any> = {
  primary:   Shadow.primary,
  secondary: Shadow.secondary,
  danger:    { ...Shadow.md, shadowColor: Colors.danger },
  neutral:   Shadow.md,
};

interface FABProps {
  onPress: () => void;
  icon?: React.ReactNode;
  label?: string;
  size?: FABSize;
  variant?: FABVariant;
  /** Override background color */
  color?: string;
  /** Position from bottom (default = 24) */
  bottom?: number;
  /** Position from right (default = 24) */
  right?: number;
  style?: ViewStyle;
  visible?: boolean;
  accessibilityLabel?: string;
}

export default function FAB({
  onPress, icon, label, size = "regular",
  variant = "primary", color, bottom = 24, right = 24,
  style, visible = true, accessibilityLabel,
}: FABProps) {
  const insets = useSafeAreaInsets();
  const { scale, onPressIn, onPressOut, animStyle: pressAnim } = usePressScale(0.92);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: Animation.normal, easing: Animation.easeOut, useNativeDriver: true }),
        Animated.spring(translateY, { toValue: 0, ...Animation.springSnappy }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 0, duration: Animation.fast, useNativeDriver: true }),
        Animated.timing(translateY, { toValue: 20, duration: Animation.fast, useNativeDriver: true }),
      ]).start();
    }
  }, [visible]);

  const bg = color ?? BG_MAP[variant];
  const fg = FG_MAP[variant];
  const sh = SHADOW_MAP[variant];

  const dimMap = { mini: 40, regular: 56, extended: 56 };
  const dimSize = dimMap[size];

  return (
    <Animated.View
      style={[
        styles.wrap,
        {
          bottom: bottom + insets.bottom,
          right,
          opacity,
          transform: [{ translateY }, ...(pressAnim.transform ?? [])],
        },
        style,
      ]}
      pointerEvents={visible ? "auto" : "none"}
    >
      <TouchableOpacity
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        activeOpacity={1}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label ?? "FAB"}
        style={[
          styles.btn,
          sh,
          {
            backgroundColor: bg,
            height: dimSize,
            borderRadius: size === "extended" ? Radius.full : dimSize / 2,
            paddingHorizontal: size === "extended" ? Spacing.lg : 0,
            minWidth: dimSize,
          },
        ]}
      >
        {icon ?? <Plus size={24} color={fg} strokeWidth={2.5} />}
        {label && size === "extended" && (
          <Text style={[styles.extLabel, { color: fg }]}>{label}</Text>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    zIndex: ZIndex.fab,
  },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
  },
  extLabel: {
    ...Typography.bodySemiBold,
    fontWeight: "700",
  },
});
