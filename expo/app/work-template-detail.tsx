import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  Alert, ActivityIndicator, RefreshControl, Modal,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { Colors } from "@/constants/theme";
import { API } from "@/constants/api";
import { DateField, TimeField } from "@/components/ui/DateTimeField";
import {
  ArrowLeft, FileText, Flag, Clock, CheckSquare, BookOpen,
  Zap, Play, X, Check, Calendar, User,
} from "lucide-react-native";

// ── Types ──────────────────────────────────────────────────────────

type Priority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
type ItemType = "MANAGEMENT" | "DEPARTMENT" | "REQUEST";

interface ChecklistItem { id: number; text: string; isRequired: boolean; sortOrder: number; }
interface Checklist     { id: number; title: string; sortOrder: number; items: ChecklistItem[]; }

interface TemplateDetail {
  id: number;
  title: string;
  description: string | null;
  itemType: ItemType;
  priority: Priority;
  estimatedHours: number | null;
  departmentId: number | null;
  departmentName: string | null;
  requireEvidence: boolean | number;
  requireGPS: boolean | number;
  requireCheckin: boolean | number;
  sopTitle: string | null;
  sopContent: string | null;
  usageCount: number;
  createdByName: string;
  createdAt: string;
  checklists: Checklist[];
}

interface Employee { id: number; fullName: string; userCode: string; role: string; }

// ── Constants ──────────────────────────────────────────────────────

const PRIORITY_COLOR: Record<Priority, string> = {
  CRITICAL: "#E63946", HIGH: "#F4A261", MEDIUM: Colors.secondary, LOW: Colors.textMuted,
};
const PRIORITY_LABEL: Record<Priority, string> = {
  CRITICAL: "Khẩn cấp", HIGH: "Cao", MEDIUM: "Bình thường", LOW: "Thấp",
};
const TYPE_LABEL: Record<ItemType, string> = {
  MANAGEMENT: "Management", DEPARTMENT: "Phòng ban", REQUEST: "Liên phòng",
};

// ── Apply modal ────────────────────────────────────────────────────

function ApplyModal({
  visible, template, onClose, onApplied, token,
}: {
  visible: boolean;
  template: TemplateDetail | null;
  onClose: () => void;
  onApplied: (workItemId: number) => void;
  token?: string;
}) {
  const [assignedTo, setAssignedTo]   = useState("");
  const [deadlineDate, setDeadlineDate] = useState("");
  const [deadlineTime, setDeadlineTime] = useState("17:00");
  const [customTitle, setCustomTitle] = useState("");
  const [employees, setEmployees]     = useState<Employee[]>([]);
  const [applying, setApplying]       = useState(false);

  useEffect(() => {
    if (!visible) { setAssignedTo(""); setDeadlineDate(""); setDeadlineTime("17:00"); setCustomTitle(""); return; }
    // Load assignable users (role-scoped: admin=all, leader=own dept)
    fetch(API.V2.WORK.ASSIGNABLE_USERS, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json()).then(d => setEmployees(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, [visible, token]);

  async function apply() {
    if (!assignedTo)   { Alert.alert("Thiếu thông tin", "Chọn người thực hiện"); return; }
    if (!deadlineDate) { Alert.alert("Thiếu thông tin", "Chọn hạn chót"); return; }
    setApplying(true);
    try {
      const deadline = `${deadlineDate} ${deadlineTime || "17:00"}`;
      const res = await fetch(API.V2.WORK.TEMPLATE_APPLY(template!.id), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ assignedTo: parseInt(assignedTo), deadline, title: customTitle || undefined }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      onApplied(json.data.id);
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể tạo công việc");
    } finally {
      setApplying(false);
    }
  }

  const selected = employees.find(e => String(e.id) === assignedTo);

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Áp dụng Template</Text>
            <TouchableOpacity onPress={onClose}><X size={20} color={Colors.text} /></TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.applyTplName}>{template?.title}</Text>

            <Text style={styles.formLabel}>Tiêu đề (tùy chỉnh)</Text>
            <TextInput
              style={styles.input}
              value={customTitle}
              onChangeText={setCustomTitle}
              placeholder={template?.title}
              placeholderTextColor={Colors.textMuted}
            />

            <Text style={styles.formLabel}>Người thực hiện *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
              <View style={{ flexDirection: "row", gap: 8, paddingVertical: 4 }}>
                {employees.map(e => (
                  <TouchableOpacity
                    key={e.id}
                    style={[styles.empChip, assignedTo === String(e.id) && styles.empChipSelected]}
                    onPress={() => setAssignedTo(String(e.id))}
                  >
                    <User size={12} color={assignedTo === String(e.id) ? "#fff" : Colors.textMuted} />
                    <Text style={[styles.empChipText, assignedTo === String(e.id) && { color: "#fff" }]} numberOfLines={1}>
                      {e.fullName}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
            {selected && (
              <Text style={styles.selectedEmp}>Đã chọn: {selected.fullName} ({selected.userCode})</Text>
            )}

            <Text style={styles.formLabel}>Hạn chót *</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 2 }}>
                <DateField value={deadlineDate} onChange={setDeadlineDate} />
              </View>
              <View style={{ flex: 1 }}>
                <TimeField value={deadlineTime} onChange={setDeadlineTime} />
              </View>
            </View>

            <TouchableOpacity
              style={[styles.applyBtn, applying && { opacity: 0.6 }]}
              onPress={apply}
              disabled={applying}
            >
              {applying
                ? <ActivityIndicator size="small" color="#fff" />
                : <><Play size={18} color="#fff" /><Text style={styles.applyBtnText}>Tạo công việc ngay</Text></>
              }
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ── Main screen ────────────────────────────────────────────────────

export default function WorkTemplateDetailScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const router   = useRouter();
  const { id }   = useLocalSearchParams<{ id: string }>();
  const token    = user?.token;

  const [tpl, setTpl]                 = useState<TemplateDetail | null>(null);
  const [loading, setLoading]         = useState(true);
  const [refreshing, setRefreshing]   = useState(false);
  const [showApply, setShowApply]     = useState(false);

  const templateId = parseInt(id);
  const isAdminOrLeader = user?.role === "admin" || user?.role === "leader";

  const load = useCallback(async () => {
    try {
      const res  = await fetch(API.V2.WORK.TEMPLATE(templateId), { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      if (res.ok) setTpl(json);
    } catch (e) {
      console.warn("Template detail error:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [templateId, token]);

  useEffect(() => { load(); }, [load]);
  const onRefresh = useCallback(() => { setRefreshing(true); load(); }, [load]);

  function handleApplied(workItemId: number) {
    setShowApply(false);
    router.push(`/work-item-detail?id=${workItemId}`);
  }

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={Colors.secondary} /></View>;
  }
  if (!tpl) {
    return <View style={styles.center}><Text style={{ color: Colors.textMuted }}>Không tìm thấy template</Text></View>;
  }

  const priorityColor = PRIORITY_COLOR[tpl.priority];

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <ArrowLeft size={22} color={Colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 14 }}>
          <Text style={styles.headerText} numberOfLines={1}>{tpl.title}</Text>
          <Text style={styles.headerSub}>{TYPE_LABEL[tpl.itemType]} · Dùng {tpl.usageCount} lần</Text>
        </View>
        {isAdminOrLeader && (
          <TouchableOpacity style={styles.applyHeaderBtn} onPress={() => setShowApply(true)}>
            <Play size={16} color="#fff" />
            <Text style={styles.applyHeaderBtnText}>Dùng</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
      >
        {/* Meta badges */}
        <View style={styles.metaRow}>
          <View style={[styles.badge, { backgroundColor: priorityColor + "20" }]}>
            <Flag size={11} color={priorityColor} />
            <Text style={[styles.badgeText, { color: priorityColor }]}>{PRIORITY_LABEL[tpl.priority]}</Text>
          </View>
          {tpl.estimatedHours != null && (
            <View style={[styles.badge, { backgroundColor: Colors.secondary + "15" }]}>
              <Clock size={11} color={Colors.secondary} />
              <Text style={[styles.badgeText, { color: Colors.secondary }]}>{tpl.estimatedHours}h</Text>
            </View>
          )}
          {tpl.departmentName && (
            <View style={[styles.badge, { backgroundColor: Colors.border }]}>
              <Text style={styles.badgeText}>{tpl.departmentName}</Text>
            </View>
          )}
        </View>

        {/* Description */}
        {tpl.description ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Mô tả</Text>
            <Text style={styles.descText}>{tpl.description}</Text>
          </View>
        ) : null}

        {/* Requirements */}
        {(Boolean(tpl.requireEvidence) || Boolean(tpl.requireGPS) || Boolean(tpl.requireCheckin)) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Yêu cầu bắt buộc</Text>
            <View style={styles.reqRow}>
              {Boolean(tpl.requireEvidence) && <ReqBadge label="Ảnh chứng minh" />}
              {Boolean(tpl.requireGPS)      && <ReqBadge label="GPS" />}
              {Boolean(tpl.requireCheckin)  && <ReqBadge label="Check-in tại điểm" />}
            </View>
          </View>
        )}

        {/* Checklists */}
        {tpl.checklists.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Checklist mẫu ({tpl.checklists.length})</Text>
            {tpl.checklists.map(cl => (
              <View key={cl.id} style={styles.checklistCard}>
                <Text style={styles.checklistTitle}>{cl.title}</Text>
                {cl.items.map(it => (
                  <View key={it.id} style={styles.checklistItem}>
                    <CheckSquare size={13} color={it.isRequired ? Colors.danger : Colors.textMuted} />
                    <Text style={styles.checklistItemText}>{it.text}</Text>
                    {it.isRequired && <Text style={styles.requiredTag}>bắt buộc</Text>}
                  </View>
                ))}
              </View>
            ))}
          </View>
        )}

        {/* SOP */}
        {tpl.sopTitle && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>SOP đính kèm</Text>
            <View style={styles.sopCard}>
              <BookOpen size={16} color={Colors.secondary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.sopTitle}>{tpl.sopTitle}</Text>
                {tpl.sopContent && (
                  <Text style={styles.sopPreview} numberOfLines={3}>{tpl.sopContent}</Text>
                )}
              </View>
            </View>
          </View>
        )}

        {/* Apply CTA */}
        {isAdminOrLeader && (
          <TouchableOpacity style={styles.applyCTA} onPress={() => setShowApply(true)}>
            <Zap size={18} color="#fff" />
            <Text style={styles.applyCTAText}>Tạo công việc từ template này</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <ApplyModal
        visible={showApply}
        template={tpl}
        onClose={() => setShowApply(false)}
        onApplied={handleApplied}
        token={token}
      />
    </View>
  );
}

function ReqBadge({ label }: { label: string }) {
  return (
    <View style={styles.reqBadge}>
      <Check size={11} color={Colors.success} />
      <Text style={styles.reqBadgeText}>{label}</Text>
    </View>
  );
}

// ── Styles ─────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center:    { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: Colors.background },

  header: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 14,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerText: { fontSize: 16, fontWeight: "700", color: Colors.text },
  headerSub:  { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  applyHeaderBtn: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: Colors.secondary, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  applyHeaderBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },

  content: { padding: 20, gap: 4, paddingBottom: 60 },

  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  badge:   { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  badgeText: { fontSize: 12, fontWeight: "600", color: Colors.textMuted },

  section:      { marginTop: 20 },
  sectionTitle: { fontSize: 13, fontWeight: "700", color: Colors.textMuted, marginBottom: 10 },

  descText: { fontSize: 14, color: Colors.text, lineHeight: 22 },

  reqRow:     { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  reqBadge:   { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: Colors.success + "15", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  reqBadgeText: { fontSize: 12, color: Colors.success, fontWeight: "600" },

  checklistCard: { backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 12, marginBottom: 8, gap: 8 },
  checklistTitle: { fontSize: 14, fontWeight: "700", color: Colors.text },
  checklistItem:  { flexDirection: "row", alignItems: "center", gap: 8 },
  checklistItemText: { flex: 1, fontSize: 13, color: Colors.text },
  requiredTag:   { fontSize: 10, color: Colors.danger, fontWeight: "600" },

  sopCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: Colors.secondary + "10", padding: 14, borderRadius: 10, borderWidth: 1, borderColor: Colors.secondary + "30" },
  sopTitle: { fontSize: 14, fontWeight: "700", color: Colors.text },
  sopPreview: { fontSize: 12, color: Colors.textMuted, marginTop: 4, lineHeight: 18 },

  applyCTA: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: Colors.secondary, borderRadius: 12, paddingVertical: 15, marginTop: 28 },
  applyCTAText: { color: "#fff", fontSize: 16, fontWeight: "700" },

  // Apply modal
  overlay: { flex: 1, backgroundColor: "#00000080", justifyContent: "flex-end" },
  sheet:   { backgroundColor: Colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "85%" },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  sheetTitle:  { fontSize: 17, fontWeight: "700", color: Colors.text },
  sheetContent: { padding: 20, paddingBottom: 40, gap: 2 },
  applyTplName: { fontSize: 15, fontWeight: "700", color: Colors.secondary, marginBottom: 12 },
  formLabel: { fontSize: 13, fontWeight: "600", color: Colors.textMuted, marginTop: 14, marginBottom: 6 },
  input: {
    backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border,
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11,
    color: Colors.text, fontSize: 14,
  },
  empChip:         { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card },
  empChipSelected: { backgroundColor: Colors.secondary, borderColor: Colors.secondary },
  empChipText:     { fontSize: 12, color: Colors.textMuted, maxWidth: 100 },
  selectedEmp:     { fontSize: 12, color: Colors.success, marginBottom: 4 },
  applyBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: Colors.secondary, borderRadius: 12, paddingVertical: 14, marginTop: 20 },
  applyBtnText: { color: "#fff", fontSize: 15, fontWeight: "700" },
});


