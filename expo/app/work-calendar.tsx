import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { Colors } from "@/constants/theme";
import { API } from "@/constants/api";
import {
  ArrowLeft, CalendarDays, ChevronLeft, ChevronRight,
  AlertTriangle, Clock, CheckCircle2,
} from "lucide-react-native";

// ── Types ──────────────────────────────────────────────────────────

interface CalendarItem {
  id: number;
  itemCode: string;
  title: string;
  itemType: string;
  priority: string;
  status: string;
  deadline: string;
  progress: number;
  slaBreached: boolean;
  isOverdue: boolean;
  assignedToName: string | null;
  departmentName: string | null;
  departmentColor: string | null;
}

interface CalendarData {
  month: string;
  byDate: Record<string, CalendarItem[]>;
}

// ── Constants ──────────────────────────────────────────────────────

const PRIORITY_COLOR: Record<string, string> = {
  CRITICAL: "#E63946", HIGH: "#F4A261", MEDIUM: Colors.secondary, LOW: Colors.textMuted,
};
const STATUS_TERMINAL = new Set(["COMPLETED", "CLOSED", "CANCELLED"]);
const WEEKDAY_LABELS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

// ── Mini Calendar Grid ──────────────────────────────────────────────

function MiniCalendar({
  year, month, byDate, selectedDate, onSelectDate,
}: {
  year: number; month: number;
  byDate: Record<string, CalendarItem[]>;
  selectedDate: string | null;
  onSelectDate: (d: string) => void;
}) {
  // month is 1-based
  const firstDay = new Date(year, month - 1, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(year, month, 0).getDate();
  const todayStr = new Date().toISOString().slice(0, 10);

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <View style={calStyles.grid}>
      {/* Weekday headers */}
      {WEEKDAY_LABELS.map(lbl => (
        <View key={lbl} style={calStyles.dayHeader}>
          <Text style={calStyles.dayHeaderText}>{lbl}</Text>
        </View>
      ))}

      {cells.map((day, idx) => {
        if (!day) return <View key={`e${idx}`} style={calStyles.dayCell} />;
        const dateStr = `${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
        const items   = byDate[dateStr] || [];
        const isToday    = dateStr === todayStr;
        const isSelected = dateStr === selectedDate;
        const hasItems   = items.length > 0;
        const hasOverdue = items.some(it => it.isOverdue);

        return (
          <TouchableOpacity
            key={dateStr}
            style={[
              calStyles.dayCell,
              isSelected && calStyles.dayCellSelected,
              isToday    && !isSelected && calStyles.dayCellToday,
            ]}
            onPress={() => onSelectDate(dateStr)}
            activeOpacity={0.7}
          >
            <Text style={[
              calStyles.dayNum,
              isSelected && { color: "#fff", fontWeight: "800" },
              isToday && !isSelected && { color: Colors.secondary, fontWeight: "800" },
            ]}>{day}</Text>
            {hasItems && (
              <View style={[calStyles.dot, hasOverdue ? calStyles.dotRed : calStyles.dotBlue]} />
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const calStyles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 8, paddingBottom: 8 },
  dayHeader: { width: `${100 / 7}%` as `${number}%`, alignItems: "center", paddingVertical: 6 },
  dayHeaderText: { fontSize: 11, fontWeight: "700", color: Colors.textMuted },
  dayCell: {
    width: `${100 / 7}%` as `${number}%`,
    aspectRatio: 1, alignItems: "center", justifyContent: "center",
    borderRadius: 100, paddingVertical: 2,
  },
  dayCellSelected: { backgroundColor: Colors.secondary },
  dayCellToday:    { backgroundColor: Colors.secondary + "20" },
  dayNum: { fontSize: 13, color: Colors.text },
  dot: { width: 4, height: 4, borderRadius: 2, marginTop: 1 },
  dotBlue: { backgroundColor: Colors.secondary },
  dotRed:  { backgroundColor: "#E63946" },
});

// ── Item Row ────────────────────────────────────────────────────────

function AgendaItem({ item, onPress }: { item: CalendarItem; onPress: () => void }) {
  const pColor = PRIORITY_COLOR[item.priority] || Colors.textMuted;
  const deptColor = item.departmentColor || Colors.secondary;
  const isTerminal = STATUS_TERMINAL.has(item.status);

  return (
    <TouchableOpacity style={styles.agendaRow} onPress={onPress} activeOpacity={0.85}>
      {/* Left priority bar */}
      <View style={[styles.priorityBar, { backgroundColor: pColor }]} />

      <View style={{ flex: 1, gap: 4 }}>
        <View style={styles.rowTop}>
          <Text style={styles.rowCode}>{item.itemCode}</Text>
          {item.slaBreached && <AlertTriangle size={12} color="#E63946" />}
          {isTerminal && <CheckCircle2 size={12} color={Colors.success} />}
        </View>
        <Text style={styles.rowTitle} numberOfLines={2}>{item.title}</Text>
        <View style={styles.rowMeta}>
          {item.departmentName && (
            <View style={[styles.deptTag, { borderColor: deptColor + "50" }]}>
              <View style={[styles.deptDot, { backgroundColor: deptColor }]} />
              <Text style={[styles.deptText, { color: deptColor }]}>{item.departmentName}</Text>
            </View>
          )}
          {item.assignedToName && (
            <Text style={styles.assignee}>{item.assignedToName}</Text>
          )}
        </View>
        {item.progress > 0 && (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${item.progress}%` as `${number}%` }]} />
          </View>
        )}
      </View>

      <View style={styles.timeCol}>
        <Clock size={11} color={item.isOverdue && !isTerminal ? "#E63946" : Colors.textMuted} />
        <Text style={[styles.timeText, item.isOverdue && !isTerminal && { color: "#E63946" }]}>
          {new Date(item.deadline).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

// ── Screen ─────────────────────────────────────────────────────────

export default function WorkCalendarScreen() {
  const { user } = useAuth();
  const router   = useRouter();
  const insets   = useSafeAreaInsets();
  const token    = user?.token;

  const now = new Date();
  const [year,  setYear]  = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1); // 1-based
  const [data,       setData]       = useState<CalendarData | null>(null);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(now.toISOString().slice(0, 10));

  const authHeader = { Authorization: `Bearer ${token}` };
  const monthStr = `${year}-${String(month).padStart(2, "0")}`;

  const load = useCallback(async () => {
    try {
      const res  = await fetch(`${API.V2.DASHBOARD.CALENDAR}?month=${monthStr}`, { headers: authHeader });
      const json = await res.json();
      if (res.ok) setData(json);
    } catch (e) {
      console.warn("Calendar load error:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, monthStr]);

  useEffect(() => { setLoading(true); load(); }, [monthStr]);
  const onRefresh = useCallback(() => { setRefreshing(true); load(); }, [load]);

  function prevMonth() {
    if (month === 1) { setYear(y => y - 1); setMonth(12); }
    else setMonth(m => m - 1);
    setSelectedDate(null);
  }
  function nextMonth() {
    if (month === 12) { setYear(y => y + 1); setMonth(1); }
    else setMonth(m => m + 1);
    setSelectedDate(null);
  }

  const byDate = data?.byDate || {};

  // Items to show in agenda: selected date, or all in month sorted by date
  const agendaItems: { dateLabel: string; items: CalendarItem[] }[] = [];
  if (selectedDate) {
    const its = byDate[selectedDate] || [];
    if (its.length > 0) agendaItems.push({ dateLabel: selectedDate, items: its });
  } else {
    const sorted = Object.entries(byDate).sort(([a], [b]) => a.localeCompare(b));
    for (const [d, its] of sorted) agendaItems.push({ dateLabel: d, items: its });
  }

  function fmtDateLabel(dateStr: string) {
    const d = new Date(dateStr);
    return d.toLocaleDateString("vi-VN", { weekday: "short", day: "2-digit", month: "long" });
  }

  const totalMonth = Object.values(byDate).flat().length;
  const overdueMonth = Object.values(byDate).flat().filter(it => it.isOverdue).length;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <ArrowLeft size={22} color={Colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <CalendarDays size={20} color={Colors.secondary} />
          <Text style={styles.headerText}>Lịch công việc</Text>
        </View>
      </View>

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
        showsVerticalScrollIndicator={false}
      >
        {/* Month navigator */}
        <View style={styles.monthNav}>
          <TouchableOpacity onPress={prevMonth} hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}>
            <ChevronLeft size={22} color={Colors.text} />
          </TouchableOpacity>
          <Text style={styles.monthLabel}>
            Tháng {month}/{year}
          </Text>
          <TouchableOpacity onPress={nextMonth} hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}>
            <ChevronRight size={22} color={Colors.text} />
          </TouchableOpacity>
        </View>

        {/* Stats row */}
        {!loading && (
          <View style={styles.statsRow}>
            <View style={styles.statPill}>
              <Text style={styles.statVal}>{totalMonth}</Text>
              <Text style={styles.statLbl}>công việc</Text>
            </View>
            {overdueMonth > 0 && (
              <View style={[styles.statPill, { backgroundColor: "#E6394615" }]}>
                <AlertTriangle size={12} color="#E63946" />
                <Text style={[styles.statVal, { color: "#E63946" }]}>{overdueMonth}</Text>
                <Text style={[styles.statLbl, { color: "#E63946" }]}>quá hạn</Text>
              </View>
            )}
          </View>
        )}

        {/* Mini calendar */}
        <View style={styles.calendarCard}>
          {loading ? (
            <ActivityIndicator size="small" color={Colors.secondary} style={{ paddingVertical: 40 }} />
          ) : (
            <MiniCalendar
              year={year} month={month}
              byDate={byDate}
              selectedDate={selectedDate}
              onSelectDate={(d) => setSelectedDate(prev => prev === d ? null : d)}
            />
          )}
        </View>

        {/* Agenda */}
        {!loading && (
          <View style={styles.agenda}>
            {selectedDate && (
              <TouchableOpacity onPress={() => setSelectedDate(null)} style={styles.clearSel}>
                <Text style={styles.clearSelText}>Hiển thị tất cả tháng</Text>
              </TouchableOpacity>
            )}

            {agendaItems.length === 0 ? (
              <View style={styles.empty}>
                <CalendarDays size={36} color={Colors.textMuted} />
                <Text style={styles.emptyText}>
                  {selectedDate ? "Không có việc ngày này" : "Không có deadline trong tháng này"}
                </Text>
              </View>
            ) : (
              agendaItems.map(({ dateLabel, items }) => (
                <View key={dateLabel} style={styles.agendaGroup}>
                  <Text style={styles.agendaDateLabel}>{fmtDateLabel(dateLabel)}</Text>
                  {items.map(item => (
                    <AgendaItem
                      key={item.id}
                      item={item}
                      onPress={() => router.push(`/work-item-detail?id=${item.id}`)}
                    />
                  ))}
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

// ── Styles ─────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  header: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 14,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border,
    gap: 14,
  },
  headerTitle: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerText:  { fontSize: 18, fontWeight: "700", color: Colors.text },

  // Month nav
  monthNav: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingVertical: 14,
  },
  monthLabel: { fontSize: 17, fontWeight: "700", color: Colors.text },

  // Stats
  statsRow: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  statPill: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: Colors.surface, borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 5,
  },
  statVal: { fontSize: 14, fontWeight: "700", color: Colors.text },
  statLbl: { fontSize: 11, color: Colors.textMuted },

  // Calendar card
  calendarCard: {
    marginHorizontal: 12, backgroundColor: Colors.card,
    borderRadius: 16, borderWidth: 1, borderColor: Colors.border,
    overflow: "hidden", marginBottom: 12,
  },

  // Agenda
  agenda: { paddingHorizontal: 12, paddingBottom: 40, gap: 16 },

  clearSel: { alignSelf: "center", paddingVertical: 4 },
  clearSelText: { fontSize: 12, color: Colors.secondary, fontWeight: "600" },

  agendaGroup: { gap: 8 },
  agendaDateLabel: {
    fontSize: 12, fontWeight: "700", color: Colors.secondary,
    textTransform: "uppercase", letterSpacing: 0.5, paddingLeft: 4,
  },

  agendaRow: {
    flexDirection: "row", alignItems: "flex-start",
    backgroundColor: Colors.card, borderRadius: 12,
    borderWidth: 1, borderColor: Colors.border,
    padding: 12, gap: 10,
  },
  priorityBar: { width: 4, alignSelf: "stretch", borderRadius: 2, flexShrink: 0 },

  rowTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  rowCode: { fontSize: 11, color: Colors.textMuted, fontFamily: "monospace" },
  rowTitle:{ fontSize: 14, fontWeight: "600", color: Colors.text, lineHeight: 19 },

  rowMeta: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  deptTag: { flexDirection: "row", alignItems: "center", gap: 3, borderWidth: 1, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 2 },
  deptDot: { width: 5, height: 5, borderRadius: 3 },
  deptText:{ fontSize: 10, fontWeight: "600" },
  assignee:{ fontSize: 11, color: Colors.textMuted },

  progressTrack: { height: 3, backgroundColor: Colors.surface, borderRadius: 2, overflow: "hidden", marginTop: 2 },
  progressFill:  { height: 3, backgroundColor: Colors.secondary, borderRadius: 2 },

  timeCol: { alignItems: "center", gap: 2, paddingTop: 2, flexShrink: 0 },
  timeText:{ fontSize: 11, color: Colors.textMuted, fontWeight: "600" },

  empty: { alignItems: "center", paddingTop: 40, gap: 10 },
  emptyText: { fontSize: 14, color: Colors.textMuted },
});
