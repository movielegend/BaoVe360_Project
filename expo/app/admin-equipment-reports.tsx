import MLWatermark from "@/components/MLWatermark";
import { Colors } from "@/constants/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter } from "expo-router";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Image, Alert, Platform, Modal, TextInput, ActivityIndicator,
  RefreshControl, Dimensions,
} from "react-native";
import {
  ChevronLeft, AlertTriangle, Package, CheckCircle, XCircle,
  Clock, User, Camera, X, ZoomIn, MessageSquare,
} from "lucide-react-native";
import { API } from "@/constants/api";
import TapImage from "@/components/TapImage";
import { getValidImageUri } from "@/utils/helpers";

const { width: SCREEN_W } = Dimensions.get("window");

interface EquipmentReport {
  id: number;
  userId: number;
  equipmentId: string;
  equipmentName: string;
  reportType: "damage" | "lost";
  note: string | null;
  photoUri: string | null;
  status: "pending" | "approved" | "rejected";
  reviewedBy: number | null;
  reviewedAt: string | null;
  createdAt: string;
  userName: string;
  userPhone: string;
}

type FilterType = "all" | "pending" | "approved" | "rejected";

export default function AdminEquipmentReportsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAdmin, isLeader } = useAuth();
  const [reports, setReports] = useState<EquipmentReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [filter, setFilter] = useState<FilterType>("all");
  const [selected, setSelected] = useState<EquipmentReport | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectModalVisible, setRejectModalVisible] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const fetchReports = useCallback(async (silent = false) => {
    if (!user?.token) return;
    try {
      if (!silent) setIsLoading(true);
      const res = await fetch(API.ADMIN.EQUIPMENT_REPORTS, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      if (res.ok) {
        const data: EquipmentReport[] = await res.json();
        setReports(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [user?.token]);

  useFocusEffect(useCallback(() => { fetchReports(); }, [fetchReports]));

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    fetchReports(true);
  }, [fetchReports]);

  const openDetail = (r: EquipmentReport) => {
    setSelected(r);
    setDetailVisible(true);
  };

  const handleApprove = async (r: EquipmentReport) => {
    Alert.alert(
      "Tiếp nhận báo cáo",
      `Xác nhận tiếp nhận báo cáo ${r.reportType === "damage" ? "hư hỏng" : "mất mát"} thiết bị "${r.equipmentName}"?`,
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Tiếp nhận",
          onPress: async () => {
            setIsProcessing(true);
            try {
              const res = await fetch(API.ADMIN.APPROVE_EQUIPMENT_REPORT(r.id), {
                method: "POST",
                headers: { Authorization: `Bearer ${user?.token}` },
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || "Thất bại");
              Alert.alert("Thành công", data.message);
              setDetailVisible(false);
              await fetchReports(true);
            } catch (e: any) {
              Alert.alert("Lỗi", e?.message || "Không thể tiếp nhận");
            } finally {
              setIsProcessing(false);
            }
          },
        },
      ]
    );
  };

  const openRejectModal = (r: EquipmentReport) => {
    setSelected(r);
    setRejectReason("");
    setRejectModalVisible(true);
  };

  const handleReject = async () => {
    if (!selected) return;
    setIsProcessing(true);
    try {
      const res = await fetch(API.ADMIN.REJECT_EQUIPMENT_REPORT(selected.id), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user?.token}`,
        },
        body: JSON.stringify({ reason: rejectReason.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Thất bại");
      Alert.alert("Đã từ chối", data.message);
      setRejectModalVisible(false);
      setDetailVisible(false);
      await fetchReports(true);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Không thể từ chối");
    } finally {
      setIsProcessing(false);
    }
  };

  const getPhotoUrl = (uri: string | null): string | null => {
    if (!uri) return null;
    const clean = uri.trim();
    if (clean.startsWith("http://") || clean.startsWith("https://")) return clean;
    if (clean.startsWith("/uploads")) return `${API.BASE_URL.replace("/api", "")}${clean}`;
    return null;
  };

  const filtered = filter === "all" ? reports : reports.filter((r) => r.status === filter);
  const pendingCount = reports.filter((r) => r.status === "pending").length;

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}>
        <XCircle size={48} color={Colors.danger} />
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MLWatermark />
      {/* Header */}
      <LinearGradient colors={[Colors.secondary, Colors.secondaryDark]} style={[styles.header, { paddingTop: insets.top + 12 }]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft size={24} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Báo cáo tài sản</Text>
          {pendingCount > 0 && (
            <Text style={styles.headerSub}>{pendingCount} báo cáo chờ xử lý</Text>
          )}
        </View>
      </LinearGradient>

      {/* Thống kê */}
      <View style={styles.statsRow}>
        <StatChip label="Tất cả" value={reports.length} color={Colors.textMuted} />
        <StatChip label="Chờ xử lý" value={reports.filter(r => r.status === "pending").length} color={Colors.warning} />
        <StatChip label="Đã tiếp nhận" value={reports.filter(r => r.status === "approved").length} color={Colors.success} />
        <StatChip label="Từ chối" value={reports.filter(r => r.status === "rejected").length} color={Colors.danger} />
      </View>

      {/* Filter tabs */}
      <View style={styles.filterRow}>
        {(["all", "pending", "approved", "rejected"] as FilterType[]).map((f) => (
          <TouchableOpacity
            key={f}
            style={[styles.filterBtn, filter === f && styles.filterBtnActive]}
            onPress={() => setFilter(f)}
          >
            <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>
              {f === "all" ? "Tất cả" : f === "pending" ? "Chờ xử lý" : f === "approved" ? "Đã tiếp nhận" : "Từ chối"}
            </Text>
            {f === "pending" && pendingCount > 0 && (
              <View style={styles.badge}><Text style={styles.badgeText}>{pendingCount}</Text></View>
            )}
          </TouchableOpacity>
        ))}
      </View>

      {/* Danh sách báo cáo */}
      {isLoading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={Colors.secondary} />
          <Text style={styles.loadingText}>Đang tải báo cáo...</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
        >
          {filtered.length === 0 ? (
            <View style={styles.emptyBox}>
              <Package size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>Không có báo cáo nào</Text>
            </View>
          ) : (
            filtered.map((r) => {
              const photoUrl = getPhotoUrl(r.photoUri);
              const isDamage = r.reportType === "damage";
              return (
                <TouchableOpacity key={r.id} style={styles.card} onPress={() => openDetail(r)} activeOpacity={0.85}>
                  {/* Ảnh thumbnail */}
                  {photoUrl ? (
                    <TapImage uri={r.photoUri} style={styles.cardThumb} label="Ảnh báo cáo" />
                  ) : (
                    <View style={[styles.cardThumb, styles.cardThumbEmpty]}>
                      <Camera size={22} color={Colors.textMuted} />
                    </View>
                  )}
                  <View style={{ flex: 1, gap: 4 }}>
                    {/* Loại báo cáo + trạng thái */}
                    <View style={styles.cardTopRow}>
                      <View style={[styles.typeBadge, { backgroundColor: isDamage ? "rgba(244,162,97,0.15)" : "rgba(230,57,70,0.15)" }]}>
                        {isDamage
                          ? <AlertTriangle size={12} color={Colors.warning} />
                          : <Package size={12} color={Colors.danger} />}
                        <Text style={[styles.typeText, { color: isDamage ? Colors.warning : Colors.danger }]}>
                          {isDamage ? "Hư hỏng" : "Mất mát"}
                        </Text>
                      </View>
                      <StatusBadge status={r.status} />
                    </View>
                    {/* Tên thiết bị */}
                    <Text style={styles.equipName} numberOfLines={1}>{r.equipmentName}</Text>
                    {/* Nhân viên báo cáo */}
                    <View style={styles.reporterRow}>
                      <User size={12} color={Colors.textMuted} />
                      <Text style={styles.reporterText}>{r.userName} · {r.userPhone}</Text>
                    </View>
                    {/* Ghi chú */}
                    {r.note ? (
                      <Text style={styles.noteText} numberOfLines={2}>{r.note}</Text>
                    ) : null}
                    {/* Thời gian */}
                    <View style={styles.timeRow}>
                      <Clock size={11} color={Colors.textMuted} />
                      <Text style={styles.timeText}>{new Date(r.createdAt).toLocaleString("vi-VN")}</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>
      )}

      {/* ===== MODAL CHI TIẾT BÁO CÁO ===== */}
      <Modal visible={detailVisible} animationType="slide" transparent onRequestClose={() => setDetailVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            {/* Header modal */}
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chi tiết báo cáo</Text>
              <TouchableOpacity onPress={() => setDetailVisible(false)} style={styles.iconBtn}>
                <X size={22} color={Colors.text} />
              </TouchableOpacity>
            </View>

            {selected && (
              <ScrollView contentContainerStyle={styles.modalBody}>
                {/* Loại + trạng thái */}
                <View style={styles.detailTopRow}>
                  <View style={[styles.typeBadgeLg, {
                    backgroundColor: selected.reportType === "damage"
                      ? "rgba(244,162,97,0.15)" : "rgba(230,57,70,0.15)"
                  }]}>
                    {selected.reportType === "damage"
                      ? <AlertTriangle size={16} color={Colors.warning} />
                      : <Package size={16} color={Colors.danger} />}
                    <Text style={[styles.typeLgText, {
                      color: selected.reportType === "damage" ? Colors.warning : Colors.danger
                    }]}>
                      {selected.reportType === "damage" ? "Hư hỏng" : "Mất mát"}
                    </Text>
                  </View>
                  <StatusBadge status={selected.status} large />
                </View>

                {/* Tên thiết bị */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailLabel}>Thiết bị</Text>
                  <Text style={styles.detailValue}>{selected.equipmentName}</Text>
                  <Text style={styles.detailSub}>Mã: {selected.equipmentId}</Text>
                </View>

                {/* Nhân viên báo cáo */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailLabel}>Nhân viên báo cáo</Text>
                  <View style={styles.reporterCard}>
                    <View style={styles.reporterAvatar}>
                      <User size={20} color={Colors.secondary} />
                    </View>
                    <View>
                      <Text style={styles.detailValue}>{selected.userName}</Text>
                      <Text style={styles.detailSub}>{selected.userPhone}</Text>
                    </View>
                  </View>
                </View>

                {/* Mô tả */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailLabel}>Mô tả tình trạng</Text>
                  <View style={styles.noteBox}>
                    <MessageSquare size={14} color={Colors.textMuted} />
                    <Text style={styles.noteBoxText}>
                      {selected.note?.trim() ? selected.note : "Không có mô tả"}
                    </Text>
                  </View>
                </View>

                {/* Ảnh minh chứng */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailLabel}>Ảnh minh chứng</Text>
                  {getPhotoUrl(selected.photoUri) ? (
                    <TapImage uri={selected.photoUri} style={styles.detailPhoto} showZoomHint label="Ảnh minh chứng" />
                  ) : (
                    <View style={styles.noPhotoBox}>
                      <Camera size={28} color={Colors.textMuted} />
                      <Text style={styles.noPhotoText}>Không có ảnh minh chứng</Text>
                    </View>
                  )}
                </View>

                {/* Thời gian */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailLabel}>Thời gian báo cáo</Text>
                  <Text style={styles.detailValue}>
                    {new Date(selected.createdAt).toLocaleString("vi-VN")}
                  </Text>
                  {selected.reviewedAt && (
                    <Text style={styles.detailSub}>
                      Xử lý lúc: {new Date(selected.reviewedAt).toLocaleString("vi-VN")}
                    </Text>
                  )}
                </View>

                {/* Nút hành động — chỉ hiện khi pending */}
                {selected.status === "pending" && (
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.rejectBtn]}
                      onPress={() => { setDetailVisible(false); openRejectModal(selected); }}
                      disabled={isProcessing}
                    >
                      <XCircle size={18} color={Colors.danger} />
                      <Text style={[styles.actionBtnText, { color: Colors.danger }]}>Từ chối</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.approveBtn]}
                      onPress={() => handleApprove(selected)}
                      disabled={isProcessing}
                    >
                      {isProcessing
                        ? <ActivityIndicator color="#fff" size="small" />
                        : <><CheckCircle size={18} color="#fff" /><Text style={styles.approveBtnText}>Tiếp nhận</Text></>}
                    </TouchableOpacity>
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* ===== MODAL TỪ CHỐI ===== */}
      <Modal visible={rejectModalVisible} animationType="slide" transparent onRequestClose={() => setRejectModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: "50%" }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Từ chối báo cáo</Text>
              <TouchableOpacity onPress={() => setRejectModalVisible(false)} style={styles.iconBtn}>
                <X size={22} color={Colors.text} />
              </TouchableOpacity>
            </View>
            <View style={styles.modalBody}>
              <Text style={styles.detailLabel}>Lý do từ chối (tuỳ chọn)</Text>
              <TextInput
                style={styles.rejectInput}
                placeholder="Nhập lý do từ chối..."
                placeholderTextColor={Colors.textMuted}
                multiline
                numberOfLines={4}
                value={rejectReason}
                onChangeText={setRejectReason}
                textAlignVertical="top"
              />
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={[styles.actionBtn, { flex: 1, borderColor: Colors.border }]}
                  onPress={() => setRejectModalVisible(false)}
                >
                  <Text style={[styles.actionBtnText, { color: Colors.textMuted }]}>Hủy</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.rejectBtnFull]}
                  onPress={handleReject}
                  disabled={isProcessing}
                >
                  {isProcessing
                    ? <ActivityIndicator color="#fff" size="small" />
                    : <><XCircle size={16} color="#fff" /><Text style={styles.approveBtnText}>Xác nhận từ chối</Text></>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ===== HELPER COMPONENTS =====

function StatusBadge({ status, large }: { status: string; large?: boolean }) {
  const cfg = {
    pending:  { bg: "rgba(244,162,97,0.15)",  color: "#F4A261", icon: <Clock size={large ? 14 : 11} color="#F4A261" />,       label: "Chờ xử lý" },
    approved: { bg: "rgba(42,157,143,0.15)",  color: "#2A9D8F", icon: <CheckCircle size={large ? 14 : 11} color="#2A9D8F" />, label: "Đã tiếp nhận" },
    rejected: { bg: "rgba(230,57,70,0.15)",   color: "#E63946", icon: <XCircle size={large ? 14 : 11} color="#E63946" />,     label: "Từ chối" },
  }[status] ?? { bg: "rgba(139,157,184,0.15)", color: Colors.textMuted, icon: null, label: status };

  return (
    <View style={[styles.statusBadge, { backgroundColor: cfg.bg }, large && styles.statusBadgeLg]}>
      {cfg.icon}
      <Text style={[styles.statusText, { color: cfg.color }, large && styles.statusTextLg]}>{cfg.label}</Text>
    </View>
  );
}

function StatChip({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.statChip}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

// ===== STYLES =====
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  unauthorized: { flex: 1, backgroundColor: Colors.background, alignItems: "center", justifyContent: "center", gap: 12 },
  unauthorizedText: { color: Colors.danger, fontSize: 16, fontWeight: "700" as const },

  // Header
  header: {
    flexDirection: "row", alignItems: "center", gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  iconBtn: { padding: 6 },
  headerTitle: { fontSize: 20, fontWeight: "800" as const, color: "#fff" },
  headerSub: { fontSize: 12, color: "rgba(255,255,255,0.85)", marginTop: 1, fontWeight: "600" as const },

  // Stats
  statsRow: { flexDirection: "row", gap: 8, paddingHorizontal: 16, marginBottom: 12 },
  statChip: {
    flex: 1, backgroundColor: Colors.card, borderRadius: 12,
    paddingVertical: 10, alignItems: "center", borderWidth: 1, borderColor: Colors.border,
  },
  statValue: { fontSize: 18, fontWeight: "800" as const },
  statLabel: { fontSize: 10, color: Colors.textMuted, marginTop: 2, fontWeight: "600" as const },

  // Filter
  filterRow: { flexDirection: "row", gap: 6, paddingHorizontal: 16, marginBottom: 12 },
  filterBtn: {
    flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 10, paddingVertical: 8, borderRadius: 20,
    backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border,
  },
  filterBtnActive: { backgroundColor: Colors.secondary, borderColor: Colors.secondary },
  filterText: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const },
  filterTextActive: { color: "#fff" },
  badge: {
    backgroundColor: Colors.warning, borderRadius: 10,
    minWidth: 18, height: 18, alignItems: "center", justifyContent: "center", paddingHorizontal: 4,
  },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "800" as const },

  // List
  loadingBox: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 60, gap: 12 },
  loadingText: { color: Colors.textMuted, fontSize: 14 },
  list: { padding: 16, paddingBottom: 32, gap: 10 },
  emptyBox: { paddingTop: 60, alignItems: "center", gap: 12 },
  emptyText: { color: Colors.textMuted, fontSize: 14 },

  // Card
  card: {
    flexDirection: "row", gap: 12,
    backgroundColor: Colors.card, borderRadius: 18,
    padding: 12, borderWidth: 1, borderColor: Colors.border,
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 5,
  },
  cardThumb: { width: 72, height: 72, borderRadius: 12, backgroundColor: Colors.surface },
  cardThumbEmpty: { alignItems: "center", justifyContent: "center" },
  cardTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  typeBadge: {
    flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
  },
  typeText: { fontSize: 11, fontWeight: "700" as const },
  statusBadge: {
    flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
  },
  statusBadgeLg: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  statusText: { fontSize: 11, fontWeight: "700" as const },
  statusTextLg: { fontSize: 13 },
  equipName: { fontSize: 14, fontWeight: "700" as const, color: Colors.text },
  reporterRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  reporterText: { fontSize: 12, color: Colors.textMuted },
  noteText: { fontSize: 12, color: Colors.textMuted, fontStyle: "italic" as const },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  timeText: { fontSize: 11, color: Colors.textMuted },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: Colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    maxHeight: "92%",
  },
  modalHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  modalTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  modalBody: { padding: 16, gap: 16, paddingBottom: 40 },

  // Detail
  detailTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  typeBadgeLg: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12,
  },
  typeLgText: { fontSize: 14, fontWeight: "700" as const },
  detailSection: { gap: 6 },
  detailLabel: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  detailValue: { fontSize: 16, fontWeight: "700" as const, color: Colors.text },
  detailSub: { fontSize: 12, color: Colors.textMuted },
  reporterCard: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: Colors.card, borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: Colors.border,
  },
  reporterAvatar: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: "rgba(37,99,235,0.12)", alignItems: "center", justifyContent: "center",
  },
  noteBox: {
    flexDirection: "row", gap: 8, alignItems: "flex-start",
    backgroundColor: Colors.card, borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: Colors.border,
  },
  noteBoxText: { flex: 1, fontSize: 14, color: Colors.text, lineHeight: 20 },
  detailPhoto: { width: "100%", height: 240, borderRadius: 14, backgroundColor: Colors.surface },
  zoomHint: {
    position: "absolute", bottom: 10, right: 10,
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20,
  },
  zoomText: { color: "#fff", fontSize: 11, fontWeight: "600" as const },
  noPhotoBox: {
    height: 120, backgroundColor: Colors.card, borderRadius: 14,
    alignItems: "center", justifyContent: "center", gap: 8,
    borderWidth: 1, borderColor: Colors.border,
  },
  noPhotoText: { color: Colors.textMuted, fontSize: 13 },

  // Actions
  actionRow: { flexDirection: "row", gap: 10, marginTop: 8 },
  actionBtn: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 6, paddingVertical: 14, borderRadius: 14, borderWidth: 1, borderColor: Colors.border,
  },
  actionBtnText: { fontSize: 14, fontWeight: "700" as const },
  rejectBtn: { backgroundColor: "rgba(230,57,70,0.1)", borderColor: "rgba(230,57,70,0.3)" },
  rejectBtnFull: { backgroundColor: Colors.danger, borderColor: Colors.danger },
  approveBtn: { backgroundColor: Colors.success, borderColor: Colors.success },
  approveBtnText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },

  // Reject input
  rejectInput: {
    backgroundColor: Colors.surface, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12,
    color: Colors.text, fontSize: 14, borderWidth: 1, borderColor: Colors.border,
    minHeight: 100,
  },

  // Photo fullscreen
  photoModalOverlay: {
    flex: 1, backgroundColor: "rgba(0,0,0,0.95)",
    alignItems: "center", justifyContent: "center",
  },
  photoModalClose: { position: "absolute", top: Platform.OS === "ios" ? 60 : 40, right: 20, zIndex: 10, padding: 8 },
  photoFull: { width: SCREEN_W, height: SCREEN_W * 1.2 },
});
