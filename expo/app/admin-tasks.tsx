import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  Modal, Alert, ActivityIndicator, Platform, RefreshControl, Switch,
} from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/providers/AuthProvider";
import MLWatermark from "@/components/MLWatermark";
import Colors from "@/constants/colors";
import { API } from "@/constants/api";
import {
  ArrowLeft, Plus, Trash2, ListTodo, TrendingUp, ChevronRight,
  Calendar, MapPin, Users, X,
} from "lucide-react-native";

type Priority = "low" | "normal" | "high" | "urgent";
type TabType = "list" | "create" | "kpi";

interface Leader { id: number; fullName: string; userCode: string; team?: string; }
interface AdminTask {
  id: number; title: string; description: string | null; priority: Priority; status: string; progress: number;
  deadline: string | null; scheduledDate: string | null; locationNote: string | null;
  sla: string | null; requiresPhoto: boolean; requiresGPS: boolean;
  ownerId: number | null; ownerName: string | null; ownerCode: string | null;
  createdByName: string | null; createdAt: string;
  childCount: number; completedChildCount: number;
}
interface LeaderKpi {
  leaderId: number; leaderName: string; leaderCode: string; leaderTeam?: string;
  total: number; completed: number; inProgress: number; notStarted: number; overdue: number; teamSize: number;
}
interface DrillDownTask {
  id: number; title: string; status: string; priority: string; progress: number;
  deadline: string | null; locationNote: string | null; childCount: number; completedChildCount: number;
}
interface DrillDownMember {
  id: number; fullName: string; userCode: string; total: number; completed: number; inProgress: number; overdue: number;
}
interface DrillDown {
  leader: { id: number; fullName: string; userCode: string; team?: string };
  tasks: DrillDownTask[];
  team: DrillDownMember[];
}

const PRIORITY_COLOR: Record<Priority, string> = { urgent: "#E63946", high: "#F4A261", normal: Colors.secondary, low: Colors.textMuted };
const PRIORITY_LABEL: Record<Priority, string> = { urgent: "Khẩn cấp", high: "Cao", normal: "Bình thường", low: "Thấp" };
const STATUS_COLOR: Record<string, string> = {
  NEW: Colors.textMuted, NOT_STARTED: "#8E9CC4", IN_PROGRESS: Colors.secondary,
  PAUSED: Colors.warning, WAITING: "#F4A261", EXTENDED: "#9B59B6",
  COMPLETED: Colors.success, OVERDUE: Colors.danger, CANCELLED: Colors.textMuted,
};
const STATUS_LABEL: Record<string, string> = {
  NEW: "Mới", NOT_STARTED: "Chưa bắt đầu", IN_PROGRESS: "Đang làm",
  PAUSED: "Tạm dừng", WAITING: "Chờ duyệt", EXTENDED: "Đã gia hạn",
  COMPLETED: "Hoàn thành", OVERDUE: "Quá hạn", CANCELLED: "Đã huỷ",
};

function fmtDateTime(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function AdminTasksScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const isAdmin = user?.role === "admin";
  const [tab, setTab] = useState<TabType>("list");

  const [tasks, setTasks] = useState<AdminTask[]>([]);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [kpiData, setKpiData] = useState<LeaderKpi[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Create form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority>("normal");
  const [selectedLeaderId, setSelectedLeaderId] = useState<number | null>(null);
  const [deadlineDate, setDeadlineDate] = useState("");
  const [deadlineTime, setDeadlineTime] = useState("17:00");
  const [scheduledDate, setScheduledDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [sla, setSla] = useState("");
  const [locationNote, setLocationNote] = useState("");
  const [requiresPhoto, setRequiresPhoto] = useState(false);
  const [requiresGPS, setRequiresGPS] = useState(false);
  const [saving, setSaving] = useState(false);

  // Pickers / modals
  const [showLeaderPicker, setShowLeaderPicker] = useState(false);
  const [drillDown, setDrillDown] = useState<DrillDown | null>(null);
  const [drillLoading, setDrillLoading] = useState(false);

  const token = user?.token;

  const fetchAll = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [tasksRes, leadersRes, kpiRes] = await Promise.all([
        fetch(API.TASKS.ADMIN_LIST, { headers }),
        fetch(API.LEADER.LEADERS, { headers }),
        fetch(API.TASKS.ADMIN_LEADER_KPI(), { headers }),
      ]);
      if (tasksRes.ok) setTasks(await tasksRes.json());
      if (leadersRes.ok) setLeaders(await leadersRes.json());
      if (kpiRes.ok) setKpiData(await kpiRes.json());
    } catch { /* best effort */ }
    finally { setLoading(false); setRefreshing(false); }
  }, [token]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const openDrillDown = async (leaderId: number) => {
    setDrillLoading(true);
    try {
      const res = await fetch(API.TASKS.ADMIN_LEADER_OVERVIEW(leaderId), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setDrillDown(await res.json());
      else Alert.alert("Lỗi", "Không thể tải thông tin Leader");
    } catch { Alert.alert("Lỗi", "Không thể kết nối server"); }
    finally { setDrillLoading(false); }
  };

  const handleCreate = async () => {
    if (!title.trim()) { Alert.alert("Lỗi", "Vui lòng nhập tiêu đề"); return; }
    if (isAdmin && !selectedLeaderId) { Alert.alert("Lỗi", "Admin phải chọn Leader phụ trách"); return; }
    setSaving(true);
    try {
      let deadlineISO: string | null = null;
      if (deadlineDate) {
        const dt = new Date(`${deadlineDate}T${deadlineTime || "17:00"}:00`);
        if (!isNaN(dt.getTime())) deadlineISO = dt.toISOString();
      }
      const res = await fetch(API.TASKS.ADMIN_LIST, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          priority, ownerId: selectedLeaderId,
          locationNote: locationNote.trim() || null,
          deadline: deadlineISO,
          scheduledDate: scheduledDate || null,
          startTime: startTime || null,
          endTime: endTime || null,
          sla: sla.trim() || null,
          requiresPhoto, requiresGPS,
        }),
      });
      if (res.ok) {
        const leaderName = leaders.find(l => l.id === selectedLeaderId)?.fullName || "Leader";
        Alert.alert("Thành công", `Đã tạo và giao cho ${leaderName}`);
        setTitle(""); setDescription(""); setPriority("normal"); setSelectedLeaderId(null);
        setDeadlineDate(""); setDeadlineTime("17:00"); setScheduledDate("");
        setStartTime(""); setEndTime(""); setSla(""); setLocationNote("");
        setRequiresPhoto(false); setRequiresGPS(false);
        setTab("list");
        await fetchAll();
      } else {
        const d = await res.json().catch(() => ({}));
        Alert.alert("Lỗi", d.error || "Không thể tạo công việc");
      }
    } catch { Alert.alert("Lỗi", "Không thể kết nối server"); }
    finally { setSaving(false); }
  };

  const handleDelete = (task: AdminTask) => {
    Alert.alert("Xác nhận", `Huỷ công việc "${task.title}"?`, [
      { text: "Không", style: "cancel" },
      {
        text: "Huỷ bỏ", style: "destructive",
        onPress: async () => {
          const res = await fetch(API.TASKS.ADMIN_TASK(task.id), {
            method: "DELETE", headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) fetchAll();
          else Alert.alert("Lỗi", "Không thể huỷ công việc");
        },
      },
    ]);
  };

  const filteredTasks = statusFilter === "ALL" ? tasks : tasks.filter(t => t.status === statusFilter);
  const selectedLeader = leaders.find(l => l.id === selectedLeaderId);
  const STATUS_FILTERS = ["ALL", "NEW", "NOT_STARTED", "IN_PROGRESS", "PAUSED", "WAITING", "EXTENDED", "COMPLETED"];

  return (
    <View style={styles.container}>
      <MLWatermark />
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={20} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Quản lý công việc</Text>
      </View>

      <View style={styles.tabRow}>
        {([["list", "Danh sách", ListTodo], ["create", "Tạo mới", Plus], ...(isAdmin ? [["kpi", "KPI", TrendingUp]] : [])] as [TabType, string, any][]).map(([key, label, Icon]) => (
          <TouchableOpacity key={key} style={[styles.tab, tab === key && styles.tabActive]} onPress={() => setTab(key)}>
            <Icon size={15} color={tab === key ? Colors.secondary : Colors.textMuted} />
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* ===== LIST TAB ===== */}
      {tab === "list" && (
        <View style={{ flex: 1 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {STATUS_FILTERS.map(s => (
              <TouchableOpacity key={s} style={[styles.filterChip, statusFilter === s && styles.filterChipActive]} onPress={() => setStatusFilter(s)}>
                <Text style={[styles.filterChipText, statusFilter === s && styles.filterChipTextActive]}>
                  {s === "ALL" ? "Tất cả" : STATUS_LABEL[s] || s}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          {loading ? (
            <View style={styles.center}><ActivityIndicator size="large" color={Colors.secondary} /></View>
          ) : (
            <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchAll(true)} tintColor={Colors.secondary} />}>
              {filteredTasks.length === 0 ? (
                <View style={styles.empty}>
                  <ListTodo size={48} color={Colors.textMuted} />
                  <Text style={styles.emptyText}>Chưa có công việc</Text>
                </View>
              ) : (
                filteredTasks.map(task => {
                  const sc = STATUS_COLOR[task.status] || Colors.textMuted;
                  const pc = PRIORITY_COLOR[task.priority];
                  return (
                    <View key={task.id} style={styles.taskCard}>
                      <View style={[styles.priorityBar, { backgroundColor: pc }]} />
                      <View style={styles.taskCardBody}>
                        <View style={styles.taskCardHeader}>
                          <Text style={styles.taskCardTitle} numberOfLines={2}>{task.title}</Text>
                          <TouchableOpacity onPress={() => handleDelete(task)} style={styles.deleteBtn}>
                            <Trash2 size={14} color={Colors.danger} />
                          </TouchableOpacity>
                        </View>
                        <View style={styles.taskCardMeta}>
                          <View style={[styles.statusChip, { backgroundColor: sc + "22" }]}>
                            <View style={[styles.statusDot, { backgroundColor: sc }]} />
                            <Text style={[styles.statusChipText, { color: sc }]}>{STATUS_LABEL[task.status] || task.status}</Text>
                          </View>
                          <View style={[styles.priorityChip, { backgroundColor: pc + "22" }]}>
                            <Text style={[styles.priorityChipText, { color: pc }]}>{PRIORITY_LABEL[task.priority]}</Text>
                          </View>
                        </View>
                        {task.ownerName && (
                          <View style={styles.taskCardRow}>
                            <Users size={12} color={Colors.textMuted} />
                            <Text style={styles.taskCardRowText}>Leader: {task.ownerName}</Text>
                          </View>
                        )}
                        {task.deadline && (
                          <View style={styles.taskCardRow}>
                            <Calendar size={12} color={Colors.textMuted} />
                            <Text style={styles.taskCardRowText}>Hạn: {fmtDateTime(task.deadline)}</Text>
                          </View>
                        )}
                        {task.locationNote && (
                          <View style={styles.taskCardRow}>
                            <MapPin size={12} color={Colors.textMuted} />
                            <Text style={styles.taskCardRowText} numberOfLines={1}>{task.locationNote}</Text>
                          </View>
                        )}
                        {task.childCount > 0 && (
                          <View style={styles.taskCardRow}>
                            <ChevronRight size={12} color={Colors.textMuted} />
                            <Text style={styles.taskCardRowText}>{task.completedChildCount}/{task.childCount} việc con xong</Text>
                          </View>
                        )}
                        {task.progress > 0 && (
                          <View style={{ marginTop: 4, gap: 2 }}>
                            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                              <Text style={{ fontSize: 10, color: Colors.textMuted }}>Tiến độ</Text>
                              <Text style={{ fontSize: 10, color: Colors.secondary, fontWeight: "700" as const }}>{task.progress}%</Text>
                            </View>
                            <View style={{ height: 4, backgroundColor: Colors.border, borderRadius: 2 }}>
                              <View style={{ height: 4, borderRadius: 2, backgroundColor: Colors.secondary, width: `${task.progress}%` as any }} />
                            </View>
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>
          )}
        </View>
      )}

      {/* ===== CREATE TAB ===== */}
      {tab === "create" && (
        <ScrollView contentContainerStyle={styles.formScroll}>
          <View style={styles.formSection}>
            <Text style={styles.formSectionTitle}>THÔNG TIN CÔNG VIỆC</Text>
            <FormField label="Tiêu đề *">
              <TextInput style={styles.input} placeholder="Nhập tiêu đề..." placeholderTextColor={Colors.textMuted} value={title} onChangeText={setTitle} />
            </FormField>
            <FormField label="Mô tả">
              <TextInput style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]} placeholder="Nhập mô tả..." placeholderTextColor={Colors.textMuted} value={description} onChangeText={setDescription} multiline />
            </FormField>
            <FormField label="Mức độ ưu tiên">
              <View style={styles.priorityRow}>
                {(["low", "normal", "high", "urgent"] as Priority[]).map(p => (
                  <TouchableOpacity key={p} style={[styles.priorityBtn, priority === p && { backgroundColor: PRIORITY_COLOR[p], borderColor: PRIORITY_COLOR[p] }]} onPress={() => setPriority(p)}>
                    <Text style={[styles.priorityBtnText, priority === p && { color: "#fff" }]}>{PRIORITY_LABEL[p]}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </FormField>
          </View>

          <View style={styles.formSection}>
            <Text style={styles.formSectionTitle}>GIAO VIỆC CHO LEADER</Text>
            <Text style={styles.formHint}>Admin chỉ giao việc cho Leader. Leader sẽ chịu trách nhiệm phân công nhân viên trong đội.</Text>
            <FormField label="Leader phụ trách *">
              <TouchableOpacity style={styles.pickerBtn} onPress={() => setShowLeaderPicker(true)}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.pickerBtnText, !selectedLeader && { color: Colors.textMuted }]}>
                    {selectedLeader ? `${selectedLeader.fullName} (${selectedLeader.userCode})` : "Chọn Leader..."}
                  </Text>
                  {selectedLeader?.team && (
                    <Text style={styles.pickerSubText}>Đội: {selectedLeader.team}</Text>
                  )}
                </View>
                <ChevronRight size={16} color={Colors.textMuted} />
              </TouchableOpacity>
            </FormField>
          </View>

          <View style={styles.formSection}>
            <Text style={styles.formSectionTitle}>THỜI GIAN</Text>
            <FormField label="Ngày thực hiện">
              <TextInput style={styles.input} placeholder="YYYY-MM-DD" placeholderTextColor={Colors.textMuted} value={scheduledDate} onChangeText={setScheduledDate} />
            </FormField>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <FormField label="Bắt đầu ca">
                  <TextInput style={styles.input} placeholder="08:00" placeholderTextColor={Colors.textMuted} value={startTime} onChangeText={setStartTime} />
                </FormField>
              </View>
              <View style={{ flex: 1 }}>
                <FormField label="Kết thúc ca">
                  <TextInput style={styles.input} placeholder="17:00" placeholderTextColor={Colors.textMuted} value={endTime} onChangeText={setEndTime} />
                </FormField>
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <FormField label="Ngày hạn chót">
                  <TextInput style={styles.input} placeholder="YYYY-MM-DD" placeholderTextColor={Colors.textMuted} value={deadlineDate} onChangeText={setDeadlineDate} />
                </FormField>
              </View>
              <View style={{ flex: 1 }}>
                <FormField label="Giờ hạn chót">
                  <TextInput style={styles.input} placeholder="17:00" placeholderTextColor={Colors.textMuted} value={deadlineTime} onChangeText={setDeadlineTime} />
                </FormField>
              </View>
            </View>
            <FormField label="SLA">
              <TextInput style={styles.input} placeholder="Ví dụ: 8 giờ làm việc" placeholderTextColor={Colors.textMuted} value={sla} onChangeText={setSla} />
            </FormField>
          </View>

          <View style={styles.formSection}>
            <Text style={styles.formSectionTitle}>KHÁC</Text>
            <FormField label="Địa điểm">
              <TextInput style={styles.input} placeholder="Nhập địa điểm..." placeholderTextColor={Colors.textMuted} value={locationNote} onChangeText={setLocationNote} />
            </FormField>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Yêu cầu ảnh minh chứng</Text>
              <Switch value={requiresPhoto} onValueChange={setRequiresPhoto} trackColor={{ true: Colors.secondary }} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Yêu cầu GPS</Text>
              <Switch value={requiresGPS} onValueChange={setRequiresGPS} trackColor={{ true: Colors.secondary }} />
            </View>
          </View>

          <TouchableOpacity style={[styles.submitBtn, saving && { opacity: 0.6 }]} onPress={handleCreate} disabled={saving}>
            {saving ? <ActivityIndicator size="small" color="#fff" /> : <Plus size={18} color="#fff" />}
            <Text style={styles.submitBtnText}>{saving ? "Đang tạo..." : "Tạo & Giao việc"}</Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* ===== KPI TAB ===== */}
      {tab === "kpi" && isAdmin && (
        <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchAll(true)} tintColor={Colors.secondary} />}>
          {kpiData.length === 0 ? (
            <View style={styles.empty}>
              <TrendingUp size={48} color={Colors.textMuted} />
              <Text style={styles.emptyText}>Chưa có dữ liệu KPI</Text>
            </View>
          ) : (
            kpiData.map(k => {
              const rate = k.total > 0 ? Math.round((k.completed / k.total) * 100) : 0;
              const rateColor = rate >= 80 ? Colors.success : rate >= 50 ? Colors.warning : Colors.danger;
              return (
                <TouchableOpacity key={k.leaderId} style={styles.kpiCard} onPress={() => openDrillDown(k.leaderId)} activeOpacity={0.8}>
                  <View style={styles.kpiHeader}>
                    <View style={styles.kpiAvatar}>
                      <Text style={styles.kpiAvatarText}>{k.leaderName.charAt(0)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.kpiName}>{k.leaderName}</Text>
                      <Text style={styles.kpiCode}>
                        {k.leaderCode}
                        {k.leaderTeam ? ` · ${k.leaderTeam}` : ""}
                        {` · ${k.teamSize} thành viên`}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 2 }}>
                      <View style={[styles.rateChip, { backgroundColor: rateColor + "22" }]}>
                        <Text style={[styles.rateText, { color: rateColor }]}>{rate}%</Text>
                      </View>
                      <Text style={{ fontSize: 10, color: Colors.textMuted }}>Xem chi tiết</Text>
                    </View>
                  </View>
                  <View style={{ height: 6, backgroundColor: Colors.border, borderRadius: 3, marginBottom: 10 }}>
                    <View style={{ height: 6, borderRadius: 3, backgroundColor: rateColor, width: `${rate}%` as any }} />
                  </View>
                  <View style={styles.kpiStats}>
                    <KpiStat label="Tổng" value={k.total} color={Colors.text} />
                    <KpiStat label="Xong" value={k.completed} color={Colors.success} />
                    <KpiStat label="Đang làm" value={k.inProgress} color={Colors.secondary} />
                    <KpiStat label="Chưa bắt đầu" value={k.notStarted} color={Colors.textMuted} />
                    <KpiStat label="Quá hạn" value={k.overdue} color={Colors.danger} />
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>
      )}

      {/* Leader Picker Modal */}
      <Modal visible={showLeaderPicker} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chọn Leader phụ trách</Text>
              <TouchableOpacity onPress={() => setShowLeaderPicker(false)}><X size={20} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            <ScrollView>
              {leaders.length === 0 ? (
                <View style={{ padding: 24, alignItems: "center" }}>
                  <Text style={styles.emptyText}>Chưa có Leader nào</Text>
                  <Text style={{ fontSize: 12, color: Colors.textMuted, marginTop: 4 }}>Vào Quản lý nhân sự → đặt Role = Leader</Text>
                </View>
              ) : (
                leaders.map(l => (
                  <TouchableOpacity key={l.id} style={[styles.pickerItem, selectedLeaderId === l.id && styles.pickerItemActive]} onPress={() => { setSelectedLeaderId(l.id); setShowLeaderPicker(false); }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      <View style={[styles.miniAvatar, selectedLeaderId === l.id && { backgroundColor: Colors.secondary }]}>
                        <Text style={[styles.miniAvatarText, selectedLeaderId === l.id && { color: "#fff" }]}>{l.fullName.charAt(0)}</Text>
                      </View>
                      <View>
                        <Text style={[styles.pickerItemText, selectedLeaderId === l.id && { color: Colors.secondary }]}>{l.fullName} ({l.userCode})</Text>
                        {l.team && <Text style={{ fontSize: 12, color: Colors.textMuted }}>Đội: {l.team}</Text>}
                      </View>
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Drill-down Modal */}
      <Modal visible={!!drillDown || drillLoading} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { maxHeight: "90%" }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>{drillDown?.leader.fullName || "Đang tải..."}</Text>
                {drillDown?.leader.team && <Text style={styles.modalSubtitle}>Đội: {drillDown.leader.team}</Text>}
              </View>
              <TouchableOpacity onPress={() => setDrillDown(null)}>
                <X size={20} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>
            {drillLoading ? (
              <View style={{ padding: 40, alignItems: "center" }}>
                <ActivityIndicator size="large" color={Colors.secondary} />
              </View>
            ) : drillDown ? (
              <ScrollView contentContainerStyle={{ padding: 14, gap: 16, paddingBottom: 24 }}>
                {/* Tasks */}
                <View>
                  <Text style={styles.drillSection}>NHIỆM VỤ ({drillDown.tasks.length})</Text>
                  {drillDown.tasks.length === 0 ? (
                    <Text style={{ color: Colors.textMuted, fontSize: 13 }}>Chưa có nhiệm vụ</Text>
                  ) : (
                    drillDown.tasks.map(t => {
                      const sc = STATUS_COLOR[t.status] || Colors.textMuted;
                      const pc = PRIORITY_COLOR[t.priority as Priority] || Colors.textMuted;
                      return (
                        <View key={t.id} style={styles.drillTaskCard}>
                          <View style={[styles.priorityBar, { backgroundColor: pc }]} />
                          <View style={{ flex: 1, padding: 10, gap: 4 }}>
                            <Text style={{ fontSize: 14, fontWeight: "700" as const, color: Colors.text }} numberOfLines={1}>{t.title}</Text>
                            <View style={{ flexDirection: "row", gap: 6 }}>
                              <View style={[styles.statusChip, { backgroundColor: sc + "22" }]}>
                                <View style={[styles.statusDot, { backgroundColor: sc }]} />
                                <Text style={[styles.statusChipText, { color: sc }]}>{STATUS_LABEL[t.status] || t.status}</Text>
                              </View>
                            </View>
                            {t.deadline && (
                              <View style={styles.taskCardRow}>
                                <Calendar size={11} color={Colors.textMuted} />
                                <Text style={{ fontSize: 11, color: Colors.textMuted }}>Hạn: {fmtDateTime(t.deadline)}</Text>
                              </View>
                            )}
                            {t.childCount > 0 && (
                              <View style={styles.taskCardRow}>
                                <Users size={11} color={Colors.textMuted} />
                                <Text style={{ fontSize: 11, color: Colors.textMuted }}>{t.completedChildCount}/{t.childCount} việc con xong</Text>
                              </View>
                            )}
                            {t.progress > 0 && (
                              <View style={{ height: 3, backgroundColor: Colors.border, borderRadius: 2, marginTop: 2 }}>
                                <View style={{ height: 3, borderRadius: 2, backgroundColor: Colors.secondary, width: `${t.progress}%` as any }} />
                              </View>
                            )}
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>
                {/* Team */}
                <View>
                  <Text style={styles.drillSection}>TIẾN ĐỘ ĐỘI ({drillDown.team.length} người)</Text>
                  {drillDown.team.length === 0 ? (
                    <Text style={{ color: Colors.textMuted, fontSize: 13 }}>Chưa có nhân viên trong đội</Text>
                  ) : (
                    drillDown.team.map(m => {
                      const rate = m.total > 0 ? Math.round((m.completed / m.total) * 100) : 0;
                      const rateColor = rate >= 80 ? Colors.success : rate >= 50 ? Colors.warning : Colors.danger;
                      return (
                        <View key={m.id} style={styles.drillMemberCard}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }}>
                            <View style={styles.miniAvatar}>
                              <Text style={styles.miniAvatarText}>{m.fullName.charAt(0)}</Text>
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={{ fontSize: 14, fontWeight: "600" as const, color: Colors.text }}>{m.fullName}</Text>
                              <Text style={{ fontSize: 11, color: Colors.textMuted }}>{m.userCode}</Text>
                            </View>
                            <Text style={{ fontSize: 13, fontWeight: "700" as const, color: rateColor }}>{rate}%</Text>
                          </View>
                          <View style={{ height: 4, backgroundColor: Colors.border, borderRadius: 2, marginBottom: 6 }}>
                            <View style={{ height: 4, borderRadius: 2, backgroundColor: rateColor, width: `${rate}%` as any }} />
                          </View>
                          <View style={{ flexDirection: "row", gap: 6 }}>
                            <MiniStat label="Tổng" value={m.total} color={Colors.text} />
                            <MiniStat label="Xong" value={m.completed} color={Colors.success} />
                            <MiniStat label="Đang làm" value={m.inProgress} color={Colors.secondary} />
                            <MiniStat label="Quá hạn" value={m.overdue} color={Colors.danger} />
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.formField}>
      <Text style={styles.formFieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

function KpiStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.kpiStatBox}>
      <Text style={[styles.kpiStatValue, { color }]}>{value}</Text>
      <Text style={styles.kpiStatLabel}>{label}</Text>
    </View>
  );
}

function MiniStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center", backgroundColor: Colors.surfaceLight, borderRadius: 6, paddingVertical: 5 }}>
      <Text style={{ fontSize: 14, fontWeight: "800" as const, color }}>{value}</Text>
      <Text style={{ fontSize: 9, color: Colors.textMuted, textAlign: "center" as const }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  topBar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: Platform.OS === "ios" ? 52 : 16, paddingBottom: 12, gap: 8, backgroundColor: Colors.surface, borderBottomWidth: 1, borderBottomColor: Colors.border },
  backBtn: { padding: 6 },
  topBarTitle: { flex: 1, fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  tabRow: { flexDirection: "row", backgroundColor: Colors.surface, borderBottomWidth: 1, borderBottomColor: Colors.border },
  tab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12 },
  tabActive: { borderBottomWidth: 2, borderBottomColor: Colors.secondary },
  tabText: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  tabTextActive: { color: Colors.secondary },
  filterRow: { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  filterChipActive: { backgroundColor: Colors.secondary + "22", borderColor: Colors.secondary },
  filterChipText: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const },
  filterChipTextActive: { color: Colors.secondary },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 12, gap: 10, paddingBottom: 24 },
  empty: { alignItems: "center", gap: 10, paddingTop: 60 },
  emptyText: { fontSize: 15, color: Colors.textMuted },
  taskCard: { flexDirection: "row", backgroundColor: Colors.surface, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, overflow: "hidden" },
  priorityBar: { width: 4 },
  taskCardBody: { flex: 1, padding: 12, gap: 6 },
  taskCardHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  taskCardTitle: { flex: 1, fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  deleteBtn: { padding: 4 },
  taskCardMeta: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  taskCardRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  taskCardRowText: { fontSize: 12, color: Colors.textMuted, flex: 1 },
  statusChip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusChipText: { fontSize: 11, fontWeight: "700" as const },
  priorityChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  priorityChipText: { fontSize: 11, fontWeight: "700" as const },
  // Form
  formScroll: { padding: 16, gap: 16, paddingBottom: 40 },
  formSection: { backgroundColor: Colors.surface, borderRadius: 16, padding: 16, gap: 14, borderWidth: 1, borderColor: Colors.border },
  formSectionTitle: { fontSize: 11, fontWeight: "700" as const, color: Colors.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.8, marginBottom: -4 },
  formHint: { fontSize: 12, color: Colors.textMuted, lineHeight: 18, marginTop: -6 },
  formField: { gap: 6 },
  formFieldLabel: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  input: { backgroundColor: Colors.surfaceLight, borderRadius: 10, padding: 12, color: Colors.text, borderWidth: 1, borderColor: Colors.border, fontSize: 15 },
  priorityRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  priorityBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surfaceLight },
  priorityBtnText: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  pickerBtn: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: Colors.surfaceLight, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: Colors.border, gap: 8 },
  pickerBtnText: { fontSize: 15, color: Colors.text },
  pickerSubText: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4 },
  switchLabel: { fontSize: 15, color: Colors.text, fontWeight: "500" as const },
  submitBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: Colors.secondary, borderRadius: 14, paddingVertical: 16, marginTop: 4 },
  submitBtnText: { color: "#fff", fontSize: 16, fontWeight: "800" as const },
  // KPI
  kpiCard: { backgroundColor: Colors.surface, borderRadius: 16, padding: 16, gap: 10, borderWidth: 1, borderColor: Colors.border },
  kpiHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  kpiAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.secondary + "33", alignItems: "center", justifyContent: "center" },
  kpiAvatarText: { fontSize: 18, fontWeight: "800" as const, color: Colors.secondary },
  kpiName: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  kpiCode: { fontSize: 12, color: Colors.textMuted },
  rateChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12 },
  rateText: { fontSize: 15, fontWeight: "800" as const },
  kpiStats: { flexDirection: "row", gap: 6 },
  kpiStatBox: { flex: 1, alignItems: "center", backgroundColor: Colors.surfaceLight, borderRadius: 10, paddingVertical: 8 },
  kpiStatValue: { fontSize: 18, fontWeight: "800" as const },
  kpiStatLabel: { fontSize: 9, color: Colors.textMuted, textAlign: "center" as const },
  // Modals
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: Colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "70%", paddingBottom: Platform.OS === "ios" ? 34 : 16 },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: "700" as const, color: Colors.text },
  modalSubtitle: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  pickerItem: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  pickerItemActive: { backgroundColor: Colors.secondary + "11" },
  pickerItemText: { fontSize: 15, color: Colors.text, fontWeight: "500" as const },
  miniAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.secondary + "33", alignItems: "center", justifyContent: "center" },
  miniAvatarText: { fontSize: 14, fontWeight: "700" as const, color: Colors.secondary },
  // Drill-down
  drillSection: { fontSize: 11, fontWeight: "700" as const, color: Colors.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.8, marginBottom: 8 },
  drillTaskCard: { flexDirection: "row", backgroundColor: Colors.surfaceLight, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, overflow: "hidden", marginBottom: 8 },
  drillMemberCard: { backgroundColor: Colors.surfaceLight, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.border, marginBottom: 8 },
});
