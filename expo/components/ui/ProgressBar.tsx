/**
 * ProgressBar — animated horizontal progress indicator.
 * Supports determinate (0–1) and indeterminate (shimmer) modes.
 */
import React, { useEffect, useRef } from "react";
import { View, Text, Animated, StyleSheet, ViewStyle } from "react-native";
import { Colors, Spacing, Radius, Typography, Animation } from "@/constants/theme";

interface ProgressBarProps {
  /** 0–1. If undefined, shows indeterminate shimmer. */
  progress?: number;
  color?: string;
  trackColor?: string;
  height?: number;
  showLabel?: boolean;
  label?: string;
  style?: ViewStyle;
  animated?: boolean;
  /** Renders a striped pattern (decorative only) */
  striped?: boolean;
}

export default function ProgressBar({
  progress, color = Colors.primary, trackColor = Colors.surface,
  height = 8, showLabel, label, style, animated = true,
}: ProgressBarProps) {
  const widthAnim = useRef(new Animated.Value(0)).current;
  const shimmerX  = useRef(new Animated.Value(-1)).current;
  const isIndeterminate = progress === undefined;

  // Determinate animation
  useEffect(() => {
    if (isIndeterminate) return;
    const toValue = Math.max(0, Math.min(1, progress ?? 0));
    if (animated) {
      Animated.spring(widthAnim, {
        toValue,
        ...Animation.springGentle,
      }).start();
    } else {
      widthAnim.setValue(toValue);
    }
  }, [progress, animated, isIndeterminate]);

  // Indeterminate shimmer
  useEffect(() => {
    if (!isIndeterminate) return;
    Animated.loop(
      Animated.timing(shimmerX, {
        toValue: 2,
        duration: 1200,
        easing: Animation.easeInOut,
        useNativeDriver: true,
      })
    ).start();
    return () => { shimmerX.stopAnimation(); shimmerX.setValue(-1); };
  }, [isIndeterminate]);

  const pct = isIndeterminate ? 0 : Math.round((progress ?? 0) * 100);

  return (
    <View style={[styles.container, style]}>
      {(showLabel || label) && (
        <View style={styles.labelRow}>
          <Text style={styles.label}>{label ?? "Tiến độ"}</Text>
          {!isIndeterminate && showLabel && (
            <Text style={[styles.pct, { color }]}>{pct}%</Text>
          )}
        </View>
      )}

      <View style={[styles.track, { backgroundColor: trackColor, height, borderRadius: height / 2 }]}>
        {isIndeterminate ? (
          <Animated.View
            style={[
              styles.shimmer,
              {
                height,
                backgroundColor: color,
                width: "40%",
                borderRadius: height / 2,
                transform: [{ translateX: shimmerX.interpolate({
                  inputRange: [-1, 2],
                  outputRange: [-60, 300],
                }) }],
              },
            ]}
          />
        ) : (
          <Animated.View
            style={[
              styles.fill,
              {
                height,
                backgroundColor: color,
                borderRadius: height / 2,
                width: widthAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: ["0%", "100%"],
                }),
              },
            ]}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.xs },
  track: { overflow: "hidden", width: "100%" },
  fill: {},
  shimmer: { opacity: 0.85 },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  label: { ...Typography.caption, color: Colors.textMuted },
  pct: { ...Typography.caption, fontWeight: "700" },
});
