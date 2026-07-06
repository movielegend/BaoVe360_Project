import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  Modal, Alert, ActivityIndicator, RefreshControl, FlatList,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { Colors } from "@/constants/theme";
import { API } from "@/constants/api";
import {
  ArrowLeft, Plus, Building2, Users, ChevronRight,
  Edit3, Trash2, X, Check, UserPlus, UserMinus,
} from "lucide-react-native";

// ── Types ─────────────────────────────────────────────────────────

type TabType = "list" | "detail";

interface Department {
  id: number;
  name: string;
  code: string | null;
  description: string | null;
  color: string | null;
  iconName: string | null;
  sortOrder: number;
  isActive: boolean;
  leaderId: number | null;
  leaderName: string | null;
  leaderCode: string | null;
  memberCount: number;
  createdAt: string;
  updatedAt: string | null;
}

interface DeptMember {
  id: number;
  fullName: string;
  userCode: string;
  phone: string | null;
  role: string;
  avatar: string | null;
  isActive: boolean;
  status: string;
}

interface DeptDetail extends Department {
  members: DeptMember[];
}

interface AvailableUser {
  id: number;
  fullName: string;
  userCode: string;
  role: string;
}

// ── Helpers ───────────────────────────────────────────────────────

const DEPT_COLORS = ["#2563EB","#16A34A","#D97706","#DC2626","#7C3AED","#0891B2","#BE185D","#0F766E"];

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function roleLabel(role: string) {
  switch (role) {
    case "admin":    return "Quản trị viên";
    case "leader":   return "Trưởng phòng";
    case "employee": return "Nhân viên";
    default:         return role;
  }
}

function roleColor(role: string) {
  switch (role) {
    case "admin":    return Colors.warning;
    case "leader":   return Colors.secondary;
    default:         return Colors.textMuted;
  }
}

// ── Main screen ───────────────────────────────────────────────────

export default function AdminDepartmentsScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const token = user?.token;

  // List state
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Detail state
  const [selectedDept, setSelectedDept] = useState<DeptDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [tab, setTab] = useState<TabType>("list");

  // Create/Edit modal state
  const [showForm, setShowForm] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [formName, setFormName] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formColor, setFormColor] = useState(DEPT_COLORS[0]);
  const [formSortOrder, setFormSortOrder] = useState("0");
  const [formSubmitting, setFormSubmitting] = useState(false);

  // Add member modal state
  const [showAddMember, setShowAddMember] = useState(false);
  const [availableUsers, setAvailableUsers] = useState<AvailableUser[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [addingUserId, setAddingUserId] = useState<number | null>(null);

  const authHeader = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  // ── Data fetching ─────────────────────────────────────────────

  const loadDepartments = useCallback(async () => {
    try {
      const res = await fetch(API.V2.DEPARTMENTS.LIST, { headers: authHeader });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi tải danh sách");
      setDepartments(Array.isArray(data) ? data : []);
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể tải danh sách phòng ban");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  const loadDeptDetail = useCallback(async (deptId: number) => {
    setDetailLoading(true);
    try {
      const res = await fetch(API.V2.DEPARTMENTS.DETAIL(deptId), { headers: authHeader });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi tải chi tiết");
      setSelectedDept(data);
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể tải chi tiết phòng ban");
    } finally {
      setDetailLoading(false);
    }
  }, [token]);

  const loadAvailableUsers = useCallback(async () => {
    try {
      const res = await fetch(API.ADMIN.USERS, { headers: authHeader });
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        setAvailableUsers(data.filter((u: AvailableUser) => u.role !== "admin"));
      }
    } catch { /* silently ignore */ }
  }, [token]);

  useEffect(() => { loadDepartments(); }, [loadDepartments]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadDepartments();
    if (selectedDept) loadDeptDetail(selectedDept.id);
  }, [loadDepartments, loadDeptDetail, selectedDept]);

  // ── Form helpers ─────────────────────────────────────────────

  function openCreateForm() {
    setEditingDept(null);
    setFormName(""); setFormCode(""); setFormDesc("");
    setFormColor(DEPT_COLORS[0]); setFormSortOrder("0");
    setShowForm(true);
  }

  function openEditForm(dept: Department) {
    setEditingDept(dept);
    setFormName(dept.name);
    setFormCode(dept.code || "");
    setFormDesc(dept.description || "");
    setFormColor(dept.color || DEPT_COLORS[0]);
    setFormSortOrder(String(dept.sortOrder ?? 0));
    setShowForm(true);
  }

  async function submitForm() {
    if (!formName.trim()) {
      Alert.alert("Lỗi", "Tên phòng ban không được để trống");
      return;
    }
    setFormSubmitting(true);
    try {
      const body = {
        name: formName.trim(),
        code: formCode.trim() || undefined,
        description: formDesc.trim() || undefined,
        color: formColor || undefined,
        sortOrder: parseInt(formSortOrder) || 0,
      };
      const url = editingDept ? API.V2.DEPARTMENTS.UPDATE(editingDept.id) : API.V2.DEPARTMENTS.CREATE;
      const method = editingDept ? "PUT" : "POST";
      const res = await fetch(url, { method, headers: authHeader, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi lưu dữ liệu");
      setShowForm(false);
      await loadDepartments();
      if (selectedDept && editingDept?.id === selectedDept.id) {
        await loadDeptDetail(selectedDept.id);
      }
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể lưu phòng ban");
    } finally {
      setFormSubmitting(false);
    }
  }

  function confirmDelete(dept: Department) {
    Alert.alert(
      "Xóa phòng ban",
      `Bạn có chắc muốn xóa "${dept.name}"?\nPhòng ban còn nhân viên sẽ không thể xóa.`,
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Xóa",
          style: "destructive",
          onPress: async () => {
            try {
              const res = await fetch(API.V2.DEPARTMENTS.DELETE(dept.id), { method: "DELETE", headers: authHeader });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || "Lỗi xóa phòng ban");
              if (selectedDept?.id === dept.id) { setSelectedDept(null); setTab("list"); }
              await loadDepartments();
            } catch (e: unknown) {
              Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể xóa phòng ban");
            }
          },
        },
      ]
    );
  }

  // ── Member management ────────────────────────────────────────

  async function openAddMember() {
    await loadAvailableUsers();
    setUserSearch("");
    setShowAddMember(true);
  }

  async function addMember(uid: number) {
    if (!selectedDept) return;
    setAddingUserId(uid);
    try {
      const res = await fetch(API.V2.DEPARTMENTS.MEMBERS(selectedDept.id), {
        method: "POST",
        headers: authHeader,
        body: JSON.stringify({ userId: uid }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi thêm thành viên");
      await loadDeptDetail(selectedDept.id);
      setShowAddMember(false);
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể thêm thành viên");
    } finally {
      setAddingUserId(null);
    }
  }

  async function removeMember(member: DeptMember) {
    if (!selectedDept) return;
    Alert.alert(
      "Xóa khỏi phòng ban",
      `Xóa ${member.fullName} khỏi phòng ban?`,
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Xóa",
          style: "destructive",
          onPress: async () => {
            try {
              const res = await fetch(API.V2.DEPARTMENTS.MEMBER(selectedDept.id, member.id), {
                method: "DELETE",
                headers: authHeader,
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || "Lỗi xóa thành viên");
              await loadDeptDetail(selectedDept.id);
            } catch (e: unknown) {
              Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể xóa thành viên");
            }
          },
        },
      ]
    );
  }

  const filteredUsers = availableUsers.filter(u =>
    u.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
    u.userCode.toLowerCase().includes(userSearch.toLowerCase())
  );

  // Already assigned member IDs for filtering
  const assignedIds = new Set((selectedDept?.members || []).map(m => m.id));

  // ── Render helpers ───────────────────────────────────────────

  function openDetail(dept: Department) {
    setTab("detail");
    loadDeptDetail(dept.id);
  }

  function renderDeptCard({ item }: { item: Department }) {
    const dotColor = item.color || Colors.secondary;
    return (
      <TouchableOpacity style={styles.card} onPress={() => openDetail(item)} activeOpacity={0.75}>
        <View style={[styles.colorDot, { backgroundColor: dotColor }]} />
        <View style={styles.cardBody}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardName} numberOfLines={1}>{item.name}</Text>
            {item.code ? <Text style={styles.cardCode}>{item.code}</Text> : null}
          </View>
          {item.leaderName ? (
            <Text style={styles.cardSub}>Trưởng phòng: {item.leaderName}</Text>
          ) : null}
          <View style={styles.cardMeta}>
            <Users size={13} color={Colors.textMuted} />
            <Text style={styles.cardMetaText}>{item.memberCount} thành viên</Text>
          </View>
        </View>
        <View style={styles.cardActions}>
          {user?.role === "admin" && (
            <>
              <TouchableOpacity onPress={() => openEditForm(item)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Edit3 size={16} color={Colors.secondary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => confirmDelete(item)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ marginLeft: 12 }}>
                <Trash2 size={16} color={Colors.danger} />
              </TouchableOpacity>
            </>
          )}
          <ChevronRight size={16} color={Colors.textMuted} style={{ marginLeft: 12 }} />
        </View>
      </TouchableOpacity>
    );
  }

  function renderMemberItem({ item }: { item: DeptMember }) {
    return (
      <View style={styles.memberRow}>
        <View style={[styles.memberAvatar, { backgroundColor: Colors.card }]}>
          <Text style={styles.memberAvatarText}>{item.fullName.charAt(0)}</Text>
        </View>
        <View style={styles.memberInfo}>
          <Text style={styles.memberName}>{item.fullName}</Text>
          <Text style={styles.memberCode}>{item.userCode}</Text>
        </View>
        <View style={[styles.roleBadge, { backgroundColor: roleColor(item.role) + "30" }]}>
          <Text style={[styles.roleText, { color: roleColor(item.role) }]}>{roleLabel(item.role)}</Text>
        </View>
        {user?.role === "admin" && item.role !== "leader" && (
          <TouchableOpacity onPress={() => removeMember(item)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ marginLeft: 8 }}>
            <UserMinus size={16} color={Colors.danger} />
          </TouchableOpacity>
        )}
      </View>
    );
  }

  // ── Render ───────────────────────────────────────────────────

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.secondary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => { if (tab === "detail") { setTab("list"); setSelectedDept(null); } else router.back(); }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <ArrowLeft size={22} color={Colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <Building2 size={20} color={Colors.secondary} />
          <Text style={styles.headerText}>
            {tab === "detail" && selectedDept ? selectedDept.name : "Phòng Ban"}
          </Text>
        </View>
        {user?.role === "admin" && tab === "list" && (
          <TouchableOpacity onPress={openCreateForm} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Plus size={22} color={Colors.secondary} />
          </TouchableOpacity>
        )}
        {user?.role === "admin" && tab === "detail" && selectedDept && (
          <TouchableOpacity onPress={openAddMember} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <UserPlus size={22} color={Colors.secondary} />
          </TouchableOpacity>
        )}
      </View>

      {/* List tab */}
      {tab === "list" && (
        <FlatList
          data={departments}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderDeptCard}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Building2 size={48} color={Colors.textMuted} />
              <Text style={styles.emptyText}>Chưa có phòng ban nào</Text>
              {user?.role === "admin" && (
                <TouchableOpacity style={styles.emptyBtn} onPress={openCreateForm}>
                  <Text style={styles.emptyBtnText}>Tạo phòng ban đầu tiên</Text>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      )}

      {/* Detail tab */}
      {tab === "detail" && (
        <ScrollView
          contentContainerStyle={styles.detailContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
        >
          {detailLoading ? (
            <ActivityIndicator size="large" color={Colors.secondary} style={{ marginTop: 40 }} />
          ) : selectedDept ? (
            <>
              {/* Info card */}
              <View style={styles.infoCard}>
                <View style={[styles.deptColorStrip, { backgroundColor: selectedDept.color || Colors.secondary }]} />
                <View style={styles.infoBody}>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Mã</Text>
                    <Text style={styles.infoValue}>{selectedDept.code || "—"}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Trưởng phòng</Text>
                    <Text style={styles.infoValue}>{selectedDept.leaderName || "Chưa chỉ định"}</Text>
                  </View>
                  {selectedDept.description ? (
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Mô tả</Text>
                      <Text style={[styles.infoValue, { flex: 1 }]}>{selectedDept.description}</Text>
                    </View>
                  ) : null}
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Ngày tạo</Text>
                    <Text style={styles.infoValue}>{fmtDate(selectedDept.createdAt)}</Text>
                  </View>
                </View>
                {user?.role === "admin" && (
                  <TouchableOpacity onPress={() => openEditForm(selectedDept)} style={styles.editBtn}>
                    <Edit3 size={16} color={Colors.text} />
                  </TouchableOpacity>
                )}
              </View>

              {/* Members */}
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Users size={16} color={Colors.textMuted} />
                  <Text style={styles.sectionTitle}>Thành viên ({selectedDept.members.length})</Text>
                </View>
                {selectedDept.members.length === 0 ? (
                  <Text style={styles.noMembers}>Chưa có thành viên</Text>
                ) : (
                  <FlatList
                    data={selectedDept.members}
                    keyExtractor={(m) => String(m.id)}
                    renderItem={renderMemberItem}
                    scrollEnabled={false}
                    ItemSeparatorComponent={() => <View style={styles.separator} />}
                  />
                )}
                {user?.role === "admin" && (
                  <TouchableOpacity style={styles.addMemberBtn} onPress={openAddMember}>
                    <UserPlus size={16} color={Colors.secondary} />
                    <Text style={styles.addMemberText}>Thêm thành viên</Text>
                  </TouchableOpacity>
                )}
              </View>
            </>
          ) : null}
        </ScrollView>
      )}

      {/* ── Create/Edit Modal ── */}
      <Modal visible={showForm} transparent animationType="slide" onRequestClose={() => setShowForm(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingDept ? "Chỉnh sửa phòng ban" : "Tạo phòng ban"}</Text>
              <TouchableOpacity onPress={() => setShowForm(false)}>
                <X size={22} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>Tên phòng ban *</Text>
              <TextInput
                style={styles.input}
                placeholder="VD: Phòng Bảo vệ Khu A"
                placeholderTextColor={Colors.textMuted}
                value={formName}
                onChangeText={setFormName}
              />

              <Text style={styles.fieldLabel}>Mã phòng ban</Text>
              <TextInput
                style={styles.input}
                placeholder="VD: BVKA (tự động viết hoa)"
                placeholderTextColor={Colors.textMuted}
                value={formCode}
                onChangeText={(t) => setFormCode(t.toUpperCase())}
                autoCapitalize="characters"
              />

              <Text style={styles.fieldLabel}>Mô tả</Text>
              <TextInput
                style={[styles.input, styles.inputMultiline]}
                placeholder="Mô tả chức năng phòng ban..."
                placeholderTextColor={Colors.textMuted}
                value={formDesc}
                onChangeText={setFormDesc}
                multiline
                numberOfLines={3}
              />

              <Text style={styles.fieldLabel}>Thứ tự sắp xếp</Text>
              <TextInput
                style={styles.input}
                placeholder="0"
                placeholderTextColor={Colors.textMuted}
                value={formSortOrder}
                onChangeText={setFormSortOrder}
                keyboardType="numeric"
              />

              <Text style={styles.fieldLabel}>Màu nhận diện</Text>
              <View style={styles.colorRow}>
                {DEPT_COLORS.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[styles.colorSwatch, { backgroundColor: c }, formColor === c && styles.colorSwatchSelected]}
                    onPress={() => setFormColor(c)}
                  >
                    {formColor === c && <Check size={14} color="#fff" />}
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowForm(false)}>
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, formSubmitting && styles.saveBtnDisabled]}
                onPress={submitForm}
                disabled={formSubmitting}
              >
                {formSubmitting ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>{editingDept ? "Lưu thay đổi" : "Tạo phòng ban"}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Add Member Modal ── */}
      <Modal visible={showAddMember} transparent animationType="slide" onRequestClose={() => setShowAddMember(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Thêm thành viên</Text>
              <TouchableOpacity onPress={() => setShowAddMember(false)}>
                <X size={22} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>

            <TextInput
              style={[styles.input, { marginBottom: 8 }]}
              placeholder="Tìm theo tên hoặc mã nhân viên..."
              placeholderTextColor={Colors.textMuted}
              value={userSearch}
              onChangeText={setUserSearch}
            />

            <FlatList
              data={filteredUsers.filter((u) => !assignedIds.has(u.id))}
              keyExtractor={(u) => String(u.id)}
              style={{ maxHeight: 320 }}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.userRow}
                  onPress={() => addMember(item.id)}
                  disabled={addingUserId === item.id}
                >
                  <View style={styles.userAvatar}>
                    <Text style={styles.userAvatarText}>{item.fullName.charAt(0)}</Text>
                  </View>
                  <View style={styles.userInfo}>
                    <Text style={styles.userName}>{item.fullName}</Text>
                    <Text style={styles.userCode}>{item.userCode} · {roleLabel(item.role)}</Text>
                  </View>
                  {addingUserId === item.id ? (
                    <ActivityIndicator size="small" color={Colors.secondary} />
                  ) : (
                    <UserPlus size={18} color={Colors.secondary} />
                  )}
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <Text style={styles.noMembers}>Không tìm thấy người dùng</Text>
              }
              ItemSeparatorComponent={() => <View style={styles.separator} />}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: Colors.background },
  center:       { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: Colors.background },

  header: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 14,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerTitle:  { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 14 },
  headerText:   { fontSize: 18, fontWeight: "700", color: Colors.text, flex: 1 },

  listContent:  { padding: 16, gap: 10 },
  detailContent:{ padding: 16, gap: 12, paddingBottom: 32 },

  card: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: Colors.card, borderRadius: 12,
    padding: 14, borderWidth: 1, borderColor: Colors.border,
  },
  colorDot:     { width: 12, height: 40, borderRadius: 6, marginRight: 14 },
  cardBody:     { flex: 1 },
  cardHeader:   { flexDirection: "row", alignItems: "center", gap: 8 },
  cardName:     { fontSize: 15, fontWeight: "700", color: Colors.text, flex: 1 },
  cardCode:     { fontSize: 11, color: Colors.textMuted, backgroundColor: Colors.card, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  cardSub:      { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  cardMeta:     { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  cardMetaText: { fontSize: 12, color: Colors.textMuted },
  cardActions:  { flexDirection: "row", alignItems: "center" },

  infoCard: {
    backgroundColor: Colors.card, borderRadius: 12,
    borderWidth: 1, borderColor: Colors.border, overflow: "hidden",
  },
  deptColorStrip: { height: 5, width: "100%" },
  infoBody:     { padding: 14 },
  infoRow:      { flexDirection: "row", justifyContent: "space-between", marginBottom: 8 },
  infoLabel:    { fontSize: 13, color: Colors.textMuted, flex: 0.4 },
  infoValue:    { fontSize: 13, color: Colors.text, fontWeight: "500", flex: 0.6, textAlign: "right" },
  editBtn:      { position: "absolute", top: 14, right: 14 },

  section: {
    backgroundColor: Colors.card, borderRadius: 12,
    borderWidth: 1, borderColor: Colors.border, padding: 14,
  },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 12 },
  sectionTitle:  { fontSize: 14, fontWeight: "600", color: Colors.textMuted },

  memberRow: {
    flexDirection: "row", alignItems: "center",
    paddingVertical: 8,
  },
  memberAvatar: {
    width: 36, height: 36, borderRadius: 18,
    justifyContent: "center", alignItems: "center", marginRight: 10,
  },
  memberAvatarText: { fontSize: 16, fontWeight: "700", color: Colors.text },
  memberInfo:   { flex: 1 },
  memberName:   { fontSize: 14, fontWeight: "600", color: Colors.text },
  memberCode:   { fontSize: 12, color: Colors.textMuted },
  roleBadge:    { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  roleText:     { fontSize: 11, fontWeight: "600" },

  noMembers:    { fontSize: 13, color: Colors.textMuted, textAlign: "center", paddingVertical: 16 },

  addMemberBtn: {
    flexDirection: "row", alignItems: "center", gap: 6,
    marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: Colors.border,
  },
  addMemberText: { fontSize: 14, color: Colors.secondary, fontWeight: "500" },

  separator:    { height: 1, backgroundColor: Colors.border },

  empty:        { flex: 1, justifyContent: "center", alignItems: "center", paddingTop: 80, gap: 12 },
  emptyText:    { fontSize: 15, color: Colors.textMuted },
  emptyBtn:     { marginTop: 8, backgroundColor: Colors.secondary, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  emptyBtnText: { color: "#fff", fontSize: 14, fontWeight: "600" },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalContent: {
    backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 20, maxHeight: "85%",
  },
  modalHeader:  { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle:   { fontSize: 17, fontWeight: "700", color: Colors.text },

  fieldLabel:   { fontSize: 13, color: Colors.textMuted, marginBottom: 4, marginTop: 12 },
  input: {
    backgroundColor: Colors.card, borderRadius: 8, borderWidth: 1,
    borderColor: Colors.border, color: Colors.text, padding: 12,
    fontSize: 14, marginBottom: 4,
  },
  inputMultiline: { height: 80, textAlignVertical: "top" },

  colorRow:     { flexDirection: "row", gap: 10, flexWrap: "wrap", marginTop: 4 },
  colorSwatch:  { width: 36, height: 36, borderRadius: 18, justifyContent: "center", alignItems: "center" },
  colorSwatchSelected: { borderWidth: 3, borderColor: "#fff" },

  modalFooter:  { flexDirection: "row", gap: 10, marginTop: 20 },
  cancelBtn:    { flex: 1, paddingVertical: 13, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, alignItems: "center" },
  cancelBtnText:{ color: Colors.textMuted, fontSize: 14, fontWeight: "600" },
  saveBtn:      { flex: 2, paddingVertical: 13, borderRadius: 8, backgroundColor: Colors.secondary, alignItems: "center" },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText:  { color: "#fff", fontSize: 14, fontWeight: "700" },

  // Add member modal
  userRow: {
    flexDirection: "row", alignItems: "center",
    paddingVertical: 10, paddingHorizontal: 4,
  },
  userAvatar: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.card,
    justifyContent: "center", alignItems: "center", marginRight: 10,
  },
  userAvatarText: { fontSize: 16, fontWeight: "700", color: Colors.text },
  userInfo:   { flex: 1 },
  userName:   { fontSize: 14, fontWeight: "600", color: Colors.text },
  userCode:   { fontSize: 12, color: Colors.textMuted },
});


