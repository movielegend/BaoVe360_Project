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
  ActivityIndicator,
  Alert,
  RefreshControl,
} from "react-native";
import {
  ChevronLeft,
  Home,
  MonitorSmartphone,
  Smartphone,
  Globe,
  Clock,
  ShieldOff,
  User,
} from "lucide-react-native";
import { API } from "@/constants/api";
import { useNotification } from "@/providers/NotificationProvider";
import { formatVietnamTime } from "@/utils/helpers";

interface SessionRow {
  id: number;
  userId: number;
  device: string | null;
  ip: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  fullName: string | null;
  userCode: string | null;
  role: string | null;
}

// Rút gọn user-agent dài thành nhãn thiết bị dễ đọc.
function deviceLabel(ua: string | null): string {
  if (!ua) return "Thiết bị không xác định";
  if (/okhttp|expo|BaoVe360/i.test(ua)) return "Ứng dụng di động";
  const m = ua.match(/(iPhone|iPad|Android|Windows|Macintosh|Linux)/i);
  return m ? m[1] : ua.slice(0, 40);
}

export default function AdminSessionsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAdmin } = useAuth();
  const { showNotification } = useNotification();

  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [revokingId, setRevokingId] = useState<number | null>(null);

  const fetchSessions = useCallback(async () => {
    if (!user?.token || !isAdmin) return;
    try {
      const res = await fetch(`${API.ADMIN.SESSIONS}?active=1`, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      if (!res.ok) throw new Error("fetch failed");
      const data = await res.json();
      setSessions(Array.isArray(data) ? data : []);
    } catch {
      setSessions([]);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [user?.token, isAdmin]);

  useFocusEffect(
    useCallback(() => {
      setIsLoading(true);
      fetchSessions();
    }, [fetchSessions])
  );

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    fetchSessions();
  }, [fetchSessions]);

  const revoke = (session: SessionRow) => {
    Alert.alert(
      "Thu hồi phiên",
      `Thu hồi phiên đăng nhập của ${session.fullName ?? "nhân viên"} trên "${deviceLabel(session.device)}"? Thiết bị đó sẽ bị đăng xuất ngay.`,
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Thu hồi",
          style: "destructive",
          onPress: async () => {
            if (!user?.token) return;
            setRevokingId(session.id);
            try {
              const res = await fetch(API.ADMIN.SESSION_REVOKE(session.id), {
                method: "POST",
                headers: { Authorization: `Bearer ${user.token}` },
              });
              if (res.ok) {
                showNotification({ title: "Thành công", message: "Đã thu hồi phiên", type: "success" });
                setSessions((prev) => prev.filter((s) => s.id !== session.id));
              } else {
                const d = await res.json().catch(() => ({}));
                Alert.alert("Lỗi", d.error || "Không thể thu hồi phiên");
              }
            } catch {
              Alert.alert("Lỗi", "Không thể kết nối server");
            } finally {
              setRevokingId(null);
            }
          },
        },
      ]
    );
  };

  const grouped = useMemo(() => {
    const g: Record<number, SessionRow[]> = {};
    sessions.forEach((s) => {
      (g[s.userId] ??= []).push(s);
    });
    return g;
  }, [sessions]);

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient
        colors={[Colors.secondary, Colors.secondaryDark]}
        style={[styles.header, { paddingTop: insets.top + 12 }]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft size={24} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <MonitorSmartphone size={20} color="rgba(255,255,255,0.85)" />
          <Text style={styles.headerTitle}>Phiên đăng nhập</Text>
        </View>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}>
          <Home size={24} color="#fff" />
        </TouchableOpacity>
      </LinearGradient>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />
        }
      >
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={Colors.secondary} />
            <Text style={styles.loadingText}>Đang tải phiên đăng nhập...</Text>
          </View>
        ) : sessions.length === 0 ? (
          <View style={styles.emptyState}>
            <MonitorSmartphone size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Không có phiên đang hoạt động</Text>
          </View>
        ) : (
          <>
            <Text style={styles.countLabel}>{sessions.length} phiên đang hoạt động</Text>
            {Object.entries(grouped).map(([uid, rows]) => {
              const head = rows[0];
              return (
                <View key={`u-${uid}`} style={styles.userSection}>
                  <View style={styles.userHeader}>
                    <View style={styles.avatar}>
                      <User size={18} color="#fff" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.userName}>{head.fullName ?? `NV #${uid}`}</Text>
                      <Text style={styles.userMeta}>
                        {head.userCode ?? ""}
                        {head.role ? ` · ${head.role}` : ""} · {rows.length} thiết bị
                      </Text>
                    </View>
                  </View>

                  {rows.map((s) => (
                    <View key={`s-${s.id}`} style={styles.card}>
                      <View style={styles.cardTop}>
                        <View style={styles.deviceRow}>
                          <Smartphone size={15} color={Colors.secondary} />
                          <Text style={styles.deviceText}>{deviceLabel(s.device)}</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.revokeBtn}
                          onPress={() => revoke(s)}
                          disabled={revokingId === s.id}
                        >
                          {revokingId === s.id ? (
                            <ActivityIndicator size="small" color={Colors.danger} />
                          ) : (
                            <>
                              <ShieldOff size={14} color={Colors.danger} />
                              <Text style={styles.revokeText}>Thu hồi</Text>
                            </>
                          )}
                        </TouchableOpacity>
                      </View>
                      <View style={styles.metaRow}>
                        <Globe size={13} color={Colors.textMuted} />
                        <Text style={styles.metaText}>{s.ip ?? "IP không rõ"}</Text>
                      </View>
                      <View style={styles.metaRow}>
                        <Clock size={13} color={Colors.textMuted} />
                        <Text style={styles.metaText}>Đăng nhập: {formatVietnamTime(s.createdAt)}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              );
            })}
          </>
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
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32, paddingTop: 12 },
  loadingContainer: { paddingVertical: 48, alignItems: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12 },
  emptyState: { alignItems: "center", paddingVertical: 48 },
  emptyText: { color: Colors.textMuted, marginTop: 12, fontSize: 15 },
  countLabel: { fontSize: 12, color: Colors.textMuted, fontWeight: "600", marginBottom: 12 },
  userSection: { marginBottom: 20 },
  userHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  userName: { fontSize: 15, fontWeight: "800", color: Colors.text },
  userMeta: { fontSize: 12, color: Colors.textMuted, marginTop: 1 },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  deviceRow: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  deviceText: { fontSize: 14, fontWeight: "700", color: Colors.text, flexShrink: 1 },
  revokeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: `${Colors.danger}15`,
  },
  revokeText: { fontSize: 12, fontWeight: "700", color: Colors.danger },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  metaText: { fontSize: 12, color: Colors.textMuted, flexShrink: 1 },
});
