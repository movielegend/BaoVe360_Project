/**
 * SegmentedControl — animated pill selector.
 * Works like iOS native segmented control.
 * Uses Animated for 60fps indicator slide.
 */
import React, { useRef, useEffect, useState, useCallback } from "react";
import {
  View, Text, TouchableOpacity, Animated, StyleSheet,
  LayoutChangeEvent, ViewStyle,
} from "react-native";
import { Colors, Spacing, Radius, Typography, Animation, Shadow } from "@/constants/theme";

interface Segment {
  key: string;
  label: string;
  icon?: React.ReactNode;
}

interface SegmentedControlProps {
  segments: Segment[];
  selectedKey: string;
  onChange: (key: string) => void;
  style?: ViewStyle;
  /** filled = gray track (default), outline = bordered */
  variant?: "filled" | "outline";
}

export default function SegmentedControl({
  segments, selectedKey, onChange, style, variant = "filled",
}: SegmentedControlProps) {
  const selectedIndex = segments.findIndex(s => s.key === selectedKey);
  const [containerWidth, setContainerWidth] = useState(0);
  const indicatorX = useRef(new Animated.Value(0)).current;
  const segWidth = containerWidth > 0 ? (containerWidth - Spacing.xs * 2) / segments.length : 0;

  useEffect(() => {
    if (segWidth <= 0) return;
    Animated.spring(indicatorX, {
      toValue: selectedIndex * segWidth,
      ...Animation.springSnappy,
    }).start();
  }, [selectedIndex, segWidth]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    setContainerWidth(e.nativeEvent.layout.width);
  }, []);

  return (
    <View
      style={[
        styles.track,
        variant === "outline" && styles.trackOutline,
        style,
      ]}
      onLayout={onLayout}
    >
      {/* Sliding indicator */}
      {segWidth > 0 && (
        <Animated.View
          style={[
            styles.indicator,
            { width: segWidth - Spacing.xs, transform: [{ translateX: indicatorX }] },
          ]}
        />
      )}

      {/* Segment buttons */}
      {segments.map((seg, i) => {
        const isSelected = seg.key === selectedKey;
        return (
          <TouchableOpacity
            key={seg.key}
            style={styles.segment}
            onPress={() => onChange(seg.key)}
            activeOpacity={0.7}
            accessibilityRole="tab"
            accessibilityLabel={seg.label}
            accessibilityState={{ selected: isSelected }}
          >
            {seg.icon && <View style={styles.segIcon}>{seg.icon}</View>}
            <Text style={[styles.segLabel, isSelected && styles.segLabelActive]}>
              {seg.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.xs,
    position: "relative",
  },
  trackOutline: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: Colors.border,
  },
  indicator: {
    position: "absolute",
    top: Spacing.xs,
    left: Spacing.xs,
    bottom: Spacing.xs,
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    ...Shadow.sm,
  },
  segment: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.sm - 2,
    gap: Spacing.xs,
    minHeight: 36,
    zIndex: 1,
  },
  segIcon: {},
  segLabel: {
    ...Typography.bodySmallMedium,
    color: Colors.textMuted,
    fontWeight: "600",
  },
  segLabelActive: {
    color: Colors.text,
    fontWeight: "700",
  },
});
