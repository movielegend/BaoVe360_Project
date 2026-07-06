/**
 * NotificationCard — notification list item.
 * Shows icon, title, body, timestamp, unread dot.
 */
import React from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ViewStyle,
} from "react-native";
import { Colors, Spacing, Radius, Typography, Shadow } from "@/constants/theme";
import Avatar from "../Avatar";
import { Bell, CheckCircle2, AlertTriangle, Info, Clock } from "lucide-react-native";
import { Animated } from "react-native";
import { usePressScale } from "@/utils/animations";

export type NotifType = "info" | "success" | "warning" | "danger" | "task" | "system";

const TYPE_META: Record<NotifType, { icon: any; color: string; bg: string }> = {
  info:    { icon: Info,          color: Colors.info,      bg: Colors.infoLight     },
  success: { icon: CheckCircle2,  color: Colors.success,   bg: Colors.successLight  },
  warning: { icon: AlertTriangle, color: Colors.warning,   bg: Colors.warningLight  },
  danger:  { icon: AlertTriangle, color: Colors.danger,    bg: Colors.dangerLight   },
  task:    { icon: CheckCircle2,  color: Colors.primary,   bg: Colors.primaryLight  },
  system:  { icon: Bell,          color: Colors.secondary, bg: Colors.secondaryLight},
};

export interface NotificationItem {
  id: number | string;
  type: NotifType;
  title: string;
  body: string;
  timestamp: string;
  isRead?: boolean;
  senderName?: string;
  actionLabel?: string;
}

interface NotificationCardProps {
  item: NotificationItem;
  onPress?: () => void;
  onAction?: () => void;
  style?: ViewStyle;
}

export default function NotificationCard({ item, onPress, onAction, style }: NotificationCardProps) {
  const { animStyle, onPressIn, onPressOut } = usePressScale(0.99);
  const meta = TYPE_META[item.type] ?? TYPE_META.info;
  const Icon = meta.icon;

  const inner = (
    <View style={[
      styles.card,
      !item.isRead && styles.unread,
      style,
    ]}>
      {/* Unread indicator */}
      {!item.isRead && <View style={styles.unreadDot} />}

      {/* Icon */}
      <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
        <Icon size={20} color={meta.color} strokeWidth={1.8} />
      </View>

      {/* Content */}
      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
          <Text style={styles.ts}>{item.timestamp}</Text>
        </View>
        <Text style={styles.body} numberOfLines={2}>{item.body}</Text>
        {item.actionLabel && onAction && (
          <TouchableOpacity onPress={onAction} style={styles.actionBtn}>
            <Text style={styles.actionTxt}>{item.actionLabel}</Text>
          </TouchableOpacity>
        )}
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
        accessibilityState={{ selected: !item.isRead }}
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
    alignItems: "flex-start",
    padding: Spacing.md,
    gap: Spacing.md,
    ...Shadow.xs,
    position: "relative",
  },
  unread: {
    backgroundColor: Colors.primaryLight + "40",
    borderLeftWidth: 3,
    borderLeftColor: Colors.primary,
    borderRadius: Radius.lg,
  },
  unreadDot: {
    position: "absolute",
    top: Spacing.md,
    right: Spacing.md,
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: Colors.primary,
  },
  iconWrap: {
    width: 44, height: 44, borderRadius: Radius.md,
    alignItems: "center", justifyContent: "center",
    flexShrink: 0,
  },
  content: { flex: 1, gap: 3 },
  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: Spacing.sm,
  },
  title: { ...Typography.bodyMedium, color: Colors.text, flex: 1, fontWeight: "600" },
  ts:    { ...Typography.caption, color: Colors.textMuted },
  body:  { ...Typography.bodySmall, color: Colors.textMuted, lineHeight: 18 },
  actionBtn: { alignSelf: "flex-start", marginTop: 4 },
  actionTxt: { ...Typography.bodySmallMedium, color: Colors.primary, fontWeight: "600" },
});
