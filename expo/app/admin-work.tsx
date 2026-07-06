import React, { useState, useEffect } from "react";
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput,
  Modal, Alert, ActivityIndicator, RefreshControl, ScrollView,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { useWorkContext } from "@/providers/WorkProvider";
import { useWorkItems } from "@/hooks/work/useWorkItems";
import { Colors } from "@/constants/theme";
import { createWorkItem, WorkItemSummary, WorkStatus, WorkPriority } from "@/services/workService";
import { STATUS_META, PRIORITY_META, getDeadlineInfo } from "@/utils/workHelpers";
import { DateField } from "@/components/ui/DateTimeField";
import { ArrowLeft, Plus, Briefcase, ChevronRight, X, Flag, User, Clock } from "lucide-react-native";

// ── Constants ─────────────────────────────────────────────────────

type StatusTab = "ALL" | WorkStatus;

const STATUS_FILTERS: { key: StatusTab; label: string }[] = [
  { key: "ALL",            label: "Tất cả"     },
  { key: "NEW",            label: "Mới"         },
  { key: "PROCESSING",     label: "Đang làm"   },
  { key: "WAITING_REVIEW", label: "Chờ duyệt"  },
  { key: "COMPLETED",      label: "Hoàn thành" },
  { key: "CANCELLED",      label: "Đã hủy"     },
];

const PRIORITIES: WorkPriority[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

// ── Screen ────────────────────────────────────────────────────────

export default function AdminWorkScreen() {
  const { user } = useAuth();
  const insets   = useSafeAreaInsets();
  const router   = useRouter();
  const { assignableUsers, loadAssignableUsers, invalidateList } = useWorkContext();

  const [statusTab, setStatusTab] = useState<StatusTab>("ALL");
  const { items, loading, refreshing, refresh, setFilter, overdueCount } = useWorkItems({ type: "MANAGEMENT" });

  // Create modal
  const [showCreate,    setShowCreate]    = useState(false);
  const [formTitle,     setFormTitle]     = useState("");
  const [formDesc,      setFormDesc]      = useState("");
  const [formPriority,  setFormPriority]  = useState<WorkPriority>("MEDIUM");
  const [formLeaderId,  setFormLeaderId]  = useState<number | null>(null);
  const [formDeadline,  setFormDeadline]  = useState("");
  const [formEstHours,  setFormEstHours]  = useState("");
  const [submitting,    setSubmitting]    = useState(false);

  useEffect(() => { loadAssignableUsers(); }, []);

  function changeStatus(s: StatusTab) {
    setStatusTab(s);
    setFilter({ status: s === "ALL" ? undefined : s as WorkStatus });
  }

  function openCreate() {
    setFormTitle(""); setFormDesc(""); setFormPriority("MEDIUM");
    setFormLeaderId(null); setFormDeadline(""); setFormEstHours("");
    setShowCreate(true);
  }

  async function submitCreate() {
    if (!formTitle.trim()) { Alert.alert("Lỗi", "Tiêu đề không được để trống"); return; }
    setSubmitting(true);
    try {
      const body: Record<string, unknown> = { itemType: "MANAGEMENT", title: formTitle.trim(), priority: formPriority };
      if (formDesc.trim())     body.description    = formDesc.trim();
      if (formLeaderId)        body.assignedTo     = formLeaderId;
      if (formDeadline.trim()) body.deadline       = new Date(`${formDeadline}T00:00:00`).toISOString();
      if (formEstHours.trim()) body.estimatedHours = parseFloat(formEstHours);
      await createWorkItem(user!.token!, body as any);
      setShowCreate(false);
      invalidateList();
      await refresh();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể tạo công việc");
    } finally {
      setSubmitting(false);
    }
  }

  function renderItem({ item }: { item: WorkItemSummary }) {
    const sm       = STATUS_META[item.status]    ?? { label: item.status,    color: Colors.textMuted, bgColor: Colors.surface };
    const pm       = PRIORITY_META[item.priority] ?? { label: item.priority, color: Colors.textMuted, bgColor: Colors.surface };
    const dl       = getDeadlineInfo(item.deadline);
    const isActive = !["COMPLETED","CLOSED","CANCELLED"].includes(item.status);

    return (
      <TouchableOpacity
        style={[styles.card, !isActive && styles.cardInactive]}
        onPress={() => router.push(`/work-item-detail?id=${item.id}`)}
        activeOpacity={0.75}
      >
        <View style={styles.cardTop}>
          <Text style={styles.itemCode}>{item.itemCode}</Text>
          <View style={[styles.priorityBadge, { backgroundColor: pm.bgColor }]}>
            <Flag size={10} color={pm.color} />
            <Text style={[styles.priorityText, { color: pm.color }]}>{pm.label}</Text>
          </View>
        </View>

        <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>

        <View style={styles.cardMeta}>
          {item.assignedToName ? (
            <View style={styles.metaItem}>
              <User size={12} color={Colors.textMuted} />
              <Text style={styles.metaText} numberOfLines={1}>{item.assignedToName}</Text>
            </View>
          ) : (
            <Text style={styles.unassigned}>Chưa giao</Text>
          )}
          {dl.state !== "none" && (
            <View style={styles.metaItem}>
              <Clock size={12} color={dl.state === "overdue" && isActive ? Colors.danger : Colors.textMuted} />
              <Text style={[styles.metaText, dl.state === "overdue" && isActive && { color: Colors.danger }]}>{dl.label}</Text>
            </View>
          )}
        </View>

        <View style={styles.cardBottom}>
          <View style={[styles.statusBadge, { backgroundColor: sm.bgColor }]}>
            <Text style={[styles.statusText, { color: sm.color }]}>{sm.label}</Text>
          </View>
          {item.progress > 0 && (
            <>
              <View style={styles.progressWrap}>
                <View style={[styles.progressBar, { width: `${item.progress}%` as `${number}%` }]} />
              </View>
              <Text style={styles.progressPct}>{item.progress}%</Text>
            </>
          )}
          <ChevronRight size={14} color={Colors.textMuted} style={{ marginLeft: "auto" }} />
        </View>
      </TouchableOpacity>
    );
  }

  const waitingCount = items.filter(i => i.status === "WAITING_REVIEW").length;

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={Colors.secondary} /></View>;
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <ArrowLeft size={22} color={Colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <Briefcase size={20} color={Colors.secondary} />
          <Text style={styles.headerText}>Management Tasks</Text>
        </View>
        <TouchableOpacity onPress={openCreate} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Plus size={22} color={Colors.secondary} />
        </TouchableOpacity>
      </View>

      {/* Status filter tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filterContent}>
        {STATUS_FILTERS.map(f => (
          <TouchableOpacity
            key={f.key}
            style={[styles.filterChip, statusTab === f.key && styles.filterChipActive]}
            onPress={() => changeStatus(f.key)}
          >
            <Text style={[styles.filterText, statusTab === f.key && styles.filterTextActive]}>{f.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Summary bar */}
      <View style={styles.summaryBar}>
        <Text style={styles.summaryText}>{items.length} công việc</Text>
        <Text style={styles.summaryText}>{waitingCount} chờ duyệt</Text>
        {overdueCount > 0 && (
          <Text style={[styles.summaryText, { color: Colors.danger }]}>{overdueCount} quá hạn</Text>
        )}
      </View>

      <FlatList
        data={items}
        keyExtractor={item => String(item.id)}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.secondary} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Briefcase size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có công việc nào</Text>
            <TouchableOpacity style={styles.emptyBtn} onPress={openCreate}>
              <Text style={styles.emptyBtnText}>Tạo công việc đầu tiên</Text>
            </TouchableOpacity>
          </View>
        }
      />

      {/* Create modal */}
      <Modal visible={showCreate} transparent animationType="slide" onRequestClose={() => setShowCreate(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Tạo Management Task</Text>
              <TouchableOpacity onPress={() => setShowCreate(false)}>
                <X size={22} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>Tiêu đề *</Text>
              <TextInput style={styles.input} placeholder="Nhập tiêu đề công việc..." placeholderTextColor={Colors.textMuted} value={formTitle} onChangeText={setFormTitle} />

              <Text style={styles.fieldLabel}>Mô tả</Text>
              <TextInput style={[styles.input, styles.inputMultiline]} placeholder="Mô tả chi tiết yêu cầu..." placeholderTextColor={Colors.textMuted} value={formDesc} onChangeText={setFormDesc} multiline numberOfLines={3} />

              <Text style={styles.fieldLabel}>Độ ưu tiên</Text>
              <View style={styles.priorityRow}>
                {PRIORITIES.map(p => {
                  const pm = PRIORITY_META[p];
                  return (
                    <TouchableOpacity key={p} style={[styles.priorityBtn, { borderColor: pm.color }, formPriority === p && { backgroundColor: pm.color }]} onPress={() => setFormPriority(p)}>
                      <Text style={[styles.priorityBtnText, formPriority === p && { color: "#fff" }]}>{pm.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>Giao cho Leader</Text>
              <ScrollView style={styles.leaderList} nestedScrollEnabled>
                <TouchableOpacity style={[styles.leaderOption, !formLeaderId && styles.leaderOptionSelected]} onPress={() => setFormLeaderId(null)}>
                  <Text style={[styles.leaderName, !formLeaderId && { color: Colors.secondary }]}>Chưa chọn</Text>
                </TouchableOpacity>
                {assignableUsers.map(u => (
                  <TouchableOpacity key={u.id} style={[styles.leaderOption, formLeaderId === u.id && styles.leaderOptionSelected]} onPress={() => setFormLeaderId(u.id)}>
                    <Text style={[styles.leaderName, formLeaderId === u.id && { color: Colors.secondary }]}>{u.name}</Text>
                    <Text style={styles.leaderCode}>{u.userCode}{u.departmentName ? " · " + u.departmentName : ""}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.fieldLabel}>Hạn chót</Text>
              <DateField value={formDeadline} onChange={setFormDeadline} />

              <Text style={styles.fieldLabel}>Ước tính giờ</Text>
              <TextInput style={styles.input} placeholder="VD: 8" placeholderTextColor={Colors.textMuted} value={formEstHours} onChangeText={setFormEstHours} keyboardType="numeric" />
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowCreate(false)}>
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, submitting && styles.saveBtnDisabled]} onPress={submitCreate} disabled={submitting}>
                {submitting ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Tạo công việc</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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

  summaryBar:  { flexDirection: "row", justifyContent: "space-around", paddingVertical: 10, paddingHorizontal: 16, backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border },
  summaryText: { fontSize: 12, color: Colors.textMuted, fontWeight: "500" },

  listContent: { padding: 12, gap: 10 },

  card:         { backgroundColor: Colors.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.border },
  cardInactive: { opacity: 0.65 },
  cardTop:      { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  itemCode:     { fontSize: 11, color: Colors.textMuted, fontFamily: "monospace" },
  priorityBadge:{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  priorityText: { fontSize: 11, fontWeight: "600" },
  cardTitle:    { fontSize: 15, fontWeight: "700", color: Colors.text, marginBottom: 8 },
  cardMeta:     { flexDirection: "row", gap: 14, marginBottom: 10 },
  metaItem:     { flexDirection: "row", alignItems: "center", gap: 4, flex: 1 },
  metaText:     { fontSize: 12, color: Colors.textMuted, flex: 1 },
  unassigned:   { fontSize: 12, color: Colors.danger, fontStyle: "italic", flex: 1 },
  cardBottom:   { flexDirection: "row", alignItems: "center", gap: 8 },
  statusBadge:  { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusText:   { fontSize: 11, fontWeight: "600" },
  progressWrap: { flex: 1, height: 4, backgroundColor: Colors.surface, borderRadius: 2, overflow: "hidden" },
  progressBar:  { height: 4, backgroundColor: Colors.secondary, borderRadius: 2 },
  progressPct:  { fontSize: 11, color: Colors.textMuted, width: 32 },

  empty:        { justifyContent: "center", alignItems: "center", paddingTop: 80, gap: 12 },
  emptyText:    { fontSize: 15, color: Colors.textMuted },
  emptyBtn:     { marginTop: 8, backgroundColor: Colors.secondary, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  emptyBtnText: { color: "#fff", fontSize: 14, fontWeight: "600" },

  modalOverlay:  { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalContent:  { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: "90%" },
  modalHeader:   { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle:    { fontSize: 17, fontWeight: "700", color: Colors.text },
  fieldLabel:    { fontSize: 13, color: Colors.textMuted, marginBottom: 4, marginTop: 12 },
  input:         { backgroundColor: Colors.surface, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, color: Colors.text, padding: 12, fontSize: 14 },
  inputMultiline:{ height: 80, textAlignVertical: "top" },
  priorityRow:   { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  priorityBtn:   { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1.5, backgroundColor: "transparent" },
  priorityBtnText:{ fontSize: 12, fontWeight: "600", color: Colors.textMuted },
  leaderList:    { maxHeight: 160, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, backgroundColor: Colors.surface },
  leaderOption:  { padding: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  leaderOptionSelected: { backgroundColor: Colors.secondary + "15" },
  leaderName:    { fontSize: 14, color: Colors.text, fontWeight: "500" },
  leaderCode:    { fontSize: 12, color: Colors.textMuted, marginTop: 1 },
  modalFooter:   { flexDirection: "row", gap: 10, marginTop: 20 },
  cancelBtn:     { flex: 1, paddingVertical: 13, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, alignItems: "center" },
  cancelBtnText: { color: Colors.textMuted, fontSize: 14, fontWeight: "600" },
  saveBtn:       { flex: 2, paddingVertical: 13, borderRadius: 8, backgroundColor: Colors.secondary, alignItems: "center" },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText:   { color: "#fff", fontSize: 14, fontWeight: "700" },
});
