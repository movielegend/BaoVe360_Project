/**
 * BaoVe360 — Tab 2: Công việc
 * Work Management V2 — role-aware list with status filters.
 * Presentation layer only. No business logic changes.
 */
import React, { useState, useCallback, useEffect } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  RefreshControl, ActivityIndicator, Dimensions, Platform,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";

import { useAuth } from "@/providers/AuthProvider";
import { API } from "@/constants/api";
import { Colors, Spacing, Radius, Shadow, Typography } from "@/constants/theme";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import EmptyState from "@/components/ui/EmptyState";
import { SkeletonList } from "@/components/ui/Skeleton";

import {
  Plus, ClipboardList, Clock, CheckCircle2, AlertCircle,
  ChevronRight, Filter, TrendingUp, Users, Layers,
  ArrowUpRight, CircleDot,
} from "lucide-react-native";

// ── Status config ────────────────────────────────────────────────────
const STATUS_FILTERS = [
  { key: "all",            label: "Tất cả"     },
  { key: "NEW",            label: "Chờ nhận"   },
  { key: "PROCESSING",     label: "Đang làm"   },
  { key: "OVERDUE",        label: "Trễ hạn"    },
  { key: "COMPLETED",      label: "Hoàn thành" },
] as const;

type FilterKey = typeof STATUS_FILTERS[number]["key"];

const STATUS_META: Record<string, { label: string; variant: any; icon: any; color: string }> = {
  NEW:            { label: "Chờ nhận",   variant: "warning",   icon: Clock,         color: Colors.warning  },
  ACCEPTED:       { label: "Đã nhận",    variant: "info",      icon: CircleDot,     color: Colors.info     },
  PROCESSING:     { label: "Đang làm",   variant: "primary",   icon: TrendingUp,    color: Colors.primary  },
  PAUSED:         { label: "Tạm dừng",   variant: "warning",   icon: Clock,         color: Colors.warning  },
  WAITING_REVIEW: { label: "Chờ duyệt",  variant: "secondary", icon: Users,         color: Colors.secondary},
  REWORK:         { label: "Làm lại",    variant: "danger",    icon: AlertCircle,   color: Colors.danger   },
  OVERDUE:        { label: "Trễ hạn",    variant: "danger",    icon: AlertCircle,   color: Colors.danger   },
  COMPLETED:      { label: "Hoàn thành", variant: "success",   icon: CheckCircle2,  color: Colors.success  },
  CLOSED:         { label: "Đã đóng",    variant: "neutral",   icon: CheckCircle2,  color: Colors.textMuted},
  DECLINED:       { label: "Từ chối",    variant: "danger",    icon: AlertCircle,   color: Colors.danger   },
  CANCELLED:      { label: "Đã huỷ",     variant: "neutral",   icon: AlertCircle,   color: Colors.textMuted},
};

const PRIORITY_META: Record<string, { label: string; color: string }> = {
  LOW:      { label: "Thấp",  color: Colors.success   },
  MEDIUM:   { label: "TB",    color: Colors.warning   },
  HIGH:     { label: "Cao",   color: Colors.danger    },
  CRITICAL: { label: "Khẩn", color: "#7C3AED"        },
};

const TYPE_META: Record<string, string> = {
  task:         "Nhiệm vụ",
  patrol:       "Tuần tra",
  incident:     "Sự cố",
  maintenance:  "Bảo trì",
  report:       "Báo cáo",
  training:     "Đào tạo",
  cross_dept:   "Liên phòng",
};

// ── KPI Summary row ──────────────────────────────────────────────────
function KpiRow({ stats }: { stats: any }) {
  if (!stats) return null;
  const byStatus  = stats.byStatus  ?? {};
  const inProgress = (byStatus.PROCESSING ?? 0) + (byStatus.ACCEPTED ?? 0) + (byStatus.PAUSED ?? 0);
  const done       = (byStatus.COMPLETED  ?? 0) + (byStatus.CLOSED   ?? 0);
  const items = [
    { label: "Tổng",       value: stats.total    ?? 0,  color: Colors.text    },
    { label: "Đang làm",   value: stats.inProgress ?? inProgress, color: Colors.primary },
    { label: "Trễ hạn",    value: stats.overdue  ?? 0,  color: Colors.danger  },
    { label: "Hoàn thành", value: stats.done     ?? done, color: Colors.success },
  ];
  return (
    <View style={kpiStyles.row}>
      {items.map((it) => (
        <View key={it.label} style={kpiStyles.cell}>
          <Text style={[kpiStyles.val, { color: it.color }]}>{it.value}</Text>
          <Text style={kpiStyles.lbl}>{it.label}</Text>
        </View>
      ))}
    </View>
  );
}

const kpiStyles = StyleSheet.create({
  row:  { flexDirection: "row", gap: 0 },
  cell: { flex: 1, alignItems: "center", paddingVertical: Spacing.sm },
  val:  { fontSize: 22, fontWeight: "700", letterSpacing: -0.5 },
  lbl:  { fontSize: 11, color: Colors.textMuted, fontWeight: "500", marginTop: 2 },
});

// ── Work Item Card ───────────────────────────────────────────────────
function WorkCard({ item, onPress }: { item: any; onPress: () => void }) {
  const s = STATUS_META[item.status] ?? STATUS_META.NEW;
  const p = PRIORITY_META[item.priority] ?? PRIORITY_META.MEDIUM;
  const StatusIcon = s.icon;

  const deadlineDate = item.deadline ? new Date(item.deadline) : null;
  const isOverdue = deadlineDate && deadlineDate < new Date() && item.status !== "done";
  const deadlineStr = deadlineDate
    ? deadlineDate.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" })
    : null;

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.75}>
      {/* Priority bar */}
      <View style={[styles.priorityBar, { backgroundColor: p.color }]} />

      <View style={styles.cardInner}>
        {/* Row 1: type chip + status */}
        <View style={styles.cardRow1}>
          <View style={styles.typeChip}>
            <Text style={styles.typeTxt}>{TYPE_META[item.type] ?? item.type}</Text>
          </View>
          <Badge label={s.label} variant={s.variant} dot />
        </View>

        {/* Title */}
        <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>

        {/* Description */}
        {item.description ? (
          <Text style={styles.cardDesc} numberOfLines={1}>{item.description}</Text>
        ) : null}

        {/* Row 2: assignee + deadline + chevron */}
        <View style={styles.cardFooter}>
          <View style={styles.footerLeft}>
            {item.assigneeName && (
              <View style={styles.assigneeRow}>
                <Avatar name={item.assigneeName} size="xs" />
                <Text style={styles.assigneeName}>{item.assigneeName}</Text>
              </View>
            )}
            {deadlineStr && (
              <View style={styles.deadlineRow}>
                <Clock size={11} color={isOverdue ? Colors.danger : Colors.textMuted} />
                <Text style={[styles.deadlineTxt, isOverdue && { color: Colors.danger }]}>
                  {deadlineStr}
                </Text>
              </View>
            )}
          </View>
          <ChevronRight size={16} color={Colors.textLight} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

// ══════════════════════════════════════════════════════════════════════
// Main Tab Screen
// ══════════════════════════════════════════════════════════════════════
export default function WorkTab() {
  const { user, isAdmin, isLeader } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [items, setItems]           = useState<any[]>([]);
  const [stats, setStats]           = useState<any>(null);
  const [filter, setFilter]         = useState<FilterKey>("all");
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // ── Fetch ────────────────────────────────────────────────────────
  const fetchData = useCallback(async (showLoader = true) => {
    if (!user?.token) return;
    if (showLoader) setLoading(true);
    try {
      const dashUrl = isAdmin
        ? API.V2.DASHBOARD.ADMIN
        : isLeader
          ? API.V2.DASHBOARD.LEADER
          : API.V2.DASHBOARD.EMPLOYEE;

      const [itemsRes, dashRes] = await Promise.all([
        fetch(`${API.V2.WORK.ITEMS}?limit=50`, { headers: { Authorization: `Bearer ${user.token}` } }),
        fetch(dashUrl,                          { headers: { Authorization: `Bearer ${user.token}` } }),
      ]);

      if (itemsRes.ok) {
        const d = await itemsRes.json();
        setItems(Array.isArray(d?.items) ? d.items : Array.isArray(d) ? d : []);
      }
      if (dashRes.ok) {
        const d = await dashRes.json();
        setStats(d?.stats ?? d?.summary ?? null);
      }
    } catch {}
    finally { if (showLoader) setLoading(false); }
  }, [user?.token, isAdmin, isLeader]);

  useFocusEffect(useCallback(() => { fetchData(); }, [user?.token]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData(false);
    setRefreshing(false);
  }, [fetchData]);

  // ── Filter ───────────────────────────────────────────────────────
  const filtered = items.filter((it) => {
    if (filter === "all")       return true;
    if (filter === "PROCESSING") return ["PROCESSING","ACCEPTED","PAUSED"].includes(it.status);
    if (filter === "COMPLETED")  return ["COMPLETED","CLOSED"].includes(it.status);
    return it.status === filter;
  });

  const canCreate = isAdmin || isLeader;

  // ── Render ───────────────────────────────────────────────────────
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <LinearGradient
        colors={[Colors.secondary, "#3730A3"]}
        style={styles.header}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.headerTitle}>Công việc</Text>
            <Text style={styles.headerSub}>
              {isAdmin ? "Quản trị viên" : isLeader ? "Trưởng bộ phận" : "Nhân viên"}
            </Text>
          </View>
          {canCreate && (
            <TouchableOpacity
              style={styles.addBtn}
              onPress={() => router.push("/admin-work" as any)}
              activeOpacity={0.8}
            >
              <Plus size={20} color="#fff" />
            </TouchableOpacity>
          )}
        </View>

        {/* KPI */}
        {stats && <KpiRow stats={stats} />}
      </LinearGradient>

      {/* Filter strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filterContent}
      >
        {STATUS_FILTERS.map((f) => (
          <TouchableOpacity
            key={f.key}
            style={[styles.filterChip, filter === f.key && styles.filterChipActive]}
            onPress={() => setFilter(f.key)}
            activeOpacity={0.75}
          >
            <Text style={[styles.filterTxt, filter === f.key && styles.filterTxtActive]}>
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* List */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />
        }
      >
        {loading ? (
          <SkeletonList count={5} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<ClipboardList size={48} color={Colors.textMuted} />}
            title="Chưa có công việc"
            description={filter === "all" ? "Công việc sẽ hiển thị ở đây khi được giao." : "Không có công việc với trạng thái này."}
          />
        ) : (
          filtered.map((item) => (
            <WorkCard
              key={item.id}
              item={item}
              onPress={() => router.push(`/work-item-detail?id=${item.id}` as any)}
            />
          ))
        )}
      </ScrollView>
    </View>
  );
}

// ── Styles ───────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  // Header
  header: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, paddingTop: Spacing.sm },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: Spacing.sm },
  headerTitle: { fontSize: 22, fontWeight: "800", color: "#fff", letterSpacing: -0.5 },
  headerSub: { fontSize: 13, color: "rgba(255,255,255,0.7)", marginTop: 2 },
  addBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center", justifyContent: "center",
  },

  // Filter
  filterScroll: { flexGrow: 0, backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.divider },
  filterContent: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, gap: Spacing.xs },
  filterChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1, borderColor: "transparent",
  },
  filterChipActive: { backgroundColor: Colors.secondaryLight, borderColor: Colors.secondary },
  filterTxt: { fontSize: 13, fontWeight: "500", color: Colors.textMuted },
  filterTxtActive: { color: Colors.secondary, fontWeight: "700" },

  // List
  listContent: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: 100 },

  // Card
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    flexDirection: "row",
    overflow: "hidden",
    ...Shadow.sm,
  },
  priorityBar: { width: 4, minHeight: 80 },
  cardInner: { flex: 1, padding: Spacing.md, gap: Spacing.xs },
  cardRow1: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  typeChip: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.xs,
    backgroundColor: Colors.surface,
  },
  typeTxt: { fontSize: 11, color: Colors.textMuted, fontWeight: "600" },
  cardTitle: { fontSize: 15, fontWeight: "700", color: Colors.text, lineHeight: 21 },
  cardDesc: { fontSize: 13, color: Colors.textMuted, lineHeight: 18 },
  cardFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: Spacing.xs },
  footerLeft: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
  assigneeRow: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
  assigneeName: { fontSize: 12, color: Colors.textMuted, fontWeight: "500" },
  deadlineRow: { flexDirection: "row", alignItems: "center", gap: 3 },
  deadlineTxt: { fontSize: 12, color: Colors.textMuted, fontWeight: "500" },
});
