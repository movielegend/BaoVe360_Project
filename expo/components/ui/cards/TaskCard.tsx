/**
 * TaskCard — work item summary card (Work V2).
 * Compact variant for lists; full variant for dashboards.
 */
import React from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ViewStyle,
} from "react-native";
import { Colors, Spacing, Radius, Typography, Shadow } from "@/constants/theme";
import Avatar from "../Avatar";
import Badge from "../Badge";
import ProgressBar from "../ProgressBar";
import { Clock, CheckSquare, AlertTriangle } from "lucide-react-native";
import { Animated } from "react-native";
import { usePressScale } from "@/utils/animations";

export type TaskStatus = "pending" | "accepted" | "in_progress" | "review" | "done" | "cancelled";
export type TaskPriority = "low" | "medium" | "high" | "critical";

const STATUS_META: Record<TaskStatus, { label: string; variant: any }> = {
  pending:     { label: "Chờ nhận",   variant: "warning"   },
  accepted:    { label: "Đã nhận",    variant: "info"      },
  in_progress: { label: "Đang làm",   variant: "primary"   },
  review:      { label: "Chờ duyệt",  variant: "secondary" },
  done:        { label: "Hoàn thành", variant: "success"   },
  cancelled:   { label: "Đã huỷ",     variant: "neutral"   },
};

const PRIORITY_COLOR: Record<TaskPriority, string> = {
  low: Colors.success, medium: Colors.warning,
  high: Colors.danger, critical: "#7C3AED",
};

export interface TaskItem {
  id: number | string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeName?: string;
  deadline?: string;
  progress?: number; // 0–1
  subtaskTotal?: number;
  subtaskDone?: number;
  type?: string;
  isOverdue?: boolean;
}

interface TaskCardProps {
  item: TaskItem;
  onPress?: () => void;
  style?: ViewStyle;
  compact?: boolean;
}

export default function TaskCard({ item, onPress, style, compact }: TaskCardProps) {
  const { animStyle, onPressIn, onPressOut } = usePressScale(0.98);
  const meta = STATUS_META[item.status] ?? STATUS_META.pending;

  const inner = (
    <View style={[styles.card, compact && styles.compact, style]}>
      {/* Priority bar */}
      <View style={[styles.priorityBar, { backgroundColor: PRIORITY_COLOR[item.priority] }]} />

      <View style={styles.body}>
        {/* Row 1 */}
        <View style={styles.row1}>
          {item.type && (
            <View style={styles.typeChip}>
              <Text style={styles.typeTxt}>{item.type}</Text>
            </View>
          )}
          <Badge label={meta.label} variant={meta.variant} size="sm" />
          {item.isOverdue && <Badge label="Trễ" variant="danger" size="sm" dot />}
        </View>

        {/* Title */}
        <Text style={styles.title} numberOfLines={2}>{item.title}</Text>

        {/* Description — full variant only */}
        {!compact && item.description && (
          <Text style={styles.desc} numberOfLines={2}>{item.description}</Text>
        )}

        {/* Progress */}
        {item.progress !== undefined && !compact && (
          <ProgressBar progress={item.progress} height={4} animated />
        )}

        {/* Footer */}
        <View style={styles.footer}>
          {/* Assignee */}
          {item.assigneeName && (
            <View style={styles.assignee}>
              <Avatar name={item.assigneeName} size="xs" />
              <Text style={styles.assigneeName} numberOfLines={1}>{item.assigneeName}</Text>
            </View>
          )}

          {/* Subtasks */}
          {item.subtaskTotal !== undefined && item.subtaskTotal > 0 && (
            <View style={styles.metaChip}>
              <CheckSquare size={11} color={Colors.textMuted} />
              <Text style={styles.metaTxt}>
                {item.subtaskDone ?? 0}/{item.subtaskTotal}
              </Text>
            </View>
          )}

          {/* Deadline */}
          {item.deadline && (
            <View style={styles.metaChip}>
              {item.isOverdue
                ? <AlertTriangle size={11} color={Colors.danger} />
                : <Clock size={11} color={Colors.textMuted} />}
              <Text style={[styles.metaTxt, item.isOverdue && { color: Colors.danger }]}>
                {item.deadline}
              </Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );

  if (!onPress) return inner;

  return (
    <Animated.View style={animStyle}>
      <TouchableOpacity
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        activeOpacity={1}
        accessibilityRole="button"
        accessibilityLabel={item.title}
      >
        {inner}
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    flexDirection: "row",
    overflow: "hidden",
    ...Shadow.sm,
  },
  compact: {},
  priorityBar: { width: 4, minHeight: 72 },
  body: { flex: 1, padding: Spacing.md, gap: Spacing.xs },
  row1: { flexDirection: "row", alignItems: "center", gap: Spacing.xs, flexWrap: "wrap" },
  typeChip: {
    paddingHorizontal: Spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: Colors.surface,
  },
  typeTxt: { ...Typography.caption, color: Colors.textMuted, fontWeight: "600" },
  title:   { ...Typography.bodyMedium, color: Colors.text, lineHeight: 21, fontWeight: "700" },
  desc:    { ...Typography.bodySmall, color: Colors.textMuted, lineHeight: 18 },
  footer:  { flexDirection: "row", alignItems: "center", gap: Spacing.sm, marginTop: 2, flexWrap: "wrap" },
  assignee: { flexDirection: "row", alignItems: "center", gap: 4, flex: 1 },
  assigneeName: { ...Typography.caption, color: Colors.textMuted, flex: 1 },
  metaChip: { flexDirection: "row", alignItems: "center", gap: 3 },
  metaTxt:  { ...Typography.caption, color: Colors.textMuted, fontWeight: "500" },
});
