import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert,
  TextInput, Modal, ActivityIndicator, Platform, Animated,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useAuth } from "@/providers/AuthProvider";
import MLWatermark from "@/components/MLWatermark";
import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import { API } from "@/constants/api";
import {
  ArrowLeft, Play, CheckCircle, XCircle, Clock, AlertTriangle,
  MapPin, RefreshCw, Calendar, User, ChevronRight, GitBranch,
} from "lucide-react-native";

type Priority = "low" | "normal" | "high" | "urgent";

interface ChildTask {
  id: number;
  title: string;
  status: string;
  priority: Priority;
  progress: number;
  deadline: string | null;
  assignedToName: string | null;
}

interface HistoryEntry {
  fromStatus: string | null;
  toStatus: string | null;
  status: string | null;
  note: string | null;
  changedAt: string;
  changedByName: string | null;
}

interface Extension {
  id: number;
  reason: string;
  newDeadline: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  requestedByName: string | null;
}

interface TaskDetail {
  id: number;
  title: string;
  description: string | null;
  priority: Priority;
  status: string;
  progress: number;
  deadline: string | null;
  scheduledDate: string | null;
  startTime: string | null;
  endTime: string | null;
  sla: string | null;
  locationNote: string | null;
  requiresPhoto: boolean;
  requiresGPS: boolean;
  viewedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  parentTaskId: number | null;
  parentTitle: string | null;
  ownerName: string | null;
  assignedToName: string | null;
  createdByName: string | null;
  ownerId: number | null;
  assignedTo: number | null;
  children: ChildTask[];
  history: HistoryEntry[];
  extensions: Extension[];
}

const PRIORITY_COLOR: Record<Priority, string> = {
  urgent: "#E63946", high: "#F4A261", normal: Colors.secondary, low: Colors.textMuted,
};
const PRIORITY_LABEL: Record<Priority, string> = {
  urgent: "Khẩn cấp", high: "Cao", normal: "Bình thường", low: "Thấp",
};
const STATUS_LABEL: Record<string, string> = {
  NEW: "Mới", NOT_STARTED: "Chưa bắt đầu", IN_PROGRESS: "Đang thực hiện",
  PAUSED: "Tạm dừng", WAITING: "Chờ duyệt", EXTENDED: "Đã gia hạn",
  COMPLETED: "Hoàn thành", OVERDUE: "Quá hạn", CANCELLED: "Đã huỷ",
};
const STATUS_COLOR: Record<string, string> = {
  NEW: Colors.textMuted, NOT_STARTED: "#8E9CC4", IN_PROGRESS: Colors.secondary,
  PAUSED: Colors.warning, WAITING: "#F4A261", EXTENDED: "#9B59B6",
  COMPLETED: Colors.success, OVERDUE: Colors.danger, CANCELLED: Colors.textMuted,
};
const STATUS_BG: Record<string, string> = {
  NEW: Colors.surface, NOT_STARTED: Colors.surface, IN_PROGRESS: Colors.secondaryLight,
  PAUSED: Colors.warningLight, WAITING: Colors.warningLight, EXTENDED: "#EDE9FE",
  COMPLETED: Colors.successLight, OVERDUE: Colors.dangerLight, CANCELLED: Colors.surface,
};
const PRIORITY_BG: Record<Priority, string> = {
  urgent: Colors.dangerLight, high: Colors.warningLight,
  normal: Colors.secondaryLight, low: Colors.surface,
};

function formatCountdown(deadline: string) {
  const diff = new Date(deadline).getTime() - Date.now();
  if (diff <= 0) {
    const over = Math.abs(diff);
    const h = Math.floor(over / 3600000);
    const m = Math.floor((over % 3600000) / 60000);
    const s = Math.floor((over % 60000) / 1000);
    return { text: `+${h > 0 ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`, color: Colors.danger, overdue: true };
  }
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  const color = diff < 30 * 60 * 1000 ? Colors.warning : Colors.secondary;
  return { text: `${h > 0 ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`, color, overdue: false };
}

function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function TaskDetailScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [task, setTask] = useState<TaskDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [tick, setTick] = useState(0);
  const [showExtendModal, setShowExtendModal] = useState(false);
  const [extendReason, setExtendReason] = useState("");
  const [extendHours, setExtendHours] = useState("2");
  const [noteText, setNoteText] = useState("");
  const [showNoteFor, setShowNoteFor] = useState<"complete" | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const fetchTask = useCallback(async () => {
    if (!id) return;
    try {
      const res = await fetch(API.TASKS.DETAIL(Number(id)), {
        headers: { Authorization: `Bearer ${user?.token}` },
      });
      if (res.ok) setTask(await res.json());
    } catch (e) {
      console.log("fetch task detail error", e);
    } finally {
      setLoading(false);
    }
  }, [id, user?.token]);

  useEffect(() => { fetchTask(); }, [fetchTask]);

  useEffect(() => {
    if (!task || task.status !== "IN_PROGRESS") return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.04, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [task?.status]);

  const doAction = async (endpoint: string, method = "POST", body?: object) => {
    setActionLoading(true);
    try {
      const res = await fetch(endpoint, {
        method,
        headers: { Authorization: `Bearer ${user?.token}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.ok) {
        await fetchTask();
        return true;
      } else {
        const data = await res.json().catch(() => ({}));
        Alert.alert("Lỗi", data.error || "Thao tác thất bại");
        return false;
      }
    } catch (e) {
      Alert.alert("Lỗi", "Không thể kết nối server");
      return false;
    } finally {
      setActionLoading(false);
    }
  };

  const handleAccept = () => {
    Alert.alert("Nhận nhiệm vụ", "Xác nhận nhận nhiệm vụ này?", [
      { text: "Hủy", style: "cancel" },
      { text: "Nhận", onPress: () => doAction(API.LEADER.ACCEPT(Number(id))) },
    ]);
  };
  const handleStart = () => doAction(API.TASKS.START(Number(id)));
  const handleComplete = () => { setNoteText(""); setShowNoteFor("complete"); };

  const confirmAction = async () => {
    if (!showNoteFor) return;
    const aId = Number(id);
    if (showNoteFor === "complete") await doAction(API.TASKS.COMPLETE(aId), "POST", { note: noteText });
    setShowNoteFor(null);
  };

  const handleExtend = async () => {
    const hours = parseFloat(extendHours);
    if (!extendReason.trim() || isNaN(hours) || hours <= 0) {
      Alert.alert("Lỗi", "Vui lòng nhập lý do và số giờ hợp lệ");
      return;
    }
    const newDeadline = new Date(Date.now() + hours * 3600000).toISOString();
    const ok = await doAction(API.TASKS.EXTEND_REQUEST(Number(id)), "POST", { reason: extendReason.trim(), newDeadline });
    if (ok) {
      setShowExtendModal(false);
      setExtendReason("");
      setExtendHours("2");
      Alert.alert("Đã gửi", "Yêu cầu gia hạn đã gửi đến trưởng nhóm để phê duyệt.");
    }
  };

  if (loading) return <View style={styles.loadingContainer}><ActivityIndicator size="large" color={Colors.secondary} /></View>;
  if (!task) return <View style={styles.loadingContainer}><Text style={{ color: Colors.textMuted }}>Không tìm thấy công việc</Text></View>;

  const priorityColor = PRIORITY_COLOR[task.priority];
  const priorityBg = PRIORITY_BG[task.priority] || Colors.surface;
  const statusColor = STATUS_COLOR[task.status] || Colors.textMuted;
  const statusBg = STATUS_BG[task.status] || Colors.surface;
  const countdown = ["COMPLETED", "CANCELLED"].includes(task.status) || !task.deadline ? null : formatCountdown(task.deadline);
  const userId = Number(user?.id);
  const isLeader = user?.role === "leader";
  const isMyTask = task.assignedTo === userId || task.ownerId === userId;
  const canAccept = isLeader && task.status === "NEW" && task.ownerId === userId;
  const canStart = isMyTask && ["NOT_STARTED", "PAUSED", "NEW", "EXTENDED"].includes(task.status);
  const canComplete = isMyTask && ["IN_PROGRESS", "PAUSED", "NOT_STARTED"].includes(task.status);
  const canExtend = isMyTask && !["COMPLETED", "CANCELLED"].includes(task.status);
  const isDone = ["COMPLETED", "CANCELLED"].includes(task.status);

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient
        colors={Colors.gradientSecondary}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.topBar}
      >
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={20} color={Colors.textInvert} />
        </TouchableOpacity>
        <Text style={styles.topBarTitle} numberOfLines={1}>{task.title}</Text>
        <TouchableOpacity style={styles.refreshBtn} onPress={fetchTask}>
          <RefreshCw size={18} color={Colors.textInvert} />
        </TouchableOpacity>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.taskHeader, { borderLeftColor: priorityColor }]}>
          <View style={styles.taskHeaderTop}>
            <View style={[styles.priorityBadge, { backgroundColor: priorityBg }]}>
              <Text style={[styles.priorityText, { color: priorityColor }]}>{PRIORITY_LABEL[task.priority]}</Text>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
              <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
              <Text style={[styles.statusText, { color: statusColor }]}>{STATUS_LABEL[task.status] || task.status}</Text>
            </View>
          </View>
          <Text style={styles.taskTitle}>{task.title}</Text>
          {task.parentTitle ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <GitBranch size={12} color={Colors.textMuted} />
              <Text style={{ fontSize: 12, color: Colors.textMuted }}>Sub-task của: {task.parentTitle}</Text>
            </View>
          ) : null}
          {task.description ? <Text style={styles.taskDesc}>{task.description}</Text> : null}
          {task.progress > 0 && (
            <View style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontSize: 11, color: Colors.textMuted }}>Tiến độ</Text>
                <Text style={{ fontSize: 11, color: Colors.secondary, fontWeight: "700" as const }}>{task.progress}%</Text>
              </View>
              <View style={{ height: 6, backgroundColor: Colors.border, borderRadius: 3 }}>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: Colors.secondary, width: `${task.progress}%` as any }} />
              </View>
            </View>
          )}
        </View>

        {countdown && (
          <Animated.View style={[styles.countdownBox, { borderColor: countdown.color + "44", transform: task.status === "IN_PROGRESS" ? [{ scale: pulseAnim }] : [] }]}>
            {countdown.overdue ? <AlertTriangle size={20} color={countdown.color} /> : <Clock size={20} color={countdown.color} />}
            <Text style={[styles.countdownText, { color: countdown.color }]}>
              {countdown.overdue ? "Đã quá hạn " : "Còn lại "}
              <Text style={styles.countdownValue}>{countdown.text}</Text>
            </Text>
          </Animated.View>
        )}

        <View style={styles.metaCard}>
          {task.deadline ? <MetaRow icon={<Calendar size={15} color={Colors.textMuted} />} label="Hạn chót" value={fmtDate(task.deadline)} /> : null}
          {task.scheduledDate ? <MetaRow icon={<Calendar size={15} color={Colors.textMuted} />} label="Ngày thực hiện" value={new Date(task.scheduledDate).toLocaleDateString("vi-VN")} /> : null}
          {task.startTime && task.endTime ? <MetaRow icon={<Clock size={15} color={Colors.textMuted} />} label="Thời gian" value={`${task.startTime} – ${task.endTime}`} /> : null}
          {task.sla ? <MetaRow icon={<Clock size={15} color={Colors.textMuted} />} label="SLA" value={task.sla} /> : null}
          {task.locationNote ? <MetaRow icon={<MapPin size={15} color={Colors.textMuted} />} label="Địa điểm" value={task.locationNote} /> : null}
          {task.createdByName ? <MetaRow icon={<User size={15} color={Colors.textMuted} />} label="Người tạo" value={task.createdByName} /> : null}
          {task.requiresPhoto ? <MetaRow icon={<AlertTriangle size={15} color={Colors.warning} />} label="Yêu cầu" value="Cần ảnh minh chứng" /> : null}
          {task.startedAt ? <MetaRow icon={<Play size={15} color={Colors.textMuted} />} label="Bắt đầu" value={fmtDate(task.startedAt)} /> : null}
          {task.completedAt ? <MetaRow icon={<CheckCircle size={15} color={Colors.success} />} label="Hoàn thành" value={fmtDate(task.completedAt)} /> : null}
        </View>

        {!isDone && (
          <View style={styles.actionRow}>
            {canAccept && (
              <ActionBtn icon={<CheckCircle size={16} color="#fff" />} label="Nhận nhiệm vụ" color={Colors.secondary} onPress={handleAccept} loading={actionLoading} />
            )}
            {canStart && !canAccept && (
              <ActionBtn icon={<Play size={16} color="#fff" fill="#fff" />} label="Bắt đầu" color={Colors.secondary} onPress={handleStart} loading={actionLoading} />
            )}
            {canComplete && (
              <ActionBtn icon={<CheckCircle size={16} color="#fff" />} label="Hoàn thành" color={Colors.success} onPress={handleComplete} loading={actionLoading} />
            )}
            {canExtend && (
              <ActionBtn icon={<RefreshCw size={16} color="#fff" />} label="Gia hạn" color="#9B59B6" onPress={() => setShowExtendModal(true)} loading={actionLoading} />
            )}
          </View>
        )}

        {task.children.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Công việc con ({task.children.length})</Text>
            {task.children.map((c) => {
              const sc = STATUS_COLOR[c.status] || Colors.textMuted;
              const scBg = STATUS_BG[c.status] || Colors.surface;
              return (
                <TouchableOpacity key={c.id} style={styles.childCard} onPress={() => router.push(`/task-detail?id=${c.id}`)}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.childTitle}>{c.title}</Text>
                    <View style={styles.childMeta}>
                      <View style={[styles.childStatus, { backgroundColor: scBg }]}>
                        <Text style={[styles.childStatusText, { color: sc }]}>{STATUS_LABEL[c.status] || c.status}</Text>
                      </View>
                      {c.assignedToName ? <Text style={styles.childAssignee}>{c.assignedToName}</Text> : null}
                    </View>
                    {c.progress > 0 && (
                      <View style={{ height: 3, backgroundColor: Colors.border, borderRadius: 2 }}>
                        <View style={{ height: 3, borderRadius: 2, backgroundColor: sc, width: `${c.progress}%` as any }} />
                      </View>
                    )}
                  </View>
                  <ChevronRight size={16} color={Colors.textMuted} />
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {task.history.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Lịch sử trạng thái</Text>
            <View style={styles.timeline}>
              {task.history.map((h, i) => {
                const toSt = h.toStatus || h.status || "";
                const sc2 = STATUS_COLOR[toSt] || Colors.textMuted;
                return (
                  <View key={i} style={styles.timelineItem}>
                    <View style={styles.timelineDotCol}>
                      <View style={[styles.timelineDot, { backgroundColor: sc2 }]} />
                      {i < task.history.length - 1 && <View style={styles.timelineLine} />}
                    </View>
                    <View style={styles.timelineContent}>
                      <Text style={styles.timelineStatus}>{STATUS_LABEL[toSt] || toSt || "—"}</Text>
                      {h.note ? <Text style={styles.timelineNote}>{h.note}</Text> : null}
                      <Text style={styles.timelineTime}>{fmtDate(h.changedAt)}{h.changedByName ? ` · ${h.changedByName}` : ""}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {task.extensions.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Lịch sử gia hạn</Text>
            {task.extensions.map((ext) => (
              <View key={ext.id} style={styles.extCard}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={styles.extReason}>{ext.reason}</Text>
                  <View style={[styles.extStatusBadge, {
                    backgroundColor: ext.status === "approved" ? Colors.successLight : ext.status === "rejected" ? Colors.dangerLight : Colors.warningLight
                  }]}>
                    <Text style={[styles.extStatusText, { color: ext.status === "approved" ? Colors.success : ext.status === "rejected" ? Colors.danger : Colors.warning }]}>
                      {ext.status === "approved" ? "Đã duyệt" : ext.status === "rejected" ? "Từ chối" : "Chờ duyệt"}
                    </Text>
                  </View>
                </View>
                <Text style={styles.extDeadline}>Hạn mới: {fmtDate(ext.newDeadline)}</Text>
                <Text style={styles.extTime}>{fmtDate(ext.createdAt)}{ext.requestedByName ? ` · ${ext.requestedByName}` : ""}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <Modal visible={!!showNoteFor} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Hoàn thành công việc</Text>
            <Text style={styles.modalLabel}>Ghi chú (không bắt buộc)</Text>
            <TextInput
              style={styles.noteInput}
              placeholder="Nhập ghi chú..."
              placeholderTextColor={Colors.textMuted}
              value={noteText}
              onChangeText={setNoteText}
              multiline
              numberOfLines={3}
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowNoteFor(null)}>
                <Text style={styles.modalCancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalConfirmBtn, { backgroundColor: showNoteFor === "complete" ? Colors.success : Colors.warning }]}
                onPress={confirmAction} disabled={actionLoading}
              >
                {actionLoading ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.modalConfirmText}>Xác nhận</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showExtendModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Xin gia hạn</Text>
            <Text style={styles.modalLabel}>Lý do *</Text>
            <TextInput
              style={styles.noteInput}
              placeholder="Nhập lý do cần gia hạn..."
              placeholderTextColor={Colors.textMuted}
              value={extendReason}
              onChangeText={setExtendReason}
              multiline
              numberOfLines={3}
            />
            <Text style={styles.modalLabel}>Gia hạn thêm (giờ) *</Text>
            <TextInput
              style={[styles.noteInput, { height: 48 }]}
              placeholder="Ví dụ: 2"
              placeholderTextColor={Colors.textMuted}
              value={extendHours}
              onChangeText={setExtendHours}
              keyboardType="numeric"
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowExtendModal(false)}>
                <Text style={styles.modalCancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalConfirmBtn, { backgroundColor: "#9B59B6" }]}
                onPress={handleExtend} disabled={actionLoading}
              >
                {actionLoading ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.modalConfirmText}>Gửi yêu cầu</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function MetaRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <View style={styles.metaRow}>
      <View style={styles.metaIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.metaLabel}>{label}</Text>
        <Text style={styles.metaValue}>{value}</Text>
      </View>
    </View>
  );
}

function ActionBtn({ icon, label, color, onPress, loading }: { icon: React.ReactNode; label: string; color: string; onPress: () => void; loading: boolean }) {
  return (
    <TouchableOpacity style={[styles.actionBtn, { backgroundColor: color }]} onPress={onPress} disabled={loading} activeOpacity={0.8}>
      {loading ? <ActivityIndicator size="small" color="#fff" /> : icon}
      <Text style={styles.actionBtnText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, backgroundColor: Colors.background, alignItems: "center", justifyContent: "center" },
  topBar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: Platform.OS === "ios" ? 52 : 16, paddingBottom: 12, gap: 8 },
  backBtn: { padding: 6 },
  topBarTitle: { flex: 1, fontSize: 16, fontWeight: "700" as const, color: Colors.textInvert },
  refreshBtn: { padding: 6 },
  scroll: { padding: 16, gap: 14, paddingBottom: 40 },
  taskHeader: { backgroundColor: Colors.card, borderRadius: 16, padding: 16, borderLeftWidth: 4, borderWidth: 1, borderColor: Colors.border, gap: 10, ...Shadow.sm },
  taskHeaderTop: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  priorityBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  priorityText: { fontSize: 12, fontWeight: "700" as const },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  statusDot: { width: 7, height: 7, borderRadius: 3.5 },
  statusText: { fontSize: 12, fontWeight: "700" as const },
  taskTitle: { fontSize: 20, fontWeight: "800" as const, color: Colors.text, lineHeight: 26 },
  taskDesc: { fontSize: 14, color: Colors.textMuted, lineHeight: 20 },
  countdownBox: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1.5, justifyContent: "center", ...Shadow.xs },
  countdownText: { fontSize: 16, fontWeight: "600" as const },
  countdownValue: { fontSize: 22, fontWeight: "800" as const },
  metaCard: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, gap: 12, borderWidth: 1, borderColor: Colors.border, ...Shadow.sm },
  metaRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  metaIcon: { width: 28, height: 28, borderRadius: 8, backgroundColor: Colors.surface, alignItems: "center", justifyContent: "center" },
  metaLabel: { fontSize: 11, color: Colors.textMuted },
  metaValue: { fontSize: 14, color: Colors.text, fontWeight: "600" as const, marginTop: 1 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  actionBtn: { flex: 1, minWidth: 100, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 14, borderRadius: 12 },
  actionBtnText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
  section: { gap: 10 },
  sectionTitle: { fontSize: 14, fontWeight: "700" as const, color: Colors.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  childCard: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: Colors.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: Colors.border, ...Shadow.xs },
  childTitle: { fontSize: 14, fontWeight: "700" as const, color: Colors.text },
  childMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  childStatus: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  childStatusText: { fontSize: 11, fontWeight: "700" as const },
  childAssignee: { fontSize: 12, color: Colors.textMuted },
  timeline: { gap: 0 },
  timelineItem: { flexDirection: "row", gap: 12 },
  timelineDotCol: { alignItems: "center", width: 16 },
  timelineDot: { width: 12, height: 12, borderRadius: 6, marginTop: 4 },
  timelineLine: { flex: 1, width: 2, backgroundColor: Colors.border, marginVertical: 2 },
  timelineContent: { flex: 1, paddingBottom: 16, gap: 2 },
  timelineStatus: { fontSize: 14, fontWeight: "700" as const, color: Colors.text },
  timelineNote: { fontSize: 13, color: Colors.textMuted },
  timelineTime: { fontSize: 11, color: Colors.textMuted },
  extCard: { backgroundColor: Colors.surface, borderRadius: 10, padding: 12, gap: 4, borderWidth: 1, borderColor: Colors.border },
  extReason: { fontSize: 14, color: Colors.text, flex: 1, marginRight: 8 },
  extDeadline: { fontSize: 13, color: "#9B59B6", fontWeight: "700" as const },
  extTime: { fontSize: 11, color: Colors.textMuted },
  extStatusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  extStatusText: { fontSize: 11, fontWeight: "700" as const },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalBox: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 14, paddingBottom: Platform.OS === "ios" ? 34 : 20 },
  modalTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  modalLabel: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  noteInput: { backgroundColor: Colors.surface, borderRadius: 10, padding: 12, color: Colors.text, borderWidth: 1, borderColor: Colors.border, minHeight: 80, textAlignVertical: "top" as const },
  modalBtns: { flexDirection: "row", gap: 12 },
  modalCancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: Colors.surface, alignItems: "center" },
  modalCancelText: { color: Colors.textMuted, fontWeight: "700" as const, fontSize: 15 },
  modalConfirmBtn: { flex: 2, paddingVertical: 14, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  modalConfirmText: { color: "#fff", fontWeight: "700" as const, fontSize: 15 },
});
