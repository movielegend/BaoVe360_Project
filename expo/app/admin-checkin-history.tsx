import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter, useFocusEffect } from "expo-router";
import React, { useState, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Image,
  ActivityIndicator,
  TextInput,
} from "react-native";
import {
  MapPin,
  Clock,
  CheckCircle,
  XCircle,
  Camera,
  User,
  ChevronLeft,
  Home,
  Trash2,
  Search,
  Filter,
} from "lucide-react-native";
import { API } from "@/constants/api";
import { useNotification } from "@/providers/NotificationProvider";

interface CheckInRecord {
  id: number;
  userId: number;
  checkType: string;
  checkTime: string;
  targetName: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  photoUri: string | null;
  faceVerified: boolean;
  isInsideGeofence: boolean;
  fullName: string;
  userCode: string;
}

interface EmployeeFromAPI {
  id: number;
  userCode: string;
  fullName: string;
  role: string;
}

export default function AdminCheckinHistoryScreen() {
  const router = useRouter();
  const { user, isAdmin } = useAuth();
  const { showNotification } = useNotification();
  
  const [history, setHistory] = useState<CheckInRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeFromAPI[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingEmployees, setIsLoadingEmployees] = useState(true);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);
  const [searchText, setSearchText] = useState("");

  const fetchAllData = useCallback(async () => {
    if (!user?.token || !isAdmin) return;
    try {
      console.log("📱 Starting to fetch admin check-in history data...");
      setIsLoading(true);
      setIsLoadingEmployees(true);
      
      // Fetch employees
      console.log("📥 Fetching employees from:", API.ADMIN.USERS);
      const usersRes = await fetch(API.ADMIN.USERS, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      console.log("📥 Employees response ok:", usersRes.ok, "status:", usersRes.status);
      if (usersRes.ok) {
        const users = await usersRes.json();
        console.log("✅ Employees received:", users.length);
        setEmployees(users.filter((u: EmployeeFromAPI) => u.role !== "admin"));
      }
      
      // Fetch check-in history
      console.log("📥 Fetching check-in history from:", API.ADMIN.CHECKIN_HISTORY);
      const historyRes = await fetch(API.ADMIN.CHECKIN_HISTORY, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      console.log("📥 Check-in history response ok:", historyRes.ok, "status:", historyRes.status);
      if (historyRes.ok) {
        const data = await historyRes.json();
        console.log("✅ Check-in history received:", data.length);
        setHistory(data);
      } else {
        const errorText = await historyRes.text();
        console.error("❌ Check-in history error:", historyRes.status, errorText);
      }
    } catch (e) {
      console.error("❌ Lỗi lấy dữ liệu:", e);
    } finally {
      setIsLoading(false);
      setIsLoadingEmployees(false);
    }
  }, [user?.token, isAdmin]);

  useFocusEffect(
    useCallback(() => {
      fetchAllData();
    }, [fetchAllData])
  );

  // Filter employees by search text
  const filteredEmployees = useMemo(() => {
    if (!searchText) return employees;
    const searchLower = searchText.toLowerCase();
    return employees.filter((e) => 
      e.fullName.toLowerCase().includes(searchLower) || 
      e.userCode.toLowerCase().includes(searchLower)
    );
  }, [employees, searchText]);

  // Filter check-ins by selected employee
  const filteredHistory = useMemo(() => {
    if (!selectedEmployeeId) return history;
    return history.filter((h) => h.userId === selectedEmployeeId);
  }, [history, selectedEmployeeId]);

  const handleDelete = async (id: number) => {
    Alert.alert("Xóa bản ghi chấm công", "Bạn có chắc chắn muốn xóa bản ghi này?", [
      { text: "Hủy", style: "cancel" },
      {
        text: "Xóa",
        style: "destructive",
        onPress: async () => {
          try {
            const response = await fetch(API.ADMIN.CHECKIN_DELETE(id), {
              method: "DELETE",
              headers: { Authorization: `Bearer ${user?.token}` },
            });
            if (response.ok) {
              showNotification({
                title: "Xóa thành công",
                message: "Đã xóa bản ghi chấm công",
                type: "success",
              });
              await fetchAllData();
            }
          } catch (e) {
            Alert.alert("Lỗi", "Xóa thất bại");
          }
        },
      },
    ]);
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleString("vi-VN");
  };

  if (!isAdmin) {
    return (
      <View style={styles.container}>
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  const selectedEmployee = selectedEmployeeId 
    ? employees.find((e) => e.id === selectedEmployeeId) 
    : null;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Lịch sử chấm công</Text>
        <View style={{ width: 48 }} />
      </View>

      {/* Search bar */}
      <View style={styles.searchContainer}>
        <Search size={20} color={Colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Tìm kiếm nhân viên..."
          placeholderTextColor={Colors.textMuted}
          value={searchText}
          onChangeText={setSearchText}
        />
      </View>

      {/* Employee list */}
      <View style={styles.sectionContainer}>
        <View style={styles.sectionHeader}>
          <User size={18} color={Colors.secondary} />
          <Text style={styles.sectionTitle}>
            {selectedEmployee ? `Đang xem: ${selectedEmployee.fullName}` : "Chọn nhân viên để xem lịch sử"}
          </Text>
        </View>
        
        {isLoadingEmployees ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color={Colors.secondary} />
            <Text style={styles.loadingText}>Đang tải danh sách nhân viên...</Text>
          </View>
        ) : filteredEmployees.length === 0 ? (
          <View style={styles.emptyContainer}>
            <User size={36} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>Không tìm thấy</Text>
            <Text style={styles.emptyText}>Không có nhân viên nào khớp với tìm kiếm</Text>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.employeeScroll}>
            {/* "All" option */}
            <TouchableOpacity
              style={[styles.employeeChip, !selectedEmployeeId && styles.employeeChipActive]}
              onPress={() => setSelectedEmployeeId(null)}
            >
              <Filter size={16} color={!selectedEmployeeId ? "#fff" : Colors.secondary} />
              <Text style={[styles.employeeChipText, !selectedEmployeeId && styles.employeeChipTextActive]}>
                Tất cả
              </Text>
            </TouchableOpacity>
            
            {filteredEmployees.map((emp) => (
              <TouchableOpacity
                key={emp.id}
                style={[
                  styles.employeeChip,
                  selectedEmployeeId === emp.id && styles.employeeChipActive
                ]}
                onPress={() => setSelectedEmployeeId(emp.id)}
              >
                <View style={[
                  styles.employeeAvatar,
                  selectedEmployeeId === emp.id && styles.employeeAvatarActive
                ]}>
                  <User size={14} color={selectedEmployeeId === emp.id ? Colors.secondary : Colors.text} />
                </View>
                <Text style={[
                  styles.employeeChipText,
                  selectedEmployeeId === emp.id && styles.employeeChipTextActive
                ]}>
                  {emp.fullName}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </View>

      {/* Check-in history */}
      <View style={styles.historySection}>
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={Colors.secondary} />
            <Text style={styles.loadingText}>Đang tải lịch sử...</Text>
          </View>
        ) : filteredHistory.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Clock size={48} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>Chưa có dữ liệu</Text>
            <Text style={styles.emptyText}>
              {selectedEmployee 
                ? `${selectedEmployee.fullName} chưa chấm công lần nào` 
                : "Chưa có bản ghi chấm công nào"}
            </Text>
          </View>
        ) : (
          filteredHistory.map((record) => (
            <View key={record.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.userInfo}>
                  <View style={styles.userAvatar}>
                    <User size={20} color="#fff" />
                  </View>
                  <View>
                    <Text style={styles.userName}>{record.fullName}</Text>
                    <Text style={styles.userCode}>{record.userCode}</Text>
                  </View>
                </View>
                <TouchableOpacity onPress={() => handleDelete(record.id)} style={styles.deleteBtn}>
                  <Trash2 size={18} color={Colors.danger} />
                </TouchableOpacity>
              </View>

              <View style={styles.cardMeta}>
                <View style={[
                  styles.typeIcon,
                  record.checkType === "checkin" ? styles.checkInIcon : styles.checkOutIcon
                ]}>
                  {record.checkType === "checkin" ? (
                    <CheckCircle size={18} color="#fff" />
                  ) : (
                    <XCircle size={18} color="#fff" />
                  )}
                </View>
                <View style={styles.metaInfo}>
                  <Text style={styles.typeText}>
                    {record.checkType === "checkin" ? "Vào ca" : "Ra ca"}
                  </Text>
                  <Text style={styles.timeText}>{formatDate(record.checkTime)}</Text>
                </View>
              </View>

              <View style={styles.detailRow}>
                <MapPin size={16} color={Colors.textMuted} />
                <Text style={styles.detailText}>{record.targetName}</Text>
              </View>

              <View style={styles.detailRow}>
                <MapPin size={16} color={Colors.textMuted} />
                <Text style={styles.detailText}>
                  {record.latitude.toFixed(6)}, {record.longitude.toFixed(6)} · {record.distanceMeters}m
                </Text>
              </View>

              <View style={styles.statusRow}>
                <Text style={[
                  styles.statusText,
                  record.isInsideGeofence ? styles.successStatus : styles.dangerStatus
                ]}>
                  {record.isInsideGeofence ? "Trong vùng" : "Ngoài vùng"}
                </Text>
                <Text style={[
                  styles.statusText,
                  record.faceVerified ? styles.successStatus : styles.dangerStatus
                ]}>
                  {record.faceVerified ? "Xác thực khuôn mặt ✓" : "Xác thực khuôn mặt ✗"}
                </Text>
              </View>

              {record.photoUri && (
                <View style={styles.photoSection}>
                  <View style={styles.photoHeader}>
                    <Camera size={16} color={Colors.textMuted} />
                    <Text style={styles.photoLabel}>Ảnh chụp lúc chấm công</Text>
                  </View>
                  <Image source={{ uri: record.photoUri }} style={styles.photo} resizeMode="cover" />
                </View>
              )}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scroll: { paddingBottom: 24 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingTop: 40, paddingBottom: 12 },
  iconBtn: { padding: 6 },
  headerTitle: { fontSize: 18, fontWeight: "800", color: Colors.text },
  unauthorizedText: { color: Colors.danger, fontSize: 16 },
  
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    marginHorizontal: 16,
    marginBottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.text,
  },
  
  sectionContainer: {
    marginHorizontal: 16,
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: Colors.text,
  },
  
  employeeScroll: {
    paddingRight: 16,
  },
  employeeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: 8,
  },
  employeeChipActive: {
    backgroundColor: Colors.secondary,
    borderColor: Colors.secondary,
  },
  employeeAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.surfaceLight,
    alignItems: "center",
    justifyContent: "center",
  },
  employeeAvatarActive: {
    backgroundColor: "#fff",
  },
  employeeChipText: {
    fontSize: 13,
    fontWeight: "600",
    color: Colors.text,
  },
  employeeChipTextActive: {
    color: "#fff",
  },
  
  historySection: {
    paddingHorizontal: 16,
  },
  
  loadingContainer: { padding: 48, alignItems: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12 },
  emptyContainer: { padding: 48, alignItems: "center" },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: Colors.text, marginTop: 12 },
  emptyText: { fontSize: 14, color: Colors.textMuted, textAlign: "center", marginTop: 8, lineHeight: 20 },
  
  card: { backgroundColor: Colors.surface, borderRadius: 16, marginTop: 12, padding: 16, borderWidth: 1, borderColor: Colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  userInfo: { flexDirection: "row", alignItems: "center", gap: 12 },
  userAvatar: { width: 40, height: 40, borderRadius: 10, backgroundColor: Colors.secondary, alignItems: "center", justifyContent: "center" },
  userName: { fontSize: 15, fontWeight: "700", color: Colors.text },
  userCode: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  deleteBtn: { padding: 8 },
  cardMeta: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: Colors.border },
  typeIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  checkInIcon: { backgroundColor: Colors.success },
  checkOutIcon: { backgroundColor: Colors.accent },
  metaInfo: { flex: 1 },
  typeText: { fontSize: 15, fontWeight: "700", color: Colors.text },
  timeText: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  detailText: { fontSize: 13, color: Colors.textMuted, flex: 1 },
  statusRow: { flexDirection: "row", gap: 12, marginTop: 12 },
  statusText: { fontSize: 12, fontWeight: "600" },
  successStatus: { color: Colors.success },
  dangerStatus: { color: Colors.danger },
  photoSection: { marginTop: 12, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 12 },
  photoHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  photoLabel: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" },
  photo: { width: "100%", height: 200, borderRadius: 12 },
});
