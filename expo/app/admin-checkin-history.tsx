import MLWatermark from "@/components/MLWatermark";
import { Colors } from "@/constants/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
import TapImage from "@/components/TapImage";
import { formatVietnamTime, getCheckinImageUri } from "@/utils/helpers";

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
  originalPhotoUri: string | null;
  displayPhotoUri: string | null;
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
  const insets = useSafeAreaInsets();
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
        const arr = Array.isArray(data) ? data : (data?.records ?? data?.data ?? data?.history ?? []);
        console.log("✅ Check-in history received:", arr.length);
        setHistory(arr);
      }
      
    } catch (e) {
      console.error("❌ Error fetching data:", e);
      Alert.alert("Lỗi", "Không thể tải dữ liệu");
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

  const filteredHistory = useMemo(() => {
    let filtered = Array.isArray(history) ? [...history] : [];
    if (selectedEmployeeId) {
      filtered = filtered.filter(h => h.userId === selectedEmployeeId);
    }
    if (searchText) {
      const search = searchText.toLowerCase();
      filtered = filtered.filter(h => 
        h.fullName?.toLowerCase().includes(search) ||
        h.userCode?.toLowerCase().includes(search) ||
        h.targetName?.toLowerCase().includes(search)
      );
    }
    return filtered;
  }, [history, selectedEmployeeId, searchText]);

  const handleDeleteRecord = async (id: number) => {
    Alert.alert(
      "Xác nhận xóa",
      "Bạn có chắc chắn muốn xóa bản ghi này?",
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Xóa",
          style: "destructive",
          onPress: async () => {
            try {
              const res = await fetch(API.ADMIN.CHECKIN_DELETE(id), {
                method: "DELETE",
                headers: { Authorization: `Bearer ${user?.token}` },
              });
              if (res.ok) {
                showNotification({ title: "Thành công", message: "Xóa bản ghi thành công", type: "success" });
                await fetchAllData();
              }
            } catch {
              Alert.alert("Lỗi", "Không thể xóa bản ghi");
            }
          },
        },
      ]
    );
  };

  const groupedByEmployee = useMemo(() => {
    const groups: Record<number, CheckInRecord[]> = {};
    filteredHistory.forEach(record => {
      if (!groups[record.userId]) groups[record.userId] = [];
      groups[record.userId].push(record);
    });
    return groups;
  }, [filteredHistory]);

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient
        colors={[Colors.secondary, Colors.secondaryDark]}
        style={[styles.header, { paddingTop: insets.top + 12 }]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      >
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft size={24} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Clock size={20} color="rgba(255,255,255,0.85)" />
          <Text style={styles.headerTitle}>Lịch sử chấm công</Text>
        </View>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}>
          <Home size={24} color="#fff" />
        </TouchableOpacity>
      </LinearGradient>

      <View style={styles.searchSection}>
        <View style={styles.searchInputWrapper}>
          <Search size={16} color={Colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Tìm kiếm nhân viên..."
            placeholderTextColor={Colors.textMuted}
            value={searchText}
            onChangeText={setSearchText}
          />
        </View>
      </View>

      {isLoadingEmployees ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.secondary} />
          <Text style={styles.loadingText}>Đang tải danh sách nhân viên...</Text>
        </View>
      ) : (
        <ScrollView horizontal style={styles.employeeSelector} showsHorizontalScrollIndicator={false}>
          <TouchableOpacity
            style={[styles.empChip, !selectedEmployeeId && styles.empChipActive]}
            onPress={() => setSelectedEmployeeId(null)}
          >
            <User size={14} color={!selectedEmployeeId ? "#fff" : Colors.textMuted} />
            <Text style={[styles.empChipText, !selectedEmployeeId && { color: "#fff" }]}>
              Tất cả
            </Text>
          </TouchableOpacity>
          {employees.map((emp) => (
            <TouchableOpacity
              key={`emp-chip-${emp.id}`}
              style={[styles.empChip, selectedEmployeeId === emp.id && styles.empChipActive]}
              onPress={() => setSelectedEmployeeId(selectedEmployeeId === emp.id ? null : emp.id)}
            >
              <User size={14} color={selectedEmployeeId === emp.id ? "#fff" : Colors.textMuted} />
              <Text style={[styles.empChipText, selectedEmployeeId === emp.id && { color: "#fff" }]}>
                {emp.fullName}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={Colors.secondary} />
            <Text style={styles.loadingText}>Đang tải lịch sử...</Text>
          </View>
        ) : filteredHistory.length === 0 ? (
          <View style={styles.emptyState}>
            <Clock size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có bản ghi chấm công</Text>
          </View>
        ) : (
          Object.entries(groupedByEmployee).map(([userIdStr, records]) => {
            const userId = parseInt(userIdStr, 10);
            const emp = employees.find(e => e.id === userId);
            return (
              <View key={`emp-section-${userId}`} style={styles.employeeSection}>
                <View style={styles.employeeHeader}>
                  <View style={styles.empInfo}>
                    <View style={styles.avatar}>
                      <User size={20} color="#fff" />
                    </View>
                    <View>
                      <Text style={styles.empName}>{emp?.fullName}</Text>
                      <Text style={styles.empCode}>{emp?.userCode}</Text>
                    </View>
                  </View>
                </View>
                {records.map((record) => {
                  const CheckIcon = record.checkType === "checkin" ? CheckCircle : XCircle;
                  const checkColor = record.checkType === "checkin" ? Colors.primary : Colors.danger;
                  const preferredPhotoUri = getCheckinImageUri(record, user?.token);
                  const imageUri = preferredPhotoUri;
                  return (
                    <View key={`record-${record.id}-${record.checkTime}`} style={styles.card}>
                      <View style={styles.cardHeader}>
                        <View style={[styles.typeBadge, { backgroundColor: `${checkColor}15` }]}>
                          <CheckIcon size={16} color={checkColor} />
                          <Text style={[styles.typeText, { color: checkColor }]}>
                            {record.checkType === "checkin" ? "Vào ca" : "Ra ca"}
                          </Text>
                        </View>
                        <TouchableOpacity onPress={() => handleDeleteRecord(record.id)}>
                          <Trash2 size={16} color={Colors.danger} />
                        </TouchableOpacity>
                      </View>
                      <Text style={styles.timeText}>{formatVietnamTime(record.checkTime)}</Text>
                      <View style={styles.row}>
                        <MapPin size={14} color={Colors.textMuted} />
                        <Text style={styles.rowText}>{record.targetName}</Text>
                      </View>
                      <View style={styles.row}>
                        <MapPin size={14} color={Colors.textMuted} />
                        <Text style={styles.rowText}>
                          {record.latitude.toFixed(6)}, {record.longitude.toFixed(6)} · {Math.round(record.distanceMeters)}m
                        </Text>
                      </View>
                      <View style={styles.statusRow}>
                        {record.isInsideGeofence && (
                          <View style={styles.statusBadge}>
                            <CheckCircle size={12} color={Colors.primary} />
                            <Text style={[styles.statusText, { color: Colors.primary }]}>Trong vùng</Text>
                          </View>
                        )}
                        {record.faceVerified && (
                          <View style={styles.statusBadge}>
                            <CheckCircle size={12} color={Colors.primary} />
                            <Text style={[styles.statusText, { color: Colors.primary }]}>Xác thực khuôn mặt ✓</Text>
                          </View>
                        )}
                      </View>
                      {imageUri ? (
                        <View style={styles.photoSection}>
                          <View style={styles.photoHeader}>
                            <Camera size={16} color={Colors.textMuted} />
                            <Text style={styles.photoLabel}>Ảnh chụp lúc chấm công</Text>
                          </View>
                          <TapImage
                            uri={preferredPhotoUri}
                            style={styles.photo}
                            showZoomHint
                            label="Ảnh chấm công"
                          />
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  headerCenter: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1, justifyContent: "center" },
  headerTitle: { fontSize: 18, fontWeight: "800", color: "#fff" },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  searchSection: { paddingHorizontal: 16, paddingTop: 12, marginBottom: 8 },
  searchInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: Colors.card,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  searchInput: { flex: 1, color: Colors.text, fontSize: 14 },
  employeeSelector: { paddingHorizontal: 16, marginBottom: 10, maxHeight: 48 },
  empChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: Colors.card,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  empChipActive: {
    backgroundColor: Colors.secondary,
    borderColor: Colors.secondary,
  },
  empChipText: { fontSize: 13, fontWeight: "700", color: Colors.text },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },
  loadingContainer: { paddingVertical: 48, alignItems: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12 },
  emptyState: { alignItems: "center", paddingVertical: 48 },
  emptyText: { color: Colors.textMuted, marginTop: 12, fontSize: 15 },
  employeeSection: { marginBottom: 20 },
  employeeHeader: { marginBottom: 8 },
  empInfo: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  empName: { fontSize: 16, fontWeight: "800", color: Colors.text },
  empCode: { fontSize: 13, color: Colors.textMuted },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  typeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  typeText: { fontSize: 13, fontWeight: "800" },
  timeText: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.text,
    marginBottom: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  rowText: { fontSize: 13, color: Colors.textMuted, flexShrink: 1 },
  statusRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 6,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statusText: { fontSize: 12, fontWeight: "700" },
  photoSection: { marginTop: 12 },
  photoHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  photoLabel: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" },
  photo: {
    width: "100%",
    height: 240,
    borderRadius: 12,
  },
});
