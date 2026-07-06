import MLWatermark from "@/components/MLWatermark";
import { Colors } from "@/constants/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter } from "expo-router";
import React, { useState, useEffect } from "react";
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
  Image,
  KeyboardAvoidingView,
} from "react-native";
import {
  ChevronLeft,
  Home,
  Users,
  Search,
  Shield,
  CreditCard,
  Phone,
  Mail,
  Calendar,
  Award,
  Edit3,
  Trash2,
  Save,
  X,
  Plus,
  ClipboardList,
  User,
} from "lucide-react-native";
import { API } from "@/constants/api";
import TapImage from "@/components/TapImage";
import { getValidImageUri } from "@/utils/helpers";
import DateTimePicker from "@react-native-community/datetimepicker";

interface UserFromAPI {
  id: number;
  userCode: string;
  fullName: string;
  phone: string;
  email?: string | null;
  idCard: string;
  role: string;
  title: string;
  departmentId?: number | null;
  departmentName?: string | null;
  joinDate: string;
  avatar: string | null;
  status: string;
  facePhotoUri?: string | null;
  idCardFrontImage?: string | null;
  idCardBackImage?: string | null;
  hasFaceData?: number | boolean;
  leaderId?: number | null;
}

interface DepartmentOption {
  id: number;
  name: string;
}

// Định dạng Date -> "YYYY-MM-DD"
function fmtYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Parse chuỗi joinDate -> Date (fallback: hôm nay) cho DateTimePicker native
function parseJoinDate(s?: string | null): Date {
  if (!s) return new Date();
  const d = new Date(s);
  return isNaN(d.getTime()) ? new Date() : d;
}

// Style cho <input type="date"> trên web (react-native-web)
const webDateInputStyle: any = {
  backgroundColor: Colors.surface,
  borderRadius: 10,
  padding: "10px 12px",
  color: Colors.text,
  fontSize: 14,
  border: `1px solid ${Colors.border}`,
  width: "100%",
  boxSizing: "border-box",
};

interface LeaderFromAPI {
  id: number;
  userCode: string;
  fullName: string;
  title: string;
}

export default function AdminUsersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAdmin, isLeader } = useAuth();
  const [users, setUsers] = useState<UserFromAPI[]>([]);
  const [leaders, setLeaders] = useState<LeaderFromAPI[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState<string>("");
  const [editing, setEditing] = useState<UserFromAPI | null>(null);
  const [creating, setCreating] = useState<boolean>(false);
  const [form, setForm] = useState<Partial<UserFromAPI>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [detailUser, setDetailUser] = useState<UserFromAPI | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);

  const fetchUsers = async () => {
    try {
      const response = await fetch(API.ADMIN.USERS, {
        headers: { "Authorization": `Bearer ${user?.token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setUsers(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchLeaders = async () => {
    if (!isAdmin) return;
    try {
      const response = await fetch(API.ADMIN.LIST_LEADERS, {
        headers: { "Authorization": `Bearer ${user?.token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setLeaders(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchDepartments = async () => {
    if (!isAdmin) return;
    try {
      const response = await fetch(API.V2.DEPARTMENTS.LIST, {
        headers: { "Authorization": `Bearer ${user?.token}` },
      });
      if (response.ok) {
        const raw = await response.json();
        setDepartments(
          (Array.isArray(raw) ? raw : [])
            .filter((d: any) => d.isActive !== false)
            .map((d: any) => ({ id: Number(d.id), name: String(d.name ?? "") }))
            .filter((d: DepartmentOption) => d.id && d.name)
        );
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchLeaders();
    fetchDepartments();
  }, []);

  const employees = users; // Leader đã được filter ở backend rồi
  const filtered = employees.filter((e) => 
    e.fullName.toLowerCase().includes(search.toLowerCase()) || 
    e.phone.includes(search) ||
    (e.email || "").toLowerCase().includes(search.toLowerCase())
  );

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}>
        <Shield size={48} color={Colors.danger} />
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  const openEdit = (e: UserFromAPI) => {
    setForm({ ...e });
    setEditing(e);
    setCreating(true);
  };

  const handleSave = async () => {
    if (!form.fullName || !form.phone) {
      Alert.alert("Lỗi", "Vui lòng nhập tên và SĐT");
      return;
    }
    if (!editing) return;
    
    if (form.role !== "admin" && !form.departmentId) {
      Alert.alert("Lỗi", "Vui lòng chọn phòng ban cho nhân sự");
      return;
    }

    setIsSaving(true);
    try {
      // Cập nhật thông tin nhân viên cơ bản
      const response = await fetch(API.ADMIN.UPDATE_USER(editing.id), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${user?.token}`,
        },
        body: JSON.stringify(form),
      });
      
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Cập nhật thất bại");
      }
      
      // Nếu là Admin và có thay đổi leaderId, cập nhật riêng
      if (isAdmin && form.leaderId !== undefined) {
        await fetch(API.ADMIN.ASSIGN_LEADER(editing.id), {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${user?.token}`,
          },
          body: JSON.stringify({ leaderId: form.leaderId }),
        });
      }
      
      Alert.alert("Thành công", "Cập nhật thông tin nhân viên thành công");
      setCreating(false);
      setEditing(null);
      fetchUsers(); // Refresh danh sách
      fetchLeaders(); // Refresh danh sách leader
    } catch (e: any) {
      Alert.alert("Lỗi", e.message || "Cập nhật thất bại, vui lòng thử lại");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = (e: UserFromAPI) => {
    if (!isAdmin) return;
    Alert.alert("Xóa nhân viên", `Xác nhận xóa ${e.fullName}?`, [
      { text: "Hủy", style: "cancel" },
      { 
        text: "Xóa", 
        style: "destructive", 
        onPress: async () => {
          try {
            setDeletingId(e.id);
            const response = await fetch(`${API.ADMIN.USERS}/${e.id}`, {
              method: "DELETE",
              headers: { "Authorization": `Bearer ${user?.token}` },
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || "Xóa thất bại");
            Alert.alert("Thành công", data.message || "Xóa tài khoản thành công");
            fetchUsers();
          } catch (err) {
            Alert.alert("Lỗi", (err as any)?.message || "Xóa tài khoản thất bại, vui lòng thử lại");
          } finally {
            setDeletingId(null);
          }
        }
      },
    ]);
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.secondary} />
        <Text style={styles.loadingText}>Đang tải dữ liệu...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient colors={[Colors.secondary, Colors.secondaryDark]} style={[styles.header, { paddingTop: insets.top + 12 }]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}><ChevronLeft size={24} color="#fff" /></TouchableOpacity>
        <View style={styles.headerCenter}>
          <Users size={20} color="rgba(255,255,255,0.85)" />
          <Text style={styles.headerTitle}>Quản lý nhân sự</Text>
        </View>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}><Home size={22} color="#fff" /></TouchableOpacity>
      </LinearGradient>

      <View style={styles.searchRow}>
        <Search size={18} color={Colors.textMuted} style={{ marginRight: 8 }} />
        <TextInput style={styles.searchInput} placeholder="Tìm theo tên, SĐT hoặc email" placeholderTextColor={Colors.textMuted} value={search} onChangeText={setSearch} />
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {filtered.length === 0 && (
          <View style={{ padding: 24, alignItems: "center" }}>
            <Users size={36} color={Colors.textMuted} />
            <Text style={{ color: Colors.textMuted, marginTop: 8 }}>Chưa có nhân viên nào.{"\n"}Hãy duyệt yêu cầu đăng ký hoặc bấm + để thêm.</Text>
          </View>
        )}
        {filtered.map((e) => {
          const faceUri = getValidImageUri(e.facePhotoUri ?? null);
          const hasFace = !!e.hasFaceData || !!faceUri;
          return (
            <TouchableOpacity
              key={`user-card-${e.id}`}
              style={styles.card}
              activeOpacity={0.9}
              onPress={() => setDetailUser(e)}
            >
              <View style={styles.cardHeader}>
                <View style={styles.avatar}>
                  {faceUri ? (
                    <TapImage uri={e.facePhotoUri} style={styles.avatarImg} resizeMode="cover" />
                  ) : (
                    <User size={20} color={Colors.secondary} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">{e.fullName}</Text>
                  <Text style={styles.code} numberOfLines={1} ellipsizeMode="tail">{e.userCode}</Text>
                  {!hasFace && <Text style={styles.faceWarn} numberOfLines={1} ellipsizeMode="tail">Chưa có ảnh khuôn mặt</Text>}
                </View>
                <View style={[styles.badge, e.role === "leader" ? styles.badgeLead : styles.badgeEmployee]}>
                  <Text style={styles.badgeText} numberOfLines={1} ellipsizeMode="tail">{e.title}</Text>
                </View>
              </View>

              <View style={styles.infoGrid}>
                <Info icon={<Phone size={14} color={Colors.textMuted} />} label="SĐT" value={e.phone} />
                <Info icon={<Mail size={14} color={Colors.textMuted} />} label="Email" value={e.email || "—"} />
                <Info icon={<CreditCard size={14} color={Colors.textMuted} />} label="CCCD" value={e.idCard || "—"} />
                <Info icon={<Calendar size={14} color={Colors.textMuted} />} label="Vào làm" value={e.joinDate?.split('T')[0] || e.joinDate || "—"} />
                <Info icon={<Award size={14} color={Colors.textMuted} />} label="Phòng ban" value={e.departmentName || "—"} />
              </View>

              <View style={styles.actions}>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={(ev) => {
                    ev.stopPropagation?.();
                    router.push({ pathname: "/admin-timesheet", params: { id: String(e.id), name: e.fullName } } as never);
                  }}
                >
                  <ClipboardList size={14} color={Colors.text} />
                  <Text style={styles.actionText}>Bảng công</Text>
                </TouchableOpacity>
                {isAdmin && (
                  <>
                    <TouchableOpacity
                      style={styles.actionBtn}
                      onPress={(ev) => {
                        openEdit(e);
                      }}
                    >
                      <Edit3 size={14} color={Colors.secondary} />
                      <Text style={[styles.actionText, { color: Colors.secondary }]}>Chỉnh sửa</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionBtn, deletingId === e.id && styles.actionBtnDisabled]}
                      onPress={() => handleDelete(e)}
                      disabled={deletingId === e.id}
                    >
                      <Trash2 size={14} color={Colors.danger} />
                      <Text style={[styles.actionText, { color: Colors.danger }]}>{deletingId === e.id ? "Đang xóa..." : "Xóa"}</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
              <Text style={styles.tapHint}>Chạm thẻ để xem ảnh đăng ký (khuôn mặt, CCCD)</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Modal visible={!!detailUser} animationType="slide" transparent onRequestClose={() => setDetailUser(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: "92%" }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Hồ sơ nhân sự</Text>
              <TouchableOpacity onPress={() => setDetailUser(null)}><X size={22} color={Colors.text} /></TouchableOpacity>
            </View>
            {detailUser && (
              <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
                <Text style={styles.detailName}>{detailUser.fullName}</Text>
                <Text style={styles.detailMeta}>{detailUser.userCode} · {detailUser.phone}</Text>
                <Text style={styles.detailMeta}>Email: {detailUser.email || "—"}</Text>
                <Text style={styles.detailMeta}>CCCD: {detailUser.idCard || "—"}</Text>
                <Text style={styles.detailMeta}>Phòng ban: {detailUser.departmentName || "—"} · {detailUser.title}</Text>

                <Text style={styles.photoSectionTitle}>Ảnh khuôn mặt đăng ký</Text>
                {detailUser.facePhotoUri ? (
                  <TapImage uri={detailUser.facePhotoUri} style={styles.detailFace} showZoomHint label="Ảnh khuôn mặt" />
                ) : (
                  <Text style={styles.missingPhoto}>Chưa có ảnh khuôn mặt</Text>
                )}

                <Text style={styles.photoSectionTitle}>CCCD mặt trước</Text>
                {detailUser.idCardFrontImage ? (
                  <TapImage uri={detailUser.idCardFrontImage} style={styles.detailId} showZoomHint label="CCCD mặt trước" />
                ) : (
                  <Text style={styles.missingPhoto}>Chưa có ảnh CCCD mặt trước</Text>
                )}

                <Text style={styles.photoSectionTitle}>CCCD mặt sau</Text>
                {detailUser.idCardBackImage ? (
                  <TapImage uri={detailUser.idCardBackImage} style={styles.detailId} showZoomHint label="CCCD mặt sau" />
                ) : (
                  <Text style={styles.missingPhoto}>Chưa có ảnh CCCD mặt sau</Text>
                )}

                <TouchableOpacity style={styles.saveBtn} onPress={() => { setDetailUser(null); openEdit(detailUser); }}>
                  <Edit3 size={16} color="#fff" />
                  <Text style={styles.saveText}>Chỉnh sửa thông tin</Text>
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={creating} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView 
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            
            keyboardVerticalOffset={Platform.OS === "ios" ? 60 : 20}
          >
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{editing ? "Chỉnh sửa" : "Thêm"} nhân sự</Text>
                <TouchableOpacity onPress={() => { setCreating(false); setEditing(null); }}><X  color={Colors.text} /></TouchableOpacity>
              </View>
              <ScrollView contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 40 }}>
                <Field label="Họ và tên" value={form.fullName || ""} onChange={(v) => setForm({ ...form, fullName: v })} />
                <Field label="Số điện thoại" value={form.phone || ""} onChange={(v) => setForm({ ...form, phone: v })} keyboard="phone-pad" />
                <Field label="Email" value={form.email || ""} onChange={(v) => setForm({ ...form, email: v })} keyboard="email-address" autoCapitalize="none" />
                <Field label="CCCD" value={form.idCard || ""} onChange={(v) => setForm({ ...form, idCard: v })} keyboard="number-pad" />
                <Field label="Chức danh" value={form.title || ""} onChange={(v) => setForm({ ...form, title: v })} />

                <Text style={styles.fieldLabel}>Phòng ban</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.leaderList}>
                  {departments.length === 0 ? (
                    <Text style={styles.emptyDeptText}>Chưa có phòng ban</Text>
                  ) : (
                    departments.map((dept) => (
                      <TouchableOpacity
                        key={dept.id}
                        style={[styles.leaderBtn, form.departmentId === dept.id && styles.leaderBtnActive]}
                        onPress={() => setForm({ ...form, departmentId: dept.id })}
                      >
                        <Text style={[styles.leaderBtnText, form.departmentId === dept.id && styles.leaderBtnTextActive]}>
                          {dept.name}
                        </Text>
                      </TouchableOpacity>
                    ))
                  )}
                </ScrollView>

                <Text style={styles.fieldLabel}>Ngày vào làm</Text>
                {Platform.OS === "web" ? (
                  // @ts-ignore raw DOM date input on web (react-native-web)
                  <input
                    type="date"
                    value={(form.joinDate || "").split("T")[0]}
                    max={fmtYMD(new Date())}
                    onChange={(e: any) => setForm({ ...form, joinDate: e.target.value })}
                    style={webDateInputStyle}
                  />
                ) : (
                  <>
                    <TouchableOpacity style={styles.input} onPress={() => setShowDatePicker(true)}>
                      <Text style={{ color: form.joinDate ? Colors.text : Colors.textMuted, fontSize: 14 }}>
                        {form.joinDate ? form.joinDate.split("T")[0] : "Chọn ngày"}
                      </Text>
                    </TouchableOpacity>
                    {showDatePicker && (
                      <DateTimePicker
                        value={parseJoinDate(form.joinDate)}
                        mode="date"
                        display={Platform.OS === "ios" ? "spinner" : "default"}
                        maximumDate={new Date()}
                        onChange={(event, selected) => {
                          if (Platform.OS !== "ios") setShowDatePicker(false);
                          if (event.type === "set" && selected) {
                            setForm({ ...form, joinDate: fmtYMD(selected) });
                          } else if (event.type === "dismissed") {
                            setShowDatePicker(false);
                          }
                        }}
                      />
                    )}
                    {Platform.OS === "ios" && showDatePicker && (
                      <TouchableOpacity style={styles.dateDoneBtn} onPress={() => setShowDatePicker(false)}>
                        <Text style={styles.dateDoneText}>Xong</Text>
                      </TouchableOpacity>
                    )}
                  </>
                )}

                <Text style={styles.fieldLabel}>Chức vụ</Text>
                <View style={styles.toggleRow}>
                  {(["employee", "leader"] as const).map((r) => (
                    <TouchableOpacity key={r} style={[styles.toggleBtn, form.role === r && styles.toggleBtnActive]} onPress={() => setForm({ ...form, role: r, title: r === "leader" ? "Đội trưởng" : "Nhân viên bảo vệ" })}>
                      <Text style={[styles.toggleText, form.role === r && styles.toggleTextActive]}>{r === "leader" ? "Đội trưởng" : "Nhân viên"}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                
                {isAdmin && form.role === "employee" && (
                  <View style={{ gap: 4 }}>
                    <Text style={styles.fieldLabel}>Đội trưởng quản lý</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.leaderList}>
                      <TouchableOpacity
                        style={[styles.leaderBtn, !form.leaderId && styles.leaderBtnActive]}
                        onPress={() => setForm({ ...form, leaderId: null })}
                      >
                        <Text style={[styles.leaderBtnText, !form.leaderId && styles.leaderBtnTextActive]}>Không</Text>
                      </TouchableOpacity>
                      {leaders.map((leader) => (
                        <TouchableOpacity
                          key={leader.id}
                          style={[styles.leaderBtn, form.leaderId === leader.id && styles.leaderBtnActive]}
                          onPress={() => setForm({ ...form, leaderId: leader.id })}
                        >
                          <Text style={[styles.leaderBtnText, form.leaderId === leader.id && styles.leaderBtnTextActive]}>
                            {leader.fullName}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}

                <TouchableOpacity style={styles.saveBtn} onPress={handleSave} disabled={isSaving}>
                  {isSaving ? <ActivityIndicator color="#fff" /> : <><Save size={16} color="#fff" /><Text style={styles.saveText}>Lưu</Text></>}
                </TouchableOpacity>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

function Field({
  label,
  value,
  onChange,
  keyboard,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  keyboard?: "default" | "number-pad" | "phone-pad" | "email-address";
  autoCapitalize?: "none" | "sentences";
}) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard ?? "default"}
        autoCapitalize={autoCapitalize ?? "sentences"}
        placeholderTextColor={Colors.textMuted}
      />
    </View>
  );
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <View style={styles.infoItem}>
      <View style={styles.infoTop}>
        {icon}
        <Text style={styles.infoLabel} numberOfLines={1} ellipsizeMode="tail">{label}</Text>
      </View>
      <Text style={styles.infoValue} numberOfLines={1} ellipsizeMode="tail">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, backgroundColor: Colors.background, alignItems: "center", justifyContent: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
  unauthorized: { flex: 1, backgroundColor: Colors.background, alignItems: "center", justifyContent: "center" },
  unauthorizedText: { color: Colors.danger, marginTop: 12, fontSize: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingBottom: 14 },
  headerCenter: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1, justifyContent: "center" },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: "#fff" },
  searchRow: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.card, borderRadius: 12, marginHorizontal: 16, paddingHorizontal: 12, marginBottom: 12, borderWidth: 1, borderColor: Colors.border },
  searchInput: { flex: 1, paddingVertical: 12, color: Colors.text, fontSize: 14 },
  list: { padding: 16, paddingBottom: 24, gap: 10 },
  card: { backgroundColor: Colors.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: Colors.border, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 2 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  avatar: { width: 44, height: 44, borderRadius: 12, backgroundColor: Colors.surface, alignItems: "center", justifyContent: "center" },
  avatarImg: { width: 44, height: 44, borderRadius: 12 },
  name: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  code: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  faceWarn: { fontSize: 12, color: Colors.danger, marginTop: 4, fontWeight: "700" as const },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, maxWidth: 120 },
  badgeLead: { backgroundColor: "rgba(139,92,246,0.12)" },
  badgeEmployee: { backgroundColor: Colors.secondaryLight },
  badgeText: { fontSize: 11, fontWeight: "700" as const, color: Colors.text },
  infoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  infoItem: { width: "48%", backgroundColor: Colors.surface, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: Colors.border },
  infoTop: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
  infoLabel: { fontSize: 11, color: Colors.textMuted, flex: 1 },
  infoValue: { fontSize: 13, fontWeight: "800" as const, color: Colors.text },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.surface, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: Colors.border },
  actionBtnDisabled: { opacity: 0.5 },
  actionText: { color: Colors.text, fontSize: 12, fontWeight: "700" as const },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  keyboardAvoidingView: { flex: 1 },
  modalCard: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "96%" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle: { fontSize: 16, fontWeight: "800" as const, color: Colors.text },
  fieldLabel: { fontSize: 12, color: Colors.textMuted, marginTop: 4 },
  input: { backgroundColor: Colors.surface, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: Colors.text, fontSize: 14, borderWidth: 1, borderColor: Colors.border },
  toggleRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  toggleBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  toggleBtnActive: { borderColor: Colors.secondary, backgroundColor: Colors.secondaryLight },
  toggleText: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  toggleTextActive: { color: Colors.secondary },
  leaderList: { flexDirection: "row", gap: 8 },
  leaderBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  leaderBtnActive: { borderColor: Colors.secondary, backgroundColor: Colors.secondaryLight },
  leaderBtnText: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  leaderBtnTextActive: { color: Colors.secondary },
  emptyDeptText: { fontSize: 13, color: Colors.textMuted, fontStyle: "italic" as const, paddingVertical: 8 },
  dateDoneBtn: { alignSelf: "flex-end", paddingHorizontal: 16, paddingVertical: 8, marginTop: 4 },
  dateDoneText: { fontSize: 14, color: Colors.secondary, fontWeight: "700" as const },
  saveBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.secondary, borderRadius: 10, paddingVertical: 14, marginTop: 12 },
  saveText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
  tapHint: { fontSize: 11, color: Colors.textMuted, marginTop: 10, textAlign: "center" as const },
  detailName: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  detailMeta: { fontSize: 13, color: Colors.textMuted },
  photoSectionTitle: { fontSize: 14, fontWeight: "700" as const, color: Colors.text, marginTop: 8 },
  detailFace: { width: "100%", height: 220, borderRadius: 12 },
  detailId: { width: "100%", height: 180, borderRadius: 12 },
  missingPhoto: { fontSize: 13, color: Colors.danger, fontStyle: "italic" as const },
});
