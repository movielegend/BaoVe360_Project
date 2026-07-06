/**
 * SectionHeader — consistent section title with optional action link.
 * Three variants: default, card (inside a card), and subtle (muted uppercase).
 */
import React from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ViewStyle,
} from "react-native";
import { Colors, Spacing, Typography, HitSlop } from "@/constants/theme";
import { ChevronRight } from "lucide-react-native";

type Variant = "default" | "subtle" | "card";

interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  variant?: Variant;
  rightContent?: React.ReactNode;
  style?: ViewStyle;
}

export default function SectionHeader({
  title, actionLabel, onAction, variant = "default", rightContent, style,
}: SectionHeaderProps) {
  return (
    <View style={[styles.container, styles[variant], style]}>
      <Text style={[
        styles.title,
        variant === "subtle" && styles.titleSubtle,
        variant === "card"   && styles.titleCard,
      ]}>
        {title}
      </Text>

      {rightContent ?? (actionLabel && onAction ? (
        <TouchableOpacity
          onPress={onAction}
          hitSlop={HitSlop.standard}
          style={styles.action}
          accessibilityLabel={actionLabel}
          accessibilityRole="button"
        >
          <Text style={styles.actionLabel}>{actionLabel}</Text>
          <ChevronRight size={14} color={Colors.primary} />
        </TouchableOpacity>
      ) : null)}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  default: { paddingBottom: Spacing.sm },
  subtle:  { paddingBottom: Spacing.xs, paddingTop: Spacing.xs },
  card:    { paddingBottom: Spacing.sm },
  title: {
    fontSize: 17,
    fontWeight: "700",
    color: Colors.text,
    letterSpacing: -0.2,
  },
  titleSubtle: {
    ...Typography.label,
    color: Colors.textMuted,
    textTransform: "uppercase",
  },
  titleCard: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.text,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  actionLabel: {
    ...Typography.bodySmallMedium,
    color: Colors.primary,
  },
});
