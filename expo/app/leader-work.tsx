import React, { useState } from "react";
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  Alert, ActivityIndicator, RefreshControl, ScrollView,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { useWorkContext } from "@/providers/WorkProvider";
import { useWorkItems } from "@/hooks/work/useWorkItems";
import { Colors } from "@/constants/theme";
import { API } from "@/constants/api";
import { WorkItemSummary, WorkStatus } from "@/services/workService";
import { STATUS_META, PRIORITY_META, getDeadlineInfo } from "@/utils/workHelpers";
import {
  ArrowLeft, Briefcase, ChevronRight, Clock, Flag,
  CheckCircle2, PlayCircle, Send,
} from "lucide-react-native";

// ── Constants ─────────────────────────────────────────────────────

type StatusTab = "ALL" | WorkStatus;

const STATUS_FILTERS: { key: StatusTab; label: string }[] = [
  { key: "ALL",            label: "Tất cả"    },
  { key: "NEW",            label: "Mới"        },
  { key: "PROCESSING",     label: "Đang làm"  },
  { key: "WAITING_REVIEW", label: "Chờ duyệt" },
  { key: "REWORK",         label: "Làm lại"   },
  { key: "COMPLETED",      label: "Hoàn thành"},
];

// ── Screen ────────────────────────────────────────────────────────

export default function LeaderWorkScreen() {
  const { user }  = useAuth();
  const insets    = useSafeAreaInsets();
  const router    = useRouter();
  const { invalidateList } = useWorkContext();

  const [statusTab,  setStatusTab]  = useState<StatusTab>("ALL");
  const [actioning,  setActioning]  = useState<number | null>(null);
  const { items, loading, refreshing, refresh, setFilter } = useWorkItems({
    type: "MANAGEMENT",
    assignedTo: user?.id ? Number(user.id) : undefined,
  });

  const authHeader = { Authorization: `Bearer ${user?.token}`, "Content-Type": "application/json" };

  function changeStatus(s: StatusTab) {
    setStatusTab(s);
    setFilter({ status: s === "ALL" ? undefined : s as WorkStatus });
  }

  async function doAction(itemId: number, action: string, confirmMsg?: string) {
    const execute = async () => {
      setActioning(itemId);
      try {
        const res  = await fetch(API.V2.WORK.ITEM_ACTION(itemId, action), { method: "POST", headers: authHeader, body: JSON.stringify({}) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Lỗi thực hiện thao tác");
        invalidateList();
        await refresh();
      } catch (e: unknown) {
        Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể thực hiện thao tác");
      } finally {
        setActioning(null);
      }
    };
    if (confirmMsg) {
      Alert.alert("Xác nhận", confirmMsg, [{ text: "Hủy", style: "cancel" }, { text: "Xác nhận", onPress: execute }]);
    } else {
      await execute();
    }
  }

  function renderActionButtons(item: WorkItemSummary) {
    if (actioning === item.id) return <ActivityIndicator size="small" color={Colors.secondary} style={{ marginTop: 8 }} />;
    const btn = (color: string) => [styles.actionBtn, { backgroundColor: color + "20", borderColor: color }];
    const txt = (color: string) => [styles.actionBtnText, { color }];

    switch (item.status) {
      case "NEW":
        return (
          <TouchableOpacity style={btn(Colors.secondary)} onPress={() => doAction(item.id, "accept")}>
            <CheckCircle2 size={14} color={Colors.secondary} /><Text style={txt(Colors.secondary)}>Nhận việc</Text>
          </TouchableOpacity>
        );
      case "ACCEPTED":
        return (
          <TouchableOpacity style={btn(Colors.success)} onPress={() => doAction(item.id, "start")}>
            <PlayCircle size={14} color={Colors.success} /><Text style={txt(Colors.success)}>Bắt đầu</Text>
          </TouchableOpacity>
        );
      case "PROCESSING":
        return (
          <TouchableOpacity style={btn(Colors.secondary)} onPress={() => doAction(item.id, "submit_review", "Gửi công việc để xem xét?")}>
            <Send size={14} color={Colors.secondary} /><Text style={txt(Colors.secondary)}>Nộp việc</Text>
          </TouchableOpacity>
        );
      case "PAUSED":
        return (
          <TouchableOpacity style={btn(Colors.secondary)} onPress={() => doAction(item.id, "resume")}>
            <PlayCircle size={14} color={Colors.secondary} /><Text style={txt(Colors.secondary)}>Bắt đầu</Text>
          </TouchableOpacity>
        );
      case "REWORK":
        return (
          <TouchableOpacity style={btn(Colors.danger)} onPress={() => doAction(item.id, "start")}>
            <PlayCircle size={14} color={Colors.danger} /><Text style={txt(Colors.danger)}>Làm lại</Text>
          </TouchableOpacity>
        );
      default:
        return null;
    }
  }

  function renderItem({ item }: { item: WorkItemSummary }) {
    const sm         = STATUS_META[item.status]    ?? { label: item.status,    color: Colors.textMuted, bgColor: Colors.surface };
    const pm         = PRIORITY_META[item.priority] ?? { label: item.priority, color: Colors.textMuted, bgColor: Colors.surface };
    const dl         = getDeadlineInfo(item.deadline);
    const isTerminal = ["COMPLETED","CLOSED","CANCELLED"].includes(item.status);

    return (
      <View style={styles.card}>
        <TouchableOpacity onPress={() => router.push(`/work-item-detail?id=${item.id}`)} activeOpacity={0.85}>
          <View style={styles.cardTop}>
            <Text style={styles.itemCode}>{item.itemCode}</Text>
            <View style={[styles.priorityBadge, { backgroundColor: pm.bgColor }]}>
              <Flag size={10} color={pm.color} />
              <Text style={[styles.priorityText, { color: pm.color }]}>{pm.label}</Text>
            </View>
          </View>

          <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
          {item.createdByName && <Text style={styles.cardSub}>Từ: {item.createdByName}</Text>}

          <View style={styles.cardMeta}>
            <View style={[styles.statusBadge, { backgroundColor: sm.bgColor }]}>
              <Text style={[styles.statusText, { color: sm.color }]}>{sm.label}</Text>
            </View>
            {dl.state !== "none" && (
              <View style={styles.metaItem}>
                <Clock size={12} color={dl.state === "overdue" && !isTerminal ? Colors.danger : Colors.textMuted} />
                <Text style={[styles.metaDate, dl.state === "overdue" && !isTerminal && { color: Colors.danger }]}>{dl.label}</Text>
              </View>
            )}
            {item.progress > 0 && <Text style={styles.progressText}>{item.progress}%</Text>}
            <ChevronRight size={14} color={Colors.textMuted} style={{ marginLeft: "auto" }} />
          </View>
        </TouchableOpacity>

        {item.progress > 0 && (
          <View style={styles.progressBarWrap}>
            <View style={[styles.progressBarFill, { width: `${item.progress}%` as `${number}%` }]} />
          </View>
        )}

        {!isTerminal && renderActionButtons(item)}
      </View>
    );
  }

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={Colors.secondary} /></View>;
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <ArrowLeft size={22} color={Colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <Briefcase size={20} color={Colors.secondary} />
          <Text style={styles.headerText}>Công việc của tôi</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filterContent}>
        {STATUS_FILTERS.map(f => (
          <TouchableOpacity key={f.key} style={[styles.filterChip, statusTab === f.key && styles.filterChipActive]} onPress={() => changeStatus(f.key)}>
            <Text style={[styles.filterText, statusTab === f.key && styles.filterTextActive]}>{f.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <FlatList
        data={items}
        keyExtractor={item => String(item.id)}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.secondary} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Briefcase size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Không có công việc nào</Text>
          </View>
        }
      />
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center:    { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: Colors.background },

  header: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 14,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerTitle: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 14 },
  headerText:  { fontSize: 18, fontWeight: "700", color: Colors.text },

  filterScroll:     { backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border },
  filterContent:    { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  filterChip:       { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: Colors.card, borderWidth: 1, borderColor: "transparent" },
  filterChipActive: { backgroundColor: Colors.secondary + "20", borderColor: Colors.secondary },
  filterText:       { fontSize: 12, color: Colors.textMuted, fontWeight: "500" },
  filterTextActive: { color: Colors.secondary, fontWeight: "700" },

  listContent: { padding: 12, gap: 10 },

  card:         { backgroundColor: Colors.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.border },
  cardTop:      { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  itemCode:     { fontSize: 11, color: Colors.textMuted, fontFamily: "monospace" },
  priorityBadge:{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  priorityText: { fontSize: 11, fontWeight: "600" },
  cardTitle:    { fontSize: 15, fontWeight: "700", color: Colors.text, marginBottom: 4 },
  cardSub:      { fontSize: 12, color: Colors.textMuted, marginBottom: 8 },
  cardMeta:     { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  statusBadge:  { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusText:   { fontSize: 11, fontWeight: "600" },
  metaItem:     { flexDirection: "row", alignItems: "center", gap: 4 },
  metaDate:     { fontSize: 12, color: Colors.textMuted },
  progressText: { fontSize: 12, color: Colors.textMuted },

  progressBarWrap: { height: 4, backgroundColor: Colors.surface, borderRadius: 2, marginTop: 10, overflow: "hidden" },
  progressBarFill: { height: 4, backgroundColor: Colors.secondary, borderRadius: 2 },

  actionRow:    { flexDirection: "row", gap: 8, marginTop: 12 },
  actionBtn:    { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, marginTop: 12 },
  actionBtnText:{ fontSize: 13, fontWeight: "600" },

  empty:    { justifyContent: "center", alignItems: "center", paddingTop: 80, gap: 12 },
  emptyText:{ fontSize: 15, color: Colors.textMuted },
});
