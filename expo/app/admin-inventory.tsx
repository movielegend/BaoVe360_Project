import MLWatermark from "@/components/MLWatermark";
import { Colors } from "@/constants/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter } from "expo-router";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { useRealtimeData } from "@/hooks/useRealtimeData";
import * as ImagePicker from "expo-image-picker";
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
  ActivityIndicator,
} from "react-native";
import { ChevronLeft, Home, Package, AlertTriangle, CheckCircle, User, Plus, Edit3, Trash2, Save, X } from "lucide-react-native";
import { API } from "@/constants/api";
import TapImage from "@/components/TapImage";

interface InventoryItem {
  id: string | number;
  equipmentCode: string;
  name: string;
  categoryName: string;
  imageUrl: string | null;
  status: "available" | "assigned" | "damaged";
  assignedToName?: string | null;
  conditionNote?: string | null;
}

interface EmployeeItem {
  id: number;
  fullName: string;
  userCode: string;
  title?: string | null;
  role?: string | null;
}

export default function AdminInventoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAdmin, isLeader } = useAuth();
  const [filter, setFilter] = useState<"all" | "assigned" | "available" | "damaged">("all");
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<InventoryItem>({} as InventoryItem);
  const [assignOpen, setAssignOpen] = useState(false);
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [isLoadingEmployees, setIsLoadingEmployees] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);
  const [assigningEquipment, setAssigningEquipment] = useState<InventoryItem | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);

  if (!isAdmin && !isLeader) {
    return <View style={styles.unauthorized}><Text style={styles.unauthorizedText}>Không có quyền</Text></View>;
  }

  const filtered = filter === "all" ? items : items.filter((i) => i.status === filter);

  const fetchInventory = useCallback(async () => {
    try {
      setIsLoading(true);
      const endpoint = isAdmin ? API.ADMIN.INVENTORY : API.EQUIPMENT.LIST;
      const res = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${user?.token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Không thể tải kho");
      }
      const data = await res.json();
      const mapped: InventoryItem[] = (Array.isArray(data) ? data : []).map((row: any) => {
        const rawStatus = String(row.status || "").toLowerCase();
        const isAssigned = String(row.assignStatus || "").toLowerCase() === "active" || !!row.assignedToName || !!row.assignedUserId;
        const status: InventoryItem["status"] =
          rawStatus === "damaged" || rawStatus === "broken" ? "damaged" : isAssigned || rawStatus === "assigned" ? "assigned" : "available";
        return {
          id: row.id,
          equipmentCode: row.equipmentCode,
          name: row.name,
          categoryName: row.categoryName || row.category || "",
          imageUrl: row.imageUrl ?? null,
          status,
          assignedToName: row.assignedToName ?? null,
          conditionNote: row.conditionNote ?? null,
        };
      });
      setItems(mapped);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Không thể tải kho");
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, user?.token]);

  useRealtimeData({
    onEquipmentCreated: (newEquipment) => {
      setItems(prev => {
        const exists = prev.some(i => i.id === newEquipment.id);
        if (exists) return prev;
        const mappedItem: InventoryItem = {
          id: newEquipment.id,
          equipmentCode: newEquipment.equipmentCode,
          name: newEquipment.name,
          categoryName: newEquipment.categoryName || "",
          imageUrl: newEquipment.imageUrl || null,
          status: (newEquipment.status as any) || "available",
          assignedToName: newEquipment.assignedToName ?? null,
          conditionNote: newEquipment.conditionNote ?? null,
        };
        return [mappedItem, ...prev];
      });
    },
    onEquipmentUpdated: (updatedEquipment) => {
      setItems(prev => {
        return prev.map(i => {
          if (i.id === updatedEquipment.id) {
            return {
              ...i,
              equipmentCode: updatedEquipment.equipmentCode,
              name: updatedEquipment.name,
              categoryName: updatedEquipment.categoryName || "",
              imageUrl: updatedEquipment.imageUrl || null,
              status: (updatedEquipment.status as any) || i.status,
              assignedToName: updatedEquipment.assignedToName ?? null,
              conditionNote: updatedEquipment.conditionNote ?? null,
            };
          }
          return i;
        });
      });
    },
    onEquipmentDeleted: (data) => {
      setItems(prev => prev.filter(i => i.id !== data.id));
    },
  });

  useFocusEffect(
    useCallback(() => {
      fetchInventory();
    }, [fetchInventory])
  );

  const openCreate = () => {
    if (!isAdmin) {
      Alert.alert("Thông báo", "Chỉ admin mới được thêm thiết bị.");
      return;
    }
    setEditing(null);
    setForm({ id: `${Date.now()}`, equipmentCode: "", name: "", categoryName: "", imageUrl: null, status: "available" });
    setOpen(true);
  };

  const openEdit = (it: InventoryItem) => {
    if (!isAdmin) return;
    setEditing(it);
    setForm({ ...it });
    setOpen(true);
  };

  const pickImage = useCallback(async () => {
    if (!isAdmin) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Cần quyền truy cập", "Vui lòng cấp quyền truy cập thư viện ảnh.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.85,
    });
    if (result.canceled) return;
    const asset = result.assets?.[0];
    if (!asset?.uri) return;
    setForm((prev) => ({ ...prev, imageUrl: asset.uri }));
  }, [isAdmin]);

  const normalizeImageUri = (uri: string | null): string | null => {
    if (!uri) return null;
    const clean = uri.trim();
    if (!clean) return null;
    if (clean.startsWith("http://") || clean.startsWith("https://") || clean.startsWith("file://")) return clean;
    if (clean.startsWith("/uploads")) return `${API.BASE_URL.replace("/api", "")}${clean}`;
    return clean;
  };

  const save = async () => {
    if (!isAdmin) return;
    const name = String(form.name || "").trim();
    if (!name) {
      Alert.alert("Lỗi", "Vui lòng nhập tên thiết bị");
      return;
    }
    try {
      setIsSaving(true);
      const fd = new FormData();
      if (form.equipmentCode?.trim()) fd.append("equipmentCode", form.equipmentCode.trim());
      fd.append("name", name);
      if (form.categoryName?.trim()) fd.append("categoryName", form.categoryName.trim());
      fd.append("status", form.status);
      if (form.conditionNote?.trim()) fd.append("conditionNote", form.conditionNote.trim());

      const img = form.imageUrl ? String(form.imageUrl).trim() : "";
      if (img.startsWith("file://")) {
        fd.append(
          "image",
          {
            uri: img,
            name: `equipment_${Date.now()}.jpg`,
            type: "image/jpeg",
          } as any
        );
      }

      const url = editing ? `${API.ADMIN.INVENTORY}/${editing.id}` : API.ADMIN.INVENTORY;
      const method = editing ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${user?.token}` },
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Lưu thiết bị thất bại");
      setOpen(false);
      setEditing(null);
      await fetchInventory();
      Alert.alert("Thành công", editing ? "Đã cập nhật thiết bị" : "Đã thêm thiết bị");
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Lưu thiết bị thất bại");
    } finally {
      setIsSaving(false);
    }
  };

  const del = (it: InventoryItem) => {
    if (!isAdmin) return;
    Alert.alert("Xóa", `Xóa ${it.name}?`, [
      { text: "Hủy", style: "cancel" },
      { 
        text: "Xóa", 
        style: "destructive", 
        onPress: async () => {
          try {
            const res = await fetch(`${API.ADMIN.INVENTORY}/${it.id}`, {
              method: "DELETE",
              headers: { Authorization: `Bearer ${user?.token}` },
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Xóa thất bại");
            await fetchInventory();
            Alert.alert("Thành công", data.message || "Đã xóa thiết bị");
          } catch (e: any) {
            Alert.alert("Lỗi", e?.message || "Xóa thất bại");
          }
        } 
      },
    ]);
  };

  const fetchEmployees = useCallback(async () => {
    if (!isAdmin) return;
    try {
      setIsLoadingEmployees(true);
      const res = await fetch(API.ADMIN.USERS, {
        headers: { Authorization: `Bearer ${user?.token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Không thể tải danh sách nhân sự");
      }
      const data = await res.json();
      const mapped: EmployeeItem[] = (Array.isArray(data) ? data : [])
        .filter((u: any) => String(u.role || "").toLowerCase() !== "admin")
        .map((u: any) => ({
          id: Number(u.id),
          fullName: String(u.fullName || ""),
          userCode: String(u.userCode || ""),
          title: u.title ?? null,
          role: u.role ?? null,
        }))
        .filter((u: EmployeeItem) => !!u.id);
      setEmployees(mapped);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Không thể tải danh sách nhân sự");
    } finally {
      setIsLoadingEmployees(false);
    }
  }, [isAdmin, user?.token]);

  const openAssign = async (it: InventoryItem) => {
    if (!isAdmin) return;
    setAssigningEquipment(it);
    setEmployeeSearch("");
    setSelectedEmployeeId(null);
    if (employees.length === 0) await fetchEmployees();
    setAssignOpen(true);
  };

  const confirmAssign = async () => {
    if (!isAdmin || !assigningEquipment || !selectedEmployeeId) return;
    try {
      setIsAssigning(true);
      const res = await fetch(API.ADMIN.INVENTORY_ASSIGN(assigningEquipment.id), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user?.token}`,
        },
        body: JSON.stringify({ userId: selectedEmployeeId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Giao thiết bị thất bại");
      setAssignOpen(false);
      setAssigningEquipment(null);
      await fetchInventory();
      Alert.alert("Thành công", data.message || "Đã giao thiết bị");
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Giao thiết bị thất bại");
    } finally {
      setIsAssigning(false);
    }
  };

  const confirmReturn = async (it: InventoryItem) => {
    if (!isAdmin) return;
    Alert.alert("Thu hồi thiết bị", `Thu hồi ${it.name}?`, [
      { text: "Hủy", style: "cancel" },
      {
        text: "Thu hồi",
        style: "destructive",
        onPress: async () => {
          try {
            const res = await fetch(API.ADMIN.INVENTORY_RETURN(it.id), {
              method: "POST",
              headers: { Authorization: `Bearer ${user?.token}` },
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Thu hồi thất bại");
            await fetchInventory();
            Alert.alert("Thành công", data.message || "Đã thu hồi thiết bị");
          } catch (e: any) {
            Alert.alert("Lỗi", e?.message || "Thu hồi thất bại");
          }
        },
      },
    ]);
  };

  const filteredEmployees = employees.filter((e) => {
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return true;
    return e.fullName.toLowerCase().includes(q) || e.userCode.toLowerCase().includes(q);
  });

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient colors={[Colors.secondary, Colors.secondaryDark]} style={[styles.header, { paddingTop: insets.top + 12 }]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}><ChevronLeft size={24} color="#fff" /></TouchableOpacity>
        <Text style={styles.headerTitle}>Quản lý kho & CCHT</Text>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}><Home size={22} color="#fff" /></TouchableOpacity>
          {isAdmin && <TouchableOpacity onPress={openCreate} style={styles.iconBtn}><Plus size={24} color="#fff" /></TouchableOpacity>}
        </View>
      </LinearGradient>

      <View style={styles.filterRow}>
        {(["all", "assigned", "available", "damaged"] as const).map((f) => (
          <TouchableOpacity key={f} style={[styles.filterBtn, filter === f && styles.filterBtnActive]} onPress={() => setFilter(f)}>
            <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>
              {f === "all" ? "Tất cả" : f === "assigned" ? "Đã giao" : f === "available" ? "Còn kho" : "Hỏng"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={Colors.secondary} />
          <Text style={styles.loadingText}>Đang tải kho...</Text>
        </View>
      ) : (
      <ScrollView contentContainerStyle={styles.list}>
        {filtered.map((item) => {
          const img = normalizeImageUri(item.imageUrl);
          return (
            <View key={item.id} style={styles.card}>
              <View style={styles.cardRow}>
                {img ? (
                  <TapImage uri={item.imageUrl} style={styles.itemImage} label={item.name} />
                ) : (
                  <View style={styles.itemIcon}>
                    <Package size={22} color={Colors.secondary} />
                  </View>
                )}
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
              {isAdmin && (
                <View style={styles.actions}>
                  <TouchableOpacity style={styles.actionBtn} onPress={() => openEdit(item)}><Edit3 size={14} color={Colors.secondary} /><Text style={[styles.actionText, { color: Colors.secondary }]}>Sửa</Text></TouchableOpacity>
                  <TouchableOpacity style={styles.actionBtn} onPress={() => del(item)}><Trash2 size={14} color={Colors.danger} /><Text style={[styles.actionText, { color: Colors.danger }]}>Xóa</Text></TouchableOpacity>
                {item.status === "available" ? (
                  <TouchableOpacity style={styles.actionBtn} onPress={() => openAssign(item)}>
                    <User size={14} color={Colors.text} />
                    <Text style={styles.actionText}>Giao</Text>
                  </TouchableOpacity>
                ) : item.status === "assigned" ? (
                  <TouchableOpacity style={styles.actionBtn} onPress={() => confirmReturn(item)}>
                    <User size={14} color={Colors.textMuted} />
                    <Text style={styles.actionText}>Thu hồi</Text>
                  </TouchableOpacity>
                ) : null}
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>
      )}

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
              
              <Text style={styles.fieldLabel}>Ảnh thiết bị</Text>
              <View style={styles.imagePickRow}>
                <TouchableOpacity style={styles.pickBtn} onPress={pickImage}>
                  <Text style={styles.pickText}>Chọn từ thư viện</Text>
                </TouchableOpacity>
                {form.imageUrl && (
                  <TouchableOpacity style={styles.clearBtn} onPress={() => setForm({ ...form, imageUrl: null })}>
                    <Text style={styles.clearText}>Xóa ảnh</Text>
                  </TouchableOpacity>
                )}
              </View>
              {form.imageUrl && (
                <TapImage uri={form.imageUrl} style={styles.previewImage} showZoomHint label="Ảnh thiết bị" />
              )}

              <Text style={styles.fieldLabel}>Trạng thái</Text>
              <View style={styles.toggleRow}>
                {(["available", "assigned", "damaged"] as const).map((s) => (
                  <TouchableOpacity key={s} style={[styles.toggleBtn, form.status === s && styles.toggleBtnActive]} onPress={() => setForm({ ...form, status: s })}>
                    <Text style={[styles.toggleText, form.status === s && styles.toggleTextActive]}>{s === "available" ? "Còn kho" : s === "assigned" ? "Đã giao" : "Hỏng"}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity style={[styles.saveBtn, isSaving && { opacity: 0.7 }]} onPress={save} disabled={isSaving}>
                {isSaving ? <ActivityIndicator color="#fff" /> : <><Save size={16} color="#fff" /><Text style={styles.saveText}>Lưu</Text></>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={assignOpen} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Giao thiết bị</Text>
                <Text style={styles.modalSubTitle} numberOfLines={1} ellipsizeMode="tail">{assigningEquipment?.name || ""}</Text>
              </View>
              <TouchableOpacity onPress={() => setAssignOpen(false)}><X size={22} color={Colors.text} /></TouchableOpacity>
            </View>
            <View style={{ padding: 16, gap: 10 }}>
              <TextInput
                style={styles.input}
                value={employeeSearch}
                onChangeText={setEmployeeSearch}
                placeholder="Tìm nhân viên theo tên/mã..."
                placeholderTextColor={Colors.textMuted}
              />

              {isLoadingEmployees ? (
                <View style={styles.loadingInline}>
                  <ActivityIndicator size="small" color={Colors.secondary} />
                  <Text style={styles.loadingText}>Đang tải nhân sự...</Text>
                </View>
              ) : (
                <ScrollView style={styles.empList} contentContainerStyle={{ paddingBottom: 8 }}>
                  {filteredEmployees.map((e) => (
                    <TouchableOpacity
                      key={e.id}
                      style={[styles.empRow, selectedEmployeeId === e.id && styles.empRowActive]}
                      onPress={() => setSelectedEmployeeId(selectedEmployeeId === e.id ? null : e.id)}
                    >
                      <View style={styles.empAvatar}>
                        <User size={16} color={selectedEmployeeId === e.id ? "#fff" : Colors.secondary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.empName, selectedEmployeeId === e.id && { color: "#fff" }]} numberOfLines={1} ellipsizeMode="tail">{e.fullName}</Text>
                        <Text style={[styles.empCode, selectedEmployeeId === e.id && { color: "rgba(255,255,255,0.85)" }]} numberOfLines={1} ellipsizeMode="tail">{e.userCode}{e.title ? ` · ${e.title}` : ""}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              <TouchableOpacity
                style={[styles.saveBtn, (!selectedEmployeeId || isAssigning) && { opacity: 0.7 }]}
                onPress={confirmAssign}
                disabled={!selectedEmployeeId || isAssigning}
              >
                {isAssigning ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Xác nhận giao</Text>}
              </TouchableOpacity>
            </View>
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
  container: { flex: 1, backgroundColor: Colors.background },
  unauthorized: { flex: 1, backgroundColor: Colors.background, alignItems: "center", justifyContent: "center" },
  unauthorizedText: { color: Colors.danger, fontSize: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingBottom: 12 },
  iconBtn: { padding: 6 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: "#fff" },
  filterRow: { flexDirection: "row", gap: 8, marginHorizontal: 16, marginBottom: 12 },
  filterBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  filterBtnActive: { backgroundColor: Colors.secondary, borderColor: Colors.secondary },
  filterText: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const },
  filterTextActive: { color: "#fff" },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 24, gap: 10 },
  loadingText: { color: Colors.textMuted, fontSize: 13, fontWeight: "600" as const },
  list: { padding: 16, paddingBottom: 24 },
  card: { backgroundColor: Colors.card, borderRadius: 18, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 5 },
  cardRow: { flexDirection: "row", gap: 12 },
  itemImage: { width: 70, height: 70, borderRadius: 12, backgroundColor: Colors.surface },
  itemIcon: { width: 70, height: 70, borderRadius: 12, backgroundColor: Colors.surface, alignItems: "center", justifyContent: "center" },
  itemName: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  itemCode: { fontSize: 12, color: Colors.textMuted },
  assignedRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  assignedText: { fontSize: 12, color: Colors.textMuted },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, marginTop: 4 },
  badgeAssigned: { backgroundColor: "rgba(37,99,235,0.15)" },
  badgeAvailable: { backgroundColor: "rgba(37,99,235,0.15)" },
  badgeDamaged: { backgroundColor: "rgba(230,57,70,0.15)" },
  statusText: { fontSize: 11, fontWeight: "700" as const },
  actions: { flexDirection: "row", gap: 8, marginTop: 10 },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.surface, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: Colors.border },
  actionText: { color: Colors.text, fontSize: 12, fontWeight: "700" as const },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalCard: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "92%" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle: { fontSize: 16, fontWeight: "800" as const, color: Colors.text },
  modalSubTitle: { marginTop: 4, fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const },
  fieldLabel: { fontSize: 12, color: Colors.textMuted, marginTop: 4 },
  input: { backgroundColor: Colors.surface, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: Colors.text, fontSize: 14, borderWidth: 1, borderColor: Colors.border },
  imagePickRow: { flexDirection: "row", gap: 8 },
  pickBtn: { flex: 1, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  pickText: { color: Colors.text, fontSize: 13, fontWeight: "700" as const },
  clearBtn: { backgroundColor: "rgba(230,57,70,0.1)", borderWidth: 1, borderColor: "rgba(230,57,70,0.2)", borderRadius: 10, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  clearText: { color: Colors.danger, fontSize: 13, fontWeight: "700" as const },
  previewImage: { width: "100%", height: 200, borderRadius: 12, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  toggleRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  toggleBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  toggleBtnActive: { borderColor: Colors.secondary, backgroundColor: "rgba(37,99,235,0.1)" },
  toggleText: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  toggleTextActive: { color: Colors.secondary },
  saveBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.secondary, borderRadius: 10, paddingVertical: 14, marginTop: 8 },
  saveText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
  loadingInline: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  empList: { maxHeight: 360 },
  empRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, marginBottom: 8 },
  empRowActive: { backgroundColor: Colors.secondary, borderColor: Colors.secondary },
  empAvatar: { width: 34, height: 34, borderRadius: 12, backgroundColor: "rgba(37,99,235,0.12)", alignItems: "center", justifyContent: "center" },
  empName: { fontSize: 14, fontWeight: "800" as const, color: Colors.text },
  empCode: { marginTop: 2, fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const },
});
