import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useSharedData } from "@/providers/SharedDataProvider";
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
import * as Location from "expo-location";
import {
  ChevronLeft,
  Home,
  MapPin,
  Target,
  Plus,
  DollarSign,
  Navigation,
  Crosshair,
  Edit3,
  Trash2,
  UserPlus,
  Save,
  X,
} from "lucide-react-native";
import GoogleMapView from "@/components/GoogleMapView";

export default function AdminTargetsScreen() {
  const router = useRouter();
  const { isAdmin, isLeader } = useAuth();
  const { targets, users, upsertTarget, deleteTarget, dispatchEmployee } = useSharedData();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState<boolean>(false);
  const [pickerForId, setPickerForId] = useState<string | null>(null);
  const [pinLoading, setPinLoading] = useState<boolean>(false);
  const [form, setForm] = useState({ name: "", address: "", lat: "", lng: "", radius: "50", ratePerHour: "", bonus: "0" });

  const editing = targets.find((t) => t.id === editingId) ?? null;
  const pickerFor = targets.find((t) => t.id === pickerForId) ?? null;
  const teamMembers = users.filter((u) => u.role !== "admin");

  const openCreate = () => {
    setForm({ name: "", address: "", lat: "", lng: "", radius: "50", ratePerHour: "", bonus: "0" });
    setEditingId(null);
    setCreating(true);
  };

  const openEdit = (id: string) => {
    const t = targets.find((x) => x.id === id);
    if (!t) return;
    setForm({
      name: t.name,
      address: t.address,
      lat: String(t.lat),
      lng: String(t.lng),
      radius: String(t.radius),
      ratePerHour: String(t.ratePerHour),
      bonus: String(t.bonus),
    });
    setEditingId(id);
    setCreating(true);
  };

  const pinCurrentLocation = async () => {
    try {
      setPinLoading(true);
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Thông báo", "Cần quyền truy cập vị trí.");
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setForm((p) => ({ ...p, lat: loc.coords.latitude.toFixed(6), lng: loc.coords.longitude.toFixed(6) }));
    } catch {
      Alert.alert("Lỗi", "Không thể lấy vị trí hiện tại.");
    } finally {
      setPinLoading(false);
    }
  };

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}><Text style={styles.unauthorizedText}>Không có quyền</Text></View>
    );
  }

  const handleSave = () => {
    if (!form.name || !form.lat || !form.lng || !form.ratePerHour) {
      Alert.alert("Lỗi", "Vui lòng nhập đầy đủ thông tin");
      return;
    }
    const lat = parseFloat(form.lat);
    const lng = parseFloat(form.lng);
    if (editing) {
      upsertTarget({
        ...editing,
        name: form.name,
        address: form.address,
        lat, lng,
        radius: parseInt(form.radius) || 50,
        ratePerHour: parseFloat(form.ratePerHour),
        bonus: parseFloat(form.bonus) || 0,
      });
      Alert.alert("Đã lưu", "Cập nhật mục tiêu thành công. Nhân viên đã gán sẽ dùng tọa độ mới khi chấm công.");
    } else {
      const id = `MT${String(targets.length + 1).padStart(3, '0')}`;
      upsertTarget({
        id, name: form.name, address: form.address || `${lat}, ${lng}`,
        lat, lng,
        radius: parseInt(form.radius) || 50,
        ratePerHour: parseFloat(form.ratePerHour),
        bonus: parseFloat(form.bonus) || 0,
        assignedEmployees: [],
      });
      Alert.alert("Thành công", "Đã thêm mục tiêu mới");
    }
    setCreating(false);
    setEditingId(null);
  };

  const handleDelete = (id: string, name: string) => {
    Alert.alert("Xóa mục tiêu", `Xác nhận xóa "${name}"?`, [
      { text: "Hủy", style: "cancel" },
      { text: "Xóa", style: "destructive", onPress: () => deleteTarget(id) },
    ]);
  };

  const handleDispatch = (targetId: string, empId: string) => {
    dispatchEmployee(empId, targetId);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}><ChevronLeft size={24} color={Colors.text} /></TouchableOpacity>
        <Text style={styles.headerTitle}>Quản lý mục tiêu</Text>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}><Home size={22} color={Colors.text} /></TouchableOpacity>
          {isAdmin && (
            <TouchableOpacity onPress={openCreate} style={styles.iconBtn}><Plus size={24} color={Colors.secondary} /></TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        <View style={styles.mapWrap}>
          <GoogleMapView
            height={240}
            markers={targets.map((t) => ({ id: t.id, lat: t.lat, lng: t.lng, title: t.name, subtitle: `${t.ratePerHour.toLocaleString("vi-VN")}đ/h`, color: "#F59E0B", radius: t.radius }))}
          />
        </View>

        {targets.map((t) => (
          <View key={t.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.iconCircle}><Target size={20} color={Colors.secondary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{t.name}</Text>
                <Text style={styles.code}>{t.id}</Text>
              </View>
              {isAdmin && (
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <TouchableOpacity onPress={() => openEdit(t.id)} style={styles.smallBtn}><Edit3 size={16} color={Colors.secondary} /></TouchableOpacity>
                  <TouchableOpacity onPress={() => handleDelete(t.id, t.name)} style={styles.smallBtn}><Trash2 size={16} color={Colors.danger} /></TouchableOpacity>
                </View>
              )}
            </View>
            <View style={styles.detailRow}>
              <MapPin size={14} color={Colors.textMuted} />
              <Text style={styles.detailText}>{t.address}</Text>
            </View>
            <View style={styles.detailRow}>
              <Navigation size={14} color={Colors.textMuted} />
              <Text style={styles.detailText}>{t.lat.toFixed(6)}, {t.lng.toFixed(6)} · {t.radius}m</Text>
            </View>
            <View style={styles.badgeRow}>
              <View style={styles.rateBadge}>
                <DollarSign size={14} color={Colors.secondary} />
                <Text style={styles.rateText}>{t.ratePerHour.toLocaleString("vi-VN")}đ/giờ</Text>
              </View>
              {t.bonus > 0 && (
                <View style={[styles.rateBadge, { backgroundColor: "rgba(244,162,97,0.15)" }]}>
                  <Text style={[styles.rateText, { color: Colors.warning }]}>Thưởng +{t.bonus.toLocaleString("vi-VN")}đ</Text>
                </View>
              )}
            </View>
            <TouchableOpacity style={styles.dispatchBtn} onPress={() => setPickerForId(t.id)}>
              <UserPlus size={16} color="#fff" />
              <Text style={styles.dispatchText}>Điều động ({t.assignedEmployees.length})</Text>
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>

      {/* Create/Edit modal with map */}
      <Modal visible={creating} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editing ? "Sửa mục tiêu" : "Thêm mục tiêu"}</Text>
              <TouchableOpacity onPress={() => { setCreating(false); setEditingId(null); }}><X size={22} color={Colors.text} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
              <Text style={styles.fieldLabel}>Chạm vào bản đồ để ghim vị trí chấm công</Text>
              <View style={{ borderRadius: 12, overflow: "hidden" }}>
                <GoogleMapView
                  height={220}
                  markers={form.lat && form.lng ? [{ id: "pin", lat: parseFloat(form.lat), lng: parseFloat(form.lng), title: form.name || "Vị trí mới", color: "#F59E0B", radius: parseInt(form.radius) || 50 }] : []}
                  centerLat={form.lat ? parseFloat(form.lat) : undefined}
                  centerLng={form.lng ? parseFloat(form.lng) : undefined}
                  onMapPress={(lat, lng) => setForm((p) => ({ ...p, lat: lat.toFixed(6), lng: lng.toFixed(6) }))}
                />
              </View>
              <TextInput style={styles.input} placeholder="Tên mục tiêu" placeholderTextColor={Colors.textMuted} value={form.name} onChangeText={(t) => setForm({ ...form, name: t })} />
              <TextInput style={styles.input} placeholder="Địa chỉ" placeholderTextColor={Colors.textMuted} value={form.address} onChangeText={(t) => setForm({ ...form, address: t })} />
              <View style={styles.rowInputs}>
                <TextInput style={[styles.input, styles.half]} placeholder="Vĩ độ" placeholderTextColor={Colors.textMuted} keyboardType="decimal-pad" value={form.lat} onChangeText={(t) => setForm({ ...form, lat: t })} />
                <TextInput style={[styles.input, styles.half]} placeholder="Kinh độ" placeholderTextColor={Colors.textMuted} keyboardType="decimal-pad" value={form.lng} onChangeText={(t) => setForm({ ...form, lng: t })} />
              </View>
              <View style={styles.rowInputs}>
                <TextInput style={[styles.input, styles.half]} placeholder="Bán kính (m)" placeholderTextColor={Colors.textMuted} keyboardType="number-pad" value={form.radius} onChangeText={(t) => setForm({ ...form, radius: t })} />
                <TextInput style={[styles.input, styles.half]} placeholder="Đơn giá/giờ" placeholderTextColor={Colors.textMuted} keyboardType="number-pad" value={form.ratePerHour} onChangeText={(t) => setForm({ ...form, ratePerHour: t })} />
              </View>
              <TextInput style={styles.input} placeholder="Thưởng cố định (vnđ)" placeholderTextColor={Colors.textMuted} keyboardType="number-pad" value={form.bonus} onChangeText={(t) => setForm({ ...form, bonus: t })} />
              <TouchableOpacity style={styles.pinBtn} onPress={pinCurrentLocation} disabled={pinLoading}>
                <Crosshair size={16} color={Colors.secondary} />
                <Text style={styles.pinBtnText}>{pinLoading ? "Đang lấy..." : "Dùng vị trí hiện tại"}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.addBtn} onPress={handleSave}>
                <Save size={16} color="#fff" />
                <Text style={styles.addBtnText}>{editing ? "Lưu thay đổi" : "Thêm mục tiêu"}</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Dispatch picker */}
      <Modal visible={!!pickerFor} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Điều động · {pickerFor?.name}</Text>
              <TouchableOpacity onPress={() => setPickerForId(null)}><X size={22} color={Colors.text} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
              <View style={{ borderRadius: 12, overflow: "hidden" }}>
                {pickerFor && (
                  <GoogleMapView
                    height={200}
                    markers={[{ id: pickerFor.id, lat: pickerFor.lat, lng: pickerFor.lng, title: pickerFor.name, color: "#F59E0B", radius: pickerFor.radius }]}
                  />
                )}
              </View>
              <Text style={styles.fieldLabel}>Chọn nhân viên / đội trưởng để điều động (sẽ gửi thông báo)</Text>
              {teamMembers.length === 0 && (
                <Text style={[styles.fieldLabel, { textAlign: "center", marginTop: 12 }]}>Chưa có nhân viên. Hãy duyệt các yêu cầu đăng ký trước.</Text>
              )}
              {teamMembers.map((emp) => {
                const assigned = pickerFor?.assignedEmployees.includes(emp.id);
                return (
                  <TouchableOpacity
                    key={emp.id}
                    onPress={() => pickerFor && handleDispatch(pickerFor.id, emp.id)}
                    style={[styles.empPick, assigned && styles.empPickActive]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>{emp.name}</Text>
                      <Text style={styles.code}>{emp.title}</Text>
                    </View>
                    <Text style={[styles.assignedTag, assigned && { color: Colors.secondary }]}>{assigned ? "Đã giao" : "Điều động"}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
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
  list: { padding: 16, paddingBottom: 24, gap: 12 },
  mapWrap: { borderRadius: 14, overflow: "hidden", borderWidth: 1, borderColor: Colors.border },
  card: { backgroundColor: Colors.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: Colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 10 },
  iconCircle: { width: 40, height: 40, borderRadius: 10, backgroundColor: Colors.surfaceLight, alignItems: "center", justifyContent: "center" },
  smallBtn: { width: 32, height: 32, borderRadius: 8, backgroundColor: Colors.surfaceLight, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  code: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
  detailText: { fontSize: 13, color: Colors.textMuted, flexShrink: 1 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  rateBadge: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(0,200,151,0.1)", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 },
  rateText: { color: Colors.secondary, fontSize: 13, fontWeight: "700" as const },
  dispatchBtn: { marginTop: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.secondary, paddingVertical: 10, borderRadius: 10 },
  dispatchText: { color: "#fff", fontSize: 13, fontWeight: "700" as const },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalCard: { backgroundColor: Colors.primary, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "92%" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle: { fontSize: 16, fontWeight: "800" as const, color: Colors.text },
  fieldLabel: { fontSize: 12, color: Colors.textMuted, marginTop: 4 },
  input: { backgroundColor: Colors.surfaceLight, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: Colors.text, fontSize: 14, borderWidth: 1, borderColor: Colors.border },
  rowInputs: { flexDirection: "row", gap: 8 },
  half: { flex: 1 },
  addBtn: { flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", backgroundColor: Colors.secondary, borderRadius: 10, paddingVertical: 14, marginTop: 4 },
  addBtnText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
  pinBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "rgba(0,200,151,0.1)", borderRadius: 10, paddingVertical: 12, borderWidth: 1, borderColor: "rgba(0,200,151,0.3)" },
  pinBtnText: { color: Colors.secondary, fontSize: 13, fontWeight: "700" as const },
  empPick: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, backgroundColor: Colors.surface, borderRadius: 12, borderWidth: 1, borderColor: Colors.border },
  empPickActive: { borderColor: Colors.secondary, backgroundColor: "rgba(0,200,151,0.08)" },
  assignedTag: { fontSize: 12, color: Colors.textMuted, fontWeight: "700" as const },
});