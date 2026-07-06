import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import { useAuth } from "@/providers/AuthProvider";
import { useSocket } from "@/providers/SocketProvider";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Calendar } from "lucide-react-native";
import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Platform, ActivityIndicator, RefreshControl,
} from "react-native";
import {
  MapPin, Users, Target, Bell, UserCheck, Wallet, Package,
  ClipboardList, Radio, RefreshCw, AlertTriangle, LayoutDashboard,
  Briefcase, ArrowLeftRight, ListTodo, Building2, FileText, Lock, ScrollText, MonitorSmartphone,
} from "lucide-react-native";
import GoogleMapView, { type MapMarker } from "@/components/GoogleMapView";
import { API } from "@/constants/api";
import { useUnreadNotifications } from "@/hooks/useUnreadNotifications";
import MLWatermark from "@/components/MLWatermark";

interface EmployeeLocation {
  userId: number;
  fullName: string;
  phone: string;
  title: string;
  departmentName?: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  accuracy: string | number | null;
  recordedAt: string | null;
  isOnline: boolean;
  targetName: string | null;
}

interface TargetFromAPI {
  id: number;
  targetCode: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  radius: number;
  ratePerHour: number;
}

// Refresh mỗi 1 giây — nhanh nhất có thể
const REFRESH_INTERVAL_MS = 1_000;

export default function AdminHomeScreen() {
  const { user, isAdmin, isLeader } = useAuth();
  const router = useRouter();
  const [empLocations, setEmpLocations] = useState<EmployeeLocation[]>([]);
  const [targets, setTargets] = useState<TargetFromAPI[]>([]);
  const [pendingReports, setPendingReports] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { unreadCount } = useUnreadNotifications();
  // Tránh fetch chồng chéo
  const isFetchingRef = useRef(false);

  const fetchData = useCallback(async (silent = false) => {
    if (!user?.token) return;
    // Nếu đang fetch thì bỏ qua — tránh request chồng chéo
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    try {
      if (!silent) setIsLoading(true);
      const [locRes, targetsRes, reportsRes] = await Promise.all([
        fetch(API.LOCATION.EMPLOYEES, { headers: { Authorization: `Bearer ${user.token}` } }),
        fetch(API.TARGETS.LIST,        { headers: { Authorization: `Bearer ${user.token}` } }),
        fetch(API.ADMIN.EQUIPMENT_REPORTS, { headers: { Authorization: `Bearer ${user.token}` } }),
      ]);
      if (locRes.ok) {
        const locs: EmployeeLocation[] = await locRes.json();
        const seen = new Set<number>();
        setEmpLocations(locs.filter((e) => {
          if (seen.has(e.userId)) return false;
          seen.add(e.userId);
          return true;
        }));
        setLastUpdated(new Date());
      }
      if (targetsRes.ok) { setTargets(await targetsRes.json()); }
      if (reportsRes.ok) {
        const reps = await reportsRes.json();
        setPendingReports(Array.isArray(reps) ? reps.filter((r: any) => r.status === "pending").length : 0);
      }
    } catch (e) {
      console.error("AdminHome fetchData:", e);
    } finally {
      isFetchingRef.current = false;
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [user?.token]);

  // Fetch lần đầu
  useEffect(() => { fetchData(); }, [fetchData]);

  // Auto-refresh — cleanup đúng cách để không tạo timer trùng
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => fetchData(true), REFRESH_INTERVAL_MS);
    return () => {
      if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    };
  }, [fetchData]);

  const { socket } = useSocket();
  useEffect(() => {
    if (!socket) return;

    const handleLocationOnline = () => {
      fetchData(true);
    };
    const handleLocationOffline = () => {
      fetchData(true);
    };
    const handleCheckinNew = () => {
      fetchData(true);
    };

    socket.on('location:online', handleLocationOnline);
    socket.on('location:offline', handleLocationOffline);
    socket.on('checkin:new', handleCheckinNew);

    return () => {
      socket.off('location:online', handleLocationOnline);
      socket.off('location:offline', handleLocationOffline);
      socket.off('checkin:new', handleCheckinNew);
    };
  }, [socket, fetchData]);

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    fetchData();
  }, [fetchData]);

  if (!isAdmin && !isLeader) return null;

  const onlineEmps = empLocations.filter((e) => {
    const lat = typeof e.latitude === 'string' ? parseFloat(e.latitude) : e.latitude;
    const lng = typeof e.longitude === 'string' ? parseFloat(e.longitude) : e.longitude;
    return e.isOnline && lat != null && !isNaN(lat) && lng != null && !isNaN(lng);
  });
  const offlineEmps = empLocations.filter((e) => !e.isOnline);

  const targetMarkers: MapMarker[] = targets.map((t) => ({
    id: `t-${t.id}`, lat: t.lat, lng: t.lng,
    title: t.name, subtitle: `Bán kính ${t.radius}m`, color: "#F59E0B", radius: t.radius,
  }));

  const empMarkers: MapMarker[] = onlineEmps.map((e) => {
    const lat = typeof e.latitude === 'string' ? parseFloat(e.latitude) : e.latitude;
    const lng = typeof e.longitude === 'string' ? parseFloat(e.longitude) : e.longitude;
    return {
      id: `e-${e.userId}`,
      lat: lat as number,
      lng: lng as number,
      title: e.fullName,
      subtitle: e.targetName ?? e.title,
      color: Colors.secondary,
    };
  });

  const allMarkers = [...targetMarkers, ...empMarkers];

  const handleMarker = (id: string | number) => {
    const s = String(id);
    if (s.startsWith("e-")) {
      const uid = parseInt(s.replace("e-", ""), 10);
      setSelectedId(uid === selectedId ? null : uid);
    }
  };

  const selectedEmp = empLocations.find((e) => e.userId === selectedId);

  const QUICK = isAdmin ? [
    { id: "targets",   label: "Mục tiêu",   icon: Target,          color: "#F59E0B", route: "/admin-targets" },
    { id: "users",     label: "Nhân sự",     icon: Users,           color: "#8B5CF6", route: "/admin-users" },
    { id: "history",   label: "Lịch sử CC",  icon: ClipboardList,   color: "#3B82F6", route: "/admin-checkin-history" },
    { id: "timesheet_review", label: "Duyệt CC", icon: Lock,        color: "#0BB783", route: "/admin-timesheet-review" },
    { id: "payroll",   label: "Lương",        icon: Wallet,          color: "#2563EB", route: "/admin-payroll" },
    { id: "pending",   label: "Duyệt ĐK",    icon: UserCheck,       color: "#06B6D4", route: "/admin-pending-registrations" },
    { id: "inventory", label: "Kho CCHT",    icon: Package,         color: "#EC4899", route: "/admin-inventory" },
    { id: "reports",   label: "Báo cáo TS",  icon: AlertTriangle,   color: "#F4A261", route: "/admin-equipment-reports" },
    { id: "notif",     label: "Thông báo",   icon: Bell,            color: "#EF4444", route: "/admin-notifications" },
    { id: "shifts",    label: "Lịch làm",    icon: Calendar,        color: "#06B6D4", route: "/admin-shifts" },
    { id: "tasks",     label: "Công việc",   icon: ClipboardList,   color: "#A78BFA", route: "/admin-tasks" },
    { id: "work_v2",    label: "QL Công việc",  icon: LayoutDashboard, color: "#7C3AED", route: "/work-dashboard" },
    { id: "work_mgmt", label: "Tạo công việc", icon: Briefcase,       color: "#059669", route: "/admin-work" },
    { id: "cross_dept",label: "Liên phòng",    icon: ArrowLeftRight,  color: "#D97706", route: "/cross-dept-requests" },
    { id: "depts",     label: "Phòng ban",     icon: Building2,       color: "#0891B2", route: "/admin-departments" },
    { id: "templates", label: "Templates",     icon: FileText,        color: "#6366F1", route: "/work-templates" },
    { id: "audit_log", label: "Nhật ký HT",    icon: ScrollText,      color: "#64748B", route: "/admin-audit-log" },
    { id: "sessions",  label: "Phiên ĐN",      icon: MonitorSmartphone, color: "#0EA5E9", route: "/admin-sessions" },
  ] : [
    { id: "shifts",    label: "Phân ca",        icon: Calendar,        color: "#06B6D4", route: "/admin-shifts" },
    { id: "timesheet_review", label: "Duyệt CC", icon: Lock,           color: "#0BB783", route: "/admin-timesheet-review" },
    { id: "targets",   label: "Mục tiêu",       icon: Target,          color: "#F59E0B", route: "/admin-targets" },
    { id: "users",     label: "Nhân viên đội",  icon: Users,           color: "#8B5CF6", route: "/admin-users" },
    { id: "inventory", label: "Kho đội",        icon: Package,         color: "#EC4899", route: "/admin-inventory" },
    { id: "notif",     label: "Thông báo",      icon: Bell,            color: "#EF4444", route: "/admin-notifications" },
    { id: "work_v2",   label: "Dashboard CV",   icon: LayoutDashboard, color: "#7C3AED", route: "/work-dashboard" },
    { id: "dept_tasks",label: "Việc phòng ban", icon: ListTodo,        color: "#059669", route: "/leader-dept-tasks" },
    { id: "cross_dept",label: "Liên phòng",     icon: ArrowLeftRight,  color: "#D97706", route: "/cross-dept-requests" },
    { id: "my_work",   label: "Nhiệm vụ tôi",  icon: Briefcase,       color: "#0891B2", route: "/leader-work" },
    { id: "templates", label: "Templates",      icon: FileText,        color: "#6366F1", route: "/work-templates" },
  ];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
    >
      <MLWatermark />
      {/* Header */}
      <LinearGradient colors={Colors.gradientSecondary} style={styles.header}>
        <View>
          <Text style={styles.greeting}>Bản đồ giám sát</Text>
          <Text style={styles.subtitle}>{user?.name} · {user?.title}</Text>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity style={styles.iconBtn} onPress={() => fetchData()}>
            <RefreshCw size={18} color={Colors.textInvert} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconBtn} onPress={() => router.push("/admin-notifications")}>
            <View style={{ position: "relative" }}>
              <Bell size={18} color={Colors.textInvert} />
              {unreadCount > 0 && (
                <View style={styles.unreadBadge}>
                  <Text style={styles.unreadBadgeText}>{unreadCount > 99 ? "99+" : unreadCount}</Text>
                </View>
              )}
            </View>
          </TouchableOpacity>
        </View>
      </LinearGradient>

      {/* Thống kê nhanh */}
      <View style={styles.statsRow}>
        <StatCard label="Đang trực"  value={onlineEmps.length}  color={Colors.secondary}   icon={<Radio         size={15} color={Colors.secondary}   />} />
        <StatCard label="Offline"    value={offlineEmps.length} color={Colors.textMuted}   icon={<Users         size={15} color={Colors.textMuted}   />} />
        <StatCard label="Mục tiêu"   value={targets.length}     color="#F59E0B"            icon={<Target        size={15} color="#F59E0B"            />} />
        {isAdmin && pendingReports > 0 && (
          <StatCard label="Báo cáo TS" value={pendingReports}   color={Colors.warning}     icon={<AlertTriangle size={15} color={Colors.warning}     />} />
        )}
      </View>

      {/* Bản đồ */}
      <View style={styles.mapWrap}>
        {isLoading ? (
          <View style={styles.mapLoading}>
            <ActivityIndicator size="large" color={Colors.secondary} />
            <Text style={styles.mapLoadingText}>Đang tải...</Text>
          </View>
        ) : (
          <GoogleMapView
            markers={allMarkers}
            height={380}
            mapTypeControls
            searchEnabled
            onMarkerPress={handleMarker}
          />
        )}
      </View>

      {/* Chú thích */}
      <View style={styles.legendRow}>
        <LegendDot color="#F59E0B" label="Mục tiêu" />
        <LegendDot color={Colors.secondary} label="Đang trực" />
        {lastUpdated && (
          <Text style={styles.lastUpdated}>Cập nhật {lastUpdated.toLocaleTimeString("vi-VN")}</Text>
        )}
      </View>

      {/* Card chi tiết nhân viên được chọn */}
      {selectedEmp && (
        <View style={styles.empDetailCard}>
          <View style={styles.empDetailHeader}>
            <View style={[styles.statusBadge, { backgroundColor: selectedEmp.isOnline ? "rgba(79,70,229,0.12)" : "rgba(107,114,128,0.12)" }]}>
              <View style={[styles.statusDot, { backgroundColor: selectedEmp.isOnline ? Colors.secondary : "#6B7280" }]} />
              <Text style={[styles.statusText, { color: selectedEmp.isOnline ? Colors.secondary : "#6B7280" }]}>
                {selectedEmp.isOnline ? "Đang trực" : "Offline"}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setSelectedId(null)}>
              <Text style={styles.closeText}>Đóng ✕</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.empDetailName}>{selectedEmp.fullName}</Text>
          <Text style={styles.empDetailMeta}>{selectedEmp.title} · {selectedEmp.phone}</Text>
          {selectedEmp.targetName && (
            <View style={styles.empDetailTarget}>
              <MapPin size={12} color={Colors.secondary} />
              <Text style={styles.empDetailTargetText}>{selectedEmp.targetName}</Text>
            </View>
          )}
          {(() => {
            const lat = typeof selectedEmp.latitude === 'string' ? parseFloat(selectedEmp.latitude) : selectedEmp.latitude;
            const lng = typeof selectedEmp.longitude === 'string' ? parseFloat(selectedEmp.longitude) : selectedEmp.longitude;
            const acc = typeof selectedEmp.accuracy === 'string' ? parseFloat(selectedEmp.accuracy) : selectedEmp.accuracy;
            if (lat != null && !isNaN(lat) && lng != null && !isNaN(lng)) {
              return (
                <Text style={styles.empDetailCoords}>
                  GPS: {lat.toFixed(6)}, {lng.toFixed(6)}
                  {acc != null && !isNaN(acc) ? `  ±${Math.round(acc)}m` : ""}
                </Text>
              );
            }
            return null;
          })()}

        </View>
      )}

      {/* Truy cập nhanh */}
      <Text style={styles.sectionTitle}>Truy cập nhanh</Text>
      <View style={styles.quickGrid}>
        {QUICK.map((q) => (
          <TouchableOpacity key={q.id} style={styles.quickItem} onPress={() => router.push(q.route as never)}>
            <View style={[styles.quickIcon, { backgroundColor: `${q.color}20` }]}>
              <q.icon size={22} color={q.color} />
            </View>
            <Text style={styles.quickLabel}>{q.label}</Text>
            {q.id === "reports" && pendingReports > 0 && (
              <View style={styles.quickBadge}><Text style={styles.quickBadgeText}>{pendingReports}</Text></View>
            )}
          </TouchableOpacity>
        ))}
      </View>

      {/* Danh sách nhân viên */}
      <Text style={styles.sectionTitle}>
        Đang trực ({onlineEmps.length}/{empLocations.length})
      </Text>
      <View style={styles.list}>
        {isLoading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={Colors.secondary} />
            <Text style={styles.loadingText}>Đang tải...</Text>
          </View>
        ) : empLocations.length === 0 ? (
          <View style={styles.emptyBox}>
            <Users size={36} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có nhân viên nào.{"\n"}Hãy duyệt đăng ký để bắt đầu.</Text>
          </View>
        ) : (
          <>
            {onlineEmps.map((e, idx) => (
              <TouchableOpacity
                key={`online-emp-${e.userId}-${idx}`}
                style={[styles.empRow, selectedId === e.userId && styles.empRowActive]}
                onPress={() => setSelectedId(e.userId === selectedId ? null : e.userId)}
              >
                <View style={[styles.statusDot, { backgroundColor: Colors.secondary }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.empName}>{e.fullName}</Text>
                  <Text style={styles.empMeta}>{e.title}</Text>
                </View>
                <View style={styles.targetTag}>
                  <MapPin size={11} color={Colors.secondary} />
                  <Text style={styles.targetTagText} numberOfLines={1}>{e.targetName ?? "Đang trực"}</Text>
                </View>
              </TouchableOpacity>
            ))}
            {offlineEmps.length > 0 && (
              <>
                <Text style={styles.offlineLabel}>Offline ({offlineEmps.length})</Text>
                {offlineEmps.map((e, idx) => (
                  <View key={`offline-emp-${e.userId}-${idx}`} style={[styles.empRow, { opacity: 0.5 }]}>
                    <View style={[styles.statusDot, { backgroundColor: "#6B7280" }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.empName, { color: Colors.textMuted }]}>{e.fullName}</Text>
                      <Text style={styles.empMeta}>{e.title}</Text>
                    </View>
                    <Text style={styles.offlineTag}>Offline</Text>
                  </View>
                ))}
              </>
            )}
          </>
        )}
      </View>
    </ScrollView>
  );
}

// ── Helper components ──────────────────────────────────────────────────────────

function StatCard({ label, value, color, icon }: { label: string; value: number; color: string; icon: React.ReactNode }) {
  return (
    <View style={styles.statCard}>
      <View style={styles.statIconRow}>{icon}<Text style={[styles.statValue, { color }]}>{value}</Text></View>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: { paddingBottom: 40 },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: Spacing.md, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 12,
  },
  greeting: { fontSize: 22, fontWeight: "800" as const, color: Colors.textInvert },
  subtitle: { fontSize: 13, color: "rgba(255,255,255,0.75)", marginTop: 2 },
  headerRight: { flexDirection: "row", gap: Spacing.sm },
  iconBtn: {
    width: 40, height: 40, borderRadius: Radius.sm,
    backgroundColor: "rgba(255,255,255,0.2)", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)",
    alignItems: "center", justifyContent: "center",
  },
  unreadBadge: {
    position: "absolute",
    top: -5,
    right: -5,
    backgroundColor: Colors.danger,
    borderRadius: Radius.full,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  unreadBadgeText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "800" as const,
  },
  statsRow: { flexDirection: "row", gap: Spacing.sm, paddingHorizontal: Spacing.md, marginBottom: 12 },
  statCard: {
    flex: 1, backgroundColor: Colors.card, borderRadius: Radius.sm,
    padding: 10, borderWidth: 1, borderColor: Colors.border,
    ...Shadow.sm,
  },
  statIconRow: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 3 },
  statValue: { fontSize: 20, fontWeight: "800" as const },
  statLabel: { fontSize: 10, color: Colors.textMuted, fontWeight: "600" as const },
  mapWrap: {
    marginHorizontal: Spacing.md, borderRadius: Radius.lg, overflow: "hidden",
    borderWidth: 1, borderColor: Colors.border, marginBottom: 10,
    ...Shadow.sm,
  },
  mapLoading: {
    height: 380, backgroundColor: Colors.card,
    alignItems: "center", justifyContent: "center", gap: 12,
  },
  mapLoadingText: { color: Colors.textMuted, fontSize: 14 },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: Spacing.md, marginBottom: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { color: Colors.textMuted, fontSize: 12 },
  lastUpdated: { flex: 1, textAlign: "right", fontSize: 11, color: Colors.textMuted, fontStyle: "italic" },
  empDetailCard: {
    backgroundColor: Colors.card, borderRadius: Radius.md, padding: 14,
    marginHorizontal: Spacing.md, marginBottom: 12, borderWidth: 1, borderColor: Colors.secondary,
    ...Shadow.sm,
  },
  empDetailHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 12, fontWeight: "700" as const },
  closeText: { color: Colors.textMuted, fontSize: 13, fontWeight: "600" as const },
  empDetailName: { fontSize: 16, fontWeight: "800" as const, color: Colors.text, marginBottom: 3 },
  empDetailMeta: { fontSize: 13, color: Colors.textMuted, marginBottom: 5 },
  empDetailTarget: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 3 },
  empDetailTargetText: { fontSize: 13, color: Colors.secondary, fontWeight: "600" as const },
  empDetailCoords: { fontSize: 12, color: Colors.textMuted, marginBottom: 2 },
  empDetailTime: { fontSize: 11, color: Colors.textMuted, fontStyle: "italic" },
  sectionTitle: {
    fontSize: 13, fontWeight: "700" as const, color: Colors.textMuted,
    marginHorizontal: Spacing.md, marginTop: 20, marginBottom: 10,
    textTransform: "uppercase" as const, letterSpacing: 0.5,
  },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingHorizontal: Spacing.md },
  quickItem: {
    width: "31%", backgroundColor: Colors.card, borderRadius: Radius.md,
    paddingVertical: 14, alignItems: "center", borderWidth: 1, borderColor: Colors.border, gap: 6,
    ...Shadow.sm,
  },
  quickIcon: { width: 44, height: 44, borderRadius: Radius.sm, alignItems: "center", justifyContent: "center" },
  quickLabel: { fontSize: 11, fontWeight: "600" as const, color: Colors.text, textAlign: "center" },
  quickBadge: {
    position: "absolute", top: 8, right: 8,
    backgroundColor: Colors.warning, borderRadius: Radius.full,
    minWidth: 18, height: 18, alignItems: "center", justifyContent: "center", paddingHorizontal: 4,
  },
  quickBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" as const },
  list: { paddingHorizontal: Spacing.md, gap: Spacing.sm },
  loadingBox: { padding: 24, alignItems: "center", gap: 8 },
  loadingText: { color: Colors.textMuted, fontSize: 14 },
  emptyBox: { padding: 24, alignItems: "center", gap: 8 },
  emptyText: { color: Colors.textMuted, fontSize: 14, textAlign: "center", lineHeight: 20 },
  empRow: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: Colors.card, borderRadius: Radius.sm, padding: 12,
    borderWidth: 1, borderColor: Colors.border,
    ...Shadow.xs,
  },
  empRowActive: { borderColor: Colors.secondary, backgroundColor: "rgba(79,70,229,0.06)" },
  empName: { fontSize: 14, fontWeight: "700" as const, color: Colors.text },
  empMeta: { fontSize: 12, color: Colors.textMuted, marginTop: 1 },
  targetTag: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: "rgba(79,70,229,0.1)", paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: Radius.sm, maxWidth: 120,
  },
  targetTagText: { fontSize: 11, fontWeight: "700" as const, color: Colors.secondary },
  offlineLabel: {
    fontSize: 12, fontWeight: "700" as const, color: Colors.textMuted,
    textTransform: "uppercase" as const, letterSpacing: 0.5, marginTop: 8, marginBottom: 4,
  },
  offlineTag: { fontSize: 11, color: Colors.textMuted, fontWeight: "600" as const },
});
