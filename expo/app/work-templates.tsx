import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput,
  Modal, Alert, ActivityIndicator, RefreshControl, ScrollView, Switch,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { Colors } from "@/constants/theme";
import { API } from "@/constants/api";
import {
  ArrowLeft, Plus, FileText, ChevronRight, Trash2, Edit3,
  X, Check, Flag, Clock, Zap, CheckSquare,
} from "lucide-react-native";

// ── Types ─────────────────────────────────────────────────────────

type ItemType = "MANAGEMENT" | "DEPARTMENT" | "REQUEST";
type Priority  = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

interface ChecklistItem { text: string; isRequired: boolean; }
interface Checklist     { title: string; items: ChecklistItem[]; }

interface Template {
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
  checklistCount: number;
  usageCount: number;
  createdByName: string;
  createdAt: string;
}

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
const TYPE_COLOR: Record<ItemType, string> = {
  MANAGEMENT: "#7C3AED", DEPARTMENT: "#059669", REQUEST: "#D97706",
};

// ── Helpers ────────────────────────────────────────────────────────

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("vi-VN");
}

// ── Form modal ─────────────────────────────────────────────────────

function TemplateFormModal({
  visible, onClose, onSaved, token,
}: {
  visible: boolean; onClose: () => void; onSaved: () => void; token?: string;
}) {
  const [title, setTitle]             = useState("");
  const [description, setDescription] = useState("");
  const [itemType, setItemType]       = useState<ItemType>("DEPARTMENT");
  const [priority, setPriority]       = useState<Priority>("MEDIUM");
  const [estimatedHours, setEst]      = useState("");
  const [reqEvidence, setReqEvidence] = useState(false);
  const [reqGPS, setReqGPS]           = useState(false);
  const [reqCheckin, setReqCheckin]   = useState(false);
  const [sopTitle, setSopTitle]       = useState("");
  const [sopContent, setSopContent]   = useState("");
  const [checklists, setChecklists]   = useState<Checklist[]>([]);
  const [saving, setSaving]           = useState(false);

  function reset() {
    setTitle(""); setDescription(""); setItemType("DEPARTMENT"); setPriority("MEDIUM");
    setEst(""); setReqEvidence(false); setReqGPS(false); setReqCheckin(false);
    setSopTitle(""); setSopContent(""); setChecklists([]); setSaving(false);
  }

  useEffect(() => { if (!visible) reset(); }, [visible]);

  function addChecklist() {
    setChecklists(prev => [...prev, { title: "", items: [{ text: "", isRequired: false }] }]);
  }

  function addItem(ci: number) {
    setChecklists(prev => prev.map((cl, i) =>
      i === ci ? { ...cl, items: [...cl.items, { text: "", isRequired: false }] } : cl
    ));
  }

  function removeChecklist(ci: number) {
    setChecklists(prev => prev.filter((_, i) => i !== ci));
  }

  async function save() {
    if (!title.trim()) { Alert.alert("Thiếu thông tin", "Nhập tiêu đề template"); return; }
    setSaving(true);
    try {
      const body = {
        title: title.trim(),
        description: description.trim() || null,
        itemType, priority,
        estimatedHours: estimatedHours ? parseInt(estimatedHours) : null,
        requireEvidence: reqEvidence, requireGPS: reqGPS, requireCheckin: reqCheckin,
        sopTitle: sopTitle.trim() || null,
        sopContent: sopContent.trim() || null,
        checklists: checklists
          .filter(cl => cl.title.trim())
          .map(cl => ({
            title: cl.title.trim(),
            items: cl.items.filter(it => it.text.trim()).map(it => ({ text: it.text.trim(), isRequired: it.isRequired })),
          })),
      };
      const res = await fetch(API.V2.WORK.TEMPLATES, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      onSaved();
      onClose();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể tạo template");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <View style={styles.modalContainer}>
        <View style={styles.modalHeader}>
          <TouchableOpacity onPress={onClose}><X size={22} color={Colors.text} /></TouchableOpacity>
          <Text style={styles.modalTitle}>Tạo Template mới</Text>
          <TouchableOpacity onPress={save} disabled={saving}>
            {saving
              ? <ActivityIndicator size="small" color={Colors.secondary} />
              : <Check size={22} color={Colors.secondary} />
            }
          </TouchableOpacity>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
          {/* Title */}
          <Text style={styles.formLabel}>Tiêu đề *</Text>
          <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="VD: Kiểm tra an ninh định kỳ" placeholderTextColor={Colors.textMuted} />

          <Text style={styles.formLabel}>Mô tả</Text>
          <TextInput style={[styles.input, { minHeight: 80 }]} value={description} onChangeText={setDescription} multiline textAlignVertical="top" placeholder="Mô tả ngắn về template..." placeholderTextColor={Colors.textMuted} />

          {/* Type + Priority */}
          <Text style={styles.formLabel}>Loại task</Text>
          <View style={styles.segmentRow}>
            {(["DEPARTMENT","MANAGEMENT","REQUEST"] as ItemType[]).map(t => (
              <TouchableOpacity key={t} style={[styles.segBtn, itemType === t && { backgroundColor: TYPE_COLOR[t] + "25", borderColor: TYPE_COLOR[t] }]} onPress={() => setItemType(t)}>
                <Text style={[styles.segBtnText, itemType === t && { color: TYPE_COLOR[t], fontWeight: "700" }]}>{TYPE_LABEL[t]}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.formLabel}>Độ ưu tiên</Text>
          <View style={styles.segmentRow}>
            {(["LOW","MEDIUM","HIGH","CRITICAL"] as Priority[]).map(p => (
              <TouchableOpacity key={p} style={[styles.segBtn, priority === p && { backgroundColor: PRIORITY_COLOR[p] + "25", borderColor: PRIORITY_COLOR[p] }]} onPress={() => setPriority(p)}>
                <Text style={[styles.segBtnText, priority === p && { color: PRIORITY_COLOR[p], fontWeight: "700" }]}>{PRIORITY_LABEL[p]}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.formLabel}>Giờ ước tính</Text>
          <TextInput style={[styles.input, { width: 120 }]} value={estimatedHours} onChangeText={setEst} keyboardType="numeric" placeholder="VD: 8" placeholderTextColor={Colors.textMuted} />

          {/* Requirements */}
          <Text style={styles.formLabel}>Yêu cầu bổ sung</Text>
          <View style={styles.requireRow}>
            <Text style={styles.requireLabel}>Ảnh chứng minh</Text>
            <Switch value={reqEvidence} onValueChange={setReqEvidence} trackColor={{ true: Colors.secondary }} />
          </View>
          <View style={styles.requireRow}>
            <Text style={styles.requireLabel}>GPS</Text>
            <Switch value={reqGPS} onValueChange={setReqGPS} trackColor={{ true: Colors.secondary }} />
          </View>
          <View style={styles.requireRow}>
            <Text style={styles.requireLabel}>Check-in tại điểm</Text>
            <Switch value={reqCheckin} onValueChange={setReqCheckin} trackColor={{ true: Colors.secondary }} />
          </View>

          {/* SOP */}
          <Text style={styles.formLabel}>SOP đính kèm</Text>
          <TextInput style={styles.input} value={sopTitle} onChangeText={setSopTitle} placeholder="Tiêu đề SOP (bỏ trống nếu không có)" placeholderTextColor={Colors.textMuted} />
          {sopTitle ? (
            <TextInput style={[styles.input, { minHeight: 100, marginTop: 6 }]} value={sopContent} onChangeText={setSopContent} multiline textAlignVertical="top" placeholder="Nội dung SOP (Markdown)" placeholderTextColor={Colors.textMuted} />
          ) : null}

          {/* Checklists */}
          <View style={styles.checklistHeader}>
            <Text style={styles.formLabel}>Checklist mẫu</Text>
            <TouchableOpacity onPress={addChecklist} style={styles.addClBtn}>
              <Plus size={14} color={Colors.secondary} />
              <Text style={styles.addClBtnText}>Thêm checklist</Text>
            </TouchableOpacity>
          </View>

          {checklists.map((cl, ci) => (
            <View key={ci} style={styles.clCard}>
              <View style={styles.clTitleRow}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  value={cl.title}
                  onChangeText={v => setChecklists(prev => prev.map((c, i) => i === ci ? { ...c, title: v } : c))}
                  placeholder="Tên checklist"
                  placeholderTextColor={Colors.textMuted}
                />
                <TouchableOpacity onPress={() => removeChecklist(ci)} style={{ padding: 8 }}>
                  <Trash2 size={16} color={Colors.danger} />
                </TouchableOpacity>
              </View>

              {cl.items.map((it, ii) => (
                <View key={ii} style={styles.clItemRow}>
                  <CheckSquare size={14} color={it.isRequired ? Colors.danger : Colors.textMuted} style={{ marginTop: 2 }} />
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0, marginLeft: 8 }]}
                    value={it.text}
                    onChangeText={v => setChecklists(prev => prev.map((c, i) => i === ci ? { ...c, items: c.items.map((it2, j) => j === ii ? { ...it2, text: v } : it2) } : c))}
                    placeholder="Hạng mục kiểm tra"
                    placeholderTextColor={Colors.textMuted}
                  />
                  <TouchableOpacity onPress={() => setChecklists(prev => prev.map((c, i) => i === ci ? { ...c, items: c.items.map((it2, j) => j === ii ? { ...it2, isRequired: !it2.isRequired } : it2) } : c))}>
                    <Text style={{ fontSize: 11, color: it.isRequired ? Colors.danger : Colors.textMuted, width: 48, textAlign: "center" }}>
                      {it.isRequired ? "Bắt buộc" : "Tùy chọn"}
                    </Text>
                  </TouchableOpacity>
                </View>
              ))}

              <TouchableOpacity onPress={() => addItem(ci)} style={styles.addItemBtn}>
                <Plus size={12} color={Colors.secondary} />
                <Text style={styles.addItemBtnText}>Thêm hạng mục</Text>
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

// ── Main screen ────────────────────────────────────────────────────

export default function WorkTemplatesScreen() {
  const { user }   = useAuth();
  const router     = useRouter();
  const insets     = useSafeAreaInsets();
  const token      = user?.token;

  const [templates, setTemplates]   = useState<Template[]>([]);
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showForm, setShowForm]     = useState(false);
  const [search, setSearch]         = useState("");
  const [typeFilter, setTypeFilter] = useState<ItemType | "ALL">("ALL");

  const isAdmin = user?.role === "admin";
  const isAdminOrLeader = user?.role === "admin" || user?.role === "leader";

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (typeFilter !== "ALL") params.set("itemType", typeFilter);
      if (search.trim()) params.set("search", search.trim());

      const url = `${API.V2.WORK.TEMPLATES}?${params.toString()}`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setTemplates(await res.json());
    } catch (e) {
      console.warn("Templates load error:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, typeFilter, search]);

  useEffect(() => { load(); }, [load]);
  const onRefresh = useCallback(() => { setRefreshing(true); load(); }, [load]);

  async function deleteTemplate(t: Template) {
    Alert.alert("Xóa template", `Xóa "${t.title}"?`, [
      { text: "Hủy", style: "cancel" },
      {
        text: "Xóa", style: "destructive",
        onPress: async () => {
          try {
            const res = await fetch(API.V2.WORK.TEMPLATE(t.id), {
              method: "DELETE", headers: { Authorization: `Bearer ${token}` },
            });
            if (!res.ok) throw new Error((await res.json()).error);
            setTemplates(prev => prev.filter(x => x.id !== t.id));
          } catch (e: unknown) {
            Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể xóa");
          }
        },
      },
    ]);
  }

  function renderItem({ item: t }: { item: Template }) {
    const priorityColor = PRIORITY_COLOR[t.priority];
    const typeColor     = TYPE_COLOR[t.itemType];

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => router.push(`/work-template-detail?id=${t.id}`)}
        activeOpacity={0.8}
      >
        <View style={styles.cardTop}>
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={styles.cardTitle} numberOfLines={2}>{t.title}</Text>
            <View style={styles.badgeRow}>
              <View style={[styles.badge, { backgroundColor: typeColor + "20" }]}>
                <Text style={[styles.badgeText, { color: typeColor }]}>{TYPE_LABEL[t.itemType]}</Text>
              </View>
              <View style={[styles.badge, { backgroundColor: priorityColor + "20" }]}>
                <Flag size={10} color={priorityColor} />
                <Text style={[styles.badgeText, { color: priorityColor }]}>{PRIORITY_LABEL[t.priority]}</Text>
              </View>
              {t.checklistCount > 0 && (
                <View style={[styles.badge, { backgroundColor: Colors.secondary + "15" }]}>
                  <CheckSquare size={10} color={Colors.secondary} />
                  <Text style={[styles.badgeText, { color: Colors.secondary }]}>{t.checklistCount} checklist</Text>
                </View>
              )}
            </View>
          </View>
          <ChevronRight size={18} color={Colors.textMuted} />
        </View>

        <View style={styles.cardMeta}>
          {t.estimatedHours != null && (
            <View style={styles.metaItem}>
              <Clock size={12} color={Colors.textMuted} />
              <Text style={styles.metaText}>{t.estimatedHours}h</Text>
            </View>
          )}
          <View style={styles.metaItem}>
            <Zap size={12} color={Colors.textMuted} />
            <Text style={styles.metaText}>Dùng {t.usageCount} lần</Text>
          </View>
          {t.departmentName && (
            <Text style={styles.metaText}>• {t.departmentName}</Text>
          )}
        </View>

        {isAdmin && (
          <TouchableOpacity style={styles.deleteBtn} onPress={() => deleteTemplate(t)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Trash2 size={15} color={Colors.danger} />
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    );
  }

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
          <FileText size={20} color={Colors.secondary} />
          <Text style={styles.headerText}>Task Templates</Text>
        </View>
        {isAdminOrLeader && (
          <TouchableOpacity style={styles.addBtn} onPress={() => setShowForm(true)}>
            <Plus size={20} color={Colors.secondary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Search */}
      <View style={styles.searchBar}>
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={() => load()}
          placeholder="Tìm template..."
          placeholderTextColor={Colors.textMuted}
          returnKeyType="search"
        />
      </View>

      {/* Type filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
        {(["ALL","DEPARTMENT","MANAGEMENT","REQUEST"] as const).map(t => (
          <TouchableOpacity key={t} style={[styles.filterChip, typeFilter === t && styles.filterChipActive]} onPress={() => setTypeFilter(t)}>
            <Text style={[styles.filterChipText, typeFilter === t && styles.filterChipTextActive]}>
              {t === "ALL" ? "Tất cả" : TYPE_LABEL[t]}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <FlatList
        data={templates}
        keyExtractor={t => String(t.id)}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.empty}>
            <FileText size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có template nào</Text>
            {isAdminOrLeader && (
              <TouchableOpacity style={styles.emptyBtn} onPress={() => setShowForm(true)}>
                <Text style={styles.emptyBtnText}>+ Tạo template đầu tiên</Text>
              </TouchableOpacity>
            )}
          </View>
        }
      />

      <TemplateFormModal
        visible={showForm}
        onClose={() => setShowForm(false)}
        onSaved={load}
        token={token}
      />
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
  headerTitle: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 14 },
  headerText:  { fontSize: 18, fontWeight: "700", color: Colors.text },
  addBtn:      { padding: 6 },

  searchBar:   { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border },
  searchInput: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, color: Colors.text, fontSize: 14 },

  filterRow: { maxHeight: 48, backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border },
  filterChip:     { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, backgroundColor: "transparent", alignSelf: "center" },
  filterChipActive: { backgroundColor: Colors.secondary + "20", borderColor: Colors.secondary },
  filterChipText:   { fontSize: 13, color: Colors.textMuted },
  filterChipTextActive: { color: Colors.secondary, fontWeight: "700" },

  listContent: { padding: 16, gap: 12, paddingBottom: 40 },

  card: {
    backgroundColor: Colors.card, borderRadius: 12,
    padding: 14, borderWidth: 1, borderColor: Colors.border,
    position: "relative",
  },
  cardTop:    { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  cardTitle:  { fontSize: 15, fontWeight: "700", color: Colors.text },
  badgeRow:   { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
  badge:      { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  badgeText:  { fontSize: 11, fontWeight: "600" },
  cardMeta:   { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  metaItem:   { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText:   { fontSize: 12, color: Colors.textMuted },
  deleteBtn:  { position: "absolute", top: 12, right: 12, padding: 4 },

  empty:       { justifyContent: "center", alignItems: "center", paddingTop: 80, gap: 14 },
  emptyText:   { fontSize: 15, color: Colors.textMuted },
  emptyBtn:    { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.secondary + "20", borderWidth: 1, borderColor: Colors.secondary + "40" },
  emptyBtnText:{ fontSize: 14, color: Colors.secondary, fontWeight: "600" },

  // Modal
  modalContainer: { flex: 1, backgroundColor: Colors.background },
  modalHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingTop: 52, paddingBottom: 14,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  modalTitle: { fontSize: 17, fontWeight: "700", color: Colors.text },
  formContent: { padding: 20, gap: 4, paddingBottom: 60 },
  formLabel:   { fontSize: 13, fontWeight: "600", color: Colors.textMuted, marginTop: 14, marginBottom: 6 },
  input: {
    backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border,
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11,
    color: Colors.text, fontSize: 14, marginBottom: 4,
  },
  segmentRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  segBtn:     { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: Colors.border },
  segBtnText: { fontSize: 13, color: Colors.textMuted },
  requireRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  requireLabel: { fontSize: 14, color: Colors.text },

  checklistHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 14 },
  addClBtn:    { flexDirection: "row", alignItems: "center", gap: 4 },
  addClBtnText:{ fontSize: 13, color: Colors.secondary },
  clCard:      { backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 12, marginTop: 10, gap: 8 },
  clTitleRow:  { flexDirection: "row", alignItems: "center", gap: 8 },
  clItemRow:   { flexDirection: "row", alignItems: "center" },
  addItemBtn:  { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  addItemBtnText: { fontSize: 12, color: Colors.secondary },
});
