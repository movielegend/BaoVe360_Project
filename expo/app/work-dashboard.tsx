import React, { useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/providers/AuthProvider";
import { useWorkDashboard } from "@/hooks/work/useWorkDashboard";
import { Colors, Typography, Spacing, Radius, Shadow } from "@/constants/theme";
import {
  STATUS_META, PRIORITY_META,
  getDeadlineInfo,
} from "@/utils/workHelpers";
import type { WorkItemSummary, DeptStat, TeamMember } from "@/services/workService";
import {
  ArrowLeft, LayoutDashboard, Columns, CalendarDays, BarChart2,
  TrendingUp, Clock, AlertTriangle,
  ChevronRight, Users, RotateCcw, AlertCircle, Zap,
  PlayCircle,
} from "lucide-react-native";

// ─────────────────────────────────────────────────────────
// Stat card
// ─────────────────────────────────────────────────────────
function StatCard({
  label, value, color, Icon, highlight,
}: {
  label: string;
  value: number;
  color: string;
  Icon: React.ElementType;
  highlight?: boolean;
}) {
  return (
    <View style={[s.statCard, highlight && { borderColor: color + "60" }, Shadow.xs]}>
      <View style={[s.statIconWrap, { backgroundColor: color + "18" }]}>
        <Icon size={18} color={color} />
      </View>
      <Text style={[s.statValue, { color: highlight ? color : Colors.text }]}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

// ─────────────────────────────────────────────────────────
// Status stacked bar
// ─────────────────────────────────────────────────────────
const STATUS_ORDER = [
  "NEW", "ACCEPTED", "PROCESSING", "PAUSED",
  "WAITING_REVIEW", "REWORK", "COMPLETED", "CLOSED", "CANCELLED",
] as const;

function StatusBreakdown({ byStatus }: { byStatus: Record<string, number> }) {
  const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  const segments = STATUS_ORDER.filter(k => (byStatus[k] ?? 0) > 0).map(k => ({
    key: k,
    count: byStatus[k] ?? 0,
    color: STATUS_META[k]?.color ?? Colors.textMuted,
    label: STATUS_META[k]?.label ?? k,
  }));

  return (
    <View style={s.statusBreak}>
      <View style={s.statusTrack}>
        {segments.map(seg => (
          <View
            key={seg.key}
            style={[s.statusSegment, { flex: seg.count, backgroundColor: seg.color }]}
          />
        ))}
      </View>
      <View style={s.statusLegend}>
        {segments.map(seg => (
          <View key={seg.key} style={s.legendItem}>
            <View style={[s.legendDot, { backgroundColor: seg.color }]} />
            <Text style={s.legendText}>{seg.label} {seg.count}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────
// Work item row
// ─────────────────────────────────────────────────────────
function WorkRow({ item, onPress }: { item: WorkItemSummary; onPress: () => void }) {
  const pMeta = PRIORITY_META[item.priority];
  const sMeta = STATUS_META[item.status];
  const dlInfo = getDeadlineInfo(item.deadline);
  const isOverdue = dlInfo.state === "overdue";
  const showDl = item.deadline != null;

  return (
    <TouchableOpacity style={[s.workRow, Shadow.xs]} onPress={onPress} activeOpacity={0.75}>
      <View style={[s.priorityBar, { backgroundColor: pMeta?.color ?? Colors.textMuted }]} />
      <View style={s.workRowBody}>
        <View style={s.workRowTop}>
          <Text style={s.workCode}>{item.itemCode}</Text>
          <View style={[s.statusPill, { backgroundColor: sMeta?.bgColor ?? Colors.surface }]}>
            <Text style={[s.statusPillText, { color: sMeta?.color ?? Colors.textMuted }]}>
              {sMeta?.label ?? item.status}
            </Text>
          </View>
        </View>
        <Text style={s.workTitle} numberOfLines={1}>{item.title}</Text>
        <View style={s.workMeta}>
          {item.assignedToName && (
            <View style={s.metaChip}>
              <Users size={10} color={Colors.textMuted} />
              <Text style={s.metaText}>{item.assignedToName}</Text>
            </View>
          )}
          {showDl && (
            <View style={s.metaChip}>
              <Clock size={10} color={isOverdue ? Colors.danger : Colors.textMuted} />
              <Text style={[s.metaText, isOverdue && { color: Colors.danger }]}>
                {dlInfo.label}
              </Text>
            </View>
          )}
        </View>
        {item.progress > 0 && (
          <View style={s.progressTrack}>
            <View style={[s.progressFill, { width: `${item.progress}%` as `${number}%` }]} />
          </View>
        )}
      </View>
      <ChevronRight size={14} color={Colors.textLight} />
    </TouchableOpacity>
  );
}

// ─────────────────────────────────────────────────────────
// Dept stat row
// ─────────────────────────────────────────────────────────
function DeptRow({ dept }: { dept: DeptStat }) {
  const pct = dept.total > 0 ? Math.round((dept.completed / dept.total) * 100) : 0;
  const dotColor = dept.color ?? Colors.secondary;
  return (
    <View style={s.deptRow}>
      <View style={[s.deptDot, { backgroundColor: dotColor }]} />
      <View style={s.deptBody}>
        <View style={s.deptTop}>
          <Text style={s.deptName}>{dept.name}</Text>
          <Text style={[s.deptPct, { color: dotColor }]}>{pct}%</Text>
        </View>
        <View style={s.deptBar}>
          <View style={[s.deptFill, { width: `${pct}%` as `${number}%`, backgroundColor: dotColor }]} />
        </View>
        <Text style={s.deptMeta}>
          {dept.total} công việc · {dept.completed} hoàn thành · {dept.inProgress} đang làm
          {dept.overdueCount > 0 ? ` · ${dept.overdueCount} quá hạn` : ""}
        </Text>
      </View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────
// Team member row
// ─────────────────────────────────────────────────────────
function TeamRow({ member, onPress }: { member: TeamMember; onPress: () => void }) {
  const initials = (member.name || member.userCode).charAt(0).toUpperCase();
  return (
    <TouchableOpacity style={[s.teamRow, Shadow.xs]} onPress={onPress} activeOpacity={0.75}>
      <View style={s.teamAvatar}>
        <Text style={s.teamAvatarText}>{initials}</Text>
      </View>
      <View style={s.teamBody}>
        <Text style={s.teamName}>{member.name || member.userCode}</Text>
        <Text style={s.teamMeta}>
          {member.totalActive} đang làm · {member.completed} hoàn thành
          {member.rework > 0 ? ` · ${member.rework} làm lại` : ""}
        </Text>
      </View>
      {member.rework > 0 && (
        <View style={s.reworkBadge}>
          <RotateCcw size={12} color={Colors.danger} />
          <Text style={s.reworkText}>{member.rework}</Text>
        </View>
      )}
      <ChevronRight size={14} color={Colors.textLight} />
    </TouchableOpacity>
  );
}

// ─────────────────────────────────────────────────────────
// Section header
// ─────────────────────────────────────────────────────────
function SectionHeader({
  title, count, accent,
}: {
  title: string;
  count?: number;
  accent?: string;
}) {
  return (
    <View style={s.sectionHeader}>
      <Text style={[s.sectionTitle, accent && { color: accent }]}>{title}</Text>
      {count !== undefined && (
        <View style={[s.countBadge, { backgroundColor: (accent ?? Colors.textMuted) + "20" }]}>
          <Text style={[s.countText, { color: accent ?? Colors.textMuted }]}>{count}</Text>
        </View>
      )}
    </View>
  );
}

// ─────────────────────────────────────────────────────────
// Main screen
// ─────────────────────────────────────────────────────────
export default function WorkDashboardScreen() {
  const router = useRouter();
  const { isAdmin, isLeader } = useAuth();
  const insets = useSafeAreaInsets();
  const { data, loading, refreshing, refresh } = useWorkDashboard();

  const role = isAdmin ? "admin" : isLeader ? "leader" : "employee";

  const goItem = useCallback((id: number) => {
    router.push(`/work-item-detail?id=${id}`);
  }, [router]);

  const stats = data?.stats;

  return (
    <View style={s.root}>
      {/* ── Header ── */}
      <View style={[s.header, { paddingTop: insets.top + (Platform.OS === "android" ? 8 : 0) }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={s.backBtn}
        >
          <ArrowLeft size={20} color={Colors.text} />
        </TouchableOpacity>

        <View style={s.headerCenter}>
          <LayoutDashboard size={18} color={Colors.secondary} />
          <Text style={s.headerTitle}>Dashboard công việc</Text>
        </View>

        <View style={s.headerActions}>
          <TouchableOpacity
            style={s.iconBtn}
            onPress={() => router.push("/work-kanban")}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Columns size={16} color={Colors.secondary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={s.iconBtn}
            onPress={() => router.push("/work-calendar")}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <CalendarDays size={16} color={Colors.secondary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.kpiBtn]}
            onPress={() => router.push("/work-kpi")}
          >
            <BarChart2 size={14} color={Colors.secondary} />
            <Text style={s.kpiBtnText}>KPI</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={s.scroll}
        contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 32 }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={Colors.secondary}
            colors={[Colors.secondary]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {loading && !data ? (
          <View style={s.skeleton}>
            {[1, 2, 3, 4].map(i => (
              <View key={i} style={s.skeletonCard} />
            ))}
          </View>
        ) : stats ? (
          <>
            {/* ── Stat grid ── */}
            <View style={s.statGrid}>
              <StatCard
                label="Tổng"
                value={stats.total}
                color={Colors.secondary}
                Icon={TrendingUp}
              />
              <StatCard
                label="Đang làm"
                value={stats.in_progress}
                color={Colors.primary}
                Icon={PlayCircle}
              />
              <StatCard
                label="Chờ duyệt"
                value={stats.waiting_review}
                color="#8B5CF6"
                Icon={Clock}
                highlight={stats.waiting_review > 0}
              />
              <StatCard
                label="Quá hạn"
                value={stats.overdue}
                color={Colors.danger}
                Icon={AlertTriangle}
                highlight={stats.overdue > 0}
              />
            </View>

            {/* ── SLA breach alert ── */}
            {stats.slaBreached > 0 && (
              <View style={s.alertBanner}>
                <Zap size={16} color={Colors.danger} />
                <Text style={s.alertText}>
                  {stats.slaBreached} yêu cầu vi phạm SLA — cần xử lý ngay
                </Text>
              </View>
            )}

            {/* ── Overdue items ── */}
            {data!.overdue.length > 0 && (
              <View style={s.section}>
                <SectionHeader
                  title="Quá hạn cần xử lý"
                  count={data!.overdue.length}
                  accent={Colors.danger}
                />
                {data!.overdue.map(item => (
                  <WorkRow key={item.id} item={item} onPress={() => goItem(item.id)} />
                ))}
              </View>
            )}

            {/* ── Dept stats (admin only) ── */}
            {role === "admin" && data!.deptStats && data!.deptStats.length > 0 && (
              <View style={s.section}>
                <SectionHeader title="Thống kê phòng ban" />
                <View style={[s.card, Shadow.xs]}>
                  {data!.deptStats.map((dept, idx) => (
                    <React.Fragment key={dept.id}>
                      <DeptRow dept={dept} />
                      {idx < data!.deptStats!.length - 1 && <View style={s.divider} />}
                    </React.Fragment>
                  ))}
                </View>
              </View>
            )}

            {/* ── Team workload (admin / leader) ── */}
            {(role === "admin" || role === "leader") && data!.teamMembers && data!.teamMembers.length > 0 && (
              <View style={s.section}>
                <SectionHeader title="Khối lượng nhóm" count={data!.teamMembers.length} />
                {data!.teamMembers.map(member => (
                  <TeamRow
                    key={member.id}
                    member={member}
                    onPress={() => router.push(`/work-kpi?userId=${member.id}`)}
                  />
                ))}
              </View>
            )}

            {/* ── Recent items ── */}
            {data!.recent.length > 0 && (
              <View style={s.section}>
                <SectionHeader title="Hoạt động gần đây" count={data!.recent.length} />
                {data!.recent.map(item => (
                  <WorkRow key={item.id} item={item} onPress={() => goItem(item.id)} />
                ))}
              </View>
            )}

            {/* ── Status breakdown ── */}
            {stats.total > 0 && (
              <View style={s.section}>
                <SectionHeader title="Phân bổ trạng thái" />
                <View style={[s.card, Shadow.xs, { padding: Spacing.md }]}>
                  <StatusBreakdown
                    byStatus={{
                      NEW: stats.new,
                      PROCESSING: stats.in_progress,
                      COMPLETED: stats.completed,
                      WAITING_REVIEW: stats.waiting_review,
                    }}
                  />
                </View>
              </View>
            )}

            {stats.total === 0 && data!.recent.length === 0 && (
              <View style={s.empty}>
                <LayoutDashboard size={52} color={Colors.textLight} />
                <Text style={s.emptyTitle}>Chưa có công việc</Text>
                <Text style={s.emptySubtitle}>Dữ liệu sẽ hiển thị sau khi có công việc được tạo</Text>
              </View>
            )}
          </>
        ) : (
          <View style={s.empty}>
            <AlertCircle size={52} color={Colors.textLight} />
            <Text style={s.emptyTitle}>Không thể tải dữ liệu</Text>
            <TouchableOpacity onPress={refresh} style={s.retryBtn}>
              <Text style={s.retryText}>Thử lại</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

// ─────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },

  // Header
  header: {
    flexDirection: "row",
    alignItems: "center",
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
  headerCenter: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    marginLeft: Spacing.sm,
  },
  headerTitle: {
    ...Typography.h4,
    color: Colors.text,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: Radius.xs,
    backgroundColor: Colors.secondaryLight,
    justifyContent: "center",
    alignItems: "center",
  },
  kpiBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.xs,
    backgroundColor: Colors.secondaryLight,
  },
  kpiBtnText: {
    ...Typography.label,
    color: Colors.secondary,
  },

  // Scroll
  scroll: { flex: 1 },
  content: {
    padding: Spacing.md,
    gap: Spacing.lg,
  },

  // Stat grid
  statGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  statCard: {
    flex: 1,
    minWidth: "45%",
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: Spacing.xs,
  },
  statIconWrap: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: Spacing.xxs,
  },
  statValue: {
    ...Typography.numMedium,
    color: Colors.text,
  },
  statLabel: {
    ...Typography.caption,
    color: Colors.textMuted,
  },

  // Alert
  alertBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.dangerLight,
    borderWidth: 1,
    borderColor: Colors.danger + "40",
  },
  alertText: {
    ...Typography.bodySmallMedium,
    color: Colors.danger,
    flex: 1,
  },

  // Section
  section: { gap: Spacing.sm },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  sectionTitle: {
    ...Typography.label,
    color: Colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  countBadge: {
    paddingHorizontal: Spacing.xs,
    paddingVertical: 1,
    borderRadius: Radius.full,
  },
  countText: {
    ...Typography.caption,
    fontWeight: "700",
  },

  // Card container
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.divider,
    marginHorizontal: Spacing.md,
  },

  // Work row
  workRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: "hidden",
  },
  priorityBar: {
    width: 4,
    alignSelf: "stretch",
  },
  workRowBody: {
    flex: 1,
    padding: Spacing.md,
    gap: Spacing.xxs,
  },
  workRowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.xxs,
  },
  workCode: {
    ...Typography.caption,
    color: Colors.textMuted,
    fontVariant: ["tabular-nums"],
  },
  statusPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  statusPillText: {
    ...Typography.caption,
    fontWeight: "600",
  },
  workTitle: {
    ...Typography.bodyMedium,
    color: Colors.text,
  },
  workMeta: {
    flexDirection: "row",
    gap: Spacing.md,
    marginTop: Spacing.xxs,
  },
  metaChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaText: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
  progressTrack: {
    height: 3,
    backgroundColor: Colors.surface,
    borderRadius: 2,
    marginTop: Spacing.sm,
    overflow: "hidden",
  },
  progressFill: {
    height: 3,
    backgroundColor: Colors.secondary,
    borderRadius: 2,
  },

  // Dept row
  deptRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.sm,
    padding: Spacing.md,
  },
  deptDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 4,
    flexShrink: 0,
  },
  deptBody: { flex: 1, gap: Spacing.xs },
  deptTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  deptName: {
    ...Typography.bodySmallMedium,
    color: Colors.text,
  },
  deptPct: {
    ...Typography.numSmall,
  },
  deptBar: {
    height: 5,
    backgroundColor: Colors.surface,
    borderRadius: 3,
    overflow: "hidden",
  },
  deptFill: {
    height: 5,
    borderRadius: 3,
  },
  deptMeta: {
    ...Typography.caption,
    color: Colors.textMuted,
  },

  // Team row
  teamRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  teamAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.secondaryLight,
    justifyContent: "center",
    alignItems: "center",
  },
  teamAvatarText: {
    ...Typography.h4,
    color: Colors.secondary,
  },
  teamBody: { flex: 1 },
  teamName: {
    ...Typography.bodyMedium,
    color: Colors.text,
  },
  teamMeta: {
    ...Typography.caption,
    color: Colors.textMuted,
    marginTop: 2,
  },
  reworkBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: Spacing.xs,
    paddingVertical: 3,
    borderRadius: Radius.xs,
    backgroundColor: Colors.dangerLight,
  },
  reworkText: {
    ...Typography.caption,
    color: Colors.danger,
    fontWeight: "700",
  },

  // Status breakdown
  statusBreak: { gap: Spacing.sm },
  statusTrack: {
    height: 10,
    flexDirection: "row",
    borderRadius: 5,
    overflow: "hidden",
    backgroundColor: Colors.surface,
  },
  statusSegment: { height: 10 },
  statusLegend: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    ...Typography.caption,
    color: Colors.textMuted,
  },

  // Skeleton loader
  skeleton: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  skeletonCard: {
    flex: 1,
    minWidth: "45%",
    height: 90,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    opacity: 0.6,
  },

  // Empty state
  empty: {
    alignItems: "center",
    paddingTop: 60,
    gap: Spacing.md,
  },
  emptyTitle: {
    ...Typography.h4,
    color: Colors.textMuted,
  },
  emptySubtitle: {
    ...Typography.bodySmall,
    color: Colors.textLight,
    textAlign: "center",
    maxWidth: 260,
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
