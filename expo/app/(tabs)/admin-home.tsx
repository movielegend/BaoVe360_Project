import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter } from "expo-router";
import { Calendar } from "lucide-react-native";
import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  ActivityIndicator,
} from "react-native";
import {
  MapPin,
  Users,
  Target,
  Bell,
  UserCheck,
  Wallet,
  Package,
  ClipboardList,
  Clock,
} from "lucide-react-native";
import GoogleMapView, { type MapMarker } from "@/components/GoogleMapView";
import { API, TARGETS } from "@/constants/api";

interface EmployeeFromAPI {
  id: number;
  userCode: string;
  fullName: string;
  phone: string;
  idCard: string;
  role: string;
  title: string;
  team: string;
  joinDate: string;
  avatar: string | null;
  status: string;
}

interface EmployeeLocation {
  id: string;
  name: string;
  title: string;
  lat: number;
  lng: number;
  isOnline: boolean;
  targetName?: string;
}

export default function AdminHomeScreen() {
  const { user, isAdmin, isLeader } = useAuth();
  const router = useRouter();
  const [users, setUsers] = useState<EmployeeFromAPI[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const fetchUsers = async () => {
    try {
      const response = await fetch(API.ADMIN.USERS, {
        headers: { "Authorization": `Bearer ${user?.token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setUsers(data.filter((u: EmployeeFromAPI) => u.role !== "admin"));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const employees: EmployeeLocation[] = users.map((u) => {
    const t = TARGETS[0];
    return {
      id: String(u.id),
      name: u.fullName,
      title: u.title,
      lat: t?.lat ?? 21.37,
      lng: t?.lng ?? 105.59,
      isOnline: true,
      targetName: t?.name ?? "Chưa điều động",
    };
  });

  const targetMarkers: MapMarker[] = TARGETS.map((t) => ({
    id: `t-${t.id}`,
    lat: t.lat,
    lng: t.lng,
    title: t.name,
    subtitle: `Bán kính ${t.radius}m`,
    color: "#F59E0B",
    radius: t.radius,
  }));

  const empMarkers: MapMarker[] = employees.map((e) => ({
    id: `e-${e.id}`,
    lat: e.lat,
    lng: e.lng,
    title: e.name,
    subtitle: e.title,
    color: e.isOnline ? "#10B981" : "#6B7280",
  }));

  const allMarkers = [...targetMarkers, ...empMarkers];

  const handleMarker = (id: string) => {
    if (id.startsWith("e-")) {
      setSelectedId(id.replace("e-", ""));
    }
  };

  if (!isAdmin && !isLeader) return null;

  const QUICK = isAdmin
    ? [
        { id: "targets", label: "Mục tiêu", icon: Target, color: "#F59E0B", route: "/admin-targets" },
        { id: "users", label: "Nhân sự", icon: Users, color: "#8B5CF6", route: "/admin-users" },
        { id: "history", label: "Lịch sử CC", icon: ClipboardList, color: "#3B82F6", route: "/admin-checkin-history" },
        { id: "payroll", label: "Lương", icon: Wallet, color: "#10B981", route: "/admin-payroll" },
        { id: "pending", label: "Duyệt ĐK", icon: UserCheck, color: "#06B6D4", route: "/admin-pending-registrations" },
        { id: "inventory", label: "Kho CCHT", icon: Package, color: "#EC4899", route: "/admin-inventory" },
        { id: "notif", label: "Thông báo", icon: Bell, color: "#EF4444", route: "/admin-notifications" },
        { id: "shifts", label: "Lịch làm", icon: Calendar, color: "#06B6D4", route: "/admin-shifts" },
      ]
    : [
        { id: "targets", label: "Mục tiêu", icon: Target, color: "#F59E0B", route: "/admin-targets" },
        { id: "users", label: "Nhân viên đội", icon: Users, color: "#8B5CF6", route: "/admin-users" },
        { id: "inventory", label: "Kho đội", icon: Package, color: "#EC4899", route: "/admin-inventory" },
        { id: "notif", label: "Thông báo", icon: Bell, color: "#EF4444", route: "/admin-notifications" },
      ];

  const selectedEmp = employees.find((e) => e.id === selectedId);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Bản đồ giám sát</Text>
          <Text style={styles.subtitle}>{user?.name} · {user?.title}</Text>
        </View>
        <TouchableOpacity style={styles.bellBtn} onPress={() => router.push("/admin-notifications")}>
          <Bell size={20} color={Colors.text} />
        </TouchableOpacity>
      </View>

      <View style={styles.mapWrap}>
        <GoogleMapView
          markers={allMarkers}
          height={380}
          onMarkerPress={handleMarker}
        />
      </View>

      <View style={styles.legendRow}>
        <Legend color="#F59E0B" label="Mục tiêu" />
        <Legend color="#10B981" label="Nhân viên online" />
        <Legend color="#6B7280" label="Offline" />
      </View>

      {selectedEmp && (
        <View style={styles.empCard}>
          <View style={[styles.statusDot, { backgroundColor: selectedEmp.isOnline ? "#10B981" : "#6B7280" }]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.empName}>{selectedEmp.name}</Text>
            <Text style={styles.empMeta}>{selectedEmp.title} · {selectedEmp.targetName}</Text>
            <Text style={styles.empCoords}>{selectedEmp.lat.toFixed(6)}, {selectedEmp.lng.toFixed(6)}</Text>
          </View>
          <TouchableOpacity onPress={() => setSelectedId(null)}>
            <Text style={styles.closeText}>Đóng</Text>
          </TouchableOpacity>
        </View>
      )}

      <Text style={styles.sectionTitle}>Truy cập nhanh</Text>
      <View style={styles.quickGrid}>
        {QUICK.map((q) => (
          <TouchableOpacity key={q.id} style={styles.quickItem} onPress={() => router.push(q.route as never)}>
            <View style={[styles.quickIcon, { backgroundColor: `${q.color}20` }]}>
              <q.icon size={22} color={q.color} />
            </View>
            <Text style={styles.quickLabel}>{q.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.sectionTitle}>Nhân viên đang trực ({users.length})</Text>
      <View style={styles.list}>
        {isLoading ? (
          <View style={{ padding: 24, alignItems: "center" }}>
            <ActivityIndicator size="small" color={Colors.secondary} />
            <Text style={{ color: Colors.textMuted, marginTop: 8 }}>Đang tải dữ liệu...</Text>
          </View>
        ) : users.length === 0 ? (
          <View style={{ padding: 24, alignItems: "center" }}>
            <Users size={36} color={Colors.textMuted} />
            <Text style={{ color: Colors.textMuted, marginTop: 8 }}>Chưa có nhân viên.{"\n"}Hãy duyệt đăng ký để bắt đầu.</Text>
          </View>
        ) : (
          employees.map((e) => (
            <TouchableOpacity key={e.id} style={styles.empRow} onPress={() => setSelectedId(e.id)}>
              <View style={[styles.statusDot, { backgroundColor: e.isOnline ? "#10B981" : "#6B7280" }]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.empName}>{e.name}</Text>
                <Text style={styles.empMeta}>{e.title}</Text>
              </View>
              <View style={[styles.targetTag, !e.isOnline && styles.targetTagDanger]}>
                <MapPin size={12} color={!e.isOnline ? Colors.danger : Colors.secondary} />
                <Text style={[styles.targetTagText, !e.isOnline && { color: Colors.danger }]}>{e.targetName}</Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </View>
    </ScrollView>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scroll: { paddingBottom: 32 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 12 },
  greeting: { fontSize: 22, fontWeight: "800" as const, color: Colors.text },
  subtitle: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  bellBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, alignItems: "center", justifyContent: "center" },
  mapWrap: { marginHorizontal: 16, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: Colors.border },
  legendRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginHorizontal: 16, marginTop: 10 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { color: Colors.textMuted, fontSize: 12 },
  empCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: Colors.surface, borderRadius: 14, padding: 14, marginHorizontal: 16, marginTop: 12, borderWidth: 1, borderColor: Colors.secondary },
  statusDot: { width: 12, height: 12, borderRadius: 6 },
  empName: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  empMeta: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  empCoords: { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  closeText: { color: Colors.secondary, fontWeight: "700" as const, fontSize: 13 },
  sectionTitle: { fontSize: 14, fontWeight: "700" as const, color: Colors.textMuted, marginHorizontal: 16, marginTop: 20, marginBottom: 10, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingHorizontal: 16 },
  quickItem: { width: "31%", backgroundColor: Colors.surface, borderRadius: 14, paddingVertical: 14, alignItems: "center", borderWidth: 1, borderColor: Colors.border, gap: 8 },
  quickIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  quickLabel: { fontSize: 12, fontWeight: "600" as const, color: Colors.text },
  list: { paddingHorizontal: 16, gap: 8 },
  empRow: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: Colors.surface, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: Colors.border },
  targetTag: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(0,200,151,0.1)", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  targetTagDanger: { backgroundColor: "rgba(230,57,70,0.1)" },
  targetTagText: { fontSize: 11, fontWeight: "700" as const, color: Colors.secondary },
});