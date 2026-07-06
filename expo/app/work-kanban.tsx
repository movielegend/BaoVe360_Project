import React, { useState, useMemo, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, FlatList, Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useWorkKanban } from "@/hooks/work/useWorkKanban";
import { Colors, Typography, Spacing, Radius, Shadow } from "@/constants/theme";
import {
  STATUS_META, PRIORITY_META, TYPE_META, getDeadlineInfo,
} from "@/utils/workHelpers";
import type { WorkItemSummary, WorkStatus, WorkType } from "@/services/workService";
import {
  ArrowLeft, Columns, Clock, AlertTriangle, Users, Zap,
  AlertCircle,
} from "lucide-react-native";

// ─────────────────────────────────────────────────────────
// Type filter
// ─────────────────────────────────────────────────────────
const TYPE_FILTERS: { key: WorkType | ""; label: string }[] = [
  { key: "", label: "Tất cả" },
  { key: "MANAGEMENT", label: "Ban quản lý" },
  { key: "DEPARTMENT", label: "Phòng ban" },
  { key: "REQUEST",    label: "Liên phòng" },
];

// ─────────────────────────────────────────────────────────
// Kanban card
// ─────────────────────────────────────────────────────────
function KanbanCard({
  item, onPress,
}: {
  item: WorkItemSummary;
  onPress: () => void;
}) {
  const pMeta  = PRIORITY_META[item.priority];
  const dlInfo = getDeadlineInfo(item.deadline);
  const isOverdue = dlInfo.state === "overdue";
  const tMeta  = TYPE_META[item.itemType as WorkType];

  return (
    <TouchableOpacity style={[s.card, Shadow.xs]} onPress={onPress} activeOpacity={0.8}>
      {/* Priority stripe */}
      <View style={[s.cardStripe, { backgroundColor: pMeta?.color ?? Colors.textLight }]} />

      <View style={s.cardBody}>
        {/* Top row */}
        <View style={s.cardTop}>
          <Text style={s.cardCode}>{item.itemCode}</Text>
          {tMeta && (
            <View style={[s.typeTag, { backgroundColor: tMeta.color + "18" }]}>
              <Text style={[s.typeTagText, { color: tMeta.color }]}>{tMeta.label}</Text>
            </View>
          )}
        </View>

        {/* Title */}
        <Text style={s.cardTitle} numberOfLines={2}>{item.title}</Text>

        {/* Progress bar */}
        {item.progress > 0 && (
          <View style={s.progressTrack}>
            <View style={[s.progressFill, { width: `${item.progress}%` as `${number}%` }]} />
          </View>
        )}

        {/* Footer */}
        <View style={s.cardFooter}>
          {item.departmentName && (
            <View style={[s.deptChip, { borderColor: (item.departmentColor ?? Colors.secondary) + "50" }]}>
              <View style={[s.deptDot, { backgroundColor: item.departmentColor ?? Colors.secondary }]} />
              <Text style={[s.deptText, { color: item.departmentColor ?? Colors.secondary }]} numberOfLines={1}>
                {item.departmentName}
              </Text>
            </View>
          )}
          <View style={{ flex: 1 }} />
          {item.slaBreached && (
            <Zap size={11} color={Colors.danger} />
          )}
          {item.deadline && (
            <View style={[s.deadlineChip, isOverdue && s.deadlineOverdue]}>
              <Clock size={10} color={isOverdue ? Colors.danger : Colors.textMuted} />
              <Text style={[s.deadlineText, isOverdue && { color: Colors.danger }]}>
                {new Date(item.deadline).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })}
              </Text>
            </View>
          )}
        </View>

        {item.assignedToName && (
          <View style={s.assigneeRow}>
            <Users size={10} color={Colors.textLight} />
            <Text style={s.assigneeText} numberOfLines={1}>{item.assignedToName}</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

// ─────────────────────────────────────────────────────────
// Kanban column
// ─────────────────────────────────────────────────────────
function KanbanCol({
  status, label, color, bgColor, items, totalFromServer, onItemPress,
}: {
  status: WorkStatus;
  label: string;
  color: string;
  bgColor: string;
  items: WorkItemSummary[];
  totalFromServer: number;
  onItemPress: (id: number) => void;
}) {
  const visible = TERMINAL_STATUS.includes(status) ? false : true; // always visible, just for reference

  return (
    <View style={s.column}>
      {/* Column header */}
      <View style={[s.colHeader, { borderTopColor: color }]}>
        <View style={[s.colCountBadge, { backgroundColor: bgColor }]}>
          <Text style={[s.colCount, { color }]}>{items.length}</Text>
        </View>
        <Text style={s.colLabel}>{label}</Text>
      </View>

      {/* Cards */}
      <FlatList
        data={items}
        keyExtractor={it => String(it.id)}
        renderItem={({ item }) => (
          <KanbanCard item={item} onPress={() => onItemPress(item.id)} />
        )}
        scrollEnabled={false}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
        ListEmptyComponent={
          <View style={s.emptyCol}>
            <Text style={s.emptyColText}>Không có</Text>
          </View>
        }
      />
    </View>
  );
}

const TERMINAL_STATUS = ["COMPLETED", "CLOSED", "CANCELLED"];

// Columns to show in kanban (active workflow only)
const ACTIVE_STATUSES: WorkStatus[] = [
  "NEW", "ACCEPTED", "PROCESSING", "PAUSED", "WAITING_REVIEW", "REWORK",
];

// ─────────────────────────────────────────────────────────
// Main screen
// ─────────────────────────────────────────────────────────
export default function WorkKanbanScreen() {
  const router  = useRouter();
  const insets  = useSafeAreaInsets();
  const { columns, loading, refreshing, refresh, totalItems, error } = useWorkKanban();

  const [typeFilter, setTypeFilter] = useState<WorkType | "">("");

  const handleItemPress = useCallback((id: number) => {
    router.push(`/work-item-detail?id=${id}`);
  }, [router]);

  // Client-side type filter
  const filteredColumns = useMemo(() => {
    return columns
      .filter(c => ACTIVE_STATUSES.includes(c.status))
      .map(c => ({
        ...c,
        items: typeFilter
          ? c.items.filter(it => it.itemType === typeFilter)
          : c.items,
      }));
  }, [columns, typeFilter]);

  return (
    <View style={s.root}>
      {/* ── Header ── */}
      <View style={[s.header, { paddingTop: insets.top + (Platform.OS === "android" ? 8 : 0) }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={s.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ArrowLeft size={20} color={Colors.text} />
        </TouchableOpacity>
        <Columns size={18} color={Colors.secondary} />
        <Text style={s.headerTitle}>Kanban</Text>
        {totalItems > 0 && (
          <View style={s.totalBadge}>
            <Text style={s.totalText}>{totalItems}</Text>
          </View>
        )}
      </View>

      {/* ── Type filter bar ── */}
      <View style={s.filterBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.filterContent}
        >
          {TYPE_FILTERS.map(f => (
            <TouchableOpacity
              key={f.key}
              style={[s.filterChip, typeFilter === f.key && s.filterChipActive]}
              onPress={() => setTypeFilter(f.key)}
            >
              <Text style={[s.filterChipText, typeFilter === f.key && s.filterChipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* ── Board ── */}
      {error ? (
        <View style={s.center}>
          <AlertCircle size={48} color={Colors.textLight} />
          <Text style={s.errorText}>{error}</Text>
          <TouchableOpacity onPress={refresh} style={s.retryBtn}>
            <Text style={s.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={Colors.secondary}
              colors={[Colors.secondary]}
            />
          }
          contentContainerStyle={[s.board, { paddingBottom: insets.bottom + 24 }]}
        >
          {loading && !columns.length
            ? [1, 2, 3].map(i => <View key={i} style={s.skeletonCol} />)
            : filteredColumns.map(col => {
                const meta = STATUS_META[col.status];
                return (
                  <KanbanCol
                    key={col.status}
                    status={col.status}
                    label={meta?.label ?? col.status}
                    color={meta?.color ?? Colors.textMuted}
                    bgColor={meta?.bgColor ?? Colors.surface}
                    items={col.items}
                    totalFromServer={col.total}
                    onItemPress={handleItemPress}
                  />
                );
              })
          }
        </ScrollView>
      )}
    </View>
  );
}

// ─────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────
const CARD_W  = 240;
const COL_W   = CARD_W + Spacing.lg;

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },

  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.md,
    backgroundColor: Colors.card,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    ...Shadow.sm,
    zIndex: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    justifyContent: "center",
    alignItems: "center",
  },
  headerTitle: {
    flex: 1,
    ...Typography.h4,
    color: Colors.text,
  },
  totalBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Colors.secondaryLight,
  },
  totalText: {
    ...Typography.caption,
    color: Colors.secondary,
    fontWeight: "700",
  },

  // Filter bar
  filterBar: {
    backgroundColor: Colors.card,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  filterContent: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
    flexDirection: "row",
  },
  filterChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
  },
  filterChipActive: {
    backgroundColor: Colors.secondary,
  },
  filterChipText: {
    ...Typography.label,
    color: Colors.textMuted,
  },
  filterChipTextActive: {
    color: Colors.textInvert,
  },

  // Board
  board: {
    padding: Spacing.md,
    gap: Spacing.md,
    alignItems: "flex-start",
    flexDirection: "row",
  },

  // Column
  column: {
    width: COL_W,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    gap: Spacing.sm,
    minHeight: 240,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  colHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    borderTopWidth: 3,
    paddingTop: Spacing.sm,
    marginTop: -1,
    borderRadius: 1,
  },
  colCountBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    justifyContent: "center",
    alignItems: "center",
  },
  colCount: {
    ...Typography.caption,
    fontWeight: "800",
  },
  colLabel: {
    ...Typography.bodySmallMedium,
    color: Colors.text,
  },
  emptyCol: {
    paddingVertical: Spacing.lg,
    alignItems: "center",
  },
  emptyColText: {
    ...Typography.caption,
    color: Colors.textLight,
  },

  // Card
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    width: CARD_W,
    overflow: "hidden",
    flexDirection: "row",
  },
  cardStripe: {
    width: 4,
    alignSelf: "stretch",
  },
  cardBody: {
    flex: 1,
    padding: Spacing.sm,
    gap: Spacing.xs,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  cardCode: {
    flex: 1,
    ...Typography.caption,
    color: Colors.textMuted,
    fontVariant: ["tabular-nums"],
  },
  typeTag: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: Radius.xs,
  },
  typeTagText: {
    fontSize: 9,
    fontWeight: "700",
  },
  cardTitle: {
    ...Typography.bodySmallMedium,
    color: Colors.text,
    lineHeight: 17,
  },
  progressTrack: {
    height: 3,
    backgroundColor: Colors.surface,
    borderRadius: 2,
    overflow: "hidden",
  },
  progressFill: {
    height: 3,
    backgroundColor: Colors.secondary,
    borderRadius: 2,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xxs,
  },
  deptChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    borderWidth: 1,
    borderRadius: Radius.xs,
    paddingHorizontal: 4,
    paddingVertical: 1,
    maxWidth: 100,
  },
  deptDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  deptText: {
    fontSize: 9,
    fontWeight: "600",
  },
  deadlineChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: Colors.surface,
    borderRadius: Radius.xs,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  deadlineOverdue: {
    backgroundColor: Colors.dangerLight,
  },
  deadlineText: {
    fontSize: 9,
    color: Colors.textMuted,
    fontWeight: "600",
  },
  assigneeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  assigneeText: {
    ...Typography.caption,
    color: Colors.textLight,
    flex: 1,
  },

  // Skeleton
  skeletonCol: {
    width: COL_W,
    height: 300,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    opacity: 0.6,
  },

  // Error/empty
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: Spacing.md,
  },
  errorText: {
    ...Typography.body,
    color: Colors.textMuted,
    textAlign: "center",
  },
  retryBtn: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.full,
    backgroundColor: Colors.secondary,
  },
  retryText: {
    ...Typography.bodyMedium,
    color: Colors.textInvert,
  },
});
