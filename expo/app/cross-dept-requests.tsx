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
import { WorkPriority, fetchAllDepartments, Department } from "@/services/workService";
import { PRIORITY_META } from "@/utils/workHelpers";
import {
  ArrowLeft, ArrowRightLeft, Plus, ChevronRight, Clock,
  Flag, Star, CheckCircle2, XCircle, Send, X, AlertTriangle,
} from "lucide-react-native";

// ── Types ─────────────────────────────────────────────────────────

type Direction = "all" | "outgoing" | "incoming";

interface RequestItem {
  id: number;
  workItemId: number;
  itemCode: string;
  title: string;
  priority: WorkPriority;
  requestStatus: string;
  itemStatus: string;
  progress: number;
  slaHours: number | null;
  slaDeadline: string | null;
  slaBreached: boolean | number;
  sourceDeptId: number;
  targetDeptId: number;
  sourceDeptName: string | null;
  sourceDeptColor: string | null;
  targetDeptName: string | null;
  targetDeptColor: string | null;
  createdByName: string | null;
  requestingLeaderName: string | null;
  createdAt: string;
}

// ── Constants ─────────────────────────────────────────────────────

const SLA_HOURS: Record<WorkPriority, number> = { CRITICAL: 2, HIGH: 8, MEDIUM: 24, LOW: 72 };

const REQ_STATUS_COLOR: Record<string, string> = {
  PENDING_SOURCE_APPROVAL: Colors.textMuted,
  PENDING_TARGET_ACCEPT:   "#8E9CC4",
  IN_PROGRESS:             Colors.secondary,
  PENDING_TARGET_CONFIRM:  "#F4A261",
  PENDING_SOURCE_REVIEW:   Colors.warning,
  COMPLETED:               Colors.success,
  REJECTED:                Colors.danger,
  CANCELLED:               "#6B7280",
};
const REQ_STATUS_LABEL: Record<string, string> = {
  PENDING_SOURCE_APPROVAL: "Chờ phòng duyệt",
  PENDING_TARGET_ACCEPT:   "Chờ bên kia nhận",
  IN_PROGRESS:             "Đang xử lý",
  PENDING_TARGET_CONFIRM:  "Chờ xác nhận",
  PENDING_SOURCE_REVIEW:   "Chờ nghiệm thu",
  COMPLETED:               "Hoàn thành",
  REJECTED:                "Bị từ chối",
  CANCELLED:               "Đã hủy",
};

const PRIORITIES: WorkPriority[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

function fmtDT(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
function slaRemaining(iso: string | null): { text: string; critical: boolean } | null {
  if (!iso) return null;
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return { text: "Quá hạn SLA", critical: true };
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  return { text: h > 0 ? `SLA: còn ${h}h ${m}m` : `SLA: còn ${m}m`, critical: h < 1 };
}

// ── Screen ────────────────────────────────────────────────────────

export default function CrossDeptRequestsScreen() {
  const { user, isAdmin } = useAuth();
  const insets    = useSafeAreaInsets();
  const router    = useRouter();
  const { invalidateList } = useWorkContext();

  const myDeptId = user?.departmentId ?? null;
  const [allDepts, setAllDepts] = useState<Department[]>([]);

  const [requests,   setRequests]   = useState<RequestItem[]>([]);
  const [direction,  setDirection]  = useState<Direction>("all");
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actioning,  setActioning]  = useState<number | null>(null);

  // Create modal
  const [showCreate,     setShowCreate]     = useState(false);
  const [formTitle,      setFormTitle]      = useState("");
  const [formDesc,       setFormDesc]       = useState("");
  const [formPriority,   setFormPriority]   = useState<WorkPriority>("MEDIUM");
  const [formTargetDept, setFormTargetDept] = useState<number | null>(null);
  const [formSourceDept, setFormSourceDept] = useState<number | null>(null); // admin chọn phòng gửi
  const [showDeptPicker, setShowDeptPicker] = useState(false);
  const [showSrcPicker,  setShowSrcPicker]  = useState(false);
  const [creating,       setCreating]       = useState(false);

  // Reject/note modal
  const [showNote,      setShowNote]      = useState(false);
  const [noteText,      setNoteText]      = useState("");
  const [pendingAction, setPendingAction] = useState<{ id: number; action: string } | null>(null);

  // Review modal
  const [showReview,  setShowReview]  = useState(false);
  const [reviewId,    setReviewId]    = useState<number | null>(null);
  const [reviewScore, setReviewScore] = useState(5);
  const [reviewNote,  setReviewNote]  = useState("");
  const [reviewing,   setReviewing]   = useState(false);

  const authHeader = { Authorization: `Bearer ${user?.token}`, "Content-Type": "application/json" };

  const loadRequests = useCallback(async () => {
    try {
      const res  = await fetch(`${API.V2.REQUESTS.LIST}?direction=${direction}&limit=100`, { headers: authHeader });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi tải danh sách");
      setRequests(Array.isArray(data) ? data : []);
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể tải dữ liệu");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.token, direction]);

  useEffect(() => {
    if (!user?.token) return;
    fetchAllDepartments(user.token).then(setAllDepts).catch(() => {});
  }, [user?.token]);

  useEffect(() => { loadRequests(); }, [loadRequests]);

  const onRefresh = useCallback(() => { setRefreshing(true); loadRequests(); }, [loadRequests]);

  async function doAction(requestId: number, action: string, body: Record<string, unknown> = {}) {
    setActioning(requestId);
    try {
      const res  = await fetch(API.V2.REQUESTS.ACTION(requestId, action), { method: "POST", headers: authHeader, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi thực hiện thao tác");
      invalidateList();
      await loadRequests();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể thực hiện thao tác");
    } finally {
      setActioning(null);
    }
  }

  function openNoteAction(id: number, action: string) {
    setPendingAction({ id, action }); setNoteText(""); setShowNote(true);
  }
  async function confirmNoteAction() {
    if (!pendingAction) return;
    setShowNote(false);
    await doAction(pendingAction.id, pendingAction.action, { note: noteText || undefined });
    setPendingAction(null);
  }

  async function submitReview() {
    if (!reviewId) return;
    setReviewing(true);
    try {
      const res  = await fetch(API.V2.REQUESTS.ACTION(reviewId, "review"), {
        method: "POST", headers: authHeader,
        body: JSON.stringify({ score: reviewScore || undefined, note: reviewNote || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi nghiệm thu");
      setShowReview(false);
      invalidateList();
      await loadRequests();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể nghiệm thu");
    } finally {
      setReviewing(false);
    }
  }

  async function createRequest() {
    if (!formTitle.trim())  { Alert.alert("Lỗi", "Vui lòng nhập tiêu đề"); return; }
    if (isAdmin && !formSourceDept) { Alert.alert("Lỗi", "Vui lòng chọn phòng ban gửi"); return; }
    if (!formTargetDept)    { Alert.alert("Lỗi", "Vui lòng chọn phòng ban nhận"); return; }
    if (isAdmin && formSourceDept === formTargetDept) { Alert.alert("Lỗi", "Phòng gửi và phòng nhận phải khác nhau"); return; }
    setCreating(true);
    try {
      const res  = await fetch(API.V2.REQUESTS.CREATE, {
        method: "POST", headers: authHeader,
        body: JSON.stringify({
          title: formTitle.trim(), description: formDesc.trim() || undefined,
          priority: formPriority, targetDeptId: formTargetDept,
          ...(isAdmin ? { sourceDeptId: formSourceDept } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi tạo yêu cầu");
      setShowCreate(false);
      setFormTitle(""); setFormDesc(""); setFormPriority("MEDIUM"); setFormTargetDept(null); setFormSourceDept(null);
      invalidateList();
      await loadRequests();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể tạo yêu cầu");
    } finally {
      setCreating(false);
    }
  }

  function renderActions(req: RequestItem) {
    if (actioning === req.id) return <ActivityIndicator size="small" color={Colors.secondary} style={{ marginTop: 8 }} />;
    const isMyDeptSource  = req.sourceDeptId === myDeptId;
    const isMyDeptTarget  = req.targetDeptId === myDeptId;
    const isAdminOrLeader = user?.role === "admin" || user?.role === "leader";
    if (!isAdminOrLeader) return null;

    const btn = (label: string, color: string, onPress: () => void, icon?: React.ReactNode) => (
      <TouchableOpacity key={label} style={[styles.actionBtn, { backgroundColor: color + "20", borderColor: color }]} onPress={onPress}>
        {icon}
        <Text style={[styles.actionBtnText, { color }]}>{label}</Text>
      </TouchableOpacity>
    );

    const actions: React.ReactNode[] = [];
    if (req.requestStatus === "PENDING_SOURCE_APPROVAL" && (isMyDeptSource || user?.role === "admin")) {
      actions.push(btn("Duyệt gửi", Colors.success, () => doAction(req.id, "approve"), <CheckCircle2 size={14} color={Colors.success} />));
      actions.push(btn("Hủy",       Colors.danger,  () => openNoteAction(req.id, "cancel"), <XCircle size={14} color={Colors.danger} />));
    }
    if (req.requestStatus === "PENDING_TARGET_ACCEPT" && (isMyDeptTarget || user?.role === "admin")) {
      actions.push(btn("Chấp nhận", Colors.success, () => doAction(req.id, "accept"),  <CheckCircle2 size={14} color={Colors.success} />));
      actions.push(btn("Từ chối",   Colors.danger,  () => openNoteAction(req.id, "reject"), <XCircle size={14} color={Colors.danger} />));
    }
    if (req.requestStatus === "IN_PROGRESS" && (isMyDeptTarget || user?.role === "admin")) {
      actions.push(btn("Xác nhận hoàn thành", Colors.secondary, () => openNoteAction(req.id, "confirm"), <Send size={14} color={Colors.secondary} />));
    }
    if (req.requestStatus === "PENDING_SOURCE_REVIEW" && (isMyDeptSource || user?.role === "admin")) {
      actions.push(btn("Nghiệm thu", Colors.warning, () => { setReviewId(req.id); setReviewScore(5); setReviewNote(""); setShowReview(true); }, <Star size={14} color={Colors.warning} />));
    }
    if (!["COMPLETED","REJECTED","CANCELLED"].includes(req.requestStatus) && user?.role === "admin") {
      if (req.requestStatus !== "PENDING_SOURCE_APPROVAL") {
        actions.push(btn("Hủy yêu cầu", "#6B7280", () => openNoteAction(req.id, "cancel"), <XCircle size={14} color="#6B7280" />));
      }
    }
    if (actions.length === 0) return null;
    return <View style={styles.actionsWrap}>{actions}</View>;
  }

  function renderItem({ item: req }: { item: RequestItem }) {
    const pm         = PRIORITY_META[req.priority] ?? { color: Colors.textMuted, bgColor: Colors.surface, label: req.priority };
    const sColor     = REQ_STATUS_COLOR[req.requestStatus] || Colors.textMuted;
    const isTerminal = ["COMPLETED","REJECTED","CANCELLED"].includes(req.requestStatus);
    const sla        = !isTerminal ? slaRemaining(req.slaDeadline) : null;
    const breached   = !isTerminal && Boolean(req.slaBreached);

    return (
      <View style={[styles.card, breached && styles.cardBreached]}>
        <TouchableOpacity onPress={() => router.push(`/work-item-detail?id=${req.workItemId}`)} activeOpacity={0.85}>
          <View style={styles.cardTop}>
            <Text style={styles.itemCode}>{req.itemCode}</Text>
            <View style={[styles.priorityBadge, { backgroundColor: pm.bgColor }]}>
              <Flag size={10} color={pm.color} />
              <Text style={[styles.priorityText, { color: pm.color }]}>{pm.label}</Text>
            </View>
          </View>

          <Text style={styles.cardTitle} numberOfLines={2}>{req.title}</Text>

          <View style={styles.deptFlow}>
            <View style={[styles.deptTag, { backgroundColor: (req.sourceDeptColor || Colors.secondary) + "25" }]}>
              <Text style={[styles.deptTagText, { color: req.sourceDeptColor || Colors.secondary }]}>{req.sourceDeptName || "—"}</Text>
            </View>
            <ArrowRightLeft size={14} color={Colors.textMuted} />
            <View style={[styles.deptTag, { backgroundColor: (req.targetDeptColor || Colors.textMuted) + "25" }]}>
              <Text style={[styles.deptTagText, { color: req.targetDeptColor || Colors.textMuted }]}>{req.targetDeptName || "—"}</Text>
            </View>
          </View>

          <View style={styles.cardMeta}>
            <View style={[styles.statusBadge, { backgroundColor: sColor + "25" }]}>
              <Text style={[styles.statusText, { color: sColor }]}>{REQ_STATUS_LABEL[req.requestStatus] || req.requestStatus}</Text>
            </View>
            {sla && (
              <View style={styles.slaChip}>
                <Clock size={11} color={sla.critical ? Colors.danger : Colors.textMuted} />
                <Text style={[styles.slaText, sla.critical && { color: Colors.danger }]}>{sla.text}</Text>
              </View>
            )}
            {breached && (
              <View style={styles.slaBreached}>
                <AlertTriangle size={11} color={Colors.danger} />
                <Text style={styles.slaBreachedText}>Vi phạm SLA</Text>
              </View>
            )}
            <ChevronRight size={14} color={Colors.textMuted} style={{ marginLeft: "auto" }} />
          </View>
        </TouchableOpacity>

        {req.progress > 0 && (
          <View style={styles.progressBarWrap}>
            <View style={[styles.progressBarFill, { width: `${req.progress}%` as `${number}%` }]} />
          </View>
        )}

        {renderActions(req)}
      </View>
    );
  }

  const outgoingCount   = requests.filter(r => r.sourceDeptId === myDeptId).length;
  const incomingCount   = requests.filter(r => r.targetDeptId === myDeptId).length;
  const pendingIncoming = requests.filter(r => r.targetDeptId === myDeptId && r.requestStatus === "PENDING_TARGET_ACCEPT").length;
  // Phòng gửi: admin chọn tay (formSourceDept), người dùng thường là phòng của họ (myDeptId)
  const effectiveSourceId = isAdmin ? formSourceDept : myDeptId;
  const targetDeptObj   = allDepts.find(d => d.id === formTargetDept);
  const sourceDeptObj   = allDepts.find(d => d.id === formSourceDept);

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
          <ArrowRightLeft size={20} color={Colors.secondary} />
          <Text style={styles.headerText}>Yêu cầu liên phòng</Text>
        </View>
        {(user?.role === "admin" || user?.role === "leader") && (
          <TouchableOpacity onPress={() => setShowCreate(true)} style={styles.addBtn}>
            <Plus size={20} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      {/* Direction tabs */}
      <View style={styles.directionTabs}>
        {([
          { key: "all",      label: "Tất cả",   count: requests.length },
          { key: "outgoing", label: "Gửi đi",    count: outgoingCount   },
          { key: "incoming", label: `Nhận về${pendingIncoming > 0 ? ` (${pendingIncoming})` : ""}`, count: incomingCount },
        ] as const).map(tab => (
          <TouchableOpacity
            key={tab.key}
            style={[styles.dirTab, direction === tab.key && styles.dirTabActive]}
            onPress={() => setDirection(tab.key)}
          >
            <Text style={[styles.dirTabText, direction === tab.key && styles.dirTabTextActive]}>{tab.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={requests}
        keyExtractor={r => String(r.id)}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <ArrowRightLeft size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Không có yêu cầu liên phòng</Text>
            {(user?.role === "admin" || user?.role === "leader") && (
              <TouchableOpacity style={styles.emptyBtn} onPress={() => setShowCreate(true)}>
                <Plus size={16} color={Colors.secondary} />
                <Text style={styles.emptyBtnText}>Tạo yêu cầu</Text>
              </TouchableOpacity>
            )}
          </View>
        }
      />

      {/* ── Create Modal ── */}
      <Modal visible={showCreate} transparent animationType="slide" onRequestClose={() => setShowCreate(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Tạo yêu cầu liên phòng</Text>
              <TouchableOpacity onPress={() => setShowCreate(false)}><X size={22} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Tiêu đề yêu cầu <Text style={styles.required}>*</Text></Text>
              <TextInput style={styles.input} placeholder="Mô tả ngắn yêu cầu..." placeholderTextColor={Colors.textMuted} value={formTitle} onChangeText={setFormTitle} />

              <Text style={styles.fieldLabel}>Chi tiết</Text>
              <TextInput style={[styles.input, styles.inputMultiline]} placeholder="Mô tả chi tiết yêu cầu..." placeholderTextColor={Colors.textMuted} value={formDesc} onChangeText={setFormDesc} multiline numberOfLines={4} />

              <Text style={styles.fieldLabel}>Mức độ ưu tiên & SLA</Text>
              <View style={styles.priorityGrid}>
                {PRIORITIES.map(p => {
                  const pm = PRIORITY_META[p];
                  return (
                    <TouchableOpacity
                      key={p}
                      style={[styles.priorityBtn, formPriority === p && { backgroundColor: pm.color + "20", borderColor: pm.color }]}
                      onPress={() => setFormPriority(p)}
                    >
                      <Text style={[styles.priorityBtnLabel, formPriority === p && { color: pm.color }]}>{pm.label}</Text>
                      <Text style={[styles.priorityBtnSla, formPriority === p && { color: pm.color + "CC" }]}>SLA {SLA_HOURS[p]}h</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {isAdmin && (
                <>
                  <Text style={styles.fieldLabel}>Phòng ban gửi <Text style={styles.required}>*</Text></Text>
                  <TouchableOpacity style={[styles.input, styles.pickerBtn]} onPress={() => setShowSrcPicker(true)}>
                    {sourceDeptObj ? (
                      <View style={styles.selectedDept}>
                        <View style={[styles.deptDot, { backgroundColor: sourceDeptObj.color || Colors.textMuted }]} />
                        <Text style={styles.pickerText}>{sourceDeptObj.name}</Text>
                      </View>
                    ) : (
                      <Text style={styles.placeholderText}>Chọn phòng ban gửi yêu cầu...</Text>
                    )}
                  </TouchableOpacity>
                </>
              )}

              <Text style={styles.fieldLabel}>Gửi tới phòng ban <Text style={styles.required}>*</Text></Text>
              <TouchableOpacity style={[styles.input, styles.pickerBtn]} onPress={() => setShowDeptPicker(true)}>
                {targetDeptObj ? (
                  <View style={styles.selectedDept}>
                    <View style={[styles.deptDot, { backgroundColor: targetDeptObj.color || Colors.textMuted }]} />
                    <Text style={styles.pickerText}>{targetDeptObj.name}</Text>
                  </View>
                ) : (
                  <Text style={styles.placeholderText}>Chọn phòng ban nhận yêu cầu...</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowCreate(false)}>
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, creating && styles.saveBtnDisabled]} onPress={createRequest} disabled={creating}>
                {creating ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Gửi yêu cầu</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Dept Picker */}
      <Modal visible={showDeptPicker} transparent animationType="slide" onRequestClose={() => setShowDeptPicker(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: "60%" }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chọn phòng ban nhận</Text>
              <TouchableOpacity onPress={() => setShowDeptPicker(false)}><X size={22} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            <FlatList
              data={allDepts.filter(d => d.id !== effectiveSourceId)}
              keyExtractor={d => String(d.id)}
              renderItem={({ item: dept }) => (
                <TouchableOpacity
                  style={[styles.deptRow, formTargetDept === dept.id && styles.deptRowSelected]}
                  onPress={() => { setFormTargetDept(dept.id); setShowDeptPicker(false); }}
                >
                  <View style={[styles.deptColorDot, { backgroundColor: dept.color || Colors.textMuted }]} />
                  <Text style={styles.deptRowName}>{dept.name}</Text>
                  {formTargetDept === dept.id && <CheckCircle2 size={18} color={Colors.secondary} />}
                </TouchableOpacity>
              )}
              ListEmptyComponent={<Text style={[styles.emptyText, { paddingTop: 20 }]}>Không có phòng ban khác</Text>}
            />
          </View>
        </View>
      </Modal>

      {/* Source Dept Picker (admin) */}
      <Modal visible={showSrcPicker} transparent animationType="slide" onRequestClose={() => setShowSrcPicker(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: "60%" }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chọn phòng ban gửi</Text>
              <TouchableOpacity onPress={() => setShowSrcPicker(false)}><X size={22} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            <FlatList
              data={allDepts.filter(d => d.id !== formTargetDept)}
              keyExtractor={d => String(d.id)}
              renderItem={({ item: dept }) => (
                <TouchableOpacity
                  style={[styles.deptRow, formSourceDept === dept.id && styles.deptRowSelected]}
                  onPress={() => { setFormSourceDept(dept.id); setShowSrcPicker(false); }}
                >
                  <View style={[styles.deptColorDot, { backgroundColor: dept.color || Colors.textMuted }]} />
                  <Text style={styles.deptRowName}>{dept.name}</Text>
                  {formSourceDept === dept.id && <CheckCircle2 size={18} color={Colors.secondary} />}
                </TouchableOpacity>
              )}
              ListEmptyComponent={<Text style={[styles.emptyText, { paddingTop: 20 }]}>Không có phòng ban</Text>}
            />
          </View>
        </View>
      </Modal>

      {/* Note / Reject Modal */}
      <Modal visible={showNote} transparent animationType="fade" onRequestClose={() => setShowNote(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: 30 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {pendingAction?.action === "reject" ? "Lý do từ chối" : pendingAction?.action === "cancel" ? "Lý do hủy" : "Ghi chú"}
              </Text>
              <TouchableOpacity onPress={() => setShowNote(false)}><X size={22} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            <TextInput style={[styles.input, styles.inputMultiline]} placeholder="Nhập lý do (không bắt buộc)..." placeholderTextColor={Colors.textMuted} value={noteText} onChangeText={setNoteText} multiline numberOfLines={3} autoFocus />
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowNote(false)}>
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, { backgroundColor: pendingAction?.action === "confirm" ? Colors.secondary : Colors.danger }]} onPress={confirmNoteAction}>
                <Text style={styles.saveBtnText}>Xác nhận</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Review Modal */}
      <Modal visible={showReview} transparent animationType="slide" onRequestClose={() => setShowReview(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Nghiệm thu yêu cầu</Text>
              <TouchableOpacity onPress={() => setShowReview(false)}><X size={22} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            <Text style={styles.fieldLabel}>Chất lượng thực hiện</Text>
            <View style={styles.starRow}>
              {[1,2,3,4,5].map(s => (
                <TouchableOpacity key={s} onPress={() => setReviewScore(s)}>
                  <Text style={[styles.starIcon, s <= reviewScore && styles.starActive]}>⭐</Text>
                </TouchableOpacity>
              ))}
              <Text style={styles.scoreLabel}>{reviewScore}/5</Text>
            </View>
            <Text style={styles.fieldLabel}>Nhận xét</Text>
            <TextInput style={[styles.input, styles.inputMultiline]} placeholder="Đánh giá chất lượng thực hiện..." placeholderTextColor={Colors.textMuted} value={reviewNote} onChangeText={setReviewNote} multiline numberOfLines={3} />
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowReview(false)}>
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, reviewing && styles.saveBtnDisabled]} onPress={submitReview} disabled={reviewing}>
                {reviewing ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Nghiệm thu</Text>}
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

  directionTabs:   { flexDirection: "row", backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border },
  dirTab:          { flex: 1, paddingVertical: 12, alignItems: "center" },
  dirTabActive:    { borderBottomWidth: 2, borderBottomColor: Colors.secondary },
  dirTabText:      { fontSize: 13, color: Colors.textMuted, fontWeight: "500" },
  dirTabTextActive:{ color: Colors.secondary, fontWeight: "700" },

  listContent: { padding: 12, gap: 10 },

  card:         { backgroundColor: Colors.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.border },
  cardBreached: { borderColor: Colors.danger + "60", backgroundColor: Colors.danger + "08" },
  cardTop:      { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  itemCode:     { fontSize: 11, color: Colors.textMuted, fontFamily: "monospace" },
  priorityBadge:{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  priorityText: { fontSize: 11, fontWeight: "600" },
  cardTitle:    { fontSize: 15, fontWeight: "700", color: Colors.text, marginBottom: 8 },

  deptFlow:    { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  deptTag:     { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  deptTagText: { fontSize: 12, fontWeight: "600" },

  cardMeta:    { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusText:  { fontSize: 11, fontWeight: "600" },
  slaChip:     { flexDirection: "row", alignItems: "center", gap: 4 },
  slaText:     { fontSize: 11, color: Colors.textMuted },
  slaBreached: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: Colors.danger + "20" },
  slaBreachedText: { fontSize: 11, color: Colors.danger, fontWeight: "700" },

  progressBarWrap: { height: 4, backgroundColor: Colors.surface, borderRadius: 2, marginTop: 10, overflow: "hidden" },
  progressBarFill: { height: 4, backgroundColor: Colors.secondary, borderRadius: 2 },

  actionsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  actionBtn:   { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1 },
  actionBtnText:{ fontSize: 13, fontWeight: "600" },

  empty:       { justifyContent: "center", alignItems: "center", paddingTop: 80, gap: 12 },
  emptyText:   { fontSize: 15, color: Colors.textMuted, textAlign: "center" },
  emptyBtn:    { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: Colors.secondary },
  emptyBtnText:{ fontSize: 14, color: Colors.secondary, fontWeight: "600" },

  modalOverlay:  { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalContent:  { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: "90%" },
  modalHeader:   { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle:    { fontSize: 17, fontWeight: "700", color: Colors.text },
  fieldLabel:    { fontSize: 13, color: Colors.textMuted, marginBottom: 6, marginTop: 12 },
  required:      { color: Colors.danger },
  input:         { backgroundColor: Colors.surface, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, color: Colors.text, padding: 12, fontSize: 14 },
  inputMultiline:{ height: 90, textAlignVertical: "top" },
  pickerBtn:     { justifyContent: "center" },
  pickerText:    { fontSize: 14, color: Colors.text },
  placeholderText:{ fontSize: 14, color: Colors.textMuted },

  priorityGrid:    { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  priorityBtn:     { flex: 1, minWidth: "45%", paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, alignItems: "center" },
  priorityBtnLabel:{ fontSize: 13, fontWeight: "600", color: Colors.textMuted },
  priorityBtnSla:  { fontSize: 11, color: Colors.textMuted + "80", marginTop: 2 },

  selectedDept: { flexDirection: "row", alignItems: "center", gap: 8 },
  deptDot:      { width: 10, height: 10, borderRadius: 5 },

  deptRow:         { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  deptRowSelected: { backgroundColor: Colors.secondary + "10" },
  deptColorDot:    { width: 12, height: 12, borderRadius: 6 },
  deptRowName:     { flex: 1, fontSize: 15, color: Colors.text, fontWeight: "500" },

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
