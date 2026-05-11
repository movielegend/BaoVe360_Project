import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Alert,
  Platform,
  Modal,
  TextInput,
} from "react-native";
import { ChevronLeft, Home, Package, AlertTriangle, CheckCircle, User, Plus, Edit3, Trash2, Save, X } from "lucide-react-native";

interface InventoryItem {
  id: string;
  equipmentCode: string;
  name: string;
  categoryName: string;
  imageUrl: string;
  status: "available" | "assigned" | "damaged";
  assignedToName?: string;
  conditionNote?: string;
}

const INITIAL: InventoryItem[] = [
  { id: "1", equipmentCode: "TB001", name: "Bộ đàm Motorola CP1660", categoryName: "Bộ đàm", imageUrl: "https://images.unsplash.com/photo-1587829741301-dc798b91add1?w=400", status: "assigned", assignedToName: "Nguyễn Văn An", conditionNote: "Hoạt động tốt" },
  { id: "2", equipmentCode: "TB002", name: "Đèn pin Fenix PD36R", categoryName: "Đèn pin", imageUrl: "https://images.unsplash.com/photo-1504829857797-ddff29c27927?w=400", status: "assigned", assignedToName: "Nguyễn Văn An", conditionNote: "Hoạt động tốt" },
  { id: "3", equipmentCode: "TB003", name: "Áo phản quang loại II", categoryName: "Áo phản quang", imageUrl: "https://images.unsplash.com/photo-1591195853828-11db59a44f6b?w=400", status: "assigned", assignedToName: "Trần Văn Bình", conditionNote: "Hoạt động tốt" },
  { id: "4", equipmentCode: "TB004", name: "Gậy tuần tra 60cm", categoryName: "Gậy tuần tra", imageUrl: "https://images.unsplash.com/photo-1589254065878-42c9da997008?w=400", status: "available" },
  { id: "5", equipmentCode: "TB005", name: "Bộ đàm Kenwood TK-3000", categoryName: "Bộ đàm", imageUrl: "https://images.unsplash.com/photo-1587829741301-dc798b91add1?w=400", status: "available" },
];

export default function AdminInventoryScreen() {
  const router = useRouter();
  const { isAdmin, isLeader } = useAuth();
  const [filter, setFilter] = useState<"all" | "assigned" | "available" | "damaged">("all");
  const [items, setItems] = useState<InventoryItem[]>(INITIAL);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<InventoryItem>({} as InventoryItem);

  if (!isAdmin && !isLeader) {
    return <View style={styles.unauthorized}><Text style={styles.unauthorizedText}>Không có quyền</Text></View>;
  }

  const filtered = filter === "all" ? items : items.filter((i) => i.status === filter);

  const openCreate = () => {
    setEditing(null);
    setForm({ id: `${Date.now()}`, equipmentCode: `TB${String(items.length + 1).padStart(3, '0')}`, name: "", categoryName: "", imageUrl: "https://images.unsplash.com/photo-1587829741301-dc798b91add1?w=400", status: "available" });
    setOpen(true);
  };

  const openEdit = (it: InventoryItem) => {
    setEditing(it);
    setForm({ ...it });
    setOpen(true);
  };

  const save = () => {
    if (!form.name) { Alert.alert("Lỗi", "Vui lòng nhập tên thiết bị"); return; }
    if (editing) setItems(items.map((i) => i.id === editing.id ? form : i));
    else setItems([...items, form]);
    setOpen(false);
  };

  const del = (it: InventoryItem) => {
    Alert.alert("Xóa", `Xóa ${it.name}?`, [
      { text: "Hủy", style: "cancel" },
      { text: "Xóa", style: "destructive", onPress: () => setItems(items.filter((x) => x.id !== it.id)) },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}><ChevronLeft size={24} color={Colors.text} /></TouchableOpacity>
        <Text style={styles.headerTitle}>Quản lý kho & CCHT</Text>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}><Home size={22} color={Colors.text} /></TouchableOpacity>
          <TouchableOpacity onPress={openCreate} style={styles.iconBtn}><Plus size={24} color={Colors.secondary} /></TouchableOpacity>
        </View>
      </View>

      <View style={styles.filterRow}>
        {(["all", "assigned", "available", "damaged"] as const).map((f) => (
          <TouchableOpacity key={f} style={[styles.filterBtn, filter === f && styles.filterBtnActive]} onPress={() => setFilter(f)}>
            <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>
              {f === "all" ? "Tất cả" : f === "assigned" ? "Đã giao" : f === "available" ? "Còn kho" : "Hỏng"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {filtered.map((item) => (
          <View key={item.id} style={styles.card}>
            <View style={styles.cardRow}>
              <Image source={{ uri: item.imageUrl }} style={styles.itemImage} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.itemName}>{item.name}</Text>
                <Text style={styles.itemCode}>{item.equipmentCode} · {item.categoryName}</Text>
                {item.assignedToName && (
                  <View style={styles.assignedRow}><User size={12} color={Colors.textMuted} /><Text style={styles.assignedText}>Đang giao: {item.assignedToName}</Text></View>
                )}
                <View style={[styles.statusBadge, item.status === "assigned" ? styles.badgeAssigned : item.status === "available" ? styles.badgeAvailable : styles.badgeDamaged]}>
                  {item.status === "assigned" ? <CheckCircle size={12} color={Colors.success} /> : item.status === "available" ? <Package size={12} color={Colors.secondary} /> : <AlertTriangle size={12} color={Colors.danger} />}
                  <Text style={[styles.statusText, item.status === "assigned" ? { color: Colors.success } : item.status === "available" ? { color: Colors.secondary } : { color: Colors.danger }]}>
                    {item.status === "assigned" ? "Đang sử dụng" : item.status === "available" ? "Còn trong kho" : "Hư hỏng"}
                  </Text>
                </View>
              </View>
            </View>
            <View style={styles.actions}>
              <TouchableOpacity style={styles.actionBtn} onPress={() => openEdit(item)}><Edit3 size={14} color={Colors.secondary} /><Text style={[styles.actionText, { color: Colors.secondary }]}>Sửa</Text></TouchableOpacity>
              <TouchableOpacity style={styles.actionBtn} onPress={() => del(item)}><Trash2 size={14} color={Colors.danger} /><Text style={[styles.actionText, { color: Colors.danger }]}>Xóa</Text></TouchableOpacity>
            </View>
          </View>
        ))}
      </ScrollView>

      <Modal visible={open} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editing ? "Sửa thiết bị" : "Thêm thiết bị"}</Text>
              <TouchableOpacity onPress={() => setOpen(false)}><X size={22} color={Colors.text} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
              <Field label="Mã thiết bị" value={form.equipmentCode} onChange={(v) => setForm({ ...form, equipmentCode: v })} />
              <Field label="Tên thiết bị" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
              <Field label="Loại / nhóm" value={form.categoryName} onChange={(v) => setForm({ ...form, categoryName: v })} />
              <Field label="URL ảnh" value={form.imageUrl} onChange={(v) => setForm({ ...form, imageUrl: v })} />
              <Field label="Người được giao (tuỳ chọn)" value={form.assignedToName ?? ""} onChange={(v) => setForm({ ...form, assignedToName: v })} />
              <Text style={styles.fieldLabel}>Trạng thái</Text>
              <View style={styles.toggleRow}>
                {(["available", "assigned", "damaged"] as const).map((s) => (
                  <TouchableOpacity key={s} style={[styles.toggleBtn, form.status === s && styles.toggleBtnActive]} onPress={() => setForm({ ...form, status: s })}>
                    <Text style={[styles.toggleText, form.status === s && styles.toggleTextActive]}>{s === "available" ? "Còn kho" : s === "assigned" ? "Đã giao" : "Hỏng"}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity style={styles.saveBtn} onPress={save}><Save size={16} color="#fff" /><Text style={styles.saveText}>Lưu</Text></TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput style={styles.input} value={value} onChangeText={onChange} placeholderTextColor={Colors.textMuted} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  unauthorized: { flex: 1, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  unauthorizedText: { color: Colors.danger, fontSize: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 12 },
  iconBtn: { padding: 6 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  filterRow: { flexDirection: "row", gap: 8, marginHorizontal: 16, marginBottom: 12 },
  filterBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  filterBtnActive: { backgroundColor: Colors.secondary, borderColor: Colors.secondary },
  filterText: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const },
  filterTextActive: { color: "#fff" },
  list: { padding: 16, paddingBottom: 24 },
  card: { backgroundColor: Colors.surface, borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border },
  cardRow: { flexDirection: "row", gap: 12 },
  itemImage: { width: 70, height: 70, borderRadius: 12, backgroundColor: Colors.surfaceLight },
  itemName: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  itemCode: { fontSize: 12, color: Colors.textMuted },
  assignedRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  assignedText: { fontSize: 12, color: Colors.textMuted },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, marginTop: 4 },
  badgeAssigned: { backgroundColor: "rgba(42,157,143,0.15)" },
  badgeAvailable: { backgroundColor: "rgba(0,200,151,0.15)" },
  badgeDamaged: { backgroundColor: "rgba(230,57,70,0.15)" },
  statusText: { fontSize: 11, fontWeight: "700" as const },
  actions: { flexDirection: "row", gap: 8, marginTop: 10 },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.surfaceLight, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: Colors.border },
  actionText: { color: Colors.text, fontSize: 12, fontWeight: "700" as const },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalCard: { backgroundColor: Colors.primary, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "92%" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle: { fontSize: 16, fontWeight: "800" as const, color: Colors.text },
  fieldLabel: { fontSize: 12, color: Colors.textMuted, marginTop: 4 },
  input: { backgroundColor: Colors.surfaceLight, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: Colors.text, fontSize: 14, borderWidth: 1, borderColor: Colors.border },
  toggleRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  toggleBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border },
  toggleBtnActive: { borderColor: Colors.secondary, backgroundColor: "rgba(0,200,151,0.1)" },
  toggleText: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  toggleTextActive: { color: Colors.secondary },
  saveBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.secondary, borderRadius: 10, paddingVertical: 14, marginTop: 8 },
  saveText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
});
