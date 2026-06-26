import MLWatermark from "@/components/MLWatermark";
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
import {
  ChevronLeft,
  Bell,
  CalendarCheck,
  Wallet,
  Megaphone,
  CheckCircle,
  Trash2,
  Package,
  MapPin,
  KeyRound,
  XCircle,
  Target,
  AlertTriangle,
  UserCheck,
} from "lucide-react-native";

export default function NotificationsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { notifications, markNotificationRead, clearNotifications } = useSharedData();

  const items = notifications.filter((n) => 
    n.toUserId == user?.id || 
    (n.toUserId === "admin" && (user?.role === "admin" || user?.role === "leader")) ||
    n.toUserId === "all"
  );

  const handlePress = (id: string, route?: string) => {
    markNotificationRead(id);
    if (route) router.push(route as never);
  };

  const markAll = () => {
    items.forEach((n) => {
      if (!n.isRead) markNotificationRead(n.id);
    });
  };

  const clearAll = () => {
    if (!user) return;
    Alert.alert("Xóa thông báo", "Xác nhận xóa tất cả thông báo?", [
      { text: "Hủy", style: "cancel" },
      { text: "Xóa", style: "destructive", onPress: () => clearNotifications(user.id) },
    ]);
  };

  const getIcon = (type: string) => {
    switch (type) {
      case "dispatch": return <MapPin size={18} color="#F59E0B" />;
      case "leave_approved": return <CheckCircle size={18} color={Colors.secondary} />;
      case "leave_rejected": return <XCircle size={18} color={Colors.danger} />;
      case "registration_approved": return <CheckCircle size={18} color="#2563EB" />;
      case "password_reset_approved": return <KeyRound size={18} color={Colors.secondary} />;
      case "broadcast": return <Megaphone size={18} color="#F59E0B" />;
      case "equipment": return <Package size={18} color="#EC4899" />;
      case "salary": return <Wallet size={18} color="#2563EB" />;
      case "shift": return <CalendarCheck size={18} color="#3B82F6" />;
      case "target": return <Target size={18} color="#F59E0B" />;
      case "inventory": return <Package size={18} color="#EC4899" />;
      case "equipment_report": return <AlertTriangle size={18} color="#F97316" />;
      case "registration": return <UserCheck size={18} color="#06B6D4" />;
      case "leave_request": return <CalendarCheck size={18} color="#3B82F6" />;
      case "password_reset_request": return <KeyRound size={18} color="#06B6D4" />;
      default: return <Bell size={18} color={Colors.secondary} />;
    }
  };

  const unreadCount = items.filter((n) => !n.isRead).length;

  return (
    <View style={styles.container}>
      <MLWatermark />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft size={24} color={Colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Thông báo</Text>
          {unreadCount > 0 && <Text style={styles.headerSub}>{unreadCount} chưa đọc</Text>}
        </View>
        <TouchableOpacity onPress={clearAll} style={styles.iconBtn}>
          <Trash2 size={20} color={Colors.danger} />
        </TouchableOpacity>
      </View>

      {items.length > 0 && unreadCount > 0 && (
        <TouchableOpacity style={styles.markAllBtn} onPress={markAll}>
          <CheckCircle size={14} color={Colors.secondary} />
          <Text style={styles.markAllText}>Đánh dấu tất cả đã đọc</Text>
        </TouchableOpacity>
      )}

      <ScrollView contentContainerStyle={styles.list}>
        {items.length === 0 ? (
          <View style={styles.empty}>
            <Bell size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Không có thông báo nào</Text>
          </View>
        ) : (
          items.map((n) => (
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
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 12 },
  iconBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  headerSub: { fontSize: 12, color: Colors.secondary, marginTop: 2, fontWeight: "600" as const },
  markAllBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-end", marginRight: 16, marginBottom: 8, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, backgroundColor: "rgba(37,99,235,0.1)" },
  markAllText: { color: Colors.secondary, fontSize: 12, fontWeight: "700" as const },
  list: { padding: 16, paddingBottom: 24 },
  empty: { alignItems: "center", justifyContent: "center", paddingVertical: 60 },
  emptyText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
  card: { flexDirection: "row", gap: 12, backgroundColor: Colors.surface, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border },
  cardUnread: { borderColor: Colors.secondary, backgroundColor: "rgba(37,99,235,0.05)" },
  iconBox: { width: 40, height: 40, borderRadius: 12, backgroundColor: Colors.surfaceLight, alignItems: "center", justifyContent: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 14, fontWeight: "700" as const, color: Colors.text, flexShrink: 1 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.secondary },
  message: { fontSize: 13, color: Colors.textMuted, lineHeight: 18 },
  time: { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
});