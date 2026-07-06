import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter } from "expo-router";
import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import {
  MapPin,
  Users,
  Target,
  Wallet,
  Package,
  Bell,
  UserCheck,
  Shield,
  ChevronRight,
  TrendingUp,
  Building2,
  ClipboardList,
  AlertTriangle,
  Calendar,
  Lock,
} from "lucide-react-native";

const ADMIN_MENU = [
  { id: "map", title: "Bản đồ giám sát", subtitle: "Theo dõi vị trí nhân viên real-time", icon: MapPin, color: "#3B82F6", route: "/admin-map" },
  { id: "users", title: "Quản lý nhân sự", subtitle: "Hồ sơ, phân quyền, chức danh", icon: Users, color: "#8B5CF6", route: "/admin-users" },
  { id: "shifts", title: "Quản lý lịch làm", subtitle: "Điều động, phân ca làm việc", icon: Calendar, color: "#6366F1", route: "/admin-shifts" },
  { id: "targets", title: "Quản lý mục tiêu", subtitle: "Ghim tọa độ GPS, đơn giá/giờ", icon: Target, color: "#F59E0B", route: "/admin-targets" },
  { id: "timesheet_review", title: "Duyệt chấm công", subtitle: "Xem, điều chỉnh, khóa công trước khi tính lương", icon: Lock, color: "#0BB783", route: "/admin-timesheet-review" },
  { id: "payroll", title: "Tính lương tự động", subtitle: "Chốt công, xuất Excel", icon: Wallet, color: "#2563EB", route: "/admin-payroll" },
  { id: "inventory", title: "Quản lý kho", subtitle: "Thiết bị, nhập-xuất-tồn", icon: Package, color: "#EC4899", route: "/admin-inventory" },
  { id: "equipment-reports", title: "Báo cáo tài sản", subtitle: "Báo hư hỏng/mất mát từ nhân viên", icon: AlertTriangle, color: "#F97316", route: "/admin-equipment-reports" },
  { id: "pending", title: "Duyệt đăng ký", subtitle: "Tài khoản chờ xác nhận", icon: UserCheck, color: "#06B6D4", route: "/admin-pending-registrations" },
  { id: "notifications", title: "Hộp thư thông báo", subtitle: "Yêu cầu & báo cáo từ nhân viên", icon: Bell, color: "#EF4444", route: "/admin-notifications" },
];

const LEADER_MENU = [
  { id: "map", title: "Giám sát đội", subtitle: "Vị trí nhân viên trong đội", icon: MapPin, color: "#3B82F6", route: "/admin-map" },
  { id: "targets", title: "Điều động vị trí", subtitle: "Điều động nhân viên đến mục tiêu", icon: Target, color: "#F59E0B", route: "/admin-targets" },
  { id: "users", title: "Nhân viên trong đội", subtitle: "Xem & phân ca trực", icon: Users, color: "#8B5CF6", route: "/admin-users" },
  { id: "shifts", title: "Điều động ca làm", subtitle: "Phân ca cho nhân viên", icon: Calendar, color: "#6366F1", route: "/admin-shifts" },
  { id: "inventory", title: "Kho công cụ đội", subtitle: "Mượn/trả, báo hỏng/mất", icon: Package, color: "#EC4899", route: "/admin-inventory" },
  { id: "equipment-reports", title: "Báo cáo tài sản", subtitle: "Báo hư hỏng/mất mát từ nhân viên", icon: AlertTriangle, color: "#F97316", route: "/admin-equipment-reports" },
  { id: "timesheet_review", title: "Duyệt chấm công", subtitle: "Xem, điều chỉnh, duyệt công đội mình", icon: Lock, color: "#0BB783", route: "/admin-timesheet-review" },
  { id: "payroll", title: "Lương tạm tính", subtitle: "Chỉ xem, không xuất Excel", icon: Wallet, color: "#2563EB", route: "/admin-payroll" },
  { id: "notifications", title: "Thông báo từ đội", subtitle: "Báo cáo & yêu cầu", icon: Bell, color: "#EF4444", route: "/admin-notifications" },
];

export default function AdminDashboardScreen() {
  const { user, isAdmin, isLeader } = useAuth();
  const router = useRouter();

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}>
        <Shield size={64} color={Colors.textMuted} />
        <Text style={styles.unauthorizedTitle}>Không có quyền truy cập</Text>
        <Text style={styles.unauthorizedText}>Chỉ tài khoản Admin hoặc Đội trưởng mới có thể sử dụng.</Text>
      </View>
    );
  }

  const menu = isAdmin ? ADMIN_MENU : LEADER_MENU;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <LinearGradient colors={Colors.gradientSecondary} style={styles.header}>
        <View style={styles.avatar}>
          <Shield size={32} color="#fff" />
        </View>
        <Text style={styles.name}>{user?.name}</Text>
        <Text style={styles.role}>{user?.title}</Text>
      </LinearGradient>

      <View style={styles.statsRow}>
        <StatBox icon={Users} label={isLeader ? "Nhân viên đội" : "Nhân viên"} value={isLeader ? "2" : "3"} color="#3B82F6" />
        <StatBox icon={Building2} label="Mục tiêu" value="2" color="#F59E0B" />
        <StatBox icon={ClipboardList} label="Chấm công hôm nay" value="5" color="#2563EB" />
        <StatBox icon={UserCheck} label={isLeader ? "Yêu cầu" : "Chờ duyệt"} value="1" color="#EF4444" />
      </View>

      <Text style={styles.sectionTitle}>{isAdmin ? "Quản trị hệ thống" : "Quản lý đội"}</Text>
      <View style={styles.menu}>
        {menu.map((item) => (
          <TouchableOpacity key={item.id} style={styles.menuItem} onPress={() => router.push(item.route as any)}>
            <View style={[styles.menuIcon, { backgroundColor: `${item.color}20` }]}>
              <item.icon size={22} color={item.color} />
            </View>
            <View style={styles.menuContent}>
              <Text style={styles.menuTitle}>{item.title}</Text>
              <Text style={styles.menuSubtitle}>{item.subtitle}</Text>
            </View>
            <ChevronRight size={20} color={Colors.textMuted} />
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}

function StatBox({ icon: Icon, label, value, color }: { icon: any; label: string; value: string; color: string }) {
  return (
    <View style={[styles.statBox, { borderColor: `${color}30` }]}>
      <Icon size={18} color={color} />
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: { paddingBottom: 24 },
  unauthorized: { flex: 1, backgroundColor: Colors.background, alignItems: "center", justifyContent: "center", padding: 24 },
  unauthorizedTitle: { fontSize: 18, fontWeight: "700" as const, color: Colors.text, marginTop: 16, marginBottom: 8 },
  unauthorizedText: { fontSize: 14, color: Colors.textMuted, textAlign: "center" },
  header: { alignItems: "center", paddingTop: 24, paddingBottom: 20 },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "rgba(255,255,255,0.5)", marginBottom: 12 },
  name: { fontSize: 20, fontWeight: "800" as const, color: Colors.textInvert },
  role: { fontSize: 14, color: "rgba(255,255,255,0.75)", marginTop: 4 },
  statsRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginHorizontal: 16, marginTop: 20, marginBottom: 20 },
  statBox: { width: "47%", backgroundColor: Colors.card, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 12, borderWidth: 1, alignItems: "center", ...Shadow.sm },
  statValue: { fontSize: 20, fontWeight: "800" as const, marginTop: 6 },
  statLabel: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  sectionTitle: { fontSize: 15, fontWeight: "700" as const, color: Colors.textMuted, marginHorizontal: 16, marginBottom: 12, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  menu: { marginHorizontal: 16, gap: 10 },
  menuItem: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, ...Shadow.sm },
  menuIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  menuContent: { flex: 1, gap: 2 },
  menuTitle: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  menuSubtitle: { fontSize: 12, color: Colors.textMuted },
});
