import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Animated,
  ActivityIndicator,
  Alert,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useAuth } from "@/providers/AuthProvider";
import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import { API } from "@/constants/api";
import {
  CheckCircle,
  Clock,
  AlertTriangle,
  Play,
  Pause,
  ChevronRight,
  ListTodo,
  MapPin,
  Users,
} from "lucide-react-native";
import MLWatermark from "@/components/MLWatermark";

type TaskStatus = "NEW" | "NOT_STARTED" | "IN_PROGRESS" | "PAUSED" | "WAITING" | "EXTENDED" | "COMPLETED" | "OVERDUE" | "CANCELLED";
type Priority = "low" | "normal" | "high" | "urgent";

interface Task {
  id: number;
  title: string;
  description: string | null;
  priority: Priority;
  status: TaskStatus;
  progress: number;
  deadline: string | null;
  scheduledDate: string | null;
  startTime: string | null;
  endTime: string | null;
  sla: string | null;
  locationNote: string | null;
  requiresPhoto: boolean;
  requiresGPS: boolean;
  viewedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  parentTaskId: number | null;
  parentTitle: string | null;
  assignedByName: string | null;
}

type FilterTab = "all" | "active" | "pending" | "done";

const PRIORITY_COLOR: Record<Priority, string> = {
  urgent: "#E63946",
  high: "#F4A261",
  normal: Colors.secondary,
  low: Colors.textMuted,
};

const PRIORITY_LABEL: Record<Priority, string> = {
  urgent: "Khẩn cấp",
  high: "Cao",
  normal: "Bình thường",
  low: "Thấp",
};

const STATUS_COLOR: Record<string, string> = {
  NEW: Colors.textMuted,
  NOT_STARTED: "#8E9CC4",
  IN_PROGRESS: Colors.secondary,
  PAUSED: Colors.warning,
  WAITING: "#F4A261",
  EXTENDED: "#9B59B6",
  COMPLETED: Colors.success,
  OVERDUE: Colors.danger,
  CANCELLED: Colors.textMuted,
};

const STATUS_LABEL: Record<string, string> = {
  NEW: "Mới",
  NOT_STARTED: "Chưa bắt đầu",
  IN_PROGRESS: "Đang làm",
  PAUSED: "Tạm dừng",
  WAITING: "Chờ duyệt",
  EXTENDED: "Đã gia hạn",
  COMPLETED: "Hoàn thành",
  OVERDUE: "Quá hạn",
  CANCELLED: "Đã huỷ",
};

function formatCountdown(deadline: string): { text: string; color: string; overdue: boolean } {
  const diff = new Date(deadline).getTime() - Date.now();
  if (diff <= 0) {
    const over = Math.abs(diff);
    const h = Math.floor(over / 3600000);
    const m = Math.floor((over % 3600000) / 60000);
    return { text: `Quá hạn ${h > 0 ? `${h}g ` : ""}${m}p`, color: Colors.danger, overdue: true };
  }
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  const color = diff < 30 * 60 * 1000 ? Colors.warning : Colors.secondary;
  if (h > 0) return { text: `${h}g ${m}p còn lại`, color, overdue: false };
  return { text: `${m}:${String(s).padStart(2, "0")} còn lại`, color, overdue: false };
}

function TaskCard({ task, onPress, tick }: { task: Task; onPress: () => void; tick: number }) {
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const isNew = !task.viewedAt;

  useEffect(() => {
    if (!isNew) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.15, duration: 600, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [isNew]);

  const countdown = ["COMPLETED", "CANCELLED"].includes(task.status) || !task.deadline
    ? null
    : formatCountdown(task.deadline);

  const priorityColor = PRIORITY_COLOR[task.priority] || Colors.textMuted;
  const statusColor = STATUS_COLOR[task.status] || Colors.textMuted;

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.8}>
      <View style={[styles.priorityBar, { backgroundColor: priorityColor }]} />
      <View style={styles.cardBody}>
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleRow}>
            {isNew && (
              <Animated.View style={[styles.newBadge, { transform: [{ scale: pulseAnim }] }]}>
                <Text style={styles.newBadgeText}>MỚI</Text>
              </Animated.View>
            )}
            <Text style={styles.cardTitle} numberOfLines={2}>{task.title}</Text>
          </View>
          <ChevronRight size={16} color={Colors.textMuted} />
        </View>

        <View style={styles.cardMeta}>
          <View style={[styles.statusChip, { backgroundColor: statusColor + "22" }]}>
            <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
            <Text style={[styles.statusText, { color: statusColor }]}>{STATUS_LABEL[task.status]}</Text>
          </View>
          <View style={[styles.priorityChip, { backgroundColor: priorityColor + "22" }]}>
            <Text style={[styles.priorityText, { color: priorityColor }]}>{PRIORITY_LABEL[task.priority]}</Text>
          </View>
        </View>

        {task.locationNote ? (
          <View style={styles.locationRow}>
            <MapPin size={12} color={Colors.textMuted} />
            <Text style={styles.locationText} numberOfLines={1}>{task.locationNote}</Text>
          </View>
        ) : null}

        <View style={styles.cardFooter}>
          {task.sla ? (
            <View style={styles.footerItem}>
              <Clock size={12} color={Colors.textMuted} />
              <Text style={styles.footerText}>SLA: {task.sla}</Text>
            </View>
          ) : null}
          {countdown ? (
            <View style={styles.footerItem}>
              {countdown.overdue
                ? <AlertTriangle size={12} color={countdown.color} />
                : <Clock size={12} color={countdown.color} />}
              <Text style={[styles.footerText, { color: countdown.color, fontWeight: "700" }]}>
                {countdown.text}
              </Text>
            </View>
          ) : task.status === "COMPLETED" ? (
            <View style={styles.footerItem}>
              <CheckCircle size={12} color={Colors.success} />
              <Text style={[styles.footerText, { color: Colors.success }]}>Hoàn thành</Text>
            </View>
          ) : null}
        </View>

        {task.status === "IN_PROGRESS" && (
          <View style={styles.activeIndicator}>
            <Play size={10} color={Colors.secondary} fill={Colors.secondary} />
            <Text style={styles.activeText}>Đang thực hiện</Text>
          </View>
        )}
        {task.status === "PAUSED" && (
          <View style={[styles.activeIndicator, { backgroundColor: Colors.warning + "22" }]}>
            <Pause size={10} color={Colors.warning} fill={Colors.warning} />
            <Text style={[styles.activeText, { color: Colors.warning }]}>Tạm dừng</Text>
          </View>
        )}
        {task.progress > 0 && task.status !== "COMPLETED" && (
          <View style={{ height: 3, backgroundColor: Colors.border, borderRadius: 2, marginTop: 2 }}>
            <View style={{ height: 3, borderRadius: 2, backgroundColor: Colors.secondary, width: `${task.progress}%` as any }} />
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

export default function TasksScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const isLeader = user?.role === "leader";
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const fetchTasks = useCallback(async (showRefresh = false) => {
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const url = isLeader ? API.LEADER.MY_TASKS : API.TASKS.MY_TASKS();
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${user?.token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setTasks(data);
      }
    } catch (e) {
      console.log("fetch tasks error", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.token, isLeader]);

  useFocusEffect(
    useCallback(() => {
      fetchTasks();
    }, [fetchTasks])
  );

  const filtered = tasks.filter((t) => {
    if (filter === "active") return ["IN_PROGRESS", "PAUSED"].includes(t.status);
    if (filter === "pending") return ["NEW", "NOT_STARTED"].includes(t.status);
    if (filter === "done") return t.status === "COMPLETED";
    return true;
  });

  const stats = {
    total: tasks.length,
    active: tasks.filter((t) => ["IN_PROGRESS", "PAUSED"].includes(t.status)).length,
    pending: tasks.filter((t) => ["NEW", "NOT_STARTED"].includes(t.status)).length,
    done: tasks.filter((t) => t.status === "COMPLETED").length,
    overdue: tasks.filter(
      (t) => !["COMPLETED", "CANCELLED"].includes(t.status) && t.deadline && new Date(t.deadline) < new Date()
    ).length,
  };

  const FILTERS: { key: FilterTab; label: string; count: number }[] = [
    { key: "all", label: "Tất cả", count: stats.total },
    { key: "active", label: "Đang làm", count: stats.active },
    { key: "pending", label: "Chờ xử lý", count: stats.pending },
    { key: "done", label: "Hoàn thành", count: stats.done },
  ];

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient colors={Colors.gradientPrimary} style={styles.header}>
        <Text style={styles.headerTitle}>{isLeader ? "Nhiệm vụ của tôi" : "Công việc của tôi"}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {stats.overdue > 0 && (
            <View style={styles.overdueChip}>
              <AlertTriangle size={12} color={Colors.danger} />
              <Text style={styles.overdueText}>{stats.overdue} quá hạn</Text>
            </View>
          )}
          {isLeader && (
            <TouchableOpacity
              style={styles.leaderBtn}
              onPress={() => router.push("/leader-tasks")}
              activeOpacity={0.8}
            >
              <Users size={14} color={Colors.secondary} />
              <Text style={styles.leaderBtnText}>Đội</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.leaderBtn, { backgroundColor: "#7C3AED20", borderColor: "#7C3AED40" }]}
            onPress={() => router.push(isLeader ? "/work-dashboard" : "/employee-tasks")}
            activeOpacity={0.8}
          >
            <ListTodo size={14} color="#7C3AED" />
            <Text style={[styles.leaderBtnText, { color: "#7C3AED" }]}>CV V2</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>

      <View style={styles.statsRow}>
        <StatBox label="Tổng" value={stats.total} color={Colors.secondary} />
        <StatBox label="Đang làm" value={stats.active} color={Colors.secondary} />
        <StatBox label="Chờ xử lý" value={stats.pending} color={Colors.warning} />
        <StatBox label="Xong" value={stats.done} color={Colors.success} />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {FILTERS.map((f) => (
          <TouchableOpacity
            key={f.key}
            style={[styles.filterTab, filter === f.key && styles.filterTabActive]}
            onPress={() => setFilter(f.key)}
          >
            <Text style={[styles.filterTabText, filter === f.key && styles.filterTabTextActive]}>
              {f.label}
            </Text>
            {f.count > 0 && (
              <View style={[styles.filterCount, filter === f.key && styles.filterCountActive]}>
                <Text style={[styles.filterCountText, filter === f.key && styles.filterCountTextActive]}>
                  {f.count}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Colors.secondary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchTasks(true)}
              tintColor={Colors.secondary}
            />
          }
        >
          {filtered.length === 0 ? (
            <View style={styles.empty}>
              <ListTodo size={48} color={Colors.textMuted} />
              <Text style={styles.emptyTitle}>
                {filter === "all" ? "Chưa có công việc" : "Không có công việc"}
              </Text>
              <Text style={styles.emptySubtitle}>
                {filter === "all"
                  ? isLeader ? "Admin chưa giao nhiệm vụ cho bạn" : "Leader chưa giao việc cho bạn"
                  : "Thay đổi bộ lọc để xem danh sách khác"}
              </Text>
            </View>
          ) : (
            filtered.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                tick={tick}
                onPress={() => router.push(`/task-detail?id=${task.id}`)}
              />
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

function StatBox({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.statBox}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerTitle: { fontSize: 22, fontWeight: "800" as const, color: Colors.textInvert },
  overdueChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: Colors.danger + "22",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  overdueText: { fontSize: 12, color: Colors.danger, fontWeight: "700" as const },
  leaderBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: Colors.secondary + "22",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.secondary + "44",
  },
  leaderBtnText: { fontSize: 12, color: Colors.secondary, fontWeight: "700" as const },
  statsRow: {
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  statBox: {
    flex: 1,
    backgroundColor: Colors.card,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadow.sm,
  },
  statValue: { fontSize: 20, fontWeight: "800" as const },
  statLabel: { fontSize: 10, color: Colors.textMuted, marginTop: 2 },
  filterRow: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  filterTab: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 6,
  },
  filterTabActive: {
    backgroundColor: Colors.secondary + "22",
    borderColor: Colors.secondary,
  },
  filterTabText: { fontSize: 13, color: Colors.textMuted, fontWeight: "600" as const },
  filterTabTextActive: { color: Colors.secondary },
  filterCount: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  filterCountActive: { backgroundColor: Colors.secondary },
  filterCountText: { fontSize: 11, color: Colors.textMuted, fontWeight: "700" as const },
  filterCountTextActive: { color: "#fff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 12, gap: 10, paddingBottom: 24 },
  empty: { alignItems: "center", justifyContent: "center", paddingTop: 60, gap: 12 },
  emptyTitle: { fontSize: 17, fontWeight: "700" as const, color: Colors.text },
  emptySubtitle: { fontSize: 14, color: Colors.textMuted, textAlign: "center" as const },
  card: {
    flexDirection: "row",
    backgroundColor: Colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: "hidden",
    ...Shadow.sm,
  },
  priorityBar: { width: 4 },
  cardBody: { flex: 1, padding: 12, gap: 8 },
  cardHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  cardTitleRow: { flex: 1, flexDirection: "row", alignItems: "flex-start", gap: 6, flexWrap: "wrap" },
  cardTitle: { flex: 1, fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  newBadge: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  newBadgeText: { fontSize: 9, fontWeight: "800" as const, color: "#fff", letterSpacing: 0.5 },
  cardMeta: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  statusChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 11, fontWeight: "700" as const },
  priorityChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  priorityText: { fontSize: 11, fontWeight: "700" as const },
  locationRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  locationText: { fontSize: 12, color: Colors.textMuted, flex: 1 },
  cardFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  footerItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  footerText: { fontSize: 12, color: Colors.textMuted },
  activeIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: Colors.secondary + "22",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    alignSelf: "flex-start",
  },
  activeText: { fontSize: 11, color: Colors.secondary, fontWeight: "700" as const },
});
