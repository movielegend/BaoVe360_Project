import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter, useFocusEffect } from "expo-router";
import React, { useState, useEffect, useCallback } from "react";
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
  KeyboardAvoidingView,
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
  Users,
} from "lucide-react-native";
import GoogleMapView from "@/components/GoogleMapView";
import { API, TARGETS } from "@/constants/api"; // <-- THỂM TARGETS VÀO IMPORT
import { useNotification } from "@/providers/NotificationProvider";

interface EmployeeFromAPI {
  id: number;
  userCode: string;
  fullName: string;
  phone: string;
  idCard: string;
  role: string;
  title: string;
  team: string;
  joinDate: string;
  avatar: string | null;
  status: string;
}

interface LocalTarget {
  id: number;
  targetCode: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  radius: number;
  ratePerHour: number;
}

export default function AdminTargetsScreen() {
  const router = useRouter();
  const { user, isAdmin, isLeader } = useAuth();
  const { showNotification } = useNotification();
  const [users, setUsers] = useState<EmployeeFromAPI[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [pickerForId, setPickerForId] = useState<number | null>(null);
  const [creatingTarget, setCreatingTarget] = useState(false);
  const [editingTarget, setEditingTarget] = useState<LocalTarget | null>(null);
  const [pinLoading, setPinLoading] = useState(false);
  const [targets, setTargets] = useState<LocalTarget[]>([]);
  const [isLoadingTargets, setIsLoadingTargets] = useState(true);
  const [targetForm, setTargetForm] = useState<{
    name: string;
    address: string;
    lat: string;
    lng: string;
    radius: string;
    ratePerHour: string;
  }>({
    name: "",
    address: "",
    lat: "0",
    lng: "0",
    radius: "50",
    ratePerHour: "25000",
  });
  const [isSavingTarget, setIsSavingTarget] = useState(false);
  const [assignments, setAssignments] = useState<Record<string, number>>({});
  const [selectedDispatchUserId, setSelectedDispatchUserId] = useState<number | null>(null);
  
  const pickerFor = targets.find((t) => t.id === pickerForId) ?? null;
  const teamMembers = users.filter((u) => u.role !== "admin");

  const fetchData = async () => {
    try {
      setIsLoadingTargets(true);
      setIsLoadingUsers(true);
      
      console.log("🔄 Bắt đầu fetch dữ liệu...");
      
      const targetsRes = await fetch(API.TARGETS.LIST, {
        headers: { "Authorization": `Bearer ${user?.token}` },
      });
      
      
      console.log("✅ Response targets:", targetsRes.ok, targetsRes.status);
      
      if (targetsRes.ok) {
        const data = await targetsRes.json();
        console.log("📊 Dữ liệu targets từ API:", data);
        
        if (data && data.length > 0) {
          setTargets(data);
        } else {
          console.log("⚠️ API trả về rỗng, dùng TARGETS mẫu");
          setTargets(TARGETS);
        }
      } else {
        console.log("⚠️ Lỗi API, dùng TARGETS mẫu");
        setTargets(TARGETS);
      }
      
      const usersRes = await fetch(API.ADMIN.USERS, {
        headers: { "Authorization": `Bearer ${user?.token}` },
      });
      
      if (usersRes.ok) setUsers((await usersRes.json()).filter((u: EmployeeFromAPI) => u.role !== "admin"));

      if (isAdmin) {
        const assignRes = await fetch(API.ASSIGNMENTS.LIST, {
          headers: { "Authorization": `Bearer ${user?.token}` },
        });
        if (assignRes.ok) {
          const data = await assignRes.json();
          setAssignments(data.assignments || {});
        } else {
          setAssignments({});
        }
      } else {
        setAssignments({});
      }
      
    } catch (e) {
      console.error("❌ Lỗi tổng fetchData:", e);
      setTargets(TARGETS);
    } finally {
      setIsLoadingTargets(false);
      setIsLoadingUsers(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      if (!isAdmin && !isLeader) return;
      fetchData();
    }, [isAdmin, isLeader, user?.token])
  );
  
  useEffect(() => {
    if (pickerForId) {
      setSelectedDispatchUserId(null);
      if (isAdmin) fetchData();
    }
  }, [pickerForId]);

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}><Text style={styles.unauthorizedText}>Không có quyền</Text></View>
    );
  }

  const pinCurrentLocation = async () => {
    try {
      setPinLoading(true);
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Thông báo", "Cần quyền truy cập vị trí.");
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setTargetForm((p) => ({
        ...p,
        lat: loc.coords.latitude.toFixed(6),
        lng: loc.coords.longitude.toFixed(6),
      }));
    } catch {
      Alert.alert("Lỗi", "Không thể lấy vị trí hiện tại.");
    } finally {
      setPinLoading(false);
    }
  };

  const handleMapPress = (lat: number, lng: number) => {
    setTargetForm((p) => ({
      ...p,
      lat: lat.toFixed(6),
      lng: lng.toFixed(6),
    }));
  };

  const handleSaveTarget = async () => {
    if (!targetForm.name || !targetForm.lat || !targetForm.lng || !targetForm.ratePerHour) {
      Alert.alert("Lỗi", "Vui lòng nhập đầy đủ thông tin");
      return;
    }
    
    const lat = parseFloat(targetForm.lat);
    const lng = parseFloat(targetForm.lng);
    const radius = parseInt(targetForm.radius);
    const rate = parseFloat(targetForm.ratePerHour);
    
    if (isNaN(lat) || isNaN(lng) || isNaN(radius) || isNaN(rate)) {
      Alert.alert("Lỗi", "Vĩ độ, kinh độ, bán kính và đơn giá phải là số");
      return;
    }
    
    setIsSavingTarget(true);
    try {
      const url = editingTarget ? API.TARGETS.UPDATE(editingTarget.id) : API.TARGETS.CREATE;
      const method = editingTarget ? "PUT" : "POST";
      
      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${user?.token}`,
        },
        body: JSON.stringify({
          name: targetForm.name,
          address: targetForm.address,
          latitude: lat,
          longitude: lng,
          radiusMeters: radius,
          ratePerHour: rate,
        }),
      });
      
      if (response.ok) {
        Alert.alert("Thành công", editingTarget ? "Cập nhật mục tiêu thành công" : "Tạo mục tiêu thành công");
        setCreatingTarget(false);
        setEditingTarget(null);
        setTargetForm({ name: "", address: "", lat: "0", lng: "0", radius: "50", ratePerHour: "25000" });
        fetchData();
      } else {
        const data = await response.json();
        throw new Error(data.error || "Lưu thất bại");
      }
    } catch (e: any) {
      Alert.alert("Lỗi", e.message || "Lưu thất bại, vui lòng thử lại");
    } finally {
      setIsSavingTarget(false);
    }
  };

  const openEditTarget = (t: LocalTarget) => {
    setEditingTarget(t);
    setTargetForm({
      name: t.name,
      address: t.address || "",
      lat: String(t.lat || 0),
      lng: String(t.lng || 0),
      radius: String(t.radius || 50),
      ratePerHour: String(t.ratePerHour || 25000),
    });
    setCreatingTarget(true);
  };

  const handleDeleteTarget = async (targetId: number) => {
    const targetToDelete = targets.find(t => t.id === targetId);
    if (!targetToDelete || !isAdmin) return;
    
    Alert.alert("Xóa mục tiêu", `Xác nhận xóa "${targetToDelete.name}"?`, [
      { text: "Hủy", style: "cancel" },
      {
        text: "Xóa",
        style: "destructive",
        onPress: async () => {
          try {
            const response = await fetch(API.TARGETS.DELETE(targetId), {
              method: "DELETE",
              headers: { "Authorization": `Bearer ${user?.token}` },
            });
            if (response.ok) {
              Alert.alert("Thành công", "Xóa mục tiêu thành công");
              fetchData();
            }
          } catch (err) {
            Alert.alert("Lỗi", "Xóa thất bại");
          }
        },
      },
    ]);
  };

  const handleAssign = async () => {
    if (!isAdmin || !pickerFor || !selectedDispatchUserId) return;
    try {
      const current = assignments[String(selectedDispatchUserId)];
      if (current && current !== pickerFor.id) {
        const proceed = await new Promise((resolve) => {
          Alert.alert(
            "Xác nhận",
            "Tài khoản này đang được điều động ở vị trí khác. Bạn có muốn chuyển sang vị trí mới không?",
            [
              { text: "Hủy", style: "cancel", onPress: () => resolve(false) },
              { text: "Đồng ý", onPress: () => resolve(true) },
            ]
          );
        });
        if (!proceed) return;
      }

      const payload = { userId: selectedDispatchUserId, targetId: pickerFor.id };
      console.log("📝 Gửi request điều động:", payload);
      const res = await fetch(API.ASSIGNMENTS.ASSIGN, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${user?.token}`,
        },
        body: JSON.stringify(payload),
      });
      console.log("📡 Response status:", res.status);
      const data = await res.json().catch(() => ({}));
      console.log("📡 Response data:", data);
      if (!res.ok) throw new Error(data.error || "Điều động thất bại");

      showNotification({
        title: "Điều động vị trí",
        message: "Đã điều động thành công",
        type: "success",
      });
      await fetchData();
      Alert.alert("Thành công", "Điều động nhân viên thành công!");
      setPickerForId(null);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Điều động thất bại");
    }
  };

  const handleRevoke = async () => {
    if (!isAdmin || !selectedDispatchUserId) return;
    try {
      const res = await fetch(API.ASSIGNMENTS.REVOKE(selectedDispatchUserId), {
        method: "POST",
        headers: { "Authorization": `Bearer ${user?.token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Hủy điều động thất bại");
      await fetchData();
      Alert.alert("Thành công", "Đã hủy điều động");
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Hủy điều động thất bại");
    }
  };

  if (isLoadingTargets) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}><ChevronLeft size={24} color={Colors.text} /></TouchableOpacity>
          <Text style={styles.headerTitle}>Quản lý mục tiêu</Text>
          <View style={{ width: 36 }} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.secondary} />
          <Text style={styles.loadingText}>Đang tải dữ liệu...</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}><ChevronLeft size={24} color={Colors.text} /></TouchableOpacity>
        <Text style={styles.headerTitle}>Quản lý mục tiêu</Text>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}><Home size={22} color={Colors.text} /></TouchableOpacity>
          {isAdmin && <TouchableOpacity onPress={() => { setEditingTarget(null); setTargetForm({ name: "", address: "", lat: "0", lng: "0", radius: "50", ratePerHour: "25000" }); setCreatingTarget(true); }} style={styles.iconBtn}><Plus size={24} color={Colors.secondary} /></TouchableOpacity>}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {targets.length > 0 && (
          <View style={styles.mapWrap}>
            <GoogleMapView
              height={240}
              markers={targets.map((t) => ({
                id: t.id,
                lat: t.lat,
                lng: t.lng,
                title: t.name,
                subtitle: t.ratePerHour ? `${t.ratePerHour.toLocaleString("vi-VN")}đ/h` : "",
                color: "#F59E0B",
                radius: t.radius || 50,
              }))}
            />
          </View>
        )}

        {targets.map((t) => (
          <View key={t.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.iconCircle}><Target size={20} color={Colors.secondary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{t.name}</Text>
                <Text style={styles.code}>{t.targetCode}</Text>
              </View>
              {isAdmin && (
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <TouchableOpacity onPress={() => openEditTarget(t)} style={styles.smallBtn}><Edit3 size={16} color={Colors.secondary} /></TouchableOpacity>
                  <TouchableOpacity onPress={() => handleDeleteTarget(t.id)} style={styles.smallBtn}><Trash2 size={16} color={Colors.danger} /></TouchableOpacity>
                </View>
              )}
            </View>
            <View style={styles.detailRow}>
              <MapPin size={14} color={Colors.textMuted} />
              <Text style={styles.detailText}>{t.address || "Chưa có địa chỉ"}</Text>
            </View>
            <View style={styles.detailRow}>
              <Navigation size={14} color={Colors.textMuted} />
              <Text style={styles.detailText}>{t.lat ? t.lat.toFixed(6) : "0.000000"}, {t.lng ? t.lng.toFixed(6) : "0.000000"} · {t.radius || 50}m</Text>
            </View>
            <View style={styles.badgeRow}>
              <View style={styles.rateBadge}>
                <DollarSign size={14} color={Colors.secondary} />
                <Text style={styles.rateText}>{t.ratePerHour ? t.ratePerHour.toLocaleString("vi-VN") : "0"}đ/giờ</Text>
              </View>
            </View>
            <TouchableOpacity style={styles.dispatchBtn} onPress={() => setPickerForId(t.id)}>
              <UserPlus size={16} color="#fff" />
              <Text style={styles.dispatchText}>Điều động</Text>
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>

      <Modal visible={creatingTarget} animationType="slide" transparent>
        <KeyboardAvoidingView 
          style={styles.modalOverlay} 
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 80}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingTarget ? "Sửa mục tiêu" : "Thêm mục tiêu"}</Text>
              <TouchableOpacity onPress={() => { setCreatingTarget(false); setEditingTarget(null); }}><X size={22} color={Colors.text} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 100 }}>
              <Text style={styles.fieldLabel}>Chạm vào bản đồ để ghim vị trí</Text>
              <View style={{ borderRadius: 12, overflow: "hidden" }}>
                <GoogleMapView
                  height={220}
                  markers={targetForm.lat && targetForm.lng ? [{ id: "pin", lat: parseFloat(targetForm.lat) || 0, lng: parseFloat(targetForm.lng) || 0, title: targetForm.name || "Vị trí mới", color: "#F59E0B", radius: parseInt(targetForm.radius) || 50 }] : []}
                  centerLat={parseFloat(targetForm.lat) || 21.0285}
                  centerLng={parseFloat(targetForm.lng) || 105.8542}
                  onMapPress={handleMapPress}
                />
              </View>
              <Field label="Tên mục tiêu" value={targetForm.name} onChange={(v) => setTargetForm({ ...targetForm, name: v })} />
              <Field label="Địa chỉ" value={targetForm.address} onChange={(v) => setTargetForm({ ...targetForm, address: v })} />
              <View style={styles.rowInputs}>
                <Field label="Vĩ độ" value={targetForm.lat} onChange={(v) => setTargetForm({ ...targetForm, lat: v })} keyboard="decimal-pad" />
                <Field label="Kinh độ" value={targetForm.lng} onChange={(v) => setTargetForm({ ...targetForm, lng: v })} keyboard="decimal-pad" />
              </View>
              <View style={styles.rowInputs}>
                <Field label="Bán kính (m)" value={targetForm.radius} onChange={(v) => setTargetForm({ ...targetForm, radius: v })} keyboard="number-pad" />
                <Field label="Đơn giá/giờ" value={targetForm.ratePerHour} onChange={(v) => setTargetForm({ ...targetForm, ratePerHour: v })} keyboard="number-pad" />
              </View>
              <TouchableOpacity style={styles.pinBtn} onPress={pinCurrentLocation} disabled={pinLoading}>
                <Crosshair size={16} color={Colors.secondary} />
                <Text style={styles.pinBtnText}>{pinLoading ? "Đang lấy..." : "Dùng vị trí hiện tại"}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleSaveTarget} disabled={isSavingTarget}>
                {isSavingTarget ? <ActivityIndicator color="#fff" /> : <><Save size={16} color="#fff" /><Text style={styles.saveText}>{editingTarget ? "Cập nhật" : "Thêm mục tiêu"}</Text></>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!pickerFor} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Điều động · {pickerFor?.name}</Text>
              <TouchableOpacity onPress={() => setPickerForId(null)}><X size={22} color={Colors.text} /></TouchableOpacity>
            </View>
            <View style={{ flex: 1 }}>
              <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 92 }}>
              <View style={{ borderRadius: 12, overflow: "hidden" }}>
                {pickerFor && (
                  <GoogleMapView
                    height={200}
                    markers={[{ id: pickerFor.id, lat: pickerFor.lat, lng: pickerFor.lng, title: pickerFor.name, color: "#F59E0B", radius: pickerFor.radius }]}
                  />
                )}
              </View>
              <Text style={styles.fieldLabel}>Chọn nhân viên / đội trưởng để điều động (sẽ gửi thông báo)</Text>
              
              {isLoadingUsers ? (
                <View style={{ padding: 24, alignItems: "center" }}>
                  <ActivityIndicator size="small" color={Colors.secondary} />
                </View>
              ) : teamMembers.length === 0 ? (
                <View style={{ padding: 24, alignItems: "center" }}>
                  <Users size={36} color={Colors.textMuted} />
                  <Text style={{ color: Colors.textMuted, marginTop: 8, textAlign: "center" }}>
                    Chưa có nhân viên. Hãy duyệt các yêu cầu đăng ký trước.
                  </Text>
                </View>
              ) : (
                teamMembers.map((emp) => {
                  const empKey = String(emp.id);
                  const assignedTo = assignments[empKey] || null;
                  const assignedHere = assignedTo === pickerFor?.id;
                  const isSelected = selectedDispatchUserId === emp.id;
                  return (
                    <TouchableOpacity
                      key={emp.id}
                      onPress={() => setSelectedDispatchUserId(emp.id)}
                      style={[styles.empPick, isSelected && styles.empPickSelected, assignedHere && styles.empPickActive]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.name}>{emp.fullName}</Text>
                        <Text style={styles.code}>{emp.title}</Text>
                      </View>
                      <Text style={[styles.assignedTag, assignedHere && { color: Colors.secondary }]}>
                        {assignedHere ? "Đã điều động" : "Chưa điều động"}
                      </Text>
                    </TouchableOpacity>
                  );
                })
              )}
              </ScrollView>
              {isAdmin && (
                <View style={styles.dispatchBar}>
                  <TouchableOpacity
                    style={[styles.dispatchBarBtn, styles.dispatchBarBtnSecondary, !selectedDispatchUserId && styles.dispatchBarBtnDisabled]}
                    onPress={handleRevoke}
                    disabled={!selectedDispatchUserId}
                  >
                    <Text style={styles.dispatchBarBtnTextSecondary}>Hủy điều động</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.dispatchBarBtn, !pickerFor || !selectedDispatchUserId ? styles.dispatchBarBtnDisabled : null]}
                    onPress={handleAssign}
                    disabled={!pickerFor || !selectedDispatchUserId}
                  >
                    <Text style={styles.dispatchBarBtnText}>Điều động</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Field({ label, value, onChange, keyboard }: { label: string; value: string; onChange: (v: string) => void; keyboard?: "default" | "number-pad" | "decimal-pad" }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput style={styles.input} value={value} onChangeText={onChange} keyboardType={keyboard ?? "default"} placeholderTextColor={Colors.textMuted} />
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
  card: { backgroundColor: Colors.surface, borderRadius: 16, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: Colors.border },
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
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalCard: { backgroundColor: Colors.primary, borderTopLeftRadius: 20, borderTopRightRadius: 20, height: "92%" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle: { fontSize: 16, fontWeight: "800" as const, color: Colors.text },
  fieldLabel: { fontSize: 12, color: Colors.textMuted, marginTop: 4 },
  input: { backgroundColor: Colors.surfaceLight, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: Colors.text, fontSize: 14, borderWidth: 1, borderColor: Colors.border },
  rowInputs: { flexDirection: "row", gap: 8 },
  pinBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "rgba(0,200,151,0.1)", borderRadius: 10, paddingVertical: 12, borderWidth: 1, borderColor: "rgba(0,200,151,0.3)" },
  pinBtnText: { color: Colors.secondary, fontSize: 13, fontWeight: "700" as const },
  saveBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.secondary, borderRadius: 10, paddingVertical: 14, marginTop: 12 },
  saveText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
  empPick: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, backgroundColor: Colors.surface, borderRadius: 12, borderWidth: 1, borderColor: Colors.border },
  empPickActive: { borderColor: Colors.secondary, backgroundColor: "rgba(0,200,151,0.08)" },
  empPickSelected: { borderColor: Colors.textMuted },
  assignedTag: { fontSize: 12, color: Colors.textMuted, fontWeight: "700" as const },
  dispatchBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: 10, padding: 16, backgroundColor: Colors.primary, borderTopWidth: 1, borderTopColor: Colors.border },
  dispatchBarBtn: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 14, borderRadius: 12, backgroundColor: Colors.secondary },
  dispatchBarBtnSecondary: { backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border },
  dispatchBarBtnDisabled: { opacity: 0.4 },
  dispatchBarBtnText: { color: "#fff", fontSize: 14, fontWeight: "800" as const },
  dispatchBarBtnTextSecondary: { color: Colors.text, fontSize: 14, fontWeight: "800" as const },
});
