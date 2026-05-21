import Colors from "@/constants/colors";
import { TARGETS } from "@/constants/api";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter } from "expo-router";
import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  Platform,
} from "react-native";
import { ChevronLeft, MapPin, User, Radio, AlertCircle } from "lucide-react-native";

const { width: SCREEN_W } = Dimensions.get("window");

interface EmployeeLocation {
  id: string;
  name: string;
  phone: string;
  title: string;
  lat: number;
  lng: number;
  isOnline: boolean;
  targetName?: string;
}

const MOCK_LOCATIONS: EmployeeLocation[] = [
  { id: "2", name: "Nguyễn Văn An", phone: "0909123456", title: "Nhân viên bảo vệ", lat: 21.419417, lng: 105.577167, isOnline: true, targetName: "Vị trí A" },
  { id: "3", name: "Trần Văn Bình", phone: "0909234567", title: "Nhân viên bảo vệ", lat: 21.350000, lng: 105.620000, isOnline: true, targetName: "Ngoài vùng" },
  { id: "4", name: "Lê Thị Cẩm", phone: "0909345678", title: "Đội trưởng", lat: 21.322278, lng: 105.599028, isOnline: true, targetName: "Vị trí B" },
];

export default function AdminMapScreen() {
  const router = useRouter();
  const { isAdmin, isLeader } = useAuth();
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeLocation | null>(null);

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}>
        <AlertCircle size={48} color={Colors.danger} />
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  const mapCenterLat = 21.37;
  const mapCenterLng = 105.59;
  const latSpan = 0.12;
  const lngSpan = 0.06;

  const toX = (lng: number) => ((lng - (mapCenterLng - lngSpan / 2)) / lngSpan) * SCREEN_W;
  const toY = (lat: number) => ((mapCenterLat + latSpan / 2 - lat) / latSpan) * 300;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Bản đồ giám sát Real-time</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.mapScroll} contentContainerStyle={styles.mapScrollContent}>
        <View style={[styles.mapContainer, { width: SCREEN_W }]}>
          <View style={[styles.mapArea, { width: SCREEN_W, height: 300 }]}>
            <View style={styles.gridLines}>
              {[0, 1, 2, 3].map((i) => (
                <View key={`h${i}`} style={[styles.gridH, { top: (i / 3) * 300 }]} />
              ))}
              {[0, 1, 2, 3].map((i) => (
                <View key={`v${i}`} style={[styles.gridV, { left: (i / 3) * SCREEN_W }]} />
              ))}
            </View>

            {TARGETS.map((t, idx) => (
              <View key={`map-target-${t.id}-${idx}`} style={[styles.targetMarker, { left: toX(t.lng) - 24, top: toY(t.lat) - 24 }]}>
                <View style={[styles.targetDot, { borderColor: Colors.secondary }]}>
                  <MapPin size={14} color={Colors.secondary} />
                </View>
                <View style={styles.targetRadius} />
                <Text style={styles.targetLabel}>{t.name}</Text>
              </View>
            ))}

            {MOCK_LOCATIONS.map((emp, idx) => (
              <TouchableOpacity
                key={`map-marker-${emp.id}-${idx}`}
                style={[styles.empMarker, { left: toX(emp.lng) - 16, top: toY(emp.lat) - 16 }]}
                onPress={() => setSelectedEmployee(emp)}
              >
                <View style={[styles.empDot, { backgroundColor: emp.isOnline ? Colors.success : Colors.textMuted }]}>
                  <User size={12} color="#fff" />
                </View>
                {emp.isOnline && <View style={styles.pulseRing} />}
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </ScrollView>

      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        <Text style={styles.listTitle}>Danh sách nhân viên đang trực</Text>
        {MOCK_LOCATIONS.map((emp, idx) => (
          <TouchableOpacity
            key={`map-list-${emp.id}-${idx}`}
            style={[styles.empCard, selectedEmployee?.id === emp.id && styles.empCardActive]}
            onPress={() => setSelectedEmployee(emp)}
          >
            <View style={[styles.empAvatar, { backgroundColor: emp.isOnline ? `${Colors.success}20` : `${Colors.textMuted}20` }]}>
              <User size={20} color={emp.isOnline ? Colors.success : Colors.textMuted} />
            </View>
            <View style={styles.empInfo}>
              <Text style={styles.empName}>{emp.name}</Text>
              <Text style={styles.empDetail}>{emp.title} · {emp.phone}</Text>
              <Text style={[styles.empTarget, { color: emp.targetName === "Ngoài vùng" ? Colors.danger : Colors.secondary }]}>
                {emp.targetName}
              </Text>
            </View>
            <View style={[styles.statusDot, { backgroundColor: emp.isOnline ? Colors.success : Colors.textMuted }]} />
          </TouchableOpacity>
        ))}

        {selectedEmployee && (
          <View style={styles.detailCard}>
            <Text style={styles.detailTitle}>Chi tiết vị trí</Text>
            <Text style={styles.detailRow}>Nhân viên: {selectedEmployee.name}</Text>
            <Text style={styles.detailRow}>SĐT: {selectedEmployee.phone}</Text>
            <Text style={styles.detailRow}>Vị trí: {selectedEmployee.lat.toFixed(6)}, {selectedEmployee.lng.toFixed(6)}</Text>
            <Text style={styles.detailRow}>Trạng thái: {selectedEmployee.isOnline ? "Đang online" : "Offline"}</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  unauthorized: { flex: 1, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  unauthorizedText: { color: Colors.danger, marginTop: 12, fontSize: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 12 },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  mapScroll: { maxHeight: 320 },
  mapScrollContent: { paddingHorizontal: 16 },
  mapContainer: { backgroundColor: Colors.surface, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: Colors.border },
  mapArea: { position: "relative", backgroundColor: "#0f1d2e" },
  gridLines: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  gridH: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: "rgba(255,255,255,0.05)" },
  gridV: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: "rgba(255,255,255,0.05)" },
  targetMarker: { position: "absolute", alignItems: "center" },
  targetDot: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.surface, borderWidth: 2, alignItems: "center", justifyContent: "center", zIndex: 2 },
  targetRadius: { position: "absolute", width: 80, height: 80, borderRadius: 40, backgroundColor: "rgba(0,200,151,0.08)", borderWidth: 1, borderColor: "rgba(0,200,151,0.2)", top: -24, left: -24, zIndex: 1 },
  targetLabel: { color: Colors.textMuted, fontSize: 10, marginTop: 4, fontWeight: "600" as const, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  empMarker: { position: "absolute", alignItems: "center", justifyContent: "center", zIndex: 3 },
  empDot: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", zIndex: 2 },
  pulseRing: { position: "absolute", width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: Colors.success, opacity: 0.4 },
  list: { flex: 1 },
  listContent: { padding: 16, paddingBottom: 24 },
  listTitle: { fontSize: 15, fontWeight: "700" as const, color: Colors.textMuted, marginBottom: 12, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  empCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: Colors.surface, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border },
  empCardActive: { borderColor: Colors.secondary, backgroundColor: "rgba(0,200,151,0.08)" },
  empAvatar: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  empInfo: { flex: 1, gap: 2 },
  empName: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  empDetail: { fontSize: 12, color: Colors.textMuted },
  empTarget: { fontSize: 12, fontWeight: "600" as const, marginTop: 2 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  detailCard: { backgroundColor: Colors.surface, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: Colors.border, marginTop: 8 },
  detailTitle: { fontSize: 15, fontWeight: "700" as const, color: Colors.text, marginBottom: 10 },
  detailRow: { fontSize: 13, color: Colors.textMuted, marginBottom: 6 },
});
