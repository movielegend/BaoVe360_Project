import Colors from "@/constants/colors";
import { API } from "@/constants/api";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter } from "expo-router";
import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Alert,
  Platform,
  ActivityIndicator,
} from "react-native";
import { ChevronLeft, Home, UserCheck, XCircle, CheckCircle, CreditCard, Clock } from "lucide-react-native";

interface PendingRegistration {
  id: number;
  fullName: string;
  phone: string;
  idCard: string;
  idCardFrontImage?: string;
  idCardBackImage?: string;
  createdAt: string;
}

export default function AdminPendingRegistrationsScreen() {
  const router = useRouter();
  const { user, isAdmin } = useAuth();
  const [pendingRegistrations, setPendingRegistrations] = useState<PendingRegistration[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadPendingRegistrations = useCallback(async () => {
    if (!user?.token) return;
    setIsLoading(true);
    try {
      const response = await fetch(API.ADMIN.PENDING_REGISTRATIONS, {
        headers: {
          "Authorization": `Bearer ${user.token}`,
        },
      });
      if (response.ok) {
        const data = await response.json();
        setPendingRegistrations(data);
      }
    } catch (e) {
      console.error("Lỗi tải danh sách chờ duyệt:", e);
    } finally {
      setIsLoading(false);
    }
  }, [user?.token]);

  useEffect(() => {
    if (isAdmin) {
      loadPendingRegistrations();
    }
  }, [isAdmin, loadPendingRegistrations]);

  const handleApprove = async (id: number, name: string) => {
    Alert.alert("Duyệt tài khoản", `Xác nhận duyệt tài khoản ${name}?`, [
      { text: "Hủy", style: "cancel" },
      {
        text: "Duyệt",
        onPress: async () => {
          if (!user?.token) return;
          try {
            const response = await fetch(API.ADMIN.APPROVE_REGISTRATION(id), {
              method: "POST",
              headers: {
                "Authorization": `Bearer ${user.token}`,
                "Content-Type": "application/json",
              },
            });
            if (response.ok) {
              Alert.alert("Thành công", "Đã duyệt tài khoản!");
              loadPendingRegistrations();
            } else {
              const data = await response.json();
              Alert.alert("Lỗi", data.error || "Không thể duyệt tài khoản");
            }
          } catch (e) {
            Alert.alert("Lỗi", "Không thể kết nối server");
          }
        },
      },
    ]);
  };

  const handleReject = async (id: number, name: string) => {
    Alert.prompt(
      "Từ chối tài khoản",
      `Nhập lý do từ chối tài khoản ${name}:`,
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Từ chối",
          onPress: async (reason?: string) => {
            if (!user?.token) return;
            try {
              const response = await fetch(API.ADMIN.REJECT_REGISTRATION(id), {
                method: "POST",
                headers: {
                  "Authorization": `Bearer ${user.token}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({ reason: reason || "Không cung cấp lý do" }),
              });
              if (response.ok) {
                Alert.alert("Thành công", "Đã từ chối tài khoản!");
                loadPendingRegistrations();
              } else {
                const data = await response.json();
                Alert.alert("Lỗi", data.error || "Không thể từ chối tài khoản");
              }
            } catch (e) {
              Alert.alert("Lỗi", "Không thể kết nối server");
            }
          },
        },
      ],
      "plain-text"
    );
  };

  if (!isAdmin) {
    return (
      <View style={styles.unauthorized}>
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Duyệt yêu cầu</Text>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.backBtn}>
          <Home size={22} color={Colors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={Colors.secondary} size="large" />
            <Text style={styles.loadingText}>Đang tải...</Text>
          </View>
        ) : pendingRegistrations.length === 0 ? (
          <View style={styles.empty}>
            <CheckCircle size={48} color={Colors.success} />
            <Text style={styles.emptyText}>Không có yêu cầu nào đang chờ</Text>
          </View>
        ) : (
          <>
            <Text style={styles.sectionLabel}>Đăng ký mới ({pendingRegistrations.length})</Text>
            {pendingRegistrations.map((reg) => (
              <View key={reg.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.avatar}><UserCheck size={20} color={Colors.secondary} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{reg.fullName}</Text>
                    <Text style={styles.phone}>{reg.phone}</Text>
                  </View>
                  <View style={styles.pendingBadge}><Text style={styles.pendingText}>Chờ duyệt</Text></View>
                </View>

                <View style={styles.infoBox}>
                  <InfoRow icon={<CreditCard size={14} color={Colors.textMuted} />} label="CCCD" value={reg.idCard} />
                  <InfoRow icon={<Clock size={14} color={Colors.textMuted} />} label="Đăng ký lúc" value={new Date(reg.createdAt).toLocaleString("vi-VN")} />
                </View>

                {reg.idCardFrontImage && (
                  <View style={styles.imageRow}>
                    <Image source={{ uri: API.BASE_URL.replace("/api", "") + reg.idCardFrontImage }} style={styles.idImage} />
                    {reg.idCardBackImage && <Image source={{ uri: API.BASE_URL.replace("/api", "") + reg.idCardBackImage }} style={styles.idImage} />}
                  </View>
                )}

                <View style={styles.actions}>
                  <TouchableOpacity style={styles.rejectBtn} onPress={() => handleReject(reg.id, reg.fullName)}>
                    <XCircle size={18} color={Colors.danger} />
                    <Text style={styles.rejectText}>Từ chối</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.approveBtn} onPress={() => handleApprove(reg.id, reg.fullName)}>
                    <CheckCircle size={18} color="#fff" />
                    <Text style={styles.approveText}>Duyệt</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function InfoRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      {icon}
      <Text style={styles.infoLabel}>{label}:</Text>
      <Text style={styles.infoValue}>{value}</Text>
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
  loading: { alignItems: "center", justifyContent: "center", paddingVertical: 60, gap: 12 },
  loadingText: { color: Colors.textMuted, fontSize: 14 },
  sectionLabel: { color: Colors.textMuted, fontSize: 12, fontWeight: "700" as const, marginBottom: 8, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  empty: { alignItems: "center", justifyContent: "center", paddingVertical: 60 },
  emptyText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
  card: { backgroundColor: Colors.surface, borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: Colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  avatar: { width: 44, height: 44, borderRadius: 12, backgroundColor: Colors.surfaceLight, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 16, fontWeight: "700" as const, color: Colors.text },
  phone: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  pendingBadge: { backgroundColor: "rgba(244,162,97,0.15)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  pendingText: { fontSize: 11, fontWeight: "700" as const, color: Colors.warning },
  infoBox: { backgroundColor: Colors.surfaceLight, borderRadius: 12, padding: 12, gap: 8, marginBottom: 12 },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  infoLabel: { fontSize: 13, color: Colors.textMuted },
  infoValue: { fontSize: 13, fontWeight: "700" as const, color: Colors.text, marginLeft: "auto" },
  imageRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  idImage: { flex: 1, height: 100, borderRadius: 10, backgroundColor: Colors.surfaceLight },
  actions: { flexDirection: "row", gap: 10 },
  rejectBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "rgba(230,57,70,0.1)", paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: "rgba(230,57,70,0.2)" },
  rejectText: { color: Colors.danger, fontSize: 14, fontWeight: "700" as const },
  approveBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: Colors.success, paddingVertical: 12, borderRadius: 10 },
  approveText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
});