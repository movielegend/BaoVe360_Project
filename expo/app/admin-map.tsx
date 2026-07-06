import MLWatermark from "@/components/MLWatermark";
import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import { LinearGradient } from "expo-linear-gradient";
import { API } from "@/constants/api";
import { useAuth } from "@/providers/AuthProvider";
import { useSocket } from "@/providers/SocketProvider";
import { useRouter } from "expo-router";
import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  Platform,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { ChevronLeft, MapPin, User, AlertCircle, RefreshCw } from "lucide-react-native";

const { width: SCREEN_W } = Dimensions.get("window");
const MAP_HEIGHT = 300;
const REFRESH_INTERVAL_MS = 10_000;

interface EmployeeLocation {
  userId: number;
  fullName: string;
  phone: string;
  title: string;
  departmentName: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  recordedAt: string | null;
  isOnline: boolean;
  targetName: string | null;
}

interface TargetFromAPI {
  id: number;
  name: string;
  lat: number;
  lng: number;
  radius: number;
}

function computeMapBounds(targets: TargetFromAPI[], employees: EmployeeLocation[]) {
  const points: { lat: number; lng: number }[] = [];
  for (const t of targets) {
    if (t.lat != null && t.lng != null) points.push({ lat: t.lat, lng: t.lng });
  }
  for (const e of employees) {
    if (e.latitude != null && e.longitude != null) {
      points.push({ lat: e.latitude, lng: e.longitude });
    }
  }
  if (points.length === 0) {
    return { centerLat: 21.37, centerLng: 105.59, latSpan: 0.12, lngSpan: 0.06 };
  }
  let minLat = points[0].lat;
  let maxLat = points[0].lat;
  let minLng = points[0].lng;
  let maxLng = points[0].lng;
  for (const p of points) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLng = Math.min(minLng, p.lng);
    maxLng = Math.max(maxLng, p.lng);
  }
  const pad = 0.02;
  const latSpan = Math.max(maxLat - minLat + pad, 0.06);
  const lngSpan = Math.max(maxLng - minLng + pad, 0.04);
  return {
    centerLat: (minLat + maxLat) / 2,
    centerLng: (minLng + maxLng) / 2,
    latSpan,
    lngSpan,
  };
}

export default function AdminMapScreen() {
  const router = useRouter();
  const { user, isAdmin, isLeader } = useAuth();
  const [employees, setEmployees] = useState<EmployeeLocation[]>([]);
  const [targets, setTargets] = useState<TargetFromAPI[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeLocation | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isFetchingRef = useRef(false);

  const fetchData = useCallback(
    async (silent = false) => {
      if (!user?.token) return;
      if (isFetchingRef.current) return;
      isFetchingRef.current = true;
      try {
        if (!silent) setIsLoading(true);
        const [locRes, targetsRes] = await Promise.all([
          fetch(API.LOCATION.EMPLOYEES, { headers: { Authorization: `Bearer ${user.token}` } }),
          fetch(API.TARGETS.LIST, { headers: { Authorization: `Bearer ${user.token}` } }),
        ]);
        if (locRes.ok) {
          const locs: EmployeeLocation[] = await locRes.json();
          const seen = new Set<number>();
          setEmployees(
            locs.filter((e) => {
              if (seen.has(e.userId)) return false;
              seen.add(e.userId);
              return true;
            })
          );
          setLastUpdated(new Date());
        }
        if (targetsRes.ok) {
          const t = await targetsRes.json();
          setTargets(
            (Array.isArray(t) ? t : []).map((row: any) => ({
              id: row.id,
              name: row.name,
              lat: row.lat ?? row.latitude,
              lng: row.lng ?? row.longitude,
              radius: row.radius ?? row.radiusMeters ?? 50,
            }))
          );
        }
      } catch (e) {
        console.error("AdminMap fetchData:", e);
      } finally {
        isFetchingRef.current = false;
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [user?.token]
  );

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => fetchData(true), REFRESH_INTERVAL_MS);
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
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

  const bounds = useMemo(() => computeMapBounds(targets, employees), [targets, employees]);

  const toX = useCallback(
    (lng: number) => ((lng - (bounds.centerLng - bounds.lngSpan / 2)) / bounds.lngSpan) * SCREEN_W,
    [bounds]
  );
  const toY = useCallback(
    (lat: number) => ((bounds.centerLat + bounds.latSpan / 2 - lat) / bounds.latSpan) * MAP_HEIGHT,
    [bounds]
  );

  const onlineEmps = employees.filter((e) => e.isOnline && e.latitude != null && e.longitude != null);
  const offlineEmps = employees.filter((e) => !e.isOnline);

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}>
        <AlertCircle size={48} color={Colors.danger} />
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient colors={Colors.gradientSecondary} style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color={Colors.textInvert} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Bản đồ giám sát</Text>
        <TouchableOpacity onPress={() => { setIsRefreshing(true); fetchData(true); }} style={styles.refreshHeaderBtn}>
          <RefreshCw size={20} color={Colors.textInvert} />
        </TouchableOpacity>
      </LinearGradient>

      {lastUpdated && (
        <Text style={styles.updatedText}>
          Cập nhật: {lastUpdated.toLocaleTimeString("vi-VN")} · Online: {onlineEmps.length} · Offline: {offlineEmps.length}
        </Text>
      )}

      {isLoading && employees.length === 0 ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={Colors.secondary} />
          <Text style={styles.loadingText}>Đang tải vị trí nhân viên...</Text>
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.mapScroll} contentContainerStyle={styles.mapScrollContent}>
          <View style={[styles.mapContainer, { width: SCREEN_W }]}>
            <View style={[styles.mapArea, { width: SCREEN_W, height: MAP_HEIGHT }]}>
              <View style={styles.gridLines}>
                {[0, 1, 2, 3].map((i) => (
                  <View key={`h${i}`} style={[styles.gridH, { top: (i / 3) * MAP_HEIGHT }]} />
                ))}
                {[0, 1, 2, 3].map((i) => (
                  <View key={`v${i}`} style={[styles.gridV, { left: (i / 3) * SCREEN_W }]} />
                ))}
              </View>

              {targets.map((t) => (
                <View key={`map-target-${t.id}`} style={[styles.targetMarker, { left: toX(t.lng) - 24, top: toY(t.lat) - 24 }]}>
                  <View style={[styles.targetDot, { borderColor: Colors.secondary }]}>
                    <MapPin size={14} color={Colors.secondary} />
                  </View>
                  <View style={styles.targetRadius} />
                  <Text style={styles.targetLabel}>{t.name}</Text>
                </View>
              ))}

              {onlineEmps.map((emp) => (
                <TouchableOpacity
                  key={`map-marker-${emp.userId}`}
                  style={[styles.empMarker, { left: toX(emp.longitude!) - 16, top: toY(emp.latitude!) - 16 }]}
                  onPress={() => setSelectedEmployee(emp)}
                >
                  <View style={[styles.empDot, { backgroundColor: Colors.secondary }]}>
                    <User size={12} color="#fff" />
                  </View>
                  <View style={styles.pulseRing} />
                </TouchableOpacity>
              ))}

              {offlineEmps
                .filter((e) => e.latitude != null && e.longitude != null)
                .map((emp) => (
                  <TouchableOpacity
                    key={`map-offline-${emp.userId}`}
                    style={[styles.empMarker, { left: toX(emp.longitude!) - 16, top: toY(emp.latitude!) - 16, opacity: 0.45 }]}
                    onPress={() => setSelectedEmployee(emp)}
                  >
                    <View style={[styles.empDot, { backgroundColor: Colors.textMuted }]}>
                      <User size={12} color="#fff" />
                    </View>
                  </TouchableOpacity>
                ))}
            </View>
          </View>
        </ScrollView>
      )}

      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => { setIsRefreshing(true); fetchData(true); }} tintColor={Colors.secondary} />}
      >
        <Text style={styles.listTitle}>Nhân viên đang trực ({onlineEmps.length})</Text>
        {onlineEmps.length === 0 ? (
          <Text style={styles.emptyText}>Chưa có nhân viên online. Nhân viên cần vào ca thành công để hiển thị GPS.</Text>
        ) : (
          onlineEmps.map((emp) => (
            <TouchableOpacity
              key={`online-${emp.userId}`}
              style={[styles.empCard, selectedEmployee?.userId === emp.userId && styles.empCardActive]}
              onPress={() => setSelectedEmployee(emp)}
            >
              <View style={[styles.empAvatar, { backgroundColor: `${Colors.secondary}20` }]}>
                <User size={20} color={Colors.secondary} />
              </View>
              <View style={styles.empInfo}>
                <Text style={styles.empName}>{emp.fullName}</Text>
                <Text style={styles.empDetail}>{emp.title} · {emp.phone}</Text>
                <Text style={[styles.empTarget, { color: Colors.secondary }]}>
                  {emp.targetName || "Đang trực"} {emp.departmentName ? `· ${emp.departmentName}` : ""}
                </Text>
              </View>
              <View style={[styles.statusDot, { backgroundColor: Colors.secondary }]} />
            </TouchableOpacity>
          ))
        )}

        {offlineEmps.length > 0 && (
          <>
            <Text style={[styles.listTitle, { marginTop: 16 }]}>Offline ({offlineEmps.length})</Text>
            {offlineEmps.slice(0, 20).map((emp) => (
              <TouchableOpacity
                key={`offline-${emp.userId}`}
                style={styles.empCard}
                onPress={() => setSelectedEmployee(emp)}
              >
                <View style={[styles.empAvatar, { backgroundColor: `${Colors.textMuted}20` }]}>
                  <User size={20} color={Colors.textMuted} />
                </View>
                <View style={styles.empInfo}>
                  <Text style={styles.empName}>{emp.fullName}</Text>
                  <Text style={styles.empDetail}>{emp.title} · {emp.phone}</Text>
                  <Text style={styles.empTarget}>{emp.targetName || "Chưa trong ca / đã ra ca"}</Text>
                </View>
                <View style={[styles.statusDot, { backgroundColor: Colors.textMuted }]} />
              </TouchableOpacity>
            ))}
          </>
        )}

        {selectedEmployee && (
          <View style={styles.detailCard}>
            <Text style={styles.detailTitle}>Chi tiết vị trí</Text>
            <Text style={styles.detailRow}>Nhân viên: {selectedEmployee.fullName}</Text>
            <Text style={styles.detailRow}>SĐT: {selectedEmployee.phone}</Text>
            <Text style={styles.detailRow}>Phòng ban: {selectedEmployee.departmentName || "—"}</Text>
            {selectedEmployee.latitude != null && selectedEmployee.longitude != null ? (
              <Text style={styles.detailRow}>
                Tọa độ: {selectedEmployee.latitude.toFixed(6)}, {selectedEmployee.longitude.toFixed(6)}
              </Text>
            ) : (
              <Text style={styles.detailRow}>Chưa có tọa độ GPS</Text>
            )}
            <Text style={styles.detailRow}>
              Trạng thái: {selectedEmployee.isOnline ? "Đang online (trong ca)" : "Offline"}
            </Text>
            {selectedEmployee.recordedAt && (
              <Text style={styles.detailRow}>
                Ghi nhận: {new Date(selectedEmployee.recordedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
              </Text>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  unauthorized: { flex: 1, backgroundColor: Colors.background, alignItems: "center", justifyContent: "center" },
  unauthorizedText: { color: Colors.danger, marginTop: 12, fontSize: 16 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.md,
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingBottom: Spacing.sm,
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.textInvert, flex: 1, textAlign: "center" },
  refreshHeaderBtn: { padding: 4 },
  updatedText: { textAlign: "center", fontSize: 12, color: Colors.textMuted, marginBottom: 8, paddingHorizontal: Spacing.md },
  loadingBox: { height: MAP_HEIGHT, alignItems: "center", justifyContent: "center", gap: 12 },
  loadingText: { color: Colors.textMuted, fontSize: 14 },
  mapScroll: { maxHeight: MAP_HEIGHT + 24 },
  mapScrollContent: { paddingHorizontal: Spacing.md },
  mapContainer: { backgroundColor: Colors.card, borderRadius: Radius.lg, overflow: "hidden", borderWidth: 1, borderColor: Colors.border, ...Shadow.sm },
  mapArea: { position: "relative", backgroundColor: "#0f1d2e" },
  gridLines: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  gridH: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: "rgba(255,255,255,0.05)" },
  gridV: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: "rgba(255,255,255,0.05)" },
  targetMarker: { position: "absolute", alignItems: "center" },
  targetDot: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.card, borderWidth: 2, alignItems: "center", justifyContent: "center", zIndex: 2 },
  targetRadius: { position: "absolute", width: 80, height: 80, borderRadius: 40, backgroundColor: "rgba(37,99,235,0.08)", borderWidth: 1, borderColor: "rgba(37,99,235,0.2)", top: -24, left: -24, zIndex: 1 },
  targetLabel: { color: Colors.textMuted, fontSize: 10, marginTop: 4, fontWeight: "600" as const, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  empMarker: { position: "absolute", alignItems: "center", justifyContent: "center", zIndex: 3 },
  empDot: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", zIndex: 2 },
  pulseRing: { position: "absolute", width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: Colors.secondary, opacity: 0.4 },
  list: { flex: 1 },
  listContent: { padding: Spacing.md, paddingBottom: 24 },
  listTitle: { fontSize: 15, fontWeight: "700" as const, color: Colors.textMuted, marginBottom: 12, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  emptyText: { color: Colors.textMuted, fontSize: 14, marginBottom: 12, lineHeight: 20 },
  empCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: Colors.card, borderRadius: Radius.md, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border, ...Shadow.sm },
  empCardActive: { borderColor: Colors.secondary, backgroundColor: Colors.secondaryLight },
  empAvatar: { width: 44, height: 44, borderRadius: Radius.sm, alignItems: "center", justifyContent: "center" },
  empInfo: { flex: 1, gap: 2 },
  empName: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  empDetail: { fontSize: 12, color: Colors.textMuted },
  empTarget: { fontSize: 12, fontWeight: "600" as const, marginTop: 2, color: Colors.textMuted },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  detailCard: { backgroundColor: Colors.card, borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1, borderColor: Colors.border, marginTop: Spacing.sm, ...Shadow.sm },
  detailTitle: { fontSize: 15, fontWeight: "700" as const, color: Colors.text, marginBottom: 10 },
  detailRow: { fontSize: 13, color: Colors.textMuted, marginBottom: 6 },
});
