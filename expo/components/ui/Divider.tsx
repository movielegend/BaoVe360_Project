/**
 * Divider — horizontal or vertical separator line.
 * Supports optional label centered in the line.
 */
import React from "react";
import { View, Text, StyleSheet, ViewStyle } from "react-native";
import { Colors, Spacing, Typography } from "@/constants/theme";

interface DividerProps {
  label?: string;
  orientation?: "horizontal" | "vertical";
  color?: string;
  thickness?: number;
  style?: ViewStyle;
  labelStyle?: object;
}

export default function Divider({
  label, orientation = "horizontal", color = Colors.divider,
  thickness = 1, style, labelStyle,
}: DividerProps) {
  if (orientation === "vertical") {
    return (
      <View style={[{ width: thickness, backgroundColor: color, alignSelf: "stretch" }, style]} />
    );
  }

  if (label) {
    return (
      <View style={[styles.withLabel, style]}>
        <View style={[styles.line, { backgroundColor: color, height: thickness }]} />
        <Text style={[styles.label, labelStyle]}>{label}</Text>
        <View style={[styles.line, { backgroundColor: color, height: thickness }]} />
      </View>
    );
  }

  return (
    <View style={[{ height: thickness, backgroundColor: color }, style]} />
  );
}

const styles = StyleSheet.create({
  withLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  line: { flex: 1 },
  label: {
    ...Typography.caption,
    color: Colors.textMuted,
    paddingHorizontal: Spacing.xs,
  },
});
