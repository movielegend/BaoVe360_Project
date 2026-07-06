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
  ArrowLeft, Plus, Clock3, Trash2, Edit3, X, Check, Moon, RefreshCw,
} from "lucide-react-native";

// ── Types ────────────────────────────────────────────────────────────

interface ShiftTemplate {
  id: number;
  name: string;
  startTime: string; // "HH:MM:SS"
  endTime: string;
  isNightShift: boolean | number;
}

// Colors are purely a frontend display concern (backend stores no color column)
const SHIFT_COLOR_PALETTE = ["#4F46E5", "#2196F3", "#FF6B35", "#059669", "#D97706", "#DB2777", "#7C3AED", "#0EA5E9"];
function colorForId(id: number) {
  return SHIFT_COLOR_PALETTE[id % SHIFT_COLOR_PALETTE.length];
}
function hhmm(t: string) {
  return (t || "").slice(0, 5);
}

// ── Form modal ───────────────────────────────────────────────────────

function TemplateFormModal({
  visible, editing, onClose, onSaved, token,
}: {
  visible: boolean; editing: ShiftTemplate | null; onClose: () => void; onSaved: () => void; token?: string;
}) {
  const [name, setName]           = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime]     = useState("");
  const [isNight, setIsNight]     = useState(false);
  const [saving, setSaving]       = useState(false);

  useEffect(() => {
    if (visible) {
      setName(editing?.name ?? "");
      setStartTime(editing ? hhmm(editing.startTime) : "");
      setEndTime(editing ? hhmm(editing.endTime) : "");
      setIsNight(!!editing?.isNightShift);
      setSaving(false);
    }
  }, [visible, editing]);

  async function save() {
    if (!name.trim()) { Alert.alert("Thiếu thông tin", "Nhập tên ca"); return; }
    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
      Alert.alert("Thiếu thông tin", "Giờ bắt đầu/kết thúc phải theo định dạng HH:MM (VD: 06:00)");
      return;
    }
    setSaving(true);
    try {
      const body = { name: name.trim(), startTime, endTime, isNightShift: isNight };
      const url    = editing ? API.SHIFT_TEMPLATES.UPDATE(editing.id) : API.SHIFT_TEMPLATES.CREATE;
      const method = editing ? "PUT" : "POST";
      const res  = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      onSaved();
      onClose();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể lưu ca làm");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <View style={styles.modalContainer}>
        <View style={styles.modalHeader}>
          <TouchableOpacity onPress={onClose}><X size={22} color={Colors.text} /></TouchableOpacity>
          <Text style={styles.modalTitle}>{editing ? "Sửa ca làm" : "Tạo ca làm mới"}</Text>
          <TouchableOpacity onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator size="small" color={Colors.secondary} /> : <Check size={22} color={Colors.secondary} />}
          </TouchableOpacity>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
          <Text style={styles.formLabel}>Tên ca *</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="VD: Ca gãy, Ca hành chính..." placeholderTextColor={Colors.textMuted} />

          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.formLabel}>Giờ bắt đầu *</Text>
              <TextInput style={styles.input} value={startTime} onChangeText={setStartTime} placeholder="06:00" placeholderTextColor={Colors.textMuted} keyboardType="numbers-and-punctuation" maxLength={5} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.formLabel}>Giờ kết thúc *</Text>
              <TextInput style={styles.input} value={endTime} onChangeText={setEndTime} placeholder="14:00" placeholderTextColor={Colors.textMuted} keyboardType="numbers-and-punctuation" maxLength={5} />
            </View>
          </View>

          <View style={styles.requireRow}>
            <Text style={styles.requireLabel}>Ca đêm</Text>
            <Switch value={isNight} onValueChange={setIsNight} trackColor={{ true: Colors.secondary }} />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

// ── Main screen ──────────────────────────────────────────────────────

export default function AdminShiftTemplatesScreen() {
  const { user, isAdmin } = useAuth();
  const router = useRouter();
  const insets  = useSafeAreaInsets();
  const token   = user?.token;

  const [templates, setTemplates]   = useState<ShiftTemplate[]>([]);
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing]       = useState(false);
  const [showForm, setShowForm]     = useState(false);
  const [editing, setEditing]       = useState<ShiftTemplate | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(API.SHIFT_TEMPLATES.LIST, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setTemplates(await res.json());
    } catch (e) {
      console.warn("Shift templates load error:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);
  const onRefresh = useCallback(() => { setRefreshing(true); load(); }, [load]);

  const openCreate = () => { setEditing(null); setShowForm(true); };
  const openEdit   = (t: ShiftTemplate) => { setEditing(t); setShowForm(true); };

  const syncDefaults = async () => {
    if (!token) return;
    setSyncing(true);
    try {
      const res = await fetch(API.SHIFT_TEMPLATES.SYNC, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error((await res.json()).error);
      Alert.alert("Thành công", "Đã đồng bộ 3 ca mặc định (Sáng/Chiều/Đêm)");
      load();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể đồng bộ");
    } finally {
      setSyncing(false);
    }
  };

  const deleteTemplate = (t: ShiftTemplate) => {
    Alert.alert("Xóa ca làm", `Xóa "${t.name}"? Các phân ca đã lưu trước đó không bị ảnh hưởng, nhưng ca này sẽ không còn để chọn cho lần phân ca mới.`, [
      { text: "Hủy", style: "cancel" },
      {
        text: "Xóa", style: "destructive",
        onPress: async () => {
          try {
            const res = await fetch(API.SHIFT_TEMPLATES.DELETE(t.id), { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
            if (!res.ok) throw new Error((await res.json()).error);
            setTemplates(prev => prev.filter(x => x.id !== t.id));
          } catch (e: unknown) {
            Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể xóa");
          }
        },
      },
    ]);
  };

  function renderItem({ item }: { item: ShiftTemplate }) {
    const color = colorForId(item.id);
    return (
      <View style={styles.card}>
        <View style={[styles.colorDot, { backgroundColor: color }]} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{item.name}</Text>
          <View style={styles.cardMeta}>
            <Clock3 size={12} color={Colors.textMuted} />
            <Text style={styles.metaText}>{hhmm(item.startTime)} - {hhmm(item.endTime)}</Text>
            {!!item.isNightShift && (
              <View style={[styles.badge, { backgroundColor: "#7C3AED20" }]}>
                <Moon size={10} color="#7C3AED" />
                <Text style={[styles.badgeText, { color: "#7C3AED" }]}>Ca đêm</Text>
              </View>
            )}
          </View>
        </View>
        {isAdmin && (
          <View style={{ flexDirection: "row", gap: 4 }}>
            <TouchableOpacity style={styles.iconBtn} onPress={() => openEdit(item)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Edit3 size={16} color={Colors.secondary} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconBtn} onPress={() => deleteTemplate(item)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Trash2 size={16} color={Colors.danger} />
            </TouchableOpacity>
          </View>
        )}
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
          <Clock3 size={20} color={Colors.secondary} />
          <Text style={styles.headerText}>Quản lý loại ca</Text>
        </View>
        {isAdmin && (
          <TouchableOpacity style={styles.iconBtn} onPress={syncDefaults} disabled={syncing}>
            {syncing ? <ActivityIndicator size="small" color={Colors.secondary} /> : <RefreshCw size={18} color={Colors.secondary} />}
          </TouchableOpacity>
        )}
        {isAdmin && (
          <TouchableOpacity style={styles.addBtn} onPress={openCreate}>
            <Plus size={20} color={Colors.secondary} />
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={templates}
        keyExtractor={t => String(t.id)}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Clock3 size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có loại ca nào</Text>
            {isAdmin && (
              <TouchableOpacity style={styles.emptyBtn} onPress={syncDefaults}>
                <Text style={styles.emptyBtnText}>Đồng bộ 3 ca mặc định</Text>
              </TouchableOpacity>
            )}
          </View>
        }
      />

      <TemplateFormModal
        visible={showForm}
        editing={editing}
        onClose={() => setShowForm(false)}
        onSaved={load}
        token={token}
      />
    </View>
  );
}

// ── Styles ───────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center:    { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: Colors.background },

  header: {
    flexDirection: "row", alignItems: "center", gap: 8,
    paddingHorizontal: 16, paddingBottom: 14,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerTitle: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 14 },
  headerText:  { fontSize: 18, fontWeight: "700", color: Colors.text },
  addBtn:      { padding: 6 },
  iconBtn:     { padding: 6 },

  listContent: { padding: 16, gap: 10, paddingBottom: 40 },

  card: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: Colors.card, borderRadius: 12,
    padding: 14, borderWidth: 1, borderColor: Colors.border,
  },
  colorDot:   { width: 10, height: 10, borderRadius: 5 },
  cardTitle:  { fontSize: 15, fontWeight: "700", color: Colors.text },
  cardMeta:   { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  metaText:   { fontSize: 12, color: Colors.textMuted },
  badge:      { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 20, marginLeft: 4 },
  badgeText:  { fontSize: 10, fontWeight: "600" },

  empty:       { justifyContent: "center", alignItems: "center", paddingTop: 80, gap: 14 },
  emptyText:   { fontSize: 15, color: Colors.textMuted },
  emptyBtn:    { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.secondary + "20", borderWidth: 1, borderColor: Colors.secondary + "40" },
  emptyBtnText:{ fontSize: 14, color: Colors.secondary, fontWeight: "600" },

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
  requireRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, marginTop: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  requireLabel: { fontSize: 14, color: Colors.text },
});
