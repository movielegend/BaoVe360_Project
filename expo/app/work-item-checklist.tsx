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
import {
  ArrowLeft, CheckSquare, Plus, Square, CheckSquare2, Trash2,
  Pencil, X, ChevronDown, ChevronUp,
} from "lucide-react-native";

// ── Types ─────────────────────────────────────────────────────────

interface ChecklistItem {
  id: number;
  checklistId: number;
  title: string;
  isChecked: boolean | number;
  checkedByName: string | null;
  checkedAt: string | null;
  sortOrder: number;
}

interface Checklist {
  id: number;
  workItemId: number;
  title: string;
  sortOrder: number;
  totalItems: number;
  checkedItems: number;
  items: ChecklistItem[];
}

// ── Screen ────────────────────────────────────────────────────────

export default function WorkItemChecklistScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const token = user?.token;

  const [checklists, setChecklists] = useState<Checklist[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [toggling, setToggling] = useState<number | null>(null);

  // Create checklist modal
  const [showCreate, setShowCreate] = useState(false);
  const [newClTitle, setNewClTitle] = useState("");
  const [creating, setCreating] = useState(false);

  // Add item modal
  const [addingToClId, setAddingToClId] = useState<number | null>(null);
  const [newItemTitle, setNewItemTitle] = useState("");
  const [addingItem, setAddingItem] = useState(false);

  // Edit checklist title modal
  const [editCl, setEditCl] = useState<{ id: number; title: string } | null>(null);
  const [editClTitle, setEditClTitle] = useState("");
  const [savingCl, setSavingCl] = useState(false);

  const insets = useSafeAreaInsets();
  const authHeader = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const itemId = parseInt(id || "0");
  const isAdminOrLeader = user?.role === "admin" || user?.role === "leader";

  const load = useCallback(async () => {
    if (!itemId) return;
    try {
      const res = await fetch(API.V2.WORK.CHECKLISTS(itemId), { headers: authHeader });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi tải checklist");
      setChecklists(Array.isArray(data) ? data : []);
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể tải checklist");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [itemId, token]);

  useEffect(() => { load(); }, [load]);
  const onRefresh = useCallback(() => { setRefreshing(true); load(); }, [load]);

  async function createChecklist() {
    if (!newClTitle.trim()) { Alert.alert("Lỗi", "Vui lòng nhập tên checklist"); return; }
    setCreating(true);
    try {
      const res = await fetch(API.V2.WORK.CHECKLISTS(itemId), {
        method: "POST", headers: authHeader, body: JSON.stringify({ title: newClTitle.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi tạo checklist");
      setShowCreate(false); setNewClTitle("");
      await load();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể tạo");
    } finally {
      setCreating(false);
    }
  }

  async function deleteChecklist(clId: number) {
    Alert.alert("Xóa checklist", "Tất cả mục trong checklist sẽ bị xóa?", [
      { text: "Hủy", style: "cancel" },
      {
        text: "Xóa", style: "destructive", onPress: async () => {
          try {
            const res = await fetch(API.V2.WORK.CHECKLIST(itemId, clId), { method: "DELETE", headers: authHeader });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Lỗi xóa");
            await load();
          } catch (e: unknown) {
            Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể xóa");
          }
        },
      },
    ]);
  }

  async function saveEditCl() {
    if (!editCl || !editClTitle.trim()) return;
    setSavingCl(true);
    try {
      const res = await fetch(API.V2.WORK.CHECKLIST(itemId, editCl.id), {
        method: "PUT", headers: authHeader, body: JSON.stringify({ title: editClTitle.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi cập nhật");
      setEditCl(null);
      await load();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể cập nhật");
    } finally {
      setSavingCl(false);
    }
  }

  async function addItem(clId: number) {
    if (!newItemTitle.trim()) { Alert.alert("Lỗi", "Vui lòng nhập nội dung"); return; }
    setAddingItem(true);
    try {
      const url = `${API.V2.WORK.CHECKLIST(itemId, clId)}/items`;
      const res = await fetch(url, {
        method: "POST", headers: authHeader, body: JSON.stringify({ title: newItemTitle.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi thêm mục");
      setAddingToClId(null); setNewItemTitle("");
      await load();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể thêm");
    } finally {
      setAddingItem(false);
    }
  }

  async function toggleItem(clId: number, itemIid: number, currentChecked: boolean | number) {
    setToggling(itemIid);
    try {
      const res = await fetch(API.V2.WORK.CHECKLIST_ITEM(itemId, clId, itemIid), {
        method: "PUT", headers: authHeader,
        body: JSON.stringify({ isChecked: !currentChecked }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi cập nhật");
      // Optimistic update
      setChecklists(prev => prev.map(cl =>
        cl.id !== clId ? cl : {
          ...cl,
          items: cl.items.map(it =>
            it.id !== itemIid ? it : { ...it, isChecked: !currentChecked }
          ),
          checkedItems: cl.items.filter(it =>
            it.id === itemIid ? !currentChecked : it.isChecked
          ).length,
        }
      ));
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể cập nhật");
      await load();
    } finally {
      setToggling(null);
    }
  }

  async function deleteItem(clId: number, itemIid: number) {
    try {
      const res = await fetch(API.V2.WORK.CHECKLIST_ITEM(itemId, clId, itemIid), {
        method: "DELETE", headers: authHeader,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi xóa");
      await load();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể xóa");
    }
  }

  function toggleCollapse(clId: number) {
    setCollapsed(prev => {
      const next = new Set(prev);
      next.has(clId) ? next.delete(clId) : next.add(clId);
      return next;
    });
  }

  // Overall progress
  const totalItems   = checklists.reduce((a, c) => a + c.totalItems, 0);
  const checkedItems = checklists.reduce((a, c) => a + c.checkedItems, 0);
  const overallPct   = totalItems > 0 ? Math.round((checkedItems / totalItems) * 100) : 0;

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
          <CheckSquare size={18} color={Colors.secondary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.headerText} numberOfLines={1}>{title || "Checklist"}</Text>
            <Text style={styles.headerSub}>{checkedItems}/{totalItems} hoàn thành ({overallPct}%)</Text>
          </View>
        </View>
        {isAdminOrLeader && (
          <TouchableOpacity onPress={() => setShowCreate(true)} style={styles.addBtn}>
            <Plus size={20} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      {/* Overall progress bar */}
      {totalItems > 0 && (
        <View style={styles.overallProgress}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${overallPct}%` as `${number}%` }]} />
          </View>
          <Text style={styles.progressPct}>{overallPct}%</Text>
        </View>
      )}

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
      >
        {checklists.length === 0 ? (
          <View style={styles.empty}>
            <CheckSquare size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có checklist nào</Text>
            {isAdminOrLeader && (
              <TouchableOpacity style={styles.emptyBtn} onPress={() => setShowCreate(true)}>
                <Plus size={16} color={Colors.secondary} />
                <Text style={styles.emptyBtnText}>Tạo checklist đầu tiên</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          checklists.map(cl => {
            const isCollapsed = collapsed.has(cl.id);
            const pct = cl.totalItems > 0 ? Math.round((cl.checkedItems / cl.totalItems) * 100) : 0;
            return (
              <View key={cl.id} style={styles.checklistCard}>
                {/* Checklist header */}
                <TouchableOpacity style={styles.clHeader} onPress={() => toggleCollapse(cl.id)}>
                  {isCollapsed ? <ChevronDown size={18} color={Colors.textMuted} /> : <ChevronUp size={18} color={Colors.textMuted} />}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.clTitle}>{cl.title}</Text>
                    <Text style={styles.clMeta}>{cl.checkedItems}/{cl.totalItems} mục{pct > 0 ? ` · ${pct}%` : ""}</Text>
                  </View>
                  {isAdminOrLeader && (
                    <View style={styles.clActions}>
                      <TouchableOpacity onPress={() => { setEditCl({ id: cl.id, title: cl.title }); setEditClTitle(cl.title); }} style={styles.clActionBtn}>
                        <Pencil size={15} color={Colors.textMuted} />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => deleteChecklist(cl.id)} style={styles.clActionBtn}>
                        <Trash2 size={15} color={Colors.danger} />
                      </TouchableOpacity>
                    </View>
                  )}
                </TouchableOpacity>

                {/* Progress */}
                {cl.totalItems > 0 && (
                  <View style={styles.clProgressBar}>
                    <View style={[styles.clProgressFill, {
                      width: `${pct}%` as `${number}%`,
                      backgroundColor: pct === 100 ? Colors.success : Colors.secondary,
                    }]} />
                  </View>
                )}

                {/* Items */}
                {!isCollapsed && (
                  <View style={styles.itemsSection}>
                    {cl.items.map(item => {
                      const checked = Boolean(item.isChecked);
                      return (
                        <View key={item.id} style={styles.checkItem}>
                          <TouchableOpacity
                            style={styles.checkBox}
                            onPress={() => toggleItem(cl.id, item.id, item.isChecked)}
                            disabled={toggling === item.id}
                          >
                            {toggling === item.id ? (
                              <ActivityIndicator size="small" color={Colors.secondary} />
                            ) : checked ? (
                              <CheckSquare2 size={22} color={Colors.success} />
                            ) : (
                              <Square size={22} color={Colors.textMuted} />
                            )}
                          </TouchableOpacity>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.itemTitle, checked && styles.itemTitleChecked]}>{item.title}</Text>
                            {checked && item.checkedByName && (
                              <Text style={styles.itemCheckedBy}>{item.checkedByName}</Text>
                            )}
                          </View>
                          {isAdminOrLeader && (
                            <TouchableOpacity onPress={() => deleteItem(cl.id, item.id)} style={styles.clActionBtn}>
                              <Trash2 size={14} color={Colors.danger} />
                            </TouchableOpacity>
                          )}
                        </View>
                      );
                    })}

                    {/* Add item inline */}
                    {addingToClId === cl.id ? (
                      <View style={styles.addItemRow}>
                        <TextInput
                          style={styles.addItemInput}
                          placeholder="Tên mục checklist..."
                          placeholderTextColor={Colors.textMuted}
                          value={newItemTitle}
                          onChangeText={setNewItemTitle}
                          autoFocus
                          onSubmitEditing={() => addItem(cl.id)}
                        />
                        <TouchableOpacity
                          style={[styles.addItemBtn, addingItem && { opacity: 0.5 }]}
                          onPress={() => addItem(cl.id)}
                          disabled={addingItem}
                        >
                          {addingItem ? <ActivityIndicator size="small" color="#fff" /> : <Plus size={16} color="#fff" />}
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => { setAddingToClId(null); setNewItemTitle(""); }} style={styles.clActionBtn}>
                          <X size={18} color={Colors.textMuted} />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity style={styles.addItemTrigger} onPress={() => { setAddingToClId(cl.id); setNewItemTitle(""); }}>
                        <Plus size={14} color={Colors.textMuted} />
                        <Text style={styles.addItemTriggerText}>Thêm mục</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Create Checklist Modal */}
      <Modal visible={showCreate} transparent animationType="fade" onRequestClose={() => setShowCreate(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: 28 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Tạo checklist mới</Text>
              <TouchableOpacity onPress={() => setShowCreate(false)}><X size={22} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              placeholder="Tên checklist (VD: Yêu cầu kiểm thử)..."
              placeholderTextColor={Colors.textMuted}
              value={newClTitle}
              onChangeText={setNewClTitle}
              autoFocus
              onSubmitEditing={createChecklist}
            />
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowCreate(false)}>
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, creating && styles.saveBtnDisabled]} onPress={createChecklist} disabled={creating}>
                {creating ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Tạo</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit Checklist Title Modal */}
      <Modal visible={!!editCl} transparent animationType="fade" onRequestClose={() => setEditCl(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: 28 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Đổi tên checklist</Text>
              <TouchableOpacity onPress={() => setEditCl(null)}><X size={22} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              value={editClTitle}
              onChangeText={setEditClTitle}
              autoFocus
              onSubmitEditing={saveEditCl}
            />
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setEditCl(null)}>
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, savingCl && styles.saveBtnDisabled]} onPress={saveEditCl} disabled={savingCl}>
                {savingCl ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Lưu</Text>}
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
  headerText:  { fontSize: 15, fontWeight: "700", color: Colors.text },
  headerSub:   { fontSize: 12, color: Colors.textMuted },
  addBtn:      { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.secondary, justifyContent: "center", alignItems: "center" },

  overallProgress: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border },
  progressTrack:   { flex: 1, height: 8, backgroundColor: Colors.surface, borderRadius: 4, overflow: "hidden" },
  progressFill:    { height: 8, backgroundColor: Colors.secondary, borderRadius: 4 },
  progressPct:     { fontSize: 13, fontWeight: "700", color: Colors.secondary, minWidth: 36, textAlign: "right" },

  content: { padding: 14, gap: 12 },

  checklistCard: { backgroundColor: Colors.card, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: "hidden" },
  clHeader:      { flexDirection: "row", alignItems: "center", gap: 8, padding: 14 },
  clTitle:       { fontSize: 15, fontWeight: "700", color: Colors.text },
  clMeta:        { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  clActions:     { flexDirection: "row", gap: 4 },
  clActionBtn:   { padding: 6 },

  clProgressBar:  { height: 3, backgroundColor: Colors.surface, marginHorizontal: 14 },
  clProgressFill: { height: 3, borderRadius: 2 },

  itemsSection: { paddingBottom: 8 },
  checkItem:    { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: Colors.border },
  checkBox:     { width: 26, height: 26, justifyContent: "center", alignItems: "center" },
  itemTitle:    { fontSize: 14, color: Colors.text, lineHeight: 20 },
  itemTitleChecked: { textDecorationLine: "line-through", color: Colors.textMuted },
  itemCheckedBy:{ fontSize: 11, color: Colors.textMuted, marginTop: 2 },

  addItemRow:    { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: Colors.border },
  addItemInput:  { flex: 1, backgroundColor: Colors.surface, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, color: Colors.text, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 },
  addItemBtn:    { width: 34, height: 34, borderRadius: 8, backgroundColor: Colors.secondary, justifyContent: "center", alignItems: "center" },

  addItemTrigger:     { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: Colors.border },
  addItemTriggerText: { fontSize: 13, color: Colors.textMuted },

  empty:       { justifyContent: "center", alignItems: "center", paddingTop: 80, gap: 12 },
  emptyText:   { fontSize: 15, color: Colors.textMuted },
  emptyBtn:    { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: Colors.secondary },
  emptyBtnText:{ fontSize: 14, color: Colors.secondary, fontWeight: "600" },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalContent: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20 },
  modalHeader:  { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle:   { fontSize: 17, fontWeight: "700", color: Colors.text },
  input: {
    backgroundColor: Colors.surface, borderRadius: 8, borderWidth: 1,
    borderColor: Colors.border, color: Colors.text, padding: 12, fontSize: 14,
  },
  modalFooter:    { flexDirection: "row", gap: 10, marginTop: 16 },
  cancelBtn:      { flex: 1, paddingVertical: 13, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, alignItems: "center" },
  cancelBtnText:  { color: Colors.textMuted, fontSize: 14, fontWeight: "600" },
  saveBtn:        { flex: 2, paddingVertical: 13, borderRadius: 8, backgroundColor: Colors.secondary, alignItems: "center" },
  saveBtnDisabled:{ opacity: 0.6 },
  saveBtnText:    { color: "#fff", fontSize: 14, fontWeight: "700" },
});
