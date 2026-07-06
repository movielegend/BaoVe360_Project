import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput,
  Modal, Alert, ActivityIndicator, RefreshControl, ScrollView,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { useWorkContext } from "@/providers/WorkProvider";
import { Colors } from "@/constants/theme";
import { API } from "@/constants/api";
import { WorkPriority, WorkStatus } from "@/services/workService";
import { STATUS_META, PRIORITY_META, getDeadlineInfo } from "@/utils/workHelpers";
import { DateField } from "@/components/ui/DateTimeField";
import {
  ArrowLeft, Users, Plus, ChevronRight, Clock, Flag, X,
  Star, CheckCircle2, XCircle, RotateCcw,
} from "lucide-react-native";

// ── Types ─────────────────────────────────────────────────────────

type StatusTab = "ALL" | WorkStatus;

interface WorkItem {
  id: number;
  itemCode: string;
  title: string;
  priority: WorkPriority;
  status: WorkStatus;
  progress: number;
  assignedToName: string | null;
  deadline: string | null;
  reviewScore: number | null;
  createdAt: string;
}

// ── Constants ─────────────────────────────────────────────────────

const STATUS_FILTERS: { key: StatusTab; label: string }[] = [
  { key: "ALL",            label: "Tất cả"    },
  { key: "NEW",            label: "Mới"        },
  { key: "PROCESSING",     label: "Đang làm"  },
  { key: "WAITING_REVIEW", label: "Chờ duyệt" },
  { key: "REWORK",         label: "Làm lại"   },
  { key: "COMPLETED",      label: "Hoàn thành"},
  { key: "CLOSED",         label: "Đã đóng"   },
];

const PRIORITIES: WorkPriority[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

// ── Screen ────────────────────────────────────────────────────────

export default function LeaderDeptTasksScreen() {
  const { user }  = useAuth();
  const insets    = useSafeAreaInsets();
  const router    = useRouter();
  const { departments, loadDepartments, assignableUsers, loadAssignableUsers, invalidateList } = useWorkContext();

  const myDeptId      = departments[0]?.id ?? null;
  const deptEmployees = assignableUsers.filter(u => u.departmentId === myDeptId);

  const [items,       setItems]       = useState<WorkItem[]>([]);
  const [serverSummary, setServerSummary] = useState<{ waitingReview?: number } | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [refreshing,  setRefreshing]  = useState(false);
  const [statusTab,   setStatusTab]   = useState<StatusTab>("ALL");
  const [actioning,   setActioning]   = useState<number | null>(null);

  // Create modal
  const [showCreate,    setShowCreate]    = useState(false);
  const [formTitle,     setFormTitle]     = useState("");
  const [formDesc,      setFormDesc]      = useState("");
  const [formPriority,  setFormPriority]  = useState<WorkPriority>("MEDIUM");
  const [formAssignee,  setFormAssignee]  = useState<number | null>(null);
  const [formDeadline,  setFormDeadline]  = useState("");
  const [formHours,     setFormHours]     = useState("");
  const [showEmpPicker, setShowEmpPicker] = useState(false);
  const [creating,      setCreating]      = useState(false);

  // Review modal
  const [showReview,    setShowReview]    = useState(false);
  const [reviewItemId,  setReviewItemId]  = useState<number | null>(null);
  const [reviewScore,   setReviewScore]   = useState(5);
  const [reviewNote,    setReviewNote]    = useState("");
  const [reviewing,     setReviewing]     = useState(false);

  const authHeader = { Authorization: `Bearer ${user?.token}`, "Content-Type": "application/json" };

  const loadItems = useCallback(async () => {
    if (!myDeptId) return;
    try {
      const res  = await fetch(`${API.V2.WORK.ITEMS}?type=DEPARTMENT&deptId=${myDeptId}&limit=100`, { headers: authHeader });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi tải danh sách");
      const itemList = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];
      setItems(itemList);
      if (data?.summary) setServerSummary(data.summary);
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể tải dữ liệu");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.token, myDeptId]);

  useEffect(() => {
    loadDepartments();
    loadAssignableUsers();
  }, []);

  useEffect(() => {
    if (myDeptId) loadItems();
  }, [myDeptId]);

  const onRefresh = useCallback(() => { setRefreshing(true); loadItems(); }, [loadItems]);

  async function createTask() {
    if (!formTitle.trim()) { Alert.alert("Lỗi", "Vui lòng nhập tiêu đề"); return; }
    if (!formAssignee)     { Alert.alert("Lỗi", "Vui lòng chọn nhân viên thực hiện"); return; }
    setCreating(true);
    try {
      const body: Record<string, unknown> = {
        itemType: "DEPARTMENT",
        title: formTitle.trim(),
        description: formDesc.trim() || undefined,
        priority: formPriority,
        assignedTo: formAssignee,
        departmentId: myDeptId || undefined,
      };
      if (formDeadline.trim()) {
        const dl = new Date(`${formDeadline}T00:00:00`);
        if (!isNaN(dl.getTime())) body.deadline = dl.toISOString();
      }
      if (formHours.trim()) body.estimatedHours = parseFloat(formHours);

      const res  = await fetch(API.V2.WORK.ITEMS, { method: "POST", headers: authHeader, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi tạo công việc");
      setShowCreate(false);
      resetForm();
      invalidateList();
      await loadItems();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể tạo công việc");
    } finally {
      setCreating(false);
    }
  }

  function resetForm() {
    setFormTitle(""); setFormDesc(""); setFormPriority("MEDIUM");
    setFormAssignee(null); setFormDeadline(""); setFormHours("");
  }

  async function doAction(itemId: number, action: string, body: Record<string, unknown> = {}) {
    setActioning(itemId);
    try {
      const res  = await fetch(API.V2.WORK.ITEM_ACTION(itemId, action), { method: "POST", headers: authHeader, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi thực hiện thao tác");
      invalidateList();
      await loadItems();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể thực hiện thao tác");
    } finally {
      setActioning(null);
    }
  }

  async function submitReview() {
    if (!reviewItemId) return;
    setReviewing(true);
    try {
      const res  = await fetch(API.V2.WORK.ITEM_ACTION(reviewItemId, "review"), {
        method: "POST", headers: authHeader,
        body: JSON.stringify({ score: reviewScore || undefined, note: reviewNote || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi đánh giá");
      setShowReview(false);
      invalidateList();
      await loadItems();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể đánh giá");
    } finally {
      setReviewing(false);
    }
  }

  function openReview(id: number) {
    setReviewItemId(id); setReviewScore(5); setReviewNote(""); setShowReview(true);
  }

  function renderActionButtons(item: WorkItem) {
    if (actioning === item.id) return <ActivityIndicator size="small" color={Colors.secondary} style={{ marginTop: 8 }} />;
    const btn = (c: string) => [styles.actionBtn, { backgroundColor: c + "20", borderColor: c }];
    const txt = (c: string) => [styles.actionBtnText, { color: c }];

    switch (item.status) {
      case "WAITING_REVIEW":
        return (
          <View style={styles.actionRow}>
            <TouchableOpacity style={[btn(Colors.success), { flex: 1 }]} onPress={() => openReview(item.id)}>
              <Star size={14} color={Colors.success} /><Text style={txt(Colors.success)}>Đánh giá</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[btn(Colors.warning), { flex: 1 }]}
              onPress={() => Alert.alert("Yêu cầu làm lại", "Yêu cầu nhân viên làm lại?", [
                { text: "Hủy", style: "cancel" },
                { text: "Xác nhận", onPress: () => doAction(item.id, "rework") },
              ])}
            >
              <RotateCcw size={14} color={Colors.warning} /><Text style={txt(Colors.warning)}>Làm lại</Text>
            </TouchableOpacity>
          </View>
        );
      case "COMPLETED":
        return (
          <TouchableOpacity style={btn("#4B5563")} onPress={() => doAction(item.id, "close")}>
            <XCircle size={14} color="#4B5563" /><Text style={txt("#4B5563")}>Đóng việc</Text>
          </TouchableOpacity>
        );
      default:
        return null;
    }
  }

  function renderItem({ item }: { item: WorkItem }) {
    const sm         = STATUS_META[item.status]    ?? { label: item.status,    color: Colors.textMuted, bgColor: Colors.surface };
    const pm         = PRIORITY_META[item.priority] ?? { label: item.priority, color: Colors.textMuted, bgColor: Colors.surface };
    const dl         = getDeadlineInfo(item.deadline);
    const isTerminal = ["COMPLETED","CLOSED","CANCELLED"].includes(item.status);
    const hasActions = ["WAITING_REVIEW","COMPLETED"].includes(item.status);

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
          {item.assignedToName && <Text style={styles.cardSub}>Giao cho: {item.assignedToName}</Text>}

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
            {item.reviewScore ? <Text style={styles.scoreText}>⭐ {item.reviewScore}/5</Text> : null}
            <ChevronRight size={14} color={Colors.textMuted} style={{ marginLeft: "auto" }} />
          </View>
        </TouchableOpacity>

        {item.progress > 0 && (
          <View style={styles.progressBarWrap}>
            <View style={[styles.progressBarFill, { width: `${item.progress}%` as `${number}%` }]} />
          </View>
        )}
        {hasActions && renderActionButtons(item)}
      </View>
    );
  }

  const filtered      = statusTab === "ALL" ? items : items.filter(i => i.status === statusTab);
  const pendingCount  = serverSummary?.waitingReview ?? items.filter(i => i.status === "WAITING_REVIEW").length;
  const assigneeName  = formAssignee ? (deptEmployees.find(e => e.id === formAssignee)?.name ?? "Đã chọn") : null;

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
          <Users size={20} color={Colors.secondary} />
          <Text style={styles.headerText}>Công việc phòng ban</Text>
        </View>
        <TouchableOpacity onPress={() => setShowCreate(true)} style={styles.addBtn}>
          <Plus size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filterContent}>
        {STATUS_FILTERS.map(f => (
          <TouchableOpacity key={f.key} style={[styles.filterChip, statusTab === f.key && styles.filterChipActive]} onPress={() => setStatusTab(f.key)}>
            <Text style={[styles.filterText, statusTab === f.key && styles.filterTextActive]}>{f.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.summary}>
        <Text style={styles.summaryText}>{filtered.length} công việc{statusTab !== "ALL" ? ` (${STATUS_META[statusTab as WorkStatus]?.label ?? statusTab})` : ""}</Text>
        {pendingCount > 0 && (
          <View style={styles.pendingBadge}>
            <Text style={styles.pendingText}>{pendingCount} chờ duyệt</Text>
          </View>
        )}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={item => String(item.id)}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Users size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có công việc nào</Text>
            <TouchableOpacity style={styles.emptyBtn} onPress={() => setShowCreate(true)}>
              <Plus size={16} color={Colors.secondary} />
              <Text style={styles.emptyBtnText}>Tạo công việc đầu tiên</Text>
            </TouchableOpacity>
          </View>
        }
      />

      {/* ── Create Modal ── */}
      <Modal visible={showCreate} transparent animationType="slide" onRequestClose={() => setShowCreate(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Tạo công việc phòng ban</Text>
              <TouchableOpacity onPress={() => { setShowCreate(false); resetForm(); }}><X size={22} color={Colors.textMuted} /></TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Tiêu đề <Text style={styles.required}>*</Text></Text>
              <TextInput style={styles.input} placeholder="Tên công việc..." placeholderTextColor={Colors.textMuted} value={formTitle} onChangeText={setFormTitle} />

              <Text style={styles.fieldLabel}>Mô tả</Text>
              <TextInput style={[styles.input, styles.inputMultiline]} placeholder="Mô tả chi tiết công việc..." placeholderTextColor={Colors.textMuted} value={formDesc} onChangeText={setFormDesc} multiline numberOfLines={3} />

              <Text style={styles.fieldLabel}>Ưu tiên</Text>
              <View style={styles.priorityRow}>
                {PRIORITIES.map(p => {
                  const pm = PRIORITY_META[p];
                  return (
                    <TouchableOpacity key={p} style={[styles.priorityBtn, formPriority === p && { backgroundColor: pm.color + "30", borderColor: pm.color }]} onPress={() => setFormPriority(p)}>
                      <Text style={[styles.priorityBtnText, formPriority === p && { color: pm.color }]}>{pm.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>Giao cho nhân viên <Text style={styles.required}>*</Text></Text>
              <TouchableOpacity style={[styles.input, styles.pickerBtn]} onPress={() => setShowEmpPicker(true)}>
                <Text style={[styles.pickerText, !assigneeName && styles.placeholderText]}>{assigneeName || "Chọn nhân viên..."}</Text>
              </TouchableOpacity>

              <View style={styles.formRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Hạn chót</Text>
                  <DateField value={formDeadline} onChange={setFormDeadline} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Số giờ ước tính</Text>
                  <TextInput style={styles.input} placeholder="VD: 8" placeholderTextColor={Colors.textMuted} value={formHours} onChangeText={setFormHours} keyboardType="decimal-pad" />
                </View>
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => { setShowCreate(false); resetForm(); }}>
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, creating && styles.saveBtnDisabled]} onPress={createTask} disabled={creating}>
                {creating ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Tạo công việc</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Employee Picker Modal */}
      <Modal visible={showEmpPicker} transparent animationType="slide" onRequestClose={() => setShowEmpPicker(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: "70%" }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chọn nhân viên</Text>
              <TouchableOpacity onPress={() => setShowEmpPicker(false)}><X size={22} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            {deptEmployees.length === 0 ? (
              <View style={styles.empty}>
                <Text style={styles.emptyText}>Không có nhân viên trong phòng ban</Text>
              </View>
            ) : (
              <FlatList
                data={deptEmployees}
                keyExtractor={e => String(e.id)}
                renderItem={({ item: emp }) => (
                  <TouchableOpacity style={[styles.empRow, formAssignee === emp.id && styles.empRowSelected]} onPress={() => { setFormAssignee(emp.id); setShowEmpPicker(false); }}>
                    <View style={styles.empAvatar}>
                      <Text style={styles.empAvatarText}>{(emp.name || emp.userCode).charAt(0).toUpperCase()}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.empName}>{emp.name}</Text>
                      <Text style={styles.empCode}>{emp.userCode}</Text>
                    </View>
                    {formAssignee === emp.id && <CheckCircle2 size={18} color={Colors.secondary} />}
                  </TouchableOpacity>
                )}
              />
            )}
          </View>
        </View>
      </Modal>

      {/* Review Modal */}
      <Modal visible={showReview} transparent animationType="slide" onRequestClose={() => setShowReview(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Đánh giá & Duyệt hoàn thành</Text>
              <TouchableOpacity onPress={() => setShowReview(false)}><X size={22} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            <Text style={styles.fieldLabel}>Điểm đánh giá</Text>
            <View style={styles.starRow}>
              {[1,2,3,4,5].map(s => (
                <TouchableOpacity key={s} onPress={() => setReviewScore(s)}>
                  <Text style={[styles.starIcon, s <= reviewScore && styles.starActive]}>⭐</Text>
                </TouchableOpacity>
              ))}
              <Text style={styles.scoreLabel}>{reviewScore}/5</Text>
            </View>
            <Text style={styles.fieldLabel}>Nhận xét</Text>
            <TextInput style={[styles.input, styles.inputMultiline]} placeholder="Nhận xét về kết quả công việc..." placeholderTextColor={Colors.textMuted} value={reviewNote} onChangeText={setReviewNote} multiline numberOfLines={3} />
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowReview(false)}>
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, reviewing && styles.saveBtnDisabled]} onPress={submitReview} disabled={reviewing}>
                {reviewing ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Duyệt hoàn thành</Text>}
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
  addBtn:      { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.secondary, justifyContent: "center", alignItems: "center" },

  filterScroll:     { backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border },
  filterContent:    { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  filterChip:       { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: Colors.card, borderWidth: 1, borderColor: "transparent" },
  filterChipActive: { backgroundColor: Colors.secondary + "20", borderColor: Colors.secondary },
  filterText:       { fontSize: 12, color: Colors.textMuted, fontWeight: "500" },
  filterTextActive: { color: Colors.secondary, fontWeight: "700" },

  summary:      { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  summaryText:  { flex: 1, fontSize: 13, color: Colors.textMuted },
  pendingBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: Colors.warning + "25" },
  pendingText:  { fontSize: 12, color: Colors.warning, fontWeight: "700" },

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
  scoreText:    { fontSize: 12, color: Colors.warning },

  progressBarWrap: { height: 4, backgroundColor: Colors.surface, borderRadius: 2, marginTop: 10, overflow: "hidden" },
  progressBarFill: { height: 4, backgroundColor: Colors.secondary, borderRadius: 2 },

  actionRow:    { flexDirection: "row", gap: 8, marginTop: 12 },
  actionBtn:    { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, marginTop: 12 },
  actionBtnText:{ fontSize: 13, fontWeight: "600" },

  empty:       { justifyContent: "center", alignItems: "center", paddingTop: 80, gap: 12 },
  emptyText:   { fontSize: 15, color: Colors.textMuted },
  emptyBtn:    { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: Colors.secondary },
  emptyBtnText:{ fontSize: 14, color: Colors.secondary, fontWeight: "600" },

  modalOverlay:  { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalContent:  { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: "90%" },
  modalHeader:   { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle:    { fontSize: 17, fontWeight: "700", color: Colors.text },
  fieldLabel:    { fontSize: 13, color: Colors.textMuted, marginBottom: 6, marginTop: 12 },
  required:      { color: Colors.danger },
  input:         { backgroundColor: Colors.surface, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, color: Colors.text, padding: 12, fontSize: 14 },
  inputMultiline:{ height: 80, textAlignVertical: "top" },
  pickerBtn:     { justifyContent: "center" },
  pickerText:    { fontSize: 14, color: Colors.text },
  placeholderText:{ color: Colors.textMuted },
  formRow:       { flexDirection: "row", gap: 10 },
  priorityRow:   { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  priorityBtn:   { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: Colors.border },
  priorityBtnText:{ fontSize: 13, color: Colors.textMuted, fontWeight: "500" },

  empRow:         { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  empRowSelected: { backgroundColor: Colors.secondary + "10" },
  empAvatar:      { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.secondary + "30", justifyContent: "center", alignItems: "center" },
  empAvatarText:  { fontSize: 16, fontWeight: "700", color: Colors.secondary },
  empName:        { fontSize: 14, fontWeight: "600", color: Colors.text },
  empCode:        { fontSize: 12, color: Colors.textMuted },

  starRow:    { flexDirection: "row", alignItems: "center", gap: 6, marginVertical: 8 },
  starIcon:   { fontSize: 28, opacity: 0.3 },
  starActive: { opacity: 1 },
  scoreLabel: { fontSize: 14, color: Colors.textMuted, marginLeft: 8 },

  modalFooter:    { flexDirection: "row", gap: 10, marginTop: 20 },
  cancelBtn:      { flex: 1, paddingVertical: 13, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, alignItems: "center" },
  cancelBtnText:  { color: Colors.textMuted, fontSize: 14, fontWeight: "600" },
  saveBtn:        { flex: 2, paddingVertical: 13, borderRadius: 8, backgroundColor: Colors.secondary, alignItems: "center" },
  saveBtnDisabled:{ opacity: 0.6 },
  saveBtnText:    { color: "#fff", fontSize: 14, fontWeight: "700" },
});
