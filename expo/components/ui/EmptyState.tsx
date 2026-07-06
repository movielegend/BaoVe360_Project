/**
 * EmptyState — standardized empty-state component.
 * Each domain has a preset accessible via EmptyState.Task, .Attendance, etc.
 */
import React from "react";
import { View, Text, StyleSheet, ViewStyle } from "react-native";
import { Colors, Spacing, Typography, Shadow } from "@/constants/theme";
import Button from "./Button";
import {
  ClipboardList, Clock, Wallet, BookOpen, Bell,
  FileText, Package, Users, AlertCircle, Wifi, WifiOff, Search,
  ShieldAlert, Calendar, BarChart2,
} from "lucide-react-native";

interface EmptyStateProps {
  icon?: React.ReactNode;
  title?: string;
  description?: string;
  action?: { label: string; onPress: () => void };
  secondaryAction?: { label: string; onPress: () => void };
  style?: ViewStyle;
  /** compact = less vertical padding */
  compact?: boolean;
}

export default function EmptyState({
  icon, title, description, action, secondaryAction, style, compact,
}: EmptyStateProps) {
  return (
    <View style={[styles.container, compact && styles.compact, style]}>
      {icon && (
        <View style={styles.iconWrap}>{icon}</View>
      )}
      {title && (
        <Text style={styles.title} accessibilityRole="header">{title}</Text>
      )}
      {description && (
        <Text style={styles.desc}>{description}</Text>
      )}
      {(action || secondaryAction) && (
        <View style={styles.actions}>
          {action && (
            <Button
              label={action.label}
              onPress={action.onPress}
              variant="primary"
              size="md"
            />
          )}
          {secondaryAction && (
            <Button
              label={secondaryAction.label}
              onPress={secondaryAction.onPress}
              variant="outline"
              size="md"
            />
          )}
        </View>
      )}
    </View>
  );
}

// ── Domain presets ────────────────────────────────────────────────────
function makePreset(
  icon: React.ReactNode,
  title: string,
  description: string,
) {
  return function Preset(props: Omit<EmptyStateProps, "icon" | "title" | "description">) {
    return <EmptyState icon={icon} title={title} description={description} {...props} />;
  };
}

const iconSize = 48;
const iconColor = Colors.textLight;

EmptyState.Task = makePreset(
  <ClipboardList size={iconSize} color={iconColor} strokeWidth={1.5} />,
  "Chưa có công việc",
  "Công việc được giao sẽ hiển thị tại đây.",
);

EmptyState.Attendance = makePreset(
  <Clock size={iconSize} color={iconColor} strokeWidth={1.5} />,
  "Chưa có dữ liệu chấm công",
  "Dữ liệu chấm công sẽ xuất hiện sau khi bạn vào ca.",
);

EmptyState.Payroll = makePreset(
  <Wallet size={iconSize} color={iconColor} strokeWidth={1.5} />,
  "Chưa có phiếu lương",
  "Phiếu lương tháng này chưa được tạo.",
);

EmptyState.Learning = makePreset(
  <BookOpen size={iconSize} color={iconColor} strokeWidth={1.5} />,
  "Chưa có khóa học",
  "Các khóa đào tạo sẽ được cập nhật tại đây.",
);

EmptyState.Notification = makePreset(
  <Bell size={iconSize} color={iconColor} strokeWidth={1.5} />,
  "Không có thông báo",
  "Bạn đã đọc tất cả thông báo.",
);

EmptyState.Request = makePreset(
  <FileText size={iconSize} color={iconColor} strokeWidth={1.5} />,
  "Chưa có yêu cầu",
  "Các yêu cầu nghỉ phép / OT sẽ hiển thị ở đây.",
);

EmptyState.Equipment = makePreset(
  <Package size={iconSize} color={iconColor} strokeWidth={1.5} />,
  "Chưa có tài sản",
  "Tài sản được cấp phát sẽ hiển thị tại đây.",
);

EmptyState.Schedule = makePreset(
  <Calendar size={iconSize} color={iconColor} strokeWidth={1.5} />,
  "Chưa có ca làm việc",
  "Lịch ca sẽ được xếp và hiển thị tại đây.",
);

EmptyState.Team = makePreset(
  <Users size={iconSize} color={iconColor} strokeWidth={1.5} />,
  "Chưa có thành viên",
  "Nhân viên chưa được thêm vào bộ phận này.",
);

EmptyState.Search = makePreset(
  <Search size={iconSize} color={iconColor} strokeWidth={1.5} />,
  "Không tìm thấy kết quả",
  "Thử tìm kiếm với từ khóa khác.",
);

EmptyState.Offline = makePreset(
  <WifiOff size={iconSize} color={Colors.warning} strokeWidth={1.5} />,
  "Không có kết nối mạng",
  "Vui lòng kiểm tra kết nối internet và thử lại.",
);

EmptyState.Error = makePreset(
  <AlertCircle size={iconSize} color={Colors.danger} strokeWidth={1.5} />,
  "Đã xảy ra lỗi",
  "Không thể tải dữ liệu. Kéo xuống để thử lại.",
);

EmptyState.Report = makePreset(
  <BarChart2 size={iconSize} color={iconColor} strokeWidth={1.5} />,
  "Chưa có báo cáo",
  "Báo cáo sẽ được tổng hợp tại đây.",
);

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.xxl,
    paddingHorizontal: Spacing.xl,
    gap: Spacing.md,
  },
  compact: {
    paddingVertical: Spacing.xl,
  },
  iconWrap: {
    opacity: 0.6,
    marginBottom: Spacing.xs,
  },
  title: {
    ...Typography.h4,
    color: Colors.text,
    textAlign: "center",
  },
  desc: {
    ...Typography.bodySmall,
    color: Colors.textMuted,
    textAlign: "center",
    lineHeight: 20,
  },
  actions: {
    marginTop: Spacing.sm,
    gap: Spacing.sm,
    alignItems: "center",
    width: "100%",
  },
});
