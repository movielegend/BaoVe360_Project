/**
 * ProgressRing — circular progress indicator using SVG-style approach
 * with animated stroke. Used for KPI cards, attendance rates, etc.
 */
import React, { useEffect, useRef } from "react";
import { View, Text, Animated, StyleSheet, ViewStyle } from "react-native";
import { Colors, Typography, Animation } from "@/constants/theme";

// Uses overlapping View + border trick for pure RN (no SVG dependency)
// For complex use cases, can be swapped with react-native-svg CircleProgress.

interface ProgressRingProps {
  /** 0–1 */
  progress: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  /** Center label — if omitted shows percentage */
  centerLabel?: string;
  centerSubLabel?: string;
  style?: ViewStyle;
  animated?: boolean;
}

export default function ProgressRing({
  progress, size = 80, strokeWidth = 7,
  color = Colors.primary, trackColor = Colors.surface,
  centerLabel, centerSubLabel, style, animated = true,
}: ProgressRingProps) {
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const pct = Math.max(0, Math.min(1, progress));
  const pctText = Math.round(pct * 100);

  const innerSize = size - strokeWidth * 2;
  const radius = innerSize / 2;

  useEffect(() => {
    if (animated) {
      Animated.spring(rotateAnim, {
        toValue: pct,
        ...Animation.springGentle,
      }).start();
    } else {
      rotateAnim.setValue(pct);
    }
  }, [pct, animated]);

  // We build the ring using two half-circle Views clipped together.
  // This avoids needing react-native-svg for this basic use case.
  const deg = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <View style={[{ width: size, height: size }, style]}>
      {/* Track */}
      <View style={[
        styles.ring,
        {
          width: size, height: size, borderRadius: size / 2,
          borderWidth: strokeWidth, borderColor: trackColor,
        },
      ]} />

      {/* Progress — right half always visible, left half rotated */}
      {pct >= 0.5 && (
        <View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, overflow: "hidden" }]}>
          <View style={[
            styles.halfLeft,
            {
              width: size, height: size,
              borderRadius: size / 2,
              borderWidth: strokeWidth,
              borderLeftColor: color,
              borderBottomColor: color,
              borderTopColor: "transparent",
              borderRightColor: "transparent",
            },
          ]} />
        </View>
      )}

      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: size / 2, overflow: "hidden", transform: [{ rotate: deg }] },
        ]}
      >
        <View style={[
          styles.halfRight,
          {
            width: size, height: size,
            borderRadius: size / 2,
            borderWidth: strokeWidth,
            borderRightColor: color,
            borderTopColor: color,
            borderLeftColor: "transparent",
            borderBottomColor: "transparent",
          },
        ]} />
      </Animated.View>

      {/* Center label */}
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        <Text style={[styles.pct, { color, fontSize: size * 0.22 }]}>
          {centerLabel ?? `${pctText}%`}
        </Text>
        {centerSubLabel && (
          <Text style={styles.sub}>{centerSubLabel}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: "absolute" },
  halfLeft: {},
  halfRight: {},
  center: {
    alignItems: "center",
    justifyContent: "center",
  },
  pct: { fontWeight: "700", letterSpacing: -0.5 },
  sub: { ...Typography.caption, color: Colors.textMuted, marginTop: 1 },
});
