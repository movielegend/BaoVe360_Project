import MLWatermark from "@/components/MLWatermark";
import { Colors } from "@/constants/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter, useFocusEffect } from "expo-router";
import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import {
  ChevronLeft,
  Home,
  ScrollText,
  User,
  Clock,
  ChevronDown,
  ChevronUp,
  Globe,
} from "lucide-react-native";
import { API } from "@/constants/api";
import { formatVietnamTime } from "@/utils/helpers";

interface AuditLog {
  id: number;
  actorId: number | null;
  actorRole: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  summary: string | null;
  metadata: Record<string, any> | string | null;
  ip: string | null;
  createdAt: string;
  actorName: string | null;
  actorCode: string | null;
}

interface AuditResponse {
  items: AuditLog[];
  total: number;
  page: number;
  limit: number;
}

// Bộ lọc theo nhóm đối tượng — khớp với `entity` mà backend ghi.
const ENTITY_FILTERS: { key: string | null; label: string }[] = [
  { key: null,                 label: "Tất cả" },
  { key: "User",               label: "Nhân sự" },
  { key: "Payroll",            label: "Lương" },
  { key: "Timesheet",          label: "Chấm công" },
  { key: "SalaryDeduction",    label: "Khấu trừ" },
  { key: "Equipment",          label: "Vật tư" },
  { key: "Shift",              label: "Ca làm" },
  { key: "PendingRegistration",label: "Đăng ký" },
  { key: "ScheduleRequest",    label: "Yêu cầu lịch" },
];

// Màu theo tính chất hành động, để quét nhanh bằng mắt.
function actionColor(action: string): string {
  if (/DELETE|REJECT|UNLOCK/.test(action)) return Colors.danger;
  if (/APPROVE|GENERATE|LOCK|ASSIGN/.test(action)) return Colors.primary;
  if (/UPDATE|ADJUST|STATUS|RESPOND/.test(action)) return Colors.warning;
  return Colors.secondary;
}

const PAGE_SIZE = 30;

export default function AdminAuditLogScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAdmin } = useAuth();

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const fetchLogs = useCallback(
    async (targetPage: number, selectedEntity: string | null, mode: "reset" | "append") => {
      if (!user?.token || !isAdmin) return;
      try {
        if (mode === "append") setIsLoadingMore(true);
        const qs = new URLSearchParams({ page: String(targetPage), limit: String(PAGE_SIZE) });
        if (selectedEntity) qs.set("entity", selectedEntity);
        const res = await fetch(`${API.ADMIN.AUDIT_LOGS}?${qs}`, {
          headers: { Authorization: `Bearer ${user.token}` },
        });
        if (!res.ok) throw new Error("fetch failed");
        const data: AuditResponse = await res.json();
        const items = Array.isArray(data.items) ? data.items : [];
        setTotal(data.total ?? 0);
        setPage(data.page ?? targetPage);
        setLogs((prev) => (mode === "append" ? [...prev, ...items] : items));
      } catch {
        if (mode !== "append") setLogs([]);
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
        setIsRefreshing(false);
      }
    },
    [user?.token, isAdmin]
  );

  // Tải lại mỗi khi màn hình được focus.
  useFocusEffect(
    useCallback(() => {
      setIsLoading(true);
      fetchLogs(1, entity, "reset");
    }, [fetchLogs, entity])
  );

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    fetchLogs(1, entity, "reset");
  }, [fetchLogs, entity]);

  const onSelectEntity = (key: string | null) => {
    if (key === entity) return;
    setEntity(key);
    setExpandedId(null);
    setIsLoading(true);
    setLogs([]);
    fetchLogs(1, key, "reset");
  };

  const loadMore = () => {
    if (isLoadingMore || logs.length >= total) return;
    fetchLogs(page + 1, entity, "append");
  };

  const renderMetadata = (meta: AuditLog["metadata"]) => {
    if (meta == null) return null;
    let text: string;
    try {
      text = typeof meta === "string" ? meta : JSON.stringify(meta, null, 2);
    } catch {
      text = String(meta);
    }
    return (
      <View style={styles.metaBox}>
        <Text style={styles.metaText}>{text}</Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient
        colors={[Colors.secondary, Colors.secondaryDark]}
        style={[styles.header, { paddingTop: insets.top + 12 }]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft size={24} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <ScrollText size={20} color="rgba(255,255,255,0.85)" />
          <Text style={styles.headerTitle}>Nhật ký hệ thống</Text>
        </View>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}>
          <Home size={24} color="#fff" />
        </TouchableOpacity>
      </LinearGradient>

      {/* Bộ lọc theo đối tượng */}
      <ScrollView horizontal style={styles.filterBar} showsHorizontalScrollIndicator={false}>
        {ENTITY_FILTERS.map((f) => {
          const active = f.key === entity;
          return (
            <TouchableOpacity
              key={f.key ?? "all"}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onSelectEntity(f.key)}
            >
              <Text style={[styles.chipText, active && { color: "#fff" }]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />
        }
      >
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={Colors.secondary} />
            <Text style={styles.loadingText}>Đang tải nhật ký...</Text>
          </View>
        ) : logs.length === 0 ? (
          <View style={styles.emptyState}>
            <ScrollText size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có bản ghi nào</Text>
          </View>
        ) : (
          <>
            <Text style={styles.countLabel}>
              {logs.length}/{total} bản ghi
            </Text>
            {logs.map((log) => {
              const color = actionColor(log.action);
              const expanded = expandedId === log.id;
              const hasMeta = log.metadata != null;
              return (
                <TouchableOpacity
                  key={`log-${log.id}`}
                  activeOpacity={hasMeta ? 0.7 : 1}
                  onPress={() => hasMeta && setExpandedId(expanded ? null : log.id)}
                  style={[styles.card, { borderLeftColor: color }]}
                >
                  <View style={styles.cardHeader}>
                    <View style={[styles.actionBadge, { backgroundColor: `${color}15` }]}>
                      <Text style={[styles.actionText, { color }]}>{log.action}</Text>
                    </View>
                    {hasMeta &&
                      (expanded ? (
                        <ChevronUp size={16} color={Colors.textMuted} />
                      ) : (
                        <ChevronDown size={16} color={Colors.textMuted} />
                      ))}
                  </View>

                  {log.summary ? <Text style={styles.summary}>{log.summary}</Text> : null}

                  <View style={styles.metaRow}>
                    <User size={13} color={Colors.textMuted} />
                    <Text style={styles.metaLabel}>
                      {log.actorName
                        ? `${log.actorName}${log.actorCode ? ` · ${log.actorCode}` : ""}`
                        : "Hệ thống"}
                      {log.actorRole ? ` (${log.actorRole})` : ""}
                    </Text>
                  </View>

                  <View style={styles.metaRow}>
                    <Clock size={13} color={Colors.textMuted} />
                    <Text style={styles.metaLabel}>{formatVietnamTime(log.createdAt)}</Text>
                  </View>

                  <View style={styles.metaRow}>
                    <Globe size={13} color={Colors.textMuted} />
                    <Text style={styles.metaLabel}>
                      {log.entity}
                      {log.entityId ? ` #${log.entityId}` : ""}
                      {log.ip ? ` · ${log.ip}` : ""}
                    </Text>
                  </View>

                  {expanded && renderMetadata(log.metadata)}
                </TouchableOpacity>
              );
            })}

            {logs.length < total && (
              <TouchableOpacity style={styles.loadMoreBtn} onPress={loadMore} disabled={isLoadingMore}>
                {isLoadingMore ? (
                  <ActivityIndicator size="small" color={Colors.secondary} />
                ) : (
                  <Text style={styles.loadMoreText}>Tải thêm</Text>
                )}
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>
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
    paddingBottom: 14,
  },
  headerCenter: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1, justifyContent: "center" },
  headerTitle: { fontSize: 18, fontWeight: "800", color: "#fff" },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  filterBar: { paddingHorizontal: 16, paddingTop: 12, marginBottom: 6, maxHeight: 46 },
  chip: {
    backgroundColor: Colors.card,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: { backgroundColor: Colors.secondary, borderColor: Colors.secondary },
  chipText: { fontSize: 13, fontWeight: "700", color: Colors.text },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },
  loadingContainer: { paddingVertical: 48, alignItems: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12 },
  emptyState: { alignItems: "center", paddingVertical: 48 },
  emptyText: { color: Colors.textMuted, marginTop: 12, fontSize: 15 },
  countLabel: {
    fontSize: 12,
    color: Colors.textMuted,
    fontWeight: "600",
    marginBottom: 10,
    marginTop: 4,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    borderLeftWidth: 4,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  actionBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  actionText: { fontSize: 12, fontWeight: "800", letterSpacing: 0.3 },
  summary: { fontSize: 14, fontWeight: "600", color: Colors.text, marginBottom: 8, lineHeight: 20 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  metaLabel: { fontSize: 12, color: Colors.textMuted, flexShrink: 1 },
  metaBox: {
    marginTop: 10,
    backgroundColor: Colors.background,
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  metaText: { fontSize: 12, color: Colors.text, fontFamily: "monospace" },
  loadMoreBtn: {
    marginTop: 6,
    paddingVertical: 12,
    alignItems: "center",
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  loadMoreText: { color: Colors.secondary, fontSize: 14, fontWeight: "700" },
});
