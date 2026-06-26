import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter } from "expo-router";
import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from "react-native";
import { Phone, Mail, CreditCard, Briefcase, LogOut, ChevronRight, Shield, Lock, Bell, ScanFace } from "lucide-react-native";
import MLWatermark from "@/components/MLWatermark";

export default function ProfileScreen() {
  const { user, logout, isAdmin } = useAuth();
  const router = useRouter();

  const handleLogout = () => {
    Alert.alert("Đăng xuất", "Bạn có chắc muốn đăng xuất?", [
      { text: "Hủy", style: "cancel" },
      {
        text: "Đăng xuất",
        style: "destructive",
        onPress: async () => {
          await logout();
          router.replace("/login");
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <MLWatermark />
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Shield size={40} color={Colors.secondary} />
        </View>
        <Text style={styles.name}>{user?.name}</Text>
        <Text style={styles.role}>{user?.title}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{user?.team}</Text>
        </View>
        {isAdmin && (
          <View style={[styles.badge, { backgroundColor: "rgba(59,130,246,0.15)", marginTop: 6 }]}>
            <Text style={[styles.badgeText, { color: "#3B82F6" }]}>Quản trị viên</Text>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Thông tin cá nhân</Text>
        <View style={styles.infoCard}>
          <InfoRow icon={<Phone size={18} color={Colors.secondary} />} label="Số điện thoại" value={user?.phone ?? "-"} />
          <InfoRow icon={<Mail size={18} color={Colors.secondary} />} label="Email" value={user?.email ?? "—"} />
          <InfoRow icon={<CreditCard size={18} color={Colors.secondary} />} label="CCCD" value={user?.idCard ?? "-"} />
          <InfoRow icon={<Briefcase size={18} color={Colors.secondary} />} label="Chức danh" value={user?.title ?? "-"} />
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Tài khoản</Text>
        <TouchableOpacity style={styles.menuItem} onPress={() => router.push("/register-face")}>
          <ScanFace size={18} color={Colors.secondary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.menuText}>Đăng ký khuôn mặt</Text>
            <Text style={styles.menuSub}>Chụp 3 góc để tăng độ chính xác chấm công</Text>
          </View>
          <ChevronRight size={18} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem} onPress={() => router.push("/change-password")}>
          <Lock size={18} color={Colors.secondary} />
          <Text style={styles.menuText}>Đổi mật khẩu</Text>
          <ChevronRight size={18} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem} onPress={() => router.push("/notifications")}>
          <Bell size={18} color={Colors.secondary} />
          <Text style={styles.menuText}>Thông báo</Text>
          <ChevronRight size={18} color={Colors.textMuted} />
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
        <LogOut size={20} color={Colors.danger} />
        <Text style={styles.logoutText}>Đăng xuất</Text>
      </TouchableOpacity>

      <Text style={styles.version}>Phiên bản 1.0.0</Text>
    </ScrollView>
  );
}

function InfoRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>{icon}</View>
      <View style={styles.infoContent}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scroll: { paddingBottom: 24 },
  header: { alignItems: "center", paddingTop: 24, paddingBottom: 20 },
  avatar: { width: 88, height: 88, borderRadius: 44, backgroundColor: Colors.surfaceLight, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: Colors.secondary, marginBottom: 12 },
  name: { fontSize: 20, fontWeight: "800" as const, color: Colors.text },
  role: { fontSize: 14, color: Colors.textMuted, marginTop: 2 },
  badge: { marginTop: 8, backgroundColor: "rgba(37,99,235,0.15)", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20 },
  badgeText: { fontSize: 12, color: Colors.secondary, fontWeight: "700" as const },
  section: { marginHorizontal: 16, marginBottom: 16 },
  sectionTitle: { fontSize: 15, fontWeight: "700" as const, color: Colors.textMuted, marginBottom: 10, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  infoCard: { backgroundColor: Colors.surface, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 14 },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  infoIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: Colors.surfaceLight, alignItems: "center", justifyContent: "center" },
  infoContent: { flex: 1 },
  infoLabel: { fontSize: 12, color: Colors.textMuted },
  infoValue: { fontSize: 15, fontWeight: "700" as const, color: Colors.text, marginTop: 2 },
  menuItem: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.surface, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 8, borderWidth: 1, borderColor: Colors.border, gap: 12 },
  menuText: { fontSize: 15, color: Colors.text, fontWeight: "600" as const },
  menuSub: { fontSize: 11, color: Colors.textMuted, marginTop: 1 },
  logoutButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginHorizontal: 16, marginTop: 8, paddingVertical: 16, borderRadius: 14, backgroundColor: "rgba(230,57,70,0.1)", borderWidth: 1, borderColor: "rgba(230,57,70,0.2)" },
  logoutText: { color: Colors.danger, fontSize: 16, fontWeight: "700" as const },
  version: { textAlign: "center", color: Colors.textMuted, fontSize: 12, marginTop: 16 },
});
