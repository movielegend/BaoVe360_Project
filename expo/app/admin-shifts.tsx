import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter, useFocusEffect } from "expo-router";
import React, { useState, useCallback } from "react";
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
  ActivityIndicator,
} from "react-native";
import {
  ChevronLeft,
  Home,
  Calendar,
  Plus,
  Edit3,
  Trash2,
  Save,
  X,
  Clock,
  Target,
  User,
  Shield,
  ChevronDown,
} from "lucide-react-native";
import { API } from "@/constants/api";
import { notify } from "@/utils/notify";
import VnCalendarPicker from "@/components/VnCalendarPicker";
import {
  addDaysToDateKey,
  formatDateKeyDisplay,
  formatSqlTime,
  getVietnamTodayKey,
  parseShiftDateKey,
} from "@/utils/dateTime";

interface TargetFromAPI {
  id: number;
  targetCode: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  radius: number;
  ratePerHour: number;
}

interface ShiftFromAPI {
  id: number;
  shiftCode: string;
  name: string;
  startTime: string;
  endTime: string;
  isNightShift: boolean;
  isOvertime: boolean;
  targetId: number | null;
  userId: number | null;
  shiftDate: string;
  status: string;
  fullName: string | null;
  userCode: string | null;
  targetName: string | null;
}

interface EmployeeFromAPI {
  id: number;
  userCode: string;
  fullName: string;
  phone: string;
  role: string;
  title: string;
}

const DEFAULT_SHIFTS = [
  { name: "Ca ngày", startTime: "06:00", endTime: "14:00", isNight: false },
  { name: "Ca chiều", startTime: "14:00", endTime: "22:00", isNight: false },
  { name: "Ca đêm", startTime: "22:00", endTime: "06:00", isNight: true },
];

export default function AdminShiftsScreen() {
  const router = useRouter();
  const { user, isAdmin, isLeader } = useAuth();
  const [shifts, setShifts] = useState<ShiftFromAPI[]>([]);
  const [users, setUsers] = useState<EmployeeFromAPI[]>([]);
  const [targets, setTargets] = useState<TargetFromAPI[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(getVietnamTodayKey());
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ShiftFromAPI | null>(null);
    const [form, setForm] = useState({
    name: "",
    startTime: "06:00",
    endTime: "14:00",
    isNightShift: false,
    isOvertime: false,
    targetId: null as number | null,
    userId: null as number | null,
    shiftDate: getVietnamTodayKey(),
    status: "scheduled" as "scheduled" | "confirmed",
  });
  const [isSaving, setIsSaving] = useState(false);
  const [listCalendarVisible, setListCalendarVisible] = useState(false);
  const [formCalendarVisible, setFormCalendarVisible] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setIsLoading(true);
      const [shiftsRes, usersRes, targetsRes] = await Promise.all([
        fetch(`${API.ADMIN.SHIFTS}?date=${selectedDate}`, {
          headers: { "Authorization": `Bearer ${user?.token}` },
        }),
        fetch(API.ADMIN.USERS, {
          headers: { "Authorization": `Bearer ${user?.token}` },
        }),
        fetch(API.TARGETS.LIST, {
          headers: { "Authorization": `Bearer ${user?.token}` },
        }),
      ]);
      
      if (shiftsRes.ok) {
        const raw: ShiftFromAPI[] = await shiftsRes.json();
        const seen = new Set<number>();
        setShifts(raw.filter((s) => {
          if (seen.has(s.id)) return false;
          seen.add(s.id);
          return true;
        }));
      }
      if (usersRes.ok) setUsers((await usersRes.json()).filter((u: EmployeeFromAPI) => u.role !== "admin"));
      if (targetsRes.ok) setTargets(await targetsRes.json());
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  }, [selectedDate, user?.token]);

  useFocusEffect(
    useCallback(() => {
      if (!isAdmin && !isLeader) return;
      fetchData();
      const poll = setInterval(fetchData, 12000);
      return () => clearInterval(poll);
    }, [isAdmin, isLeader, fetchData])
  );

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}>
        <Shield size={48} color={Colors.danger} />
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  const openCreate = () => {
    setForm({
      name: "",
      startTime: "06:00",
      endTime: "14:00",
      isNightShift: false,
      isOvertime: false,
      targetId: null,
      userId: null,
      shiftDate: selectedDate,
      status: "scheduled",
    });
    setCreating(true);
    setEditing(null);
  };

  const formatTimeForInput = (timeStr: string): string => {
    if (!timeStr) return "00:00";
    return timeStr.split(":").slice(0, 2).join(":");
  };

  const openEdit = (s: ShiftFromAPI) => {
    setForm({
      name: s.name,
      startTime: formatTimeForInput(s.startTime),
      endTime: formatTimeForInput(s.endTime),
      isNightShift: s.isNightShift,
      isOvertime: s.isOvertime,
      targetId: s.targetId ? s.targetId : null,
      userId: s.userId,
      shiftDate: parseShiftDateKey(s.shiftDate),
      status: s.status as "scheduled" | "confirmed",
    });
    setEditing(s);
    setCreating(true);
  };

  const handleSave = async () => {
    if (!form.name || !form.startTime || !form.endTime || !form.shiftDate) {
      Alert.alert("Lỗi", "Vui lòng nhập đầy đủ thông tin");
      return;
    }
    
    setIsSaving(true);
    try {
      const url = editing ? API.ADMIN.SHIFT(editing.id) : API.ADMIN.SHIFTS;
      const method = editing ? "PUT" : "POST";
      
      const payload = {
        ...form,
      };
      
      console.log("Sending payload:", payload);
      
      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${user?.token}`,
        },
        body: JSON.stringify(payload),
      });
      
      if (response.ok) {
        await notify({ title: editing ? "Cập nhật ca làm" : "Tạo ca làm", message: editing ? "Đã cập nhật ca làm thành công" : "Đã tạo ca làm thành công" });
        Alert.alert("Thành công", editing ? "Cập nhật ca làm thành công" : "Tạo ca làm thành công");
        setCreating(false);
        setEditing(null);
        fetchData();
      } else {
        const errorText = await response.text();
        console.error("Response error:", errorText);
        throw new Error(`Lưu thất bại: ${errorText}`);
      }
    } catch (e: any) {
      console.error("Handle save error:", e);
      Alert.alert("Lỗi", e.message || "Lưu thất bại, vui lòng thử lại");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = (s: ShiftFromAPI) => {
    Alert.alert("Xóa ca làm", `Xác nhận xóa ca ${s.name} của ${s.fullName || "chưa phân công"}?`, [
      { text: "Hủy", style: "cancel" },
      {
        text: "Xóa",
        style: "destructive",
        onPress: async () => {
          try {
            const response = await fetch(API.ADMIN.SHIFT(s.id), {
              method: "DELETE",
              headers: { "Authorization": `Bearer ${user?.token}` },
            });
            if (response.ok) {
              await notify({ title: "Xóa ca làm", message: "Đã xóa ca làm thành công" });
              Alert.alert("Thành công", "Xóa ca làm thành công");
              fetchData();
            }
          } catch (err) {
            Alert.alert("Lỗi", "Xóa thất bại");
          }
        },
      },
    ]);
  };

  const previousDay = () => setSelectedDate(addDaysToDateKey(selectedDate, -1));
  const nextDay = () => setSelectedDate(addDaysToDateKey(selectedDate, 1));

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}><ChevronLeft size={24} color={Colors.text} /></TouchableOpacity>
        <Text style={styles.headerTitle}>Quản lý lịch làm</Text>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}><Home size={22} color={Colors.text} /></TouchableOpacity>
          {(isAdmin || isLeader) && <TouchableOpacity onPress={openCreate} style={styles.iconBtn}><Plus size={24} color={Colors.secondary} /></TouchableOpacity>}
        </View>
      </View>

      <View style={styles.dateSelector}>
        <TouchableOpacity style={styles.dateBtn} onPress={previousDay}>
          <ChevronLeft size={20} color={Colors.text} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setListCalendarVisible(true)}>
          <Text style={styles.dateText}>{formatDateKeyDisplay(selectedDate)}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.dateBtn} onPress={nextDay}>
          <ChevronLeft size={20} color={Colors.text} style={{ transform: [{ rotate: "180deg" }] }} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {isLoading ? (
          <View style={{ padding: 48, alignItems: "center" }}>
            <ActivityIndicator size="large" color={Colors.secondary} />
            <Text style={{ color: Colors.textMuted, marginTop: 12 }}>Đang tải...</Text>
          </View>
        ) : shifts.length === 0 ? (
          <View style={{ padding: 48, alignItems: "center" }}>
            <Calendar size={36} color={Colors.textMuted} />
            <Text style={{ color: Colors.textMuted, marginTop: 8, textAlign: "center" }}>
              Chưa có ca làm cho ngày này.{"\n"}Hãy bấm + để thêm.
            </Text>
          </View>
        ) : (
          shifts.map((s) => (
            <View key={`shift-card-${s.id}`} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={[styles.iconCircle, s.isNightShift && { backgroundColor: "rgba(0,0,0,0.1)" }]}>
                  <Clock size={18} color={s.isNightShift ? "#000" : Colors.secondary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{s.name}</Text>
                  <Text style={styles.code}>{s.shiftCode}</Text>
                </View>
                <View style={[styles.statusBadge, s.status === "confirmed" ? styles.statusConfirmed : styles.statusScheduled]}>
                  <Text style={styles.statusText}>{s.status === "confirmed" ? "Đã xác nhận" : "Đã lên lịch"}</Text>
                </View>
              </View>
              <View style={styles.infoGrid}>
                <Info icon={<Clock size={14} color={Colors.textMuted} />} label="Giờ" value={`${formatSqlTime(s.startTime)} - ${formatSqlTime(s.endTime)}`} />
                <Info icon={<Target size={14} color={Colors.textMuted} />} label="Địa điểm" value={s.targetName || "Chưa chọn"} />
                <Info icon={<User size={14} color={Colors.textMuted} />} label="Nhân viên" value={s.fullName || s.userCode || "Chưa phân công"} />
              </View>
              <View style={styles.actions}>
                <TouchableOpacity style={styles.actionBtn} onPress={() => openEdit(s)}>
                  <Edit3 size={14} color={Colors.secondary} />
                  <Text style={[styles.actionText, { color: Colors.secondary }]}>Sửa</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.actionBtn} onPress={() => handleDelete(s)}>
                  <Trash2 size={14} color={Colors.danger} />
                  <Text style={[styles.actionText, { color: Colors.danger }]}>Xóa</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <Modal visible={creating} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editing ? "Sửa ca làm" : "Thêm ca làm"}</Text>
              <TouchableOpacity onPress={() => { setCreating(false); setEditing(null); }}><X size={22} color={Colors.text} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
              <Text style={styles.fieldLabel}>Loại ca</Text>
              <View style={styles.presetRow}>
                {DEFAULT_SHIFTS.map((p) => (
                  <TouchableOpacity
                    key={p.name}
                    style={[styles.presetBtn, form.name === p.name && styles.presetBtnActive]}
                    onPress={() => setForm({ ...form, name: p.name, startTime: p.startTime, endTime: p.endTime, isNightShift: p.isNight })}
                  >
                    <Text style={[styles.presetText, form.name === p.name && styles.presetTextActive]}>{p.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Field label="Tên ca" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
              <View style={styles.rowInputs}>
                <Field label="Giờ bắt đầu" value={form.startTime} onChange={(v) => setForm({ ...form, startTime: v })} />
                <Field label="Giờ kết thúc" value={form.endTime} onChange={(v) => setForm({ ...form, endTime: v })} />
              </View>
              <Text style={styles.fieldLabel}>Ngày làm</Text>
              <TouchableOpacity style={styles.datePickerBtn} onPress={() => setFormCalendarVisible(true)}>
                <Calendar size={18} color={Colors.secondary} />
                <Text style={styles.datePickerText}>{formatDateKeyDisplay(form.shiftDate)}</Text>
                <ChevronDown size={18} color={Colors.textMuted} />
              </TouchableOpacity>
              
              <Text style={styles.fieldLabel}>Địa điểm</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
                <TouchableOpacity
                  style={[styles.chip, form.targetId === null && styles.chipActive]}
                  onPress={() => setForm({ ...form, targetId: null })}
                >
                  <Text style={[styles.chipText, form.targetId === null && styles.chipTextActive]}>Chưa chọn</Text>
                </TouchableOpacity>
                {targets.map((t) => (
                  <TouchableOpacity
                    key={`shift-target-${t.id}`}
                    style={[styles.chip, form.targetId === t.id && styles.chipActive]}
                    onPress={() => setForm({ ...form, targetId: t.id })}
                  >
                    <Text style={[styles.chipText, form.targetId === t.id && styles.chipTextActive]}>{t.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              
              <Text style={styles.fieldLabel}>Nhân viên</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
                <TouchableOpacity
                  style={[styles.chip, form.userId === null && styles.chipActive]}
                  onPress={() => setForm({ ...form, userId: null })}
                >
                  <Text style={[styles.chipText, form.userId === null && styles.chipTextActive]}>Chưa phân công</Text>
                </TouchableOpacity>
                {users.map((u) => (
                  <TouchableOpacity
                    key={`shift-user-${u.id}`}
                    style={[styles.chip, form.userId === u.id && styles.chipActive]}
                    onPress={() => setForm({ ...form, userId: u.id })}
                  >
                    <Text style={[styles.chipText, form.userId === u.id && styles.chipTextActive]}>{u.fullName}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              
              <Text style={styles.fieldLabel}>Trạng thái</Text>
              <View style={styles.toggleRow}>
                {(["scheduled", "confirmed"] as const).map((st) => (
                  <TouchableOpacity
                    key={st}
                    style={[styles.toggleBtn, form.status === st && styles.toggleBtnActive]}
                    onPress={() => setForm({ ...form, status: st })}
                  >
                    <Text style={[styles.toggleText, form.status === st && styles.toggleTextActive]}>
                      {st === "scheduled" ? "Đã lên lịch" : "Đã xác nhận"}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity style={styles.saveBtn} onPress={handleSave} disabled={isSaving}>
                {isSaving ? <ActivityIndicator color="#fff" /> : <><Save size={16} color="#fff" /><Text style={styles.saveText}>{editing ? "Cập nhật" : "Tạo"}</Text></>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <VnCalendarPicker
        visible={listCalendarVisible}
        value={selectedDate}
        title="Chọn ngày xem lịch"
        onClose={() => setListCalendarVisible(false)}
        onSelect={(key) => setSelectedDate(key)}
      />
      <VnCalendarPicker
        visible={formCalendarVisible}
        value={form.shiftDate}
        title="Chọn ngày làm"
        onClose={() => setFormCalendarVisible(false)}
        onSelect={(key) => setForm({ ...form, shiftDate: key })}
      />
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
  unauthorizedText: { color: Colors.danger, marginTop: 12, fontSize: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 12 },
  iconBtn: { padding: 6 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  dateSelector: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16, marginHorizontal: 16, marginBottom: 12 },
  dateBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, alignItems: "center", justifyContent: "center" },
  dateText: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  list: { padding: 16, paddingBottom: 24, gap: 10 },
  card: { backgroundColor: Colors.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: Colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  iconCircle: { width: 40, height: 40, borderRadius: 10, backgroundColor: "rgba(0,200,151,0.1)", alignItems: "center", justifyContent: "center" },
  name: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  code: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  statusConfirmed: { backgroundColor: "rgba(16,185,129,0.15)" },
  statusScheduled: { backgroundColor: "rgba(59,130,246,0.15)" },
  statusText: { fontSize: 11, fontWeight: "700" as const, color: Colors.text },
  infoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  infoItem: { width: "48%", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: Colors.surfaceLight, padding: 10, borderRadius: 10 },
  infoLabel: { fontSize: 11, color: Colors.textMuted },
  infoValue: { fontSize: 12, fontWeight: "700" as const, color: Colors.text, marginLeft: "auto" },
  actions: { flexDirection: "row", gap: 8 },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.surfaceLight, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: Colors.border },
  actionText: { color: Colors.text, fontSize: 12, fontWeight: "700" as const },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalCard: { backgroundColor: Colors.primary, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "92%" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle: { fontSize: 16, fontWeight: "800" as const, color: Colors.text },
  fieldLabel: { fontSize: 12, color: Colors.textMuted, marginTop: 4 },
  datePickerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: Colors.surfaceLight,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  datePickerText: { flex: 1, fontSize: 15, fontWeight: "600" as const, color: Colors.text },
  input: { backgroundColor: Colors.surfaceLight, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: Colors.text, fontSize: 14, borderWidth: 1, borderColor: Colors.border },
  rowInputs: { flexDirection: "row", gap: 8 },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  presetBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border },
  presetBtnActive: { borderColor: Colors.secondary, backgroundColor: "rgba(0,200,151,0.1)" },
  presetText: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  presetTextActive: { color: Colors.secondary },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border },
  chipActive: { borderColor: Colors.secondary, backgroundColor: "rgba(0,200,151,0.1)" },
  chipText: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  chipTextActive: { color: Colors.secondary },
  toggleRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  toggleBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border },
  toggleBtnActive: { borderColor: Colors.secondary, backgroundColor: "rgba(0,200,151,0.1)" },
  toggleText: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  toggleTextActive: { color: Colors.secondary },
  saveBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.secondary, borderRadius: 10, paddingVertical: 14, marginTop: 12 },
  saveText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
});