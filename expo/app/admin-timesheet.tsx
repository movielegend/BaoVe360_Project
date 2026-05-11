import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Alert,
} from "react-native";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import {
  ChevronLeft,
  Home,
  ClipboardList,
  CheckCircle,
  XCircle,
  Clock,
  FileSpreadsheet,
  ChevronRight,
  ChevronLeft as ChevronLeftIcon,
} from "lucide-react-native";

interface DayEntry {
  date: string;
  status: "worked" | "off" | "leave" | "absent";
  inTime?: string;
  outTime?: string;
  hours?: number;
  target?: string;
  late?: number;
}

const STATUS_LABEL: Record<DayEntry["status"], string> = {
  worked: "Đã làm",
  off: "Nghỉ",
  leave: "Nghỉ phép",
  absent: "Vắng",
};

function genMonth(year: number, month: number, name: string): DayEntry[] {
  const days = new Date(year, month + 1, 0).getDate();
  const out: DayEntry[] = [];
  for (let d = 1; d <= days; d++) {
    const date = `${String(d).padStart(2, "0")}/${String(month + 1).padStart(2, "0")}/${year}`;
    const dow = new Date(year, month, d).getDay();
    const seed = (d * 7 + name.length) % 13;
    let status: DayEntry["status"] = "worked";
    if (dow === 0) status = "off";
    else if (seed === 3) status = "leave";
    else if (seed === 7) status = "absent";
    if (status === "worked") {
      out.push({
        date, status,
        inTime: "07:55", outTime: "16:05", hours: 8,
        target: d % 2 === 0 ? "Vị trí A" : "Vị trí B",
        late: seed % 4 === 0 ? seed : 0,
      });
    } else {
      out.push({ date, status });
    }
  }
  return out;
}

export default function AdminTimesheetScreen() {
  const router = useRouter();
  const { isAdmin, isLeader } = useAuth();
  const { id, name } = useLocalSearchParams<{ id: string; name: string }>();
  const [cursor, setCursor] = useState<{ y: number; m: number }>(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  const entries = useMemo(() => genMonth(cursor.y, cursor.m, name ?? "NV"), [cursor, name]);

  if (!isAdmin && !isLeader) {
    return <View style={styles.unauthorized}><Text style={styles.unauthorizedText}>Không có quyền</Text></View>;
  }

  const stats = useMemo(() => {
    const worked = entries.filter((e) => e.status === "worked").length;
    const off = entries.filter((e) => e.status === "off").length;
    const leave = entries.filter((e) => e.status === "leave").length;
    const absent = entries.filter((e) => e.status === "absent").length;
    const totalHours = entries.reduce((s, e) => s + (e.hours ?? 0), 0);
    const totalLate = entries.reduce((s, e) => s + (e.late ?? 0), 0);
    return { worked, off, leave, absent, totalHours, totalLate };
  }, [entries]);

  const exportCsv = async () => {
    const header = ["Ngày", "Trạng thái", "Giờ vào", "Giờ ra", "Số giờ", "Mục tiêu", "Trễ (phút)"];
    const lines = [header.join(",")];
    entries.forEach((e) => lines.push([e.date, STATUS_LABEL[e.status], e.inTime ?? "", e.outTime ?? "", e.hours ?? "", e.target ?? "", e.late ?? ""].join(",")));
    const csv = "\uFEFF" + lines.join("\n");
    try {
      if (Platform.OS === "web") {
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = `cham-cong-${name}-${cursor.m + 1}-${cursor.y}.csv`; a.click();
        URL.revokeObjectURL(url);
        return;
      }
      const file = new File(Paths.cache, `cham-cong-${cursor.m + 1}-${cursor.y}.csv`);
      file.create({ overwrite: true });
      file.write(csv);
      const can = await Sharing.isAvailableAsync();
      if (can) await Sharing.shareAsync(file.uri, { mimeType: "text/csv", dialogTitle: `Bảng chấm công ${name}` });
      else Alert.alert("Đã xuất", `File: ${file.uri}`);
    } catch {
      Alert.alert("Lỗi", "Không thể xuất file");
    }
  };

  const monthLabel = `${String(cursor.m + 1).padStart(2, "0")}/${cursor.y}`;
  const move = (delta: number) => {
    let m = cursor.m + delta;
    let y = cursor.y;
    if (m < 0) { m = 11; y -= 1; }
    if (m > 11) { m = 0; y += 1; }
    setCursor({ y, m });
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}><ChevronLeft size={24} color={Colors.text} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Bảng chấm công</Text>
          <Text style={styles.headerSub}>{name}</Text>
        </View>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}><Home size={22} color={Colors.text} /></TouchableOpacity>
      </View>

      <View style={styles.monthBar}>
        <TouchableOpacity onPress={() => move(-1)} style={styles.monthNav}><ChevronLeftIcon size={20} color={Colors.text} /></TouchableOpacity>
        <Text style={styles.monthText}>Tháng {monthLabel}</Text>
        <TouchableOpacity onPress={() => move(1)} style={styles.monthNav}><ChevronRight size={20} color={Colors.text} /></TouchableOpacity>
      </View>

      <View style={styles.statRow}>
        <Stat color={Colors.success} label="Làm" value={`${stats.worked}`} />
        <Stat color={Colors.textMuted} label="Nghỉ" value={`${stats.off}`} />
        <Stat color={Colors.warning} label="Phép" value={`${stats.leave}`} />
        <Stat color={Colors.danger} label="Vắng" value={`${stats.absent}`} />
      </View>
      <View style={styles.summary}>
        <Text style={styles.summaryText}>Tổng giờ làm: <Text style={styles.summaryValue}>{stats.totalHours}h</Text></Text>
        <Text style={styles.summaryText}>Đi trễ: <Text style={[styles.summaryValue, { color: Colors.warning }]}>{stats.totalLate} phút</Text></Text>
      </View>

      <TouchableOpacity onPress={exportCsv} style={styles.exportBtn}>
        <FileSpreadsheet size={16} color="#fff" />
        <Text style={styles.exportText}>Xuất Excel chấm công</Text>
      </TouchableOpacity>

      <ScrollView contentContainerStyle={styles.list}>
        {entries.map((e) => (
          <View key={e.date} style={styles.row}>
            <Text style={styles.dateText}>{e.date}</Text>
            <View style={[styles.statusPill, statusStyle(e.status)]}>
              {e.status === "worked" ? <CheckCircle size={12} color={Colors.success} /> : e.status === "absent" ? <XCircle size={12} color={Colors.danger} /> : <Clock size={12} color={Colors.warning} />}
              <Text style={[styles.statusPillText, { color: statusColor(e.status) }]}>{STATUS_LABEL[e.status]}</Text>
            </View>
            <View style={{ flex: 1 }}>
              {e.status === "worked" ? (
                <>
                  <Text style={styles.detail}>{e.inTime} → {e.outTime} · {e.hours}h</Text>
                  <Text style={styles.detailMuted}>{e.target}{e.late ? ` · trễ ${e.late}p` : ""}</Text>
                </>
              ) : (
                <Text style={styles.detailMuted}>—</Text>
              )}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function statusColor(s: DayEntry["status"]) {
  if (s === "worked") return Colors.success;
  if (s === "absent") return Colors.danger;
  if (s === "leave") return Colors.warning;
  return Colors.textMuted;
}
function statusStyle(s: DayEntry["status"]) {
  return { backgroundColor: `${statusColor(s)}20` };
}

function Stat({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <View style={[styles.stat, { borderColor: `${color}40` }]}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  unauthorized: { flex: 1, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  unauthorizedText: { color: Colors.danger, fontSize: 16 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 12 },
  iconBtn: { padding: 6 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  headerSub: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  monthBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginHorizontal: 16, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: Colors.surface, borderRadius: 12, borderWidth: 1, borderColor: Colors.border },
  monthNav: { padding: 6 },
  monthText: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  statRow: { flexDirection: "row", gap: 8, paddingHorizontal: 16, marginTop: 12 },
  stat: { flex: 1, backgroundColor: Colors.surface, borderRadius: 12, paddingVertical: 10, alignItems: "center", borderWidth: 1 },
  statValue: { fontSize: 18, fontWeight: "800" as const },
  statLabel: { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  summary: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 24, marginTop: 12 },
  summaryText: { fontSize: 13, color: Colors.textMuted },
  summaryValue: { fontWeight: "800" as const, color: Colors.text },
  exportBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginHorizontal: 16, marginTop: 12, backgroundColor: Colors.success, paddingVertical: 12, borderRadius: 12 },
  exportText: { color: "#fff", fontSize: 13, fontWeight: "700" as const },
  list: { padding: 16, paddingBottom: 24, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, backgroundColor: Colors.surface, borderRadius: 12, borderWidth: 1, borderColor: Colors.border },
  dateText: { fontSize: 13, fontWeight: "700" as const, color: Colors.text, width: 80 },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  statusPillText: { fontSize: 11, fontWeight: "700" as const },
  detail: { fontSize: 12, color: Colors.text, fontWeight: "600" as const },
  detailMuted: { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
});
