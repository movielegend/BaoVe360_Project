import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useSharedData, type StoredUser } from "@/providers/SharedDataProvider";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Platform,
  Modal,
} from "react-native";
import {
  ChevronLeft,
  Home,
  Users,
  Search,
  Shield,
  CreditCard,
  Phone,
  Calendar,
  Award,
  Edit3,
  Trash2,
  Save,
  X,
  Plus,
  ClipboardList,
  MapPin,
} from "lucide-react-native";

export default function AdminUsersScreen() {
  const router = useRouter();
  const { isAdmin, isLeader } = useAuth();
  const { users, targets, upsertUser, deleteUser, dispatchEmployee } = useSharedData();
  const [search, setSearch] = useState<string>("");
  const [editing, setEditing] = useState<StoredUser | null>(null);
  const [creating, setCreating] = useState<boolean>(false);
  const [form, setForm] = useState<StoredUser>({} as StoredUser);

  const employees = users.filter((u) => u.role !== "admin");
  const filtered = employees.filter((e) => e.name.toLowerCase().includes(search.toLowerCase()) || e.phone.includes(search));

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}>
        <Shield size={48} color={Colors.danger} />
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  const openEdit = (e: StoredUser) => {
    setForm({ ...e });
    setEditing(e);
    setCreating(true);
  };

  const openCreate = () => {
    const id = `u_${Date.now()}`;
    setForm({
      id,
      userCode: `NV${String(employees.length + 1).padStart(3, "0")}`,
      name: "", phone: "", password: "123456", idCard: "",
      role: "employee", title: "Nhân viên bảo vệ",
      team: "Đội 1", joinDate: new Date().toISOString().slice(0, 10),
      avatar: null,
      allowanceCoefficient: 1.0, baseSalary: 5000000, bonus: 0,
      status: "approved",
    });
    setEditing(null);
    setCreating(true);
  };

  const handleSave = () => {
    if (!form.name || !form.phone) {
      Alert.alert("Lỗi", "Vui lòng nhập tên và SĐT");
      return;
    }
    upsertUser(form);
    if (form.assignedTargetId && (!editing || editing.assignedTargetId !== form.assignedTargetId)) {
      dispatchEmployee(form.id, form.assignedTargetId);
    }
    setCreating(false);
    setEditing(null);
  };

  const handleDelete = (e: StoredUser) => {
    if (!isAdmin) return;
    Alert.alert("Xóa nhân viên", `Xác nhận xóa ${e.name}?`, [
      { text: "Hủy", style: "cancel" },
      { text: "Xóa", style: "destructive", onPress: () => deleteUser(e.id) },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}><ChevronLeft size={24} color={Colors.text} /></TouchableOpacity>
        <Text style={styles.headerTitle}>Quản lý nhân sự</Text>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}><Home size={22} color={Colors.text} /></TouchableOpacity>
          {isAdmin && <TouchableOpacity onPress={openCreate} style={styles.iconBtn}><Plus size={24} color={Colors.secondary} /></TouchableOpacity>}
        </View>
      </View>

      <View style={styles.searchRow}>
        <Search size={18} color={Colors.textMuted} style={{ marginRight: 8 }} />
        <TextInput style={styles.searchInput} placeholder="Tìm theo tên hoặc SĐT" placeholderTextColor={Colors.textMuted} value={search} onChangeText={setSearch} />
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {filtered.length === 0 && (
          <View style={{ padding: 24, alignItems: "center" }}>
            <Users size={36} color={Colors.textMuted} />
            <Text style={{ color: Colors.textMuted, marginTop: 8 }}>Chưa có nhân viên nào.{"\n"}Hãy duyệt yêu cầu đăng ký hoặc bấm + để thêm.</Text>
          </View>
        )}
        {filtered.map((e) => {
          const target = targets.find((t) => t.id === e.assignedTargetId);
          return (
            <View key={e.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.avatar}><Users size={20} color={Colors.secondary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{e.name}</Text>
                  <Text style={styles.code}>{e.userCode}</Text>
                </View>
                <View style={[styles.badge, e.role === "leader" ? styles.badgeLead : styles.badgeEmployee]}>
                  <Text style={styles.badgeText}>{e.title}</Text>
                </View>
              </View>

              <View style={styles.infoGrid}>
                <Info icon={<Phone size={14} color={Colors.textMuted} />} label="SĐT" value={e.phone} />
                <Info icon={<CreditCard size={14} color={Colors.textMuted} />} label="CCCD" value={e.idCard || "—"} />
                <Info icon={<Calendar size={14} color={Colors.textMuted} />} label="Vào làm" value={e.joinDate} />
                <Info icon={<Award size={14} color={Colors.textMuted} />} label="Hệ số" value={e.allowanceCoefficient.toFixed(2)} />
                <Info icon={<MapPin size={14} color={Colors.textMuted} />} label="Mục tiêu" value={target?.name ?? "—"} />
                <Info icon={<Award size={14} color={Colors.textMuted} />} label="Thưởng" value={`${e.bonus.toLocaleString("vi-VN")}đ`} />
              </View>

              <View style={styles.actions}>
                <TouchableOpacity style={styles.actionBtn} onPress={() => router.push({ pathname: "/admin-timesheet", params: { id: e.id, name: e.name } } as never)}>
                  <ClipboardList size={14} color={Colors.text} />
                  <Text style={styles.actionText}>Bảng chấm công</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.actionBtn} onPress={() => openEdit(e)}>
                  <Edit3 size={14} color={Colors.secondary} />
                  <Text style={[styles.actionText, { color: Colors.secondary }]}>Chỉnh sửa</Text>
                </TouchableOpacity>
                {isAdmin && (
                  <TouchableOpacity style={styles.actionBtn} onPress={() => handleDelete(e)}>
                    <Trash2 size={14} color={Colors.danger} />
                    <Text style={[styles.actionText, { color: Colors.danger }]}>Xóa</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <Modal visible={creating} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editing ? "Chỉnh sửa" : "Thêm"} nhân sự</Text>
              <TouchableOpacity onPress={() => setCreating(false)}><X size={22} color={Colors.text} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
              <Field label="Họ và tên" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
              <Field label="Số điện thoại" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} />
              <Field label="Mật khẩu" value={form.password ?? ""} onChange={(v) => setForm({ ...form, password: v })} />
              <Field label="CCCD" value={form.idCard} onChange={(v) => setForm({ ...form, idCard: v })} />
              <Field label="Chức danh" value={form.title} onChange={(v) => setForm({ ...form, title: v })} />
              <Field label="Đội" value={form.team} onChange={(v) => setForm({ ...form, team: v })} />
              <View style={styles.row}>
                <Field label="Lương cơ bản (đ)" value={String(form.baseSalary ?? 0)} onChange={(v) => setForm({ ...form, baseSalary: parseInt(v) || 0 })} keyboard="number-pad" small />
                <Field label="Thưởng (đ)" value={String(form.bonus ?? 0)} onChange={(v) => setForm({ ...form, bonus: parseInt(v) || 0 })} keyboard="number-pad" small />
              </View>
              <Field label="Hệ số phụ cấp" value={String(form.allowanceCoefficient ?? 1)} onChange={(v) => setForm({ ...form, allowanceCoefficient: parseFloat(v) || 1 })} keyboard="decimal-pad" />

              <Text style={styles.fieldLabel}>Chức vụ</Text>
              <View style={styles.toggleRow}>
                {(["employee", "leader"] as const).map((r) => (
                  <TouchableOpacity key={r} style={[styles.toggleBtn, form.role === r && styles.toggleBtnActive]} onPress={() => setForm({ ...form, role: r, title: r === "leader" ? "Đội trưởng" : "Nhân viên bảo vệ", allowanceCoefficient: r === "leader" ? 1.2 : 1.0 })}>
                    <Text style={[styles.toggleText, form.role === r && styles.toggleTextActive]}>{r === "leader" ? "Đội trưởng" : "Nhân viên"}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Mục tiêu được phân (sẽ thông báo cho nhân viên)</Text>
              <View style={styles.toggleRow}>
                {targets.map((t) => (
                  <TouchableOpacity key={t.id} style={[styles.toggleBtn, form.assignedTargetId === t.id && styles.toggleBtnActive]} onPress={() => setForm({ ...form, assignedTargetId: t.id })}>
                    <Text style={[styles.toggleText, form.assignedTargetId === t.id && styles.toggleTextActive]}>{t.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
                <Save size={16} color="#fff" />
                <Text style={styles.saveText}>{editing ? "Lưu" : "Thêm mới"}</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Field({ label, value, onChange, keyboard, small }: { label: string; value: string; onChange: (v: string) => void; keyboard?: "default" | "number-pad" | "decimal-pad"; small?: boolean }) {
  return (
    <View style={[{ gap: 4 }, small && { flex: 1 }]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput style={styles.input} value={value} onChangeText={onChange} keyboardType={keyboard ?? "default"} placeholderTextColor={Colors.textMuted} />
    </View>
  );
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <View style={styles.infoItem}>
      {icon}
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  unauthorized: { flex: 1, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  unauthorizedText: { color: Colors.danger, marginTop: 12, fontSize: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 12 },
  iconBtn: { padding: 6 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  searchRow: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.surface, borderRadius: 12, marginHorizontal: 16, paddingHorizontal: 12, marginBottom: 12, borderWidth: 1, borderColor: Colors.border },
  searchInput: { flex: 1, paddingVertical: 12, color: Colors.text, fontSize: 14 },
  list: { padding: 16, paddingBottom: 24, gap: 10 },
  card: { backgroundColor: Colors.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: Colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  avatar: { width: 44, height: 44, borderRadius: 12, backgroundColor: Colors.surfaceLight, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  code: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  badgeLead: { backgroundColor: "rgba(139,92,246,0.15)" },
  badgeEmployee: { backgroundColor: "rgba(0,200,151,0.15)" },
  badgeText: { fontSize: 11, fontWeight: "700" as const, color: Colors.text },
  infoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  infoItem: { width: "48%", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: Colors.surfaceLight, padding: 10, borderRadius: 10 },
  infoLabel: { fontSize: 11, color: Colors.textMuted },
  infoValue: { fontSize: 12, fontWeight: "700" as const, color: Colors.text, marginLeft: "auto" },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.surfaceLight, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: Colors.border },
  actionText: { color: Colors.text, fontSize: 12, fontWeight: "700" as const },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalCard: { backgroundColor: Colors.primary, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "92%" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle: { fontSize: 16, fontWeight: "800" as const, color: Colors.text },
  fieldLabel: { fontSize: 12, color: Colors.textMuted, marginTop: 4 },
  input: { backgroundColor: Colors.surfaceLight, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: Colors.text, fontSize: 14, borderWidth: 1, borderColor: Colors.border },
  row: { flexDirection: "row", gap: 8 },
  toggleRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  toggleBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border },
  toggleBtnActive: { borderColor: Colors.secondary, backgroundColor: "rgba(0,200,151,0.1)" },
  toggleText: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  toggleTextActive: { color: Colors.secondary },
  saveBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.secondary, borderRadius: 10, paddingVertical: 14, marginTop: 12 },
  saveText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
});