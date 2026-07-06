import MLWatermark from "@/components/MLWatermark";
import { Colors } from "@/constants/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { useSharedData } from "@/providers/SharedDataProvider";
import { useRouter, useFocusEffect } from "expo-router";
import React, { useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from "react-native";
import { ChevronLeft, Home, Bell, Package, UserCheck, Clock, CheckCircle, Trash2, KeyRound, X, Send } from "lucide-react-native";
import { API } from "@/constants/api";
import { notify } from "@/utils/notify";
import { formatRequestApplyDate, formatVietnamDateTime } from "@/utils/dateTime";
import { useRealtimeData } from "@/hooks/useRealtimeData";

interface ScheduleRequest {
  id: number;
  requestType: "leave" | "swap" | "ot";
  title: string | null;
  description: string | null;
  requestDate: string | null;
  createdAt?: string | null;
  status: string;
  fullName?: string;
  userCode?: string;
}

export default function AdminNotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAdmin, isLeader } = useAuth();
  const { notifications, markNotificationRead, clearNotifications } = useSharedData();
  const [pendingRequests, setPendingRequests] = useState<ScheduleRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(true);

  useRealtimeData({
    onRequestCreated: (newRequest) => {
      setPendingRequests(prev => {
        const exists = prev.some(r => r.id === newRequest.id);
        if (exists) return prev;
        return [newRequest as ScheduleRequest, ...prev];
      });
    },
    onRequestUpdated: (updatedRequest) => {
      if (updatedRequest.status === 'pending') {
        setPendingRequests(prev => prev.map(r => r.id === updatedRequest.id ? updatedRequest as ScheduleRequest : r));
      } else {
        setPendingRequests(prev => prev.filter(r => r.id !== updatedRequest.id));
      }
    },
  });

  const fetchPendingRequests = useCallback(async () => {
    if (!user?.token) return;
    try {
      const res = await fetch(`${API.SCHEDULE.REQUESTS}?status=pending`, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPendingRequests(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.error("fetchPendingRequests", e);
    } finally {
      setLoadingRequests(false);
    }
  }, [user?.token]);

  useFocusEffect(
    useCallback(() => {
      fetchPendingRequests();
    }, [fetchPendingRequests])
  );

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}>
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  const adminNotes = notifications.filter((n) => n.toUserId === "admin");

  const handlePress = (id: string, route?: string, dbId?: number) => {
    markNotificationRead(id);
    if (dbId && user?.token) {
      fetch(API.NOTIFICATIONS.READ(dbId), {
        method: 'POST',
        headers: { Authorization: `Bearer ${user.token}` },
      }).catch(() => {});
    }
    if (route) router.push(route as never);
  };

  const clearAll = () => {
    Alert.alert("Xóa thông báo", "Xác nhận xóa tất cả thông báo?", [
      { text: "Hủy", style: "cancel" },
      { text: "Xóa", style: "destructive", onPress: () => clearNotifications("admin") },
    ]);
  };

  const decideRequest = async (id: number, status: "approved" | "rejected") => {
    if (!user?.token) return;
    try {
      const res = await fetch(API.SCHEDULE.REQUEST(id), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        await notify({
          title: status === "approved" ? "Đã duyệt yêu cầu" : "Đã từ chối",
          message: "Cập nhật thành công",
        });
        fetchPendingRequests();
      } else {
        const data = await res.json().catch(() => ({}));
        Alert.alert("Lỗi", data?.error || "Không thể cập nhật yêu cầu");
      }
    } catch {
      Alert.alert("Lỗi", "Không thể kết nối server");
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case "registration": return <UserCheck size={18} color="#3B82F6" />;
      case "equipment_report": return <Package size={18} color="#EF4444" />;
      case "leave_request": return <Clock size={18} color="#F59E0B" />;
      case "password_reset_request": return <KeyRound size={18} color="#F59E0B" />;
      default: return <Bell size={18} color={Colors.secondary} />;
    }
  };

  const requestLabel = (t: string) =>
    t === "leave" ? "Xin nghỉ phép" : t === "swap" ? "Đổi ca" : "Đăng ký OT";

  return (
    <View style={styles.container}>
      <MLWatermark />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Thông báo quản trị</Text>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.backBtn}>
            <Home size={20} color={Colors.text} />
          </TouchableOpacity>
          <TouchableOpacity onPress={clearAll} style={styles.backBtn}>
            <Trash2 size={20} color={Colors.danger} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        <Text style={styles.sectionLabel}>
          Yêu cầu chờ duyệt ({loadingRequests ? "..." : pendingRequests.length})
        </Text>
        {loadingRequests ? (
          <ActivityIndicator color={Colors.secondary} style={{ marginVertical: 16 }} />
        ) : pendingRequests.length === 0 ? (
          <Text style={styles.emptyHint}>Không có yêu cầu chờ duyệt</Text>
        ) : (
          pendingRequests.map((r) => (
            <View key={`pending-req-${r.id}`} style={[styles.card, styles.cardUnread]}>
              <View style={styles.iconBox}><Send size={18} color={Colors.warning} /></View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.title}>
                  {requestLabel(r.requestType)} · {r.fullName || r.userCode || "NV"}
                </Text>
                <Text style={styles.message}>
                  Ngày áp dụng: <Text style={styles.bold}>{formatRequestApplyDate(r.requestDate)}</Text>
                </Text>
                
                <Text style={styles.message}>{r.description || r.title}</Text>
                <View style={styles.rowBtns}>
                  <TouchableOpacity style={styles.rejectBtn} onPress={() => decideRequest(r.id, "rejected")}>
                    <X size={14} color={Colors.danger} /><Text style={[styles.btnText, { color: Colors.danger }]}>Từ chối</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.approveBtn} onPress={() => decideRequest(r.id, "approved")}>
                    <CheckCircle size={14} color="#fff" /><Text style={[styles.btnText, { color: "#fff" }]}>Đồng ý</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ))
        )}

        <Text style={[styles.sectionLabel, { marginTop: 16 }]}>Thông báo</Text>
        {adminNotes.length === 0 ? (
          <View style={styles.empty}>
            <CheckCircle size={48} color={Colors.success} />
            <Text style={styles.emptyText}>Không có thông báo nào</Text>
          </View>
        ) : (
          adminNotes.map((n) => (
            <TouchableOpacity key={`note-${n.id}`} style={[styles.card, !n.isRead && styles.cardUnread]} onPress={() => handlePress(n.id, n.route, n.payload?.dbId as number | undefined)}>
              <View style={styles.iconBox}>{getIcon(n.type)}</View>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={styles.titleRow}>
                  <Text style={styles.title}>{n.title}</Text>
                  {!n.isRead && <View style={styles.unreadDot} />}
                </View>
                <Text style={styles.message}>{n.message}</Text>
                <Text style={styles.time}>{formatVietnamDateTime(n.createdAt)}</Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.surface, alignItems: "center", justifyContent: "center" },
  list: { padding: 16, paddingBottom: 32 },
  sectionLabel: { fontSize: 14, fontWeight: "700" as const, color: Colors.textMuted, marginBottom: 8, marginTop: 4 },
  emptyHint: { color: Colors.textMuted, fontSize: 13, marginBottom: 8 },
  card: { flexDirection: "row", gap: 12, backgroundColor: Colors.card, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border },
  cardUnread: { borderColor: Colors.secondary, backgroundColor: Colors.secondaryLight },
  iconBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: Colors.surface, alignItems: "center", justifyContent: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 15, fontWeight: "700" as const, color: Colors.text, flex: 1 },
  message: { fontSize: 13, color: Colors.textMuted },
  bold: { fontWeight: "700" as const, color: Colors.text },
  time: { fontSize: 11, color: Colors.textMuted },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.secondary },
  rowBtns: { flexDirection: "row", gap: 8, marginTop: 8 },
  rejectBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: Colors.danger },
  approveBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 8, borderRadius: 8, backgroundColor: Colors.secondary },
  btnText: { fontSize: 12, fontWeight: "700" as const },
  empty: { alignItems: "center", padding: 32 },
  emptyText: { color: Colors.textMuted, marginTop: 12 },
  unauthorized: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: Colors.background },
  unauthorizedText: { color: Colors.danger, fontSize: 16, fontWeight: "700" as const },
});
