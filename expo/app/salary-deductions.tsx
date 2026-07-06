import React, { useState, useCallback, useEffect } from "react";
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  ActivityIndicator, RefreshControl, ScrollView,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { Colors, Spacing, Radius, Shadow, Typography } from "@/constants/theme";
import {
  fetchDeductions, SalaryDeduction, DeductionStatus, DeductionListResponse,
} from "@/services/salaryDeductionService";
import { ArrowLeft, AlertTriangle, ChevronRight, Clock, CheckCircle2, XCircle, MessageSquare } from "lucide-react-native";

// ── Status config ─────────────────────────────────────────────────────────────

const STATUS_META: Record<DeductionStatus, { label: string; color: string; icon: any }> = {
  PROPOSED:            { label: "Chờ giải trình", color: Colors.warning,   icon: Clock         },
  EMPLOYEE_RESPONDED:  { label: "Đã giải trình",   color: Colors.info,     icon: MessageSquare  },
  APPROVED:            { label: "Đã duyệt",         color: Colors.danger,   icon: CheckCircle2   },
  REJECTED:            { label: "Từ chối",           color: Colors.success,  icon: XCircle        },
};

const STATUS_FILTERS: { key: DeductionStatus | "ALL"; label: string }[] = [
  { key: "ALL",               label: "Tất cả"       },
  { key: "PROPOSED",          label: "Chờ giải trình" },
  { key: "EMPLOYEE_RESPONDED",label: "Đã giải trình"  },
  { key: "APPROVED",          label: "Đã duyệt"      },
  { key: "REJECTED",          label: "Từ chối"       },
];

// ── Card ──────────────────────────────────────────────────────────────────────

function DeductionCard({ item, onPress }: { item: SalaryDeduction; onPress: () => void }) {
  const sm      = STATUS_META[item.status];
  const Icon    = sm.icon;
  const amount  = item.final_amount ?? item.proposed_amount;

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.75}>
      <View style={[styles.statusBar, { backgroundColor: sm.color }]} />
      <View style={styles.cardBody}>
        <View style={styles.cardRow}>
          <View style={[styles.statusChip, { backgroundColor: sm.color + "20" }]}>
            <Icon size={12} color={sm.color} />
            <Text style={[styles.statusLabel, { color: sm.color }]}>{sm.label}</Text>
          </View>
          <Text style={styles.amountText}>
            {amount.toLocaleString("vi-VN")} ₫
          </Text>
        </View>

        <Text style={styles.workItemTitle} numberOfLines={1}>
          [{item.work_item_code}] {item.work_item_title}
        </Text>
        <Text style={styles.employeeName}>{item.employee_name}</Text>

        <View style={styles.cardFooter}>
          <Text style={styles.dateText}>
            {new Date(item.proposed_at).toLocaleDateString("vi-VN")}
          </Text>
          <ChevronRight size={14} color={Colors.textMuted} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

// ── Screen ────────────────────────────────────────────────────────────────────

export default function SalaryDeductionsScreen() {
  const { user, isAdmin, isLeader } = useAuth();
  const insets  = useSafeAreaInsets();
  const router  = useRouter();

  const [data,       setData]       = useState<DeductionListResponse | null>(null);
  const [statusFilter, setStatusFilter] = useState<DeductionStatus | "ALL">("ALL");
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (showLoader = true) => {
    if (!user?.token) return;
    if (showLoader) setLoading(true);
    try {
      const result = await fetchDeductions(user.token, {
        status: statusFilter === "ALL" ? undefined : statusFilter,
      });
      setData(result);
    } catch {}
    finally { if (showLoader) setLoading(false); }
  }, [user?.token, statusFilter]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load(false);
    setRefreshing(false);
  }, [load]);

  const items = data?.items ?? [];

  // ── Render ────────────────────────────────────────────────────────
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <ArrowLeft size={22} color={Colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <AlertTriangle size={20} color={Colors.danger} />
          <Text style={styles.headerText}>Khấu trừ lương</Text>
        </View>
        {(isAdmin || isLeader) && (
          <TouchableOpacity
            style={styles.proposeBtn}
            onPress={() => router.push("/salary-deduction-propose" as any)}
          >
            <Text style={styles.proposeBtnText}>+ Đề xuất</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Legal warning */}
      <View style={styles.legalBanner}>
        <AlertTriangle size={13} color={Colors.warning} />
        <Text style={styles.legalText}>
          Tính năng thử nghiệm — cần xác nhận HR/pháp lý trước khi kết nối bảng lương.
        </Text>
      </View>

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
            style={[styles.filterChip, statusFilter === f.key && styles.filterChipActive]}
            onPress={() => setStatusFilter(f.key)}
            activeOpacity={0.75}
          >
            <Text style={[styles.filterTxt, statusFilter === f.key && styles.filterTxtActive]}>
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* List */}
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={Colors.danger} /></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(it) => String(it.id)}
          renderItem={({ item }) => (
            <DeductionCard
              item={item}
              onPress={() => router.push(`/salary-deduction-detail?id=${item.id}` as any)}
            />
          )}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.danger} />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <AlertTriangle size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>Chưa có đề xuất khấu trừ</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: Colors.background },
  center:       { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 48 },

  header:       { flexDirection: "row", alignItems: "center", paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.divider, gap: Spacing.sm },
  headerTitle:  { flex: 1, flexDirection: "row", alignItems: "center", gap: Spacing.xs },
  headerText:   { fontSize: 17, fontWeight: "700", color: Colors.text },
  proposeBtn:   { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, backgroundColor: Colors.danger, borderRadius: Radius.sm },
  proposeBtnText: { fontSize: 13, fontWeight: "700", color: "#fff" },

  legalBanner:  { flexDirection: "row", alignItems: "center", gap: Spacing.xs, backgroundColor: Colors.warningLight, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs },
  legalText:    { flex: 1, fontSize: 11, color: Colors.warning, lineHeight: 16 },

  filterScroll: { flexGrow: 0, backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.divider },
  filterContent:{ paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, gap: Spacing.xs },
  filterChip:   { paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs + 2, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth: 1, borderColor: "transparent" },
  filterChipActive: { backgroundColor: Colors.dangerLight, borderColor: Colors.danger },
  filterTxt:    { fontSize: 13, fontWeight: "500", color: Colors.textMuted },
  filterTxtActive: { color: Colors.danger, fontWeight: "700" },

  listContent:  { padding: Spacing.md, gap: Spacing.sm, paddingBottom: 40 },

  card:         { backgroundColor: Colors.card, borderRadius: Radius.lg, flexDirection: "row", overflow: "hidden", ...Shadow.sm },
  statusBar:    { width: 4 },
  cardBody:     { flex: 1, padding: Spacing.md, gap: Spacing.xs },
  cardRow:      { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  statusChip:   { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: Spacing.xs, paddingVertical: 3, borderRadius: Radius.xs },
  statusLabel:  { fontSize: 11, fontWeight: "600" },
  amountText:   { fontSize: 15, fontWeight: "700", color: Colors.danger },
  workItemTitle:{ fontSize: 14, fontWeight: "600", color: Colors.text },
  employeeName: { fontSize: 12, color: Colors.textMuted },
  cardFooter:   { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 2 },
  dateText:     { fontSize: 11, color: Colors.textLight },

  emptyText:    { fontSize: 14, color: Colors.textMuted, marginTop: Spacing.sm },
});
