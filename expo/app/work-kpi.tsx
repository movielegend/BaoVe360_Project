import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Alert,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { Colors } from "@/constants/theme";
import { API } from "@/constants/api";
import {
  ArrowLeft, BarChart2, Building2, Users, User,
  TrendingUp, Star, AlertTriangle, RotateCcw, CheckCircle2,
  Download, ChevronLeft, ChevronRight,
} from "lucide-react-native";
import { downloadAsync, cacheDirectory, documentDirectory } from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";

// ── Types ─────────────────────────────────────────────────────────

interface DeptKPI {
  id: number;
  deptName: string;
  deptColor: string | null;
  total: number;
  completed: number;
  inProgress: number;
  pendingReview: number;
  rework: number;
  completionRate: number;
  avgScore: number | null;
  slaBreached: number;
  overdueCount: number;
}

interface LeaderKPI {
  id: number;
  name: string;
  userCode: string;
  deptName: string | null;
  deptColor: string | null;
  totalAssigned: number;
  completed: number;
  inProgress: number;
  completionRate: number;
  avgScore: number | null;
  deptTasksCreated: number;
}

interface EmployeeKPI {
  id: number;
  name: string;
  userCode: string;
  deptName: string | null;
  deptColor: string | null;
  totalAssigned: number;
  completed: number;
  inProgress: number;
  rework: number;
  completionRate: number;
  avgScore: number | null;
}

interface UserKPI {
  user: {
    id: number;
    fullName: string;
    userCode: string;
    role: string;
    deptName: string | null;
    deptColor: string | null;
  };
  summary: {
    total: number;
    completed: number;
    inProgress: number;
    waiting: number;
    rework: number;
    cancelled: number;
    avgScore: number | null;
    completionRate: number;
  };
  byType: Record<string, { cnt: number; completed: number }>;
  recentCompleted: { id: number; itemCode: string; title: string; status: string; reviewScore: number | null; completedAt: string }[];
}

// ── Helpers ────────────────────────────────────────────────────────

const ROLE_LABEL: Record<string, string> = {
  admin: "Quản trị", leader: "Lãnh đạo", employee: "Nhân viên",
};
const TYPE_LABEL: Record<string, string> = {
  MANAGEMENT: "Ban quản lý", DEPARTMENT: "Phòng ban", REQUEST: "Liên phòng",
};

function RateBar({ pct, color }: { pct: number; color: string }) {
  return (
    <View style={rateBarStyle.track}>
      <View style={[rateBarStyle.fill, { width: `${Math.min(pct, 100)}%` as `${number}%`, backgroundColor: color }]} />
    </View>
  );
}
const rateBarStyle = StyleSheet.create({
  track: { height: 6, backgroundColor: Colors.surface, borderRadius: 3, overflow: "hidden", flex: 1 },
  fill:  { height: 6, borderRadius: 3 },
});

function StarScore({ score }: { score: number | null }) {
  if (!score) return <Text style={styles.metaValue}>—</Text>;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
      <Star size={14} color="#F59E0B" fill="#F59E0B" />
      <Text style={[styles.metaValue, { color: "#F59E0B" }]}>{Number(score).toFixed(1)}</Text>
    </View>
  );
}

// ── Dept Tab ──────────────────────────────────────────────────────

function DeptTab({ data }: { data: DeptKPI[] }) {
  if (!data.length) return <Empty />;
  return (
    <>
      {data.map((d, i) => {
        const color = d.deptColor || Colors.secondary;
        const rate  = Number(d.completionRate) || 0;
        return (
          <View key={d.id} style={[styles.card, i === 0 && styles.cardFirst]}>
            <View style={styles.cardHeader}>
              <View style={[styles.rankBadge, { backgroundColor: color + "25" }]}>
                <Text style={[styles.rankText, { color }]}>{i + 1}</Text>
              </View>
              <View style={[styles.deptDot, { backgroundColor: color }]} />
              <Text style={styles.cardName}>{d.deptName}</Text>
              <Text style={[styles.rateLabel, { color }]}>{rate.toFixed(0)}%</Text>
            </View>

            <View style={styles.rateRow}>
              <RateBar pct={rate} color={color} />
            </View>

            <View style={styles.metaGrid}>
              <MetaCell icon={<TrendingUp size={13} color={Colors.secondary} />} label="Tổng" value={d.total} />
              <MetaCell icon={<CheckCircle2 size={13} color={Colors.success} />} label="Hoàn thành" value={d.completed} />
              <MetaCell icon={<Star size={13} color="#F59E0B" />} label="Điểm TB" value={<StarScore score={d.avgScore} />} />
              {d.overdueCount > 0 && (
                <MetaCell icon={<AlertTriangle size={13} color={Colors.danger} />} label="Quá hạn" value={d.overdueCount} highlight />
              )}
              {d.rework > 0 && (
                <MetaCell icon={<RotateCcw size={13} color={Colors.danger} />} label="Làm lại" value={d.rework} highlight />
              )}
              {d.slaBreached > 0 && (
                <MetaCell icon={<AlertTriangle size={13} color={Colors.danger} />} label="Vi phạm SLA" value={d.slaBreached} highlight />
              )}
            </View>
          </View>
        );
      })}
    </>
  );
}

// ── Leader Tab ────────────────────────────────────────────────────

function LeaderTab({ data }: { data: LeaderKPI[] }) {
  if (!data.length) return <Empty />;
  return (
    <>
      {data.map((l, i) => {
        const color = l.deptColor || Colors.secondary;
        const rate  = Number(l.completionRate) || 0;
        return (
          <View key={l.id} style={[styles.card, i === 0 && styles.cardFirst]}>
            <View style={styles.cardHeader}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{(l.name || l.userCode).charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardName}>{l.name || l.userCode}</Text>
                {l.deptName && (
                  <View style={styles.deptTag}>
                    <View style={[styles.deptDot, { backgroundColor: color }]} />
                    <Text style={[styles.deptTagText, { color }]}>{l.deptName}</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.rateLabel, { color: rateColor(rate) }]}>{rate.toFixed(0)}%</Text>
            </View>

            <View style={styles.rateRow}>
              <RateBar pct={rate} color={rateColor(rate)} />
            </View>

            <View style={styles.metaGrid}>
              <MetaCell label="Được giao"     value={l.totalAssigned} />
              <MetaCell label="Hoàn thành"    value={l.completed} />
              <MetaCell label="Đang làm"      value={l.inProgress} />
              <MetaCell label="Việc phòng ban" value={l.deptTasksCreated} />
              <MetaCell label="Điểm TB"       value={<StarScore score={l.avgScore} />} />
            </View>
          </View>
        );
      })}
    </>
  );
}

// ── Employee Tab ──────────────────────────────────────────────────

function EmployeeTab({ data }: { data: EmployeeKPI[] }) {
  if (!data.length) return <Empty />;
  return (
    <>
      {data.map((e, i) => {
        const color = e.deptColor || Colors.textMuted;
        const rate  = Number(e.completionRate) || 0;
        return (
          <View key={e.id} style={[styles.card, i === 0 && styles.cardFirst]}>
            <View style={styles.cardHeader}>
              <View style={[styles.avatar, { backgroundColor: color + "25" }]}>
                <Text style={[styles.avatarText, { color }]}>{(e.name || e.userCode).charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardName}>{e.name || e.userCode}</Text>
                {e.deptName && (
                  <View style={styles.deptTag}>
                    <View style={[styles.deptDot, { backgroundColor: color }]} />
                    <Text style={[styles.deptTagText, { color }]}>{e.deptName}</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.rateLabel, { color: rateColor(rate) }]}>{rate.toFixed(0)}%</Text>
            </View>

            <View style={styles.rateRow}>
              <RateBar pct={rate} color={rateColor(rate)} />
            </View>

            <View style={styles.metaGrid}>
              <MetaCell label="Được giao"  value={e.totalAssigned} />
              <MetaCell label="Hoàn thành" value={e.completed} />
              <MetaCell label="Đang làm"   value={e.inProgress} />
              <MetaCell label="Điểm TB"    value={<StarScore score={e.avgScore} />} />
              {e.rework > 0 && <MetaCell label="Làm lại" value={e.rework} highlight />}
            </View>
          </View>
        );
      })}
    </>
  );
}

// ── User Detail View ──────────────────────────────────────────────

function UserDetailView({ data }: { data: UserKPI }) {
  const { user: u, summary: s, byType, recentCompleted } = data;
  const rate  = Number(s.completionRate) || 0;
  const color = u.deptColor || Colors.secondary;

  return (
    <>
      {/* Profile card */}
      <View style={styles.profileCard}>
        <View style={[styles.profileAvatar, { backgroundColor: color + "30" }]}>
          <Text style={[styles.profileAvatarText, { color }]}>{(u.fullName || u.userCode).charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.profileName}>{u.fullName || u.userCode}</Text>
          <Text style={styles.profileMeta}>{u.userCode} · {ROLE_LABEL[u.role] || u.role}</Text>
          {u.deptName && (
            <View style={styles.deptTag}>
              <View style={[styles.deptDot, { backgroundColor: color }]} />
              <Text style={[styles.deptTagText, { color }]}>{u.deptName}</Text>
            </View>
          )}
        </View>
      </View>

      {/* KPI summary */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Tổng quan</Text>
        <View style={styles.kpiRow}>
          <Text style={styles.kpiRateVal}>{rate.toFixed(0)}%</Text>
          <Text style={styles.kpiRateLabel}>Hoàn thành</Text>
        </View>
        <View style={styles.rateRow}>
          <RateBar pct={rate} color={rateColor(rate)} />
        </View>

        <View style={styles.metaGrid}>
          <MetaCell label="Tổng"        value={s.total} />
          <MetaCell label="Hoàn thành"  value={s.completed} />
          <MetaCell label="Đang làm"    value={s.inProgress} />
          <MetaCell label="Chờ xem xét" value={s.waiting} />
          {s.rework    > 0 && <MetaCell label="Làm lại"  value={s.rework}    highlight />}
          {s.cancelled > 0 && <MetaCell label="Đã hủy"   value={s.cancelled} />}
          <MetaCell label="Điểm TB" value={<StarScore score={s.avgScore} />} />
        </View>
      </View>

      {/* By type */}
      {Object.keys(byType).length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Theo loại công việc</Text>
          {Object.entries(byType).map(([type, stat]) => {
            const typeRate = stat.cnt > 0 ? Math.round((stat.completed / stat.cnt) * 100) : 0;
            return (
              <View key={type} style={styles.typeRow}>
                <Text style={styles.typeLabel}>{TYPE_LABEL[type] || type}</Text>
                <View style={styles.typeRight}>
                  <Text style={styles.typeCount}>{stat.completed}/{stat.cnt}</Text>
                  <RateBar pct={typeRate} color={Colors.secondary} />
                  <Text style={styles.typePct}>{typeRate}%</Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Recent completed */}
      {recentCompleted.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Hoàn thành gần đây</Text>
          {recentCompleted.map(it => (
            <View key={it.id} style={styles.recentRow}>
              <CheckCircle2 size={16} color={Colors.success} />
              <View style={{ flex: 1 }}>
                <Text style={styles.recentTitle} numberOfLines={1}>{it.title}</Text>
                <Text style={styles.recentCode}>{it.itemCode}</Text>
              </View>
              {it.reviewScore != null && <StarScore score={it.reviewScore} />}
            </View>
          ))}
        </View>
      )}
    </>
  );
}

// ── Shared sub-components ─────────────────────────────────────────

function MetaCell({ icon, label, value, highlight }: {
  icon?: React.ReactNode;
  label: string;
  value: number | React.ReactNode;
  highlight?: boolean;
}) {
  return (
    <View style={styles.metaCell}>
      {icon && <View style={{ marginBottom: 2 }}>{icon}</View>}
      <Text style={[styles.metaValue, highlight && { color: Colors.danger, fontWeight: "700" }]}>
        {typeof value === "number" ? value : value}
      </Text>
      <Text style={styles.metaLabel}>{label}</Text>
    </View>
  );
}

function Empty() {
  return (
    <View style={styles.empty}>
      <BarChart2 size={40} color={Colors.textMuted} />
      <Text style={styles.emptyText}>Không có dữ liệu</Text>
    </View>
  );
}

function rateColor(pct: number) {
  if (pct >= 80) return Colors.success;
  if (pct >= 50) return Colors.secondary;
  if (pct >= 20) return Colors.warning;
  return Colors.danger;
}

// ── Tabs config ───────────────────────────────────────────────────

const TABS = [
  { key: "dept",     label: "Phòng ban", icon: Building2 },
  { key: "leaders",  label: "Lãnh đạo",  icon: Users     },
  { key: "employee", label: "Nhân viên", icon: User      },
] as const;
type TabKey = typeof TABS[number]["key"];

// ── Screen ────────────────────────────────────────────────────────

export default function WorkKPIScreen() {
  const { user } = useAuth();
  const router   = useRouter();
  const insets   = useSafeAreaInsets();
  const token    = user?.token;
  const { userId } = useLocalSearchParams<{ userId?: string }>();
  const targetUserId = userId ? parseInt(userId) : null;

  const now = new Date();
  const [tab, setTab]               = useState<TabKey>("dept");
  const [depts,     setDepts]       = useState<DeptKPI[]>([]);
  const [leaders,   setLeaders]     = useState<LeaderKPI[]>([]);
  const [employees, setEmployees]   = useState<EmployeeKPI[]>([]);
  const [userKPI,   setUserKPI]     = useState<UserKPI | null>(null);
  const [loading,   setLoading]     = useState(true);
  const [refreshing,setRefreshing]  = useState(false);
  const [exporting, setExporting]   = useState(false);
  const [exportYear,  setExportYear]  = useState(now.getFullYear());
  const [exportMonth, setExportMonth] = useState(now.getMonth() + 1);

  const authHeader = { Authorization: `Bearer ${token}` };
  const exportMonthStr = `${exportYear}-${String(exportMonth).padStart(2, "0")}`;

  function prevExportMonth() {
    if (exportMonth === 1) { setExportYear(y => y - 1); setExportMonth(12); }
    else setExportMonth(m => m - 1);
  }
  function nextExportMonth() {
    const nowY = new Date().getFullYear(), nowM = new Date().getMonth() + 1;
    if (exportYear === nowY && exportMonth === nowM) return;
    if (exportMonth === 12) { setExportYear(y => y + 1); setExportMonth(1); }
    else setExportMonth(m => m + 1);
  }

  const handleExport = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const url  = API.V2.EXPORT.KPI(exportMonthStr);
      const dir  = cacheDirectory ?? documentDirectory ?? "";
      const dest = dir + `kpi-${exportMonthStr}.xlsx`;
      const dl   = await downloadAsync(url, dest, { headers: authHeader });
      if (dl.status !== 200) { Alert.alert("Lỗi", "Không thể tải file. Vui lòng thử lại."); return; }
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(dl.uri, {
          mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          dialogTitle: `Báo cáo KPI tháng ${exportMonth}/${exportYear}`,
        });
      } else {
        Alert.alert("Thành công", `File đã lưu tại: ${dl.uri}`);
      }
    } catch (e: unknown) {
      console.warn("Export error:", e);
      Alert.alert("Lỗi", "Không thể xuất file.");
    } finally {
      setExporting(false);
    }
  }, [exporting, exportMonthStr, token]);

  const load = useCallback(async () => {
    try {
      if (targetUserId) {
        const res  = await fetch(API.V2.KPI.USER(targetUserId), { headers: authHeader });
        const json = await res.json();
        if (res.ok) setUserKPI(json);
      } else {
        const [dr, lr, er] = await Promise.all([
          fetch(API.V2.KPI.DEPARTMENTS, { headers: authHeader }),
          fetch(API.V2.KPI.LEADERS,     { headers: authHeader }),
          fetch(API.V2.KPI.EMPLOYEES,   { headers: authHeader }),
        ]);
        const [dj, lj, ej] = await Promise.all([dr.json(), lr.json(), er.json()]);
        if (dr.ok) setDepts(dj);
        if (lr.ok) setLeaders(lj);
        if (er.ok) setEmployees(ej);
      }
    } catch (e: unknown) {
      console.warn("KPI load error:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, targetUserId]);

  useEffect(() => { load(); }, [load]);
  const onRefresh = useCallback(() => { setRefreshing(true); load(); }, [load]);

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={Colors.secondary} /></View>;
  }

  // User detail mode
  if (targetUserId) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <ArrowLeft size={22} color={Colors.text} />
          </TouchableOpacity>
          <View style={styles.headerTitle}>
            <BarChart2 size={20} color={Colors.secondary} />
            <Text style={styles.headerText}>KPI cá nhân</Text>
          </View>
        </View>
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
          showsVerticalScrollIndicator={false}
        >
          {userKPI ? <UserDetailView data={userKPI} /> : <Empty />}
        </ScrollView>
      </View>
    );
  }

  // Tab mode
  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <ArrowLeft size={22} color={Colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <BarChart2 size={20} color={Colors.secondary} />
          <Text style={styles.headerText}>Báo cáo KPI</Text>
        </View>
      </View>

      {/* Tab bar + export row */}
      <View style={styles.tabBar}>
        {TABS.map(t => {
          const active = tab === t.key;
          const Icon   = t.icon;
          return (
            <TouchableOpacity key={t.key} style={[styles.tab, active && styles.tabActive]} onPress={() => setTab(t.key)}>
              <Icon size={15} color={active ? Colors.secondary : Colors.textMuted} />
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Export bar */}
      <View style={styles.exportBar}>
        <TouchableOpacity onPress={prevExportMonth} hitSlop={{ top: 6, bottom: 6, left: 10, right: 10 }}>
          <ChevronLeft size={18} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.exportMonthLabel}>T{exportMonth}/{exportYear}</Text>
        <TouchableOpacity onPress={nextExportMonth} hitSlop={{ top: 6, bottom: 6, left: 10, right: 10 }}>
          <ChevronRight size={18} color={Colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }} />
        <TouchableOpacity style={styles.exportBtn} onPress={handleExport} disabled={exporting}>
          {exporting
            ? <ActivityIndicator size={14} color={Colors.secondary} />
            : <Download size={14} color={Colors.secondary} />
          }
          <Text style={styles.exportBtnText}>{exporting ? "Đang xuất..." : "Xuất Excel"}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
        showsVerticalScrollIndicator={false}
      >
        {tab === "dept"     && <DeptTab     data={depts}     />}
        {tab === "leaders"  && <LeaderTab   data={leaders}   />}
        {tab === "employee" && <EmployeeTab data={employees} />}
      </ScrollView>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center:    { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: Colors.background },

  header: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 14,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerTitle: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 14 },
  headerText:  { fontSize: 18, fontWeight: "700", color: Colors.text },

  tabBar: {
    flexDirection: "row", backgroundColor: Colors.card,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  tab: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 5, paddingVertical: 12,
    borderBottomWidth: 2, borderBottomColor: "transparent",
  },
  tabActive:     { borderBottomColor: Colors.secondary },
  tabText:       { fontSize: 13, color: Colors.textMuted, fontWeight: "500" },
  tabTextActive: { color: Colors.secondary, fontWeight: "700" },

  content: { padding: 16, gap: 12 },

  // Cards
  card: {
    backgroundColor: Colors.card, borderRadius: 12,
    padding: 16, borderWidth: 1, borderColor: Colors.border, gap: 10,
  },
  cardFirst: { borderColor: Colors.secondary + "40" },

  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  rankBadge:  { width: 28, height: 28, borderRadius: 14, justifyContent: "center", alignItems: "center" },
  rankText:   { fontSize: 13, fontWeight: "800" },
  cardName:   { flex: 1, fontSize: 15, fontWeight: "700", color: Colors.text },
  rateLabel:  { fontSize: 17, fontWeight: "800" },
  rateRow:    { flexDirection: "row", alignItems: "center", gap: 8 },

  deptDot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },

  // Avatar
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.secondary + "25",
    justifyContent: "center", alignItems: "center", flexShrink: 0,
  },
  avatarText: { fontSize: 16, fontWeight: "700", color: Colors.secondary },

  deptTag:     { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 },
  deptTagText: { fontSize: 11, fontWeight: "600" },

  // Meta grid
  metaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  metaCell: {
    minWidth: 72, backgroundColor: Colors.surface,
    borderRadius: 8, padding: 8, alignItems: "center", gap: 2,
  },
  metaValue: { fontSize: 15, fontWeight: "700", color: Colors.text },
  metaLabel: { fontSize: 10, color: Colors.textMuted, fontWeight: "500" },

  // Section title
  sectionTitle: { fontSize: 13, fontWeight: "700", color: Colors.textMuted },

  // KPI rate display
  kpiRow:       { alignItems: "center", gap: 2 },
  kpiRateVal:   { fontSize: 40, fontWeight: "800", color: Colors.text },
  kpiRateLabel: { fontSize: 13, color: Colors.textMuted },

  // Type breakdown
  typeRow:   { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  typeLabel: { fontSize: 13, color: Colors.text, width: 100 },
  typeRight: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  typeCount: { fontSize: 12, color: Colors.textMuted, width: 36, textAlign: "right" },
  typePct:   { fontSize: 12, fontWeight: "700", color: Colors.secondary, width: 34, textAlign: "right" },

  // Profile card
  profileCard: {
    flexDirection: "row", alignItems: "center", gap: 14,
    backgroundColor: Colors.card, borderRadius: 12,
    padding: 16, borderWidth: 1, borderColor: Colors.border,
  },
  profileAvatar:     { width: 56, height: 56, borderRadius: 28, justifyContent: "center", alignItems: "center" },
  profileAvatarText: { fontSize: 22, fontWeight: "800" },
  profileName:       { fontSize: 17, fontWeight: "700", color: Colors.text },
  profileMeta:       { fontSize: 12, color: Colors.textMuted, marginTop: 2 },

  // Recent completed
  recentRow:  { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  recentTitle:{ flex: 1, fontSize: 14, color: Colors.text, fontWeight: "500" },
  recentCode: { fontSize: 11, color: Colors.textMuted, fontFamily: "monospace" },

  empty:     { justifyContent: "center", alignItems: "center", paddingTop: 60, gap: 10 },
  emptyText: { fontSize: 14, color: Colors.textMuted },

  // Export bar
  exportBar: {
    flexDirection: "row", alignItems: "center", gap: 8,
    paddingHorizontal: 14, paddingVertical: 8,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  exportMonthLabel: { fontSize: 13, fontWeight: "700", color: Colors.text, minWidth: 64, textAlign: "center" },
  exportBtn: {
    flexDirection: "row", alignItems: "center", gap: 5,
    paddingHorizontal: 12, paddingVertical: 7,
    borderRadius: 8, borderWidth: 1, borderColor: Colors.secondary,
  },
  exportBtnText: { fontSize: 12, fontWeight: "700", color: Colors.secondary },
});
