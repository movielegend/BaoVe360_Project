import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useSharedData } from "@/providers/SharedDataProvider";
import { useRouter } from "expo-router";
import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
} from "react-native";
import { ChevronLeft, Home, Bell, Package, UserCheck, Clock, CheckCircle, Trash2, KeyRound, X, Send } from "lucide-react-native";

export default function AdminNotificationsScreen() {
  const router = useRouter();
  const { isAdmin, isLeader } = useAuth();
  const { notifications, markNotificationRead, clearNotifications, leaveRequests, decideLeaveRequest } = useSharedData();

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}>
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  const adminNotes = notifications.filter((n) => n.toUserId === "admin");

  const handlePress = (id: string, route?: string) => {
    markNotificationRead(id);
    if (route) router.push(route as never);
  };

  const clearAll = () => {
    Alert.alert("Xóa thông báo", "Xác nhận xóa tất cả thông báo?", [
      { text: "Hủy", style: "cancel" },
      { text: "Xóa", style: "destructive", onPress: () => clearNotifications("admin") },
    ]);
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

  const pendingLeaves = leaveRequests.filter((r) => r.status === "pending");

  return (
    <View style={styles.container}>
      <View style={styles.header}>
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
        {pendingLeaves.length > 0 && (
          <>
            <Text style={styles.sectionLabel}>Yêu cầu chờ duyệt ({pendingLeaves.length})</Text>
            {pendingLeaves.map((r) => (
              <View key={r.id} style={[styles.card, styles.cardUnread]}>
                <View style={styles.iconBox}><Send size={18} color={Colors.warning} /></View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.title}>{r.type === "leave" ? "Xin nghỉ phép" : r.type === "swap" ? "Đổi ca" : "Đăng ký OT"} · {r.userName}</Text>
                  <Text style={styles.message}>Ngày: {r.date}</Text>
                  <Text style={styles.message}>Lý do: {r.reason}</Text>
                  <View style={styles.rowBtns}>
                    <TouchableOpacity style={styles.rejectBtn} onPress={() => decideLeaveRequest(r.id, "rejected")}>
                      <X size={14} color={Colors.danger} /><Text style={[styles.btnText, { color: Colors.danger }]}>Từ chối</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.approveBtn} onPress={() => decideLeaveRequest(r.id, "approved")}>
                      <CheckCircle size={14} color="#fff" /><Text style={[styles.btnText, { color: "#fff" }]}>Đồng ý</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ))}
          </>
        )}

        <Text style={[styles.sectionLabel, { marginTop: pendingLeaves.length > 0 ? 16 : 0 }]}>Thông báo</Text>
        {adminNotes.length === 0 ? (
          <View style={styles.empty}>
            <CheckCircle size={48} color={Colors.success} />
            <Text style={styles.emptyText}>Không có thông báo nào</Text>
          </View>
        ) : (
          adminNotes.map((n) => (
            <TouchableOpacity key={n.id} style={[styles.card, !n.isRead && styles.cardUnread]} onPress={() => handlePress(n.id, n.route)}>
              <View style={styles.iconBox}>{getIcon(n.type)}</View>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={styles.titleRow}>
                  <Text style={styles.title}>{n.title}</Text>
                  {!n.isRead && <View style={styles.unreadDot} />}
                </View>
                <Text style={styles.message}>{n.message}</Text>
                <Text style={styles.time}>{n.createdAt}</Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  unauthorized: { flex: 1, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  unauthorizedText: { color: Colors.danger, fontSize: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 12 },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  list: { padding: 16, paddingBottom: 24 },
  sectionLabel: { color: Colors.textMuted, fontSize: 12, fontWeight: "700" as const, marginBottom: 8, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  empty: { alignItems: "center", justifyContent: "center", paddingVertical: 60 },
  emptyText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
  card: { flexDirection: "row", gap: 12, backgroundColor: Colors.surface, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border },
  cardUnread: { borderColor: Colors.secondary, backgroundColor: "rgba(0,200,151,0.05)" },
  iconBox: { width: 40, height: 40, borderRadius: 12, backgroundColor: Colors.surfaceLight, alignItems: "center", justifyContent: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 14, fontWeight: "700" as const, color: Colors.text, flexShrink: 1 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.secondary },
  message: { fontSize: 13, color: Colors.textMuted, lineHeight: 18 },
  time: { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  rowBtns: { flexDirection: "row", gap: 8, marginTop: 6 },
  rejectBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 8, borderRadius: 8, backgroundColor: "rgba(230,57,70,0.1)", borderWidth: 1, borderColor: "rgba(230,57,70,0.3)" },
  approveBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 8, borderRadius: 8, backgroundColor: Colors.success },
  btnText: { fontSize: 12, fontWeight: "700" as const },
});