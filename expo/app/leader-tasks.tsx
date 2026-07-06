import React, { useState, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert,
  ActivityIndicator, TextInput, Modal, Platform, RefreshControl, Switch,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useAuth } from "@/providers/AuthProvider";
import MLWatermark from "@/components/MLWatermark";
import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import { API } from "@/constants/api";
import { DateField, TimeField } from "@/components/ui/DateTimeField";
import {
  ArrowLeft, Users, CheckCircle, Clock, AlertTriangle, Plus, ChevronRight,
  TrendingUp, Calendar, MapPin, X, ClipboardList,
} from "lucide-react-native";

type Priority = "low" | "normal" | "high" | "urgent";
type TabType = "my-tasks" | "team-tasks" | "progress" | "extensions";

interface LeaderTask {
  id: number; title: string; description: string | null; priority: Priority; status: string;
  progress: number; deadline: string | null; scheduledDate: string | null;
  locationNote: string | null; sla: string | null; requiresPhoto: boolean; requiresGPS: boolean;
  ownerId: number | null; ownerName: string | null;
  assignedTo: number | null; assignedToName: string | null;
  childCount: number; completedChildCount: number; createdAt: string;
}
interface TeamMember { id: number; fullName: string; userCode: string; role: string; }
interface TeamProgress {
  userId: number; fullName: string; userCode: string;
  total: number; completed: number; inProgress: number; notStarted: number; overdue: number;
}
interface Extension {
  id: number; taskId: number; taskTitle: string; reason: string; newDeadline: string;
  requestedAt: string; requestedByName: string; status: string;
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
const STATUS_BG: Record<string, string> = {
  NEW: Colors.surface, NOT_STARTED: Colors.surface, IN_PROGRESS: Colors.secondaryLight,
  PAUSED: Colors.warningLight, WAITING: Colors.warningLight, EXTENDED: "#EDE9FE",
  COMPLETED: Colors.successLight, OVERDUE: Colors.dangerLight, CANCELLED: Colors.surface,
};
const PRIORITY_BG: Record<Priority, string> = {
  urgent: Colors.dangerLight, high: Colors.warningLight,
  normal: Colors.secondaryLight, low: Colors.surface,
};

function fmtDateTime(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export default function LeaderTasksScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<TabType>("my-tasks");

  const [myTasks, setMyTasks] = useState<LeaderTask[]>([]);
  const [teamTasks, setTeamTasks] = useState<LeaderTask[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [teamProgress, setTeamProgress] = useState<TeamProgress[]>([]);
  const [extensions, setExtensions] = useState<Extension[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Sub-task creation modal
  const [showSubtaskModal, setShowSubtaskModal] = useState(false);
  const [parentTaskId, setParentTaskId] = useState<number | null>(null);
  const [parentTaskTitle, setParentTaskTitle] = useState("");
  const [subTitle, setSubTitle] = useState("");
  const [subDesc, setSubDesc] = useState("");
  const [subPriority, setSubPriority] = useState<Priority>("normal");
  const [subAssignTo, setSubAssignTo] = useState<number | null>(null);
  const [subDeadlineDate, setSubDeadlineDate] = useState("");
  const [subDeadlineTime, setSubDeadlineTime] = useState("17:00");
  const [subLocation, setSubLocation] = useState("");
  const [subRequiresPhoto, setSubRequiresPhoto] = useState(false);
  const [subRequiresGPS, setSubRequiresGPS] = useState(false);
  const [showMemberPicker, setShowMemberPicker] = useState(false);
  const [saving, setSaving] = useState(false);

  const token = user?.token;

  const fetchAll = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [myRes, teamRes, membersRes, progressRes, extRes] = await Promise.all([
        fetch(API.LEADER.MY_TASKS, { headers }),
        fetch(API.LEADER.TEAM_TASKS, { headers }),
        fetch(API.LEADER.TEAM, { headers }),
        fetch(API.LEADER.TEAM_PROGRESS, { headers }),
        fetch(API.LEADER.EXTENSIONS_PENDING, { headers }),
      ]);
      if (myRes.ok) setMyTasks(await myRes.json());
      if (teamRes.ok) setTeamTasks(await teamRes.json());
      if (membersRes.ok) setTeamMembers(await membersRes.json());
      if (progressRes.ok) setTeamProgress(await progressRes.json());
      if (extRes.ok) setExtensions(await extRes.json());
    } catch (e) { console.log("leader-tasks fetch error", e); }
    finally { setLoading(false); setRefreshing(false); }
  }, [token]);

  useFocusEffect(useCallback(() => { fetchAll(); }, [fetchAll]));

  const handleAccept = async (taskId: number) => {
    const res = await fetch(API.LEADER.ACCEPT(taskId), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) { Alert.alert("Thành công", "Đã nhận công việc"); fetchAll(); }
    else { const d = await res.json().catch(() => ({})); Alert.alert("Lỗi", d.error || "Không thể nhận công việc"); }
  };

  const openSubtaskModal = (task: LeaderTask) => {
    setParentTaskId(task.id);
    setParentTaskTitle(task.title);
    setSubTitle(""); setSubDesc(""); setSubPriority("normal"); setSubAssignTo(null);
    setSubDeadlineDate(""); setSubDeadlineTime("17:00"); setSubLocation("");
    setSubRequiresPhoto(false); setSubRequiresGPS(false);
    setShowSubtaskModal(true);
  };

  const handleCreateSubtask = async () => {
    if (!subTitle.trim()) { Alert.alert("Lỗi", "Vui lòng nhập tiêu đề"); return; }
    if (!subAssignTo) { Alert.alert("Lỗi", "Vui lòng chọn nhân viên thực hiện"); return; }
    setSaving(true);
    try {
      let deadlineISO: string | null = null;
      if (subDeadlineDate) {
        const dt = new Date(`${subDeadlineDate}T${subDeadlineTime || "17:00"}:00`);
        if (!isNaN(dt.getTime())) deadlineISO = dt.toISOString();
      }
      const body = {
        title: subTitle.trim(), description: subDesc.trim() || null, priority: subPriority,
        assignedTo: subAssignTo, deadline: deadlineISO,
        locationNote: subLocation.trim() || null,
        requiresPhoto: subRequiresPhoto, requiresGPS: subRequiresGPS,
      };
      const res = await fetch(API.LEADER.SUBTASKS(parentTaskId!), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const member = teamMembers.find(m => m.id === subAssignTo);
        Alert.alert("Thành công", `Đã giao việc cho ${member?.fullName || "nhân viên"}`);
        setShowSubtaskModal(false);
        fetchAll();
      } else {
        const d = await res.json().catch(() => ({}));
        Alert.alert("Lỗi", d.error || "Không thể tạo công việc con");
      }
    } catch { Alert.alert("Lỗi", "Không thể kết nối server"); }
    finally { setSaving(false); }
  };

  const handleReviewExtension = (ext: Extension, action: "approve" | "reject") => {
    Alert.alert(
      action === "approve" ? "Duyệt gia hạn" : "Từ chối gia hạn",
      action === "approve"
        ? `Gia hạn đến ${fmtDate(ext.newDeadline)} cho "${ext.taskTitle}"?`
        : `Từ chối yêu cầu gia hạn cho "${ext.taskTitle}"?`,
      [
        { text: "Không", style: "cancel" },
        {
          text: action === "approve" ? "Duyệt" : "Từ chối",
          style: action === "approve" ? "default" : "destructive",
          onPress: async () => {
            const res = await fetch(API.LEADER.REVIEW_EXTENSION(ext.id), {
              method: "PUT",
              headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
              body: JSON.stringify({ action }),
            });
            if (res.ok) { Alert.alert("Xong", action === "approve" ? "Đã duyệt gia hạn" : "Đã từ chối"); fetchAll(); }
            else Alert.alert("Lỗi", "Không thể xử lý yêu cầu");
          },
        },
      ]
    );
  };

  const selectedMember = teamMembers.find(m => m.id === subAssignTo);
  const pendingCount = extensions.length;

  const TabBtn = ({ id, label, icon: Icon, badge }: { id: TabType; label: string; icon: any; badge?: number }) => (
    <TouchableOpacity style={[styles.tab, tab === id && styles.tabActive]} onPress={() => setTab(id)}>
      <View style={{ position: "relative" }}>
        <Icon size={15} color={tab === id ? Colors.secondary : Colors.textMuted} />
        {badge !== undefined && badge > 0 && (
          <View style={styles.badge}><Text style={styles.badgeText}>{badge}</Text></View>
        )}
      </View>
      <Text style={[styles.tabText, tab === id && styles.tabTextActive]}>{label}</Text>
    </TouchableOpacity>
  );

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
        <Text style={styles.topBarTitle}>Quản lý nhóm</Text>
      </LinearGradient>

      <View style={styles.tabRow}>
        <TabBtn id="my-tasks" label="Nhiệm vụ" icon={ClipboardList} />
        <TabBtn id="team-tasks" label="Đội tôi" icon={Users} />
        <TabBtn id="progress" label="Tiến độ" icon={TrendingUp} />
        <TabBtn id="extensions" label="Chờ duyệt" icon={Clock} badge={pendingCount} />
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={Colors.secondary} /></View>
      ) : (
        <>
          {/* ===== MY TASKS TAB ===== */}
          {tab === "my-tasks" && (
            <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchAll(true)} tintColor={Colors.secondary} />}>
              {myTasks.length === 0 ? (
                <View style={styles.empty}>
                  <ClipboardList size={48} color={Colors.textMuted} />
                  <Text style={styles.emptyText}>Chưa có nhiệm vụ nào từ Admin</Text>
                </View>
              ) : (
                myTasks.map(task => (
                  <TaskCard
                    key={task.id} task={task}
                    onPress={() => router.push({ pathname: "/task-detail", params: { id: task.id } })}
                    rightAction={task.status === "NEW" ? (
                      <TouchableOpacity style={styles.acceptBtn} onPress={() => handleAccept(task.id)}>
                        <CheckCircle size={14} color="#fff" />
                        <Text style={styles.acceptBtnText}>Nhận việc</Text>
                      </TouchableOpacity>
                    ) : task.status !== "COMPLETED" && task.status !== "CANCELLED" ? (
                      <TouchableOpacity style={styles.splitBtn} onPress={() => openSubtaskModal(task)}>
                        <Plus size={14} color={Colors.secondary} />
                        <Text style={styles.splitBtnText}>Phân việc</Text>
                      </TouchableOpacity>
                    ) : null}
                  />
                ))
              )}
            </ScrollView>
          )}

          {/* ===== TEAM TASKS TAB ===== */}
          {tab === "team-tasks" && (
            <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchAll(true)} tintColor={Colors.secondary} />}>
              {teamTasks.length === 0 ? (
                <View style={styles.empty}>
                  <Users size={48} color={Colors.textMuted} />
                  <Text style={styles.emptyText}>Chưa có công việc con nào</Text>
                  <Text style={styles.emptySubText}>{"Chọn tab \"Nhiệm vụ\" → nhấn \"Phân việc\" để tạo"}</Text>
                </View>
              ) : (
                teamTasks.map(task => (
                  <TaskCard
                    key={task.id} task={task}
                    showAssignee
                    onPress={() => router.push({ pathname: "/task-detail", params: { id: task.id } })}
                  />
                ))
              )}
            </ScrollView>
          )}

          {/* ===== PROGRESS TAB ===== */}
          {tab === "progress" && (
            <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchAll(true)} tintColor={Colors.secondary} />}>
              {teamProgress.length === 0 ? (
                <View style={styles.empty}>
                  <TrendingUp size={48} color={Colors.textMuted} />
                  <Text style={styles.emptyText}>Chưa có dữ liệu tiến độ</Text>
                </View>
              ) : (
                teamProgress.map(member => {
                  const rate = member.total > 0 ? Math.round((member.completed / member.total) * 100) : 0;
                  const rateColor = rate >= 80 ? Colors.success : rate >= 50 ? Colors.warning : Colors.danger;
                  return (
                    <View key={member.userId} style={styles.progressCard}>
                      <View style={styles.progressHeader}>
                        <View style={styles.avatar}>
                          <Text style={styles.avatarText}>{member.fullName.charAt(0)}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.memberName}>{member.fullName}</Text>
                          <Text style={styles.memberCode}>{member.userCode}</Text>
                        </View>
                        <View style={[styles.rateChip, { backgroundColor: rateColor + "22" }]}>
                          <Text style={[styles.rateText, { color: rateColor }]}>{rate}%</Text>
                        </View>
                      </View>
                      <View style={{ height: 5, backgroundColor: Colors.border, borderRadius: 3, marginBottom: 10 }}>
                        <View style={{ height: 5, borderRadius: 3, backgroundColor: rateColor, width: `${rate}%` as any }} />
                      </View>
                      <View style={styles.statsRow}>
                        <Stat label="Tổng" value={member.total} color={Colors.text} />
                        <Stat label="Xong" value={member.completed} color={Colors.success} />
                        <Stat label="Đang làm" value={member.inProgress} color={Colors.secondary} />
                        <Stat label="Chưa bắt đầu" value={member.notStarted} color={Colors.textMuted} />
                        <Stat label="Quá hạn" value={member.overdue} color={Colors.danger} />
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>
          )}

          {/* ===== EXTENSIONS TAB ===== */}
          {tab === "extensions" && (
            <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchAll(true)} tintColor={Colors.secondary} />}>
              {extensions.length === 0 ? (
                <View style={styles.empty}>
                  <Clock size={48} color={Colors.textMuted} />
                  <Text style={styles.emptyText}>Không có yêu cầu gia hạn nào</Text>
                </View>
              ) : (
                extensions.map(ext => (
                  <View key={ext.id} style={styles.extCard}>
                    <View style={styles.extCardHeader}>
                      <AlertTriangle size={16} color={Colors.warning} />
                      <Text style={styles.extCardTitle} numberOfLines={2}>{ext.taskTitle}</Text>
                    </View>
                    <View style={styles.extRow}>
                      <Text style={styles.extLabel}>Người yêu cầu:</Text>
                      <Text style={styles.extValue}>{ext.requestedByName}</Text>
                    </View>
                    <View style={styles.extRow}>
                      <Text style={styles.extLabel}>Lý do:</Text>
                      <Text style={styles.extValue} numberOfLines={3}>{ext.reason}</Text>
                    </View>
                    <View style={styles.extRow}>
                      <Text style={styles.extLabel}>Gia hạn đến:</Text>
                      <Text style={[styles.extValue, { color: Colors.warning, fontWeight: "700" as const }]}>{fmtDate(ext.newDeadline)}</Text>
                    </View>
                    <View style={styles.extRow}>
                      <Text style={styles.extLabel}>Gửi lúc:</Text>
                      <Text style={styles.extValue}>{fmtDateTime(ext.requestedAt)}</Text>
                    </View>
                    <View style={styles.extActions}>
                      <TouchableOpacity style={styles.rejectBtn} onPress={() => handleReviewExtension(ext, "reject")}>
                        <X size={14} color={Colors.danger} />
                        <Text style={styles.rejectBtnText}>Từ chối</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.approveBtn} onPress={() => handleReviewExtension(ext, "approve")}>
                        <CheckCircle size={14} color="#fff" />
                        <Text style={styles.approveBtnText}>Duyệt gia hạn</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          )}
        </>
      )}

      {/* Sub-task creation modal */}
      <Modal visible={showSubtaskModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Phân việc con</Text>
                <Text style={styles.modalSubtitle} numberOfLines={1}>{parentTaskTitle}</Text>
              </View>
              <TouchableOpacity onPress={() => setShowSubtaskModal(false)}><X size={20} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.modalBody}>
              <View style={styles.formSection}>
                <Text style={styles.formSectionTitle}>THÔNG TIN</Text>
                <FormField label="Tiêu đề *">
                  <TextInput style={styles.input} placeholder="Nhập tiêu đề..." placeholderTextColor={Colors.textMuted} value={subTitle} onChangeText={setSubTitle} />
                </FormField>
                <FormField label="Mô tả">
                  <TextInput style={[styles.input, { minHeight: 70, textAlignVertical: "top" }]} placeholder="Nhập mô tả..." placeholderTextColor={Colors.textMuted} value={subDesc} onChangeText={setSubDesc} multiline />
                </FormField>
                <FormField label="Mức độ ưu tiên">
                  <View style={styles.priorityRow}>
                    {(["low", "normal", "high", "urgent"] as Priority[]).map(p => (
                      <TouchableOpacity key={p} style={[styles.priorityBtn, subPriority === p && { backgroundColor: PRIORITY_COLOR[p], borderColor: PRIORITY_COLOR[p] }]} onPress={() => setSubPriority(p)}>
                        <Text style={[styles.priorityBtnText, subPriority === p && { color: "#fff" }]}>{PRIORITY_LABEL[p]}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </FormField>
              </View>
              <View style={styles.formSection}>
                <Text style={styles.formSectionTitle}>PHÂN CÔNG</Text>
                <FormField label="Giao cho *">
                  <TouchableOpacity style={styles.pickerBtn} onPress={() => setShowMemberPicker(true)}>
                    <Text style={[styles.pickerBtnText, !selectedMember && { color: Colors.textMuted }]}>
                      {selectedMember ? `${selectedMember.fullName} (${selectedMember.userCode})` : "Chọn nhân viên..."}
                    </Text>
                    <ChevronRight size={16} color={Colors.textMuted} />
                  </TouchableOpacity>
                </FormField>
              </View>
              <View style={styles.formSection}>
                <Text style={styles.formSectionTitle}>THỜI GIAN</Text>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <FormField label="Ngày hạn chót">
                      <DateField value={subDeadlineDate} onChange={setSubDeadlineDate} />
                    </FormField>
                  </View>
                  <View style={{ flex: 1 }}>
                    <FormField label="Giờ">
                      <TimeField value={subDeadlineTime} onChange={setSubDeadlineTime} />
                    </FormField>
                  </View>
                </View>
              </View>
              <View style={styles.formSection}>
                <Text style={styles.formSectionTitle}>KHÁC</Text>
                <FormField label="Địa điểm">
                  <TextInput style={styles.input} placeholder="Nhập địa điểm..." placeholderTextColor={Colors.textMuted} value={subLocation} onChangeText={setSubLocation} />
                </FormField>
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>Yêu cầu ảnh minh chứng</Text>
                  <Switch value={subRequiresPhoto} onValueChange={setSubRequiresPhoto} trackColor={{ true: Colors.secondary }} />
                </View>
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>Yêu cầu GPS</Text>
                  <Switch value={subRequiresGPS} onValueChange={setSubRequiresGPS} trackColor={{ true: Colors.secondary }} />
                </View>
              </View>
              <TouchableOpacity style={[styles.submitBtn, saving && { opacity: 0.6 }]} onPress={handleCreateSubtask} disabled={saving}>
                {saving ? <ActivityIndicator size="small" color="#fff" /> : <Plus size={18} color="#fff" />}
                <Text style={styles.submitBtnText}>{saving ? "Đang tạo..." : "Giao việc"}</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Member picker modal */}
      <Modal visible={showMemberPicker} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { maxHeight: "50%" }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chọn nhân viên</Text>
              <TouchableOpacity onPress={() => setShowMemberPicker(false)}><X size={20} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            <ScrollView>
              {teamMembers.length === 0 ? (
                <Text style={[styles.emptyText, { padding: 20 }]}>Đội chưa có thành viên</Text>
              ) : (
                teamMembers.map(m => (
                  <TouchableOpacity key={m.id} style={[styles.pickerItem, subAssignTo === m.id && styles.pickerItemActive]} onPress={() => { setSubAssignTo(m.id); setShowMemberPicker(false); }}>
                    <Text style={[styles.pickerItemText, subAssignTo === m.id && { color: Colors.secondary }]}>{m.fullName} ({m.userCode})</Text>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function TaskCard({ task, onPress, showAssignee, rightAction }: {
  task: LeaderTask; onPress: () => void; showAssignee?: boolean; rightAction?: React.ReactNode;
}) {
  const sc = STATUS_COLOR[task.status] || Colors.textMuted;
  const pc = PRIORITY_COLOR[task.priority];
  const scBg = STATUS_BG[task.status] || Colors.surface;
  const pcBg = PRIORITY_BG[task.priority] || Colors.surface;
  return (
    <TouchableOpacity style={styles.taskCard} onPress={onPress} activeOpacity={0.8}>
      <View style={[styles.priorityBar, { backgroundColor: pc }]} />
      <View style={styles.taskCardBody}>
        <View style={styles.taskCardHeader}>
          <Text style={styles.taskCardTitle} numberOfLines={2}>{task.title}</Text>
          <ChevronRight size={16} color={Colors.textMuted} />
        </View>
        <View style={styles.taskCardMeta}>
          <View style={[styles.statusChip, { backgroundColor: scBg }]}>
            <View style={[styles.statusDot, { backgroundColor: sc }]} />
            <Text style={[styles.statusChipText, { color: sc }]}>{STATUS_LABEL[task.status] || task.status}</Text>
          </View>
          <View style={[styles.priorityChip, { backgroundColor: pcBg }]}>
            <Text style={[styles.priorityChipText, { color: pc }]}>{PRIORITY_LABEL[task.priority]}</Text>
          </View>
        </View>
        {showAssignee && task.assignedToName && (
          <View style={styles.taskCardRow}>
            <Users size={12} color={Colors.textMuted} />
            <Text style={styles.taskCardRowText}>{task.assignedToName}</Text>
          </View>
        )}
        {task.deadline && (
          <View style={styles.taskCardRow}>
            <Calendar size={12} color={Colors.textMuted} />
            <Text style={styles.taskCardRowText}>Hạn: {new Date(task.deadline).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</Text>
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
            <ClipboardList size={12} color={Colors.textMuted} />
            <Text style={styles.taskCardRowText}>{task.completedChildCount}/{task.childCount} việc con hoàn thành</Text>
          </View>
        )}
        {task.progress > 0 && (
          <View style={{ gap: 2, marginTop: 2 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 10, color: Colors.textMuted }}>Tiến độ</Text>
              <Text style={{ fontSize: 10, color: Colors.secondary, fontWeight: "700" as const }}>{task.progress}%</Text>
            </View>
            <View style={{ height: 4, backgroundColor: Colors.border, borderRadius: 2 }}>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: Colors.secondary, width: `${task.progress}%` as any }} />
            </View>
          </View>
        )}
        {rightAction && <View style={{ marginTop: 6 }}>{rightAction}</View>}
      </View>
    </TouchableOpacity>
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

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.statBox}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  topBar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: Platform.OS === "ios" ? 52 : 16, paddingBottom: 12, gap: 8 },
  backBtn: { padding: 6 },
  topBarTitle: { flex: 1, fontSize: 18, fontWeight: "800" as const, color: Colors.textInvert },
  tabRow: { flexDirection: "row", backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 10, gap: 3 },
  tabActive: { borderBottomWidth: 2, borderBottomColor: Colors.secondary },
  tabText: { fontSize: 10, color: Colors.textMuted, fontWeight: "600" as const },
  tabTextActive: { color: Colors.secondary },
  badge: { position: "absolute", top: -4, right: -8, backgroundColor: Colors.danger, borderRadius: 6, minWidth: 14, height: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  badgeText: { fontSize: 9, color: "#fff", fontWeight: "800" as const },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 12, gap: 10, paddingBottom: 24 },
  empty: { alignItems: "center", gap: 10, paddingTop: 60 },
  emptyText: { fontSize: 15, color: Colors.textMuted },
  emptySubText: { fontSize: 13, color: Colors.textMuted, textAlign: "center" as const, paddingHorizontal: 30 },
  // Task card
  taskCard: { flexDirection: "row", backgroundColor: Colors.card, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, overflow: "hidden", ...Shadow.sm },
  priorityBar: { width: 4 },
  taskCardBody: { flex: 1, padding: 12, gap: 5 },
  taskCardHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  taskCardTitle: { flex: 1, fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  taskCardMeta: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  statusChip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusChipText: { fontSize: 11, fontWeight: "700" as const },
  priorityChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  priorityChipText: { fontSize: 11, fontWeight: "700" as const },
  taskCardRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  taskCardRowText: { fontSize: 12, color: Colors.textMuted, flex: 1 },
  acceptBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: Colors.success, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7, alignSelf: "flex-start" as const },
  acceptBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" as const },
  splitBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: Colors.secondaryLight, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: Colors.secondary, alignSelf: "flex-start" as const },
  splitBtnText: { color: Colors.secondary, fontSize: 13, fontWeight: "700" as const },
  // Progress cards
  progressCard: { backgroundColor: Colors.card, borderRadius: 16, padding: 14, gap: 8, borderWidth: 1, borderColor: Colors.border, ...Shadow.sm },
  progressHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.secondaryLight, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 16, fontWeight: "800" as const, color: Colors.secondary },
  memberName: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  memberCode: { fontSize: 12, color: Colors.textMuted },
  rateChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  rateText: { fontSize: 14, fontWeight: "800" as const },
  statsRow: { flexDirection: "row", gap: 4 },
  statBox: { flex: 1, alignItems: "center", backgroundColor: Colors.surface, borderRadius: 8, paddingVertical: 6 },
  statValue: { fontSize: 16, fontWeight: "800" as const },
  statLabel: { fontSize: 9, color: Colors.textMuted, textAlign: "center" as const },
  // Extensions
  extCard: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, gap: 8, borderWidth: 1, borderColor: Colors.border, ...Shadow.sm },
  extCardHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  extCardTitle: { flex: 1, fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  extRow: { flexDirection: "row", gap: 8 },
  extLabel: { fontSize: 13, color: Colors.textMuted, width: 110 },
  extValue: { flex: 1, fontSize: 13, color: Colors.text },
  extActions: { flexDirection: "row", gap: 10, marginTop: 4 },
  rejectBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 10, borderWidth: 1, borderColor: Colors.danger, paddingVertical: 10 },
  rejectBtnText: { color: Colors.danger, fontSize: 14, fontWeight: "700" as const },
  approveBtn: { flex: 2, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 10, backgroundColor: Colors.success, paddingVertical: 10 },
  approveBtnText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
  // Modal
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "90%", paddingBottom: Platform.OS === "ios" ? 34 : 16 },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: "700" as const, color: Colors.text },
  modalSubtitle: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  modalBody: { padding: 16, gap: 14, paddingBottom: 8 },
  // Form
  formSection: { backgroundColor: Colors.surface, borderRadius: 14, padding: 14, gap: 12, borderWidth: 1, borderColor: Colors.border },
  formSectionTitle: { fontSize: 11, fontWeight: "700" as const, color: Colors.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.8, marginBottom: -4 },
  formField: { gap: 5 },
  formFieldLabel: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  input: { backgroundColor: Colors.card, borderRadius: 10, padding: 12, color: Colors.text, borderWidth: 1, borderColor: Colors.border, fontSize: 15 },
  priorityRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  priorityBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  priorityBtnText: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  pickerBtn: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: Colors.card, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: Colors.border },
  pickerBtnText: { fontSize: 15, color: Colors.text },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4 },
  switchLabel: { fontSize: 15, color: Colors.text, fontWeight: "500" as const },
  submitBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: Colors.secondary, borderRadius: 14, paddingVertical: 15, marginTop: 4 },
  submitBtnText: { color: "#fff", fontSize: 16, fontWeight: "800" as const },
  // Picker modal
  pickerItem: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  pickerItemActive: { backgroundColor: Colors.secondaryLight },
  pickerItemText: { fontSize: 15, color: Colors.text },
});
