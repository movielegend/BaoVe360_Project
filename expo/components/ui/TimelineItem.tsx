/**
 * TimelineItem — vertical timeline row for work history, activity log.
 * Connector line drawn via absolute positioned View.
 */
import React from "react";
import { View, Text, StyleSheet, ViewStyle } from "react-native";
import { Colors, Spacing, Radius, Typography, Shadow } from "@/constants/theme";

type TimelineStatus = "done" | "active" | "pending" | "error";

const DOT_COLOR: Record<TimelineStatus, string> = {
  done:    Colors.success,
  active:  Colors.primary,
  pending: Colors.textLight,
  error:   Colors.danger,
};

interface TimelineItemProps {
  /** Main content */
  title: string;
  subtitle?: string;
  timestamp?: string;
  /** Dot */
  status?: TimelineStatus;
  dotIcon?: React.ReactNode;
  /** Whether to draw the connecting line below */
  hasConnector?: boolean;
  /** Optional card body inside the item */
  body?: React.ReactNode;
  style?: ViewStyle;
}

export default function TimelineItem({
  title, subtitle, timestamp, status = "pending",
  dotIcon, hasConnector = true, body, style,
}: TimelineItemProps) {
  const dotColor = DOT_COLOR[status];

  return (
    <View style={[styles.row, style]}>
      {/* Left: dot + connector */}
      <View style={styles.left}>
        <View style={[styles.dot, { backgroundColor: dotColor, borderColor: dotColor + "33" }]}>
          {dotIcon ?? <View style={[styles.dotInner, { backgroundColor: dotColor }]} />}
        </View>
        {hasConnector && <View style={[styles.connector, { backgroundColor: Colors.border }]} />}
      </View>

      {/* Right: content */}
      <View style={styles.right}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          {timestamp && <Text style={styles.ts}>{timestamp}</Text>}
        </View>
        {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
        {body && <View style={styles.body}>{body}</View>}
        <View style={{ height: hasConnector ? Spacing.lg : Spacing.sm }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: Spacing.md,
  },
  left: {
    alignItems: "center",
    width: 24,
  },
  dot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.card,
    zIndex: 1,
  },
  dotInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  connector: {
    width: 2,
    flex: 1,
    marginTop: 2,
  },
  right: { flex: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: Spacing.sm,
    marginTop: 2,
  },
  title: { ...Typography.bodyMedium, color: Colors.text, flex: 1 },
  ts:    { ...Typography.caption, color: Colors.textMuted },
  subtitle: { ...Typography.bodySmall, color: Colors.textMuted, marginTop: 2 },
  body: {
    marginTop: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.sm,
  },
});
