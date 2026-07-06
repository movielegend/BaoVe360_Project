import React, { useCallback, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator,
  RefreshControl, Alert, Modal, TextInput, KeyboardAvoidingView, Platform,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { useAuth } from "@/providers/AuthProvider";
import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import { API } from "@/constants/api";
import MLWatermark from "@/components/MLWatermark";
import Badge from "@/components/ui/Badge";
import {
  ChevronLeft, ChevronRight, Home, RefreshCw, Lock, CheckCircle2, Clock, X,
} from "lucide-react-native";

// ── Types ────────────────────────────────────────────────────────────────

interface TimesheetSummaryRow {
  userId: number;
  fullName: string;
  userCode: string;
  departmentName: string | null;
  dayCount: number;
  lockedCount: number;
  approvedCount: number;
  draftCount: number;
  totalMinutes: number;
}

interface TimesheetDayRow {
  id: number;
  workDate: string;
  totalMinutes: number;
  otMinutes: number;
  nightMinutes: number;
  lateMinutes: number;
  earlyMinutes: number;
  adjustedMinutes: number | null;
  adjustmentReason: string | null;
  status: "draft" | "approved" | "locked";
}

function fmtHours(minutes: number) {
  return (minutes / 60).toFixed(1) + "h";
}

function statusOf(row: TimesheetSummaryRow): "draft" | "approved" | "locked" {
  if (row.dayCount === 0) return "draft";
  if (row.lockedCount === row.dayCount) return "locked";
  if (row.draftCount === 0) return "approved";
  return "draft";
}

const STATUS_META = {
  draft:    { label: "Chưa duyệt", variant: "warning" as const },
  approved: { label: "Đã duyệt",   variant: "info"    as const },
  locked:   { label: "Đã khóa",    variant: "success" as const },
};

// ── Screen ───────────────────────────────────────────────────────────────

export default function AdminTimesheetReviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAdmin } = useAuth();

  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear]   = useState(now.getFullYear());
  const monthYear = `${String(month).padStart(2, "0")}/${year}`;

  const [rows, setRows]           = useState<TimesheetSummaryRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isLocking, setIsLocking]       = useState(false);

  const [detailVisible, setDetailVisible] = useState(false);
  const [detailUser, setDetailUser]       = useState<TimesheetSummaryRow | null>(null);
  const [dayRows, setDayRows]             = useState<TimesheetDayRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [isApproving, setIsApproving]     = useState(false);

  const [adjustTarget, setAdjustTarget] = useState<TimesheetDayRow | null>(null);
  const [adjustValue, setAdjustValue]   = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [isAdjusting, setIsAdjusting]   = useState(false);

  const fetchSummary = useCallback(async (showLoader = true) => {
    if (!user?.token) return;
    if (showLoader) setIsLoading(true);
    try {
      const res = await fetch(API.V2.TIMESHEET.LIST(monthYear), {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      const data = await res.json();
      if (res.ok) setRows(data.rows || []);
    } catch (e) {
      console.error("Lỗi tải bảng chấm công:", e);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [user?.token, monthYear]);

  useFocusEffect(useCallback(() => { fetchSummary(); }, [fetchSummary]));

  const prevMonth = () => { if (month === 1) { setMonth(12); setYear((y) => y - 1); } else setMonth((m) => m - 1); };
  const nextMonth = () => {
    const nowY = new Date().getFullYear(), nowM = new Date().getMonth() + 1;
    if (year === nowY && month === nowM) return;
    if (month === 12) { setMonth(1); setYear((y) => y + 1); } else setMonth((m) => m + 1);
  };

  const handleGenerate = async () => {
    if (!user?.token) return;
    setIsGenerating(true);
    try {
      const res = await fetch(API.V2.TIMESHEET.GENERATE, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${user.token}` },
        body: JSON.stringify({ monthYear }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể sinh dữ liệu chấm công");
      Alert.alert("Thành công", data.message || "Đã sinh dữ liệu chấm công");
      fetchSummary(false);
    } catch (e: any) {
      Alert.alert("Lỗi", e.message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleLockAll = async () => {
    if (!user?.token) return;
    Alert.alert("Khóa chấm công", `Khóa toàn bộ chấm công đã duyệt của tháng ${monthYear}? Sau khi khóa mới có thể tính lương.`, [
      { text: "Hủy", style: "cancel" },
      {
        text: "Khóa", style: "destructive", onPress: async () => {
          setIsLocking(true);
          try {
            const res = await fetch(API.V2.TIMESHEET.LOCK, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${user.token}` },
              body: JSON.stringify({ monthYear }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Không thể khóa chấm công");
            Alert.alert("Thành công", data.message);
            fetchSummary(false);
          } catch (e: any) {
            Alert.alert("Lỗi", e.message);
          } finally {
            setIsLocking(false);
          }
        },
      },
    ]);
  };

  const openDetail = async (row: TimesheetSummaryRow) => {
    if (!user?.token) return;
    setDetailUser(row);
    setDetailVisible(true);
    setDetailLoading(true);
    try {
      const res = await fetch(API.V2.TIMESHEET.USER(row.userId, monthYear), {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      const data = await res.json();
      if (res.ok) setDayRows(data.rows || []);
    } catch (e) {
      console.error("Lỗi tải chi tiết chấm công:", e);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleApprove = async () => {
    if (!user?.token || !detailUser) return;
    setIsApproving(true);
    try {
      const res = await fetch(API.V2.TIMESHEET.APPROVE, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${user.token}` },
        body: JSON.stringify({ userId: detailUser.userId, monthYear }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể duyệt");
      Alert.alert("Thành công", data.message);
      openDetail(detailUser);
      fetchSummary(false);
    } catch (e: any) {
      Alert.alert("Lỗi", e.message);
    } finally {
      setIsApproving(false);
    }
  };

  const openAdjust = (row: TimesheetDayRow) => {
    setAdjustTarget(row);
    setAdjustValue(String(row.adjustedMinutes ?? row.totalMinutes));
    setAdjustReason("");
  };

  const submitAdjust = async () => {
    if (!user?.token || !adjustTarget) return;
    const minutes = parseInt(adjustValue, 10);
    if (isNaN(minutes) || minutes < 0) { Alert.alert("Lỗi", "Số phút không hợp lệ"); return; }
    if (adjustReason.trim().length < 5) { Alert.alert("Lỗi", "Lý do điều chỉnh phải có ít nhất 5 ký tự"); return; }
    setIsAdjusting(true);
    try {
      const res = await fetch(API.V2.TIMESHEET.ADJUST(adjustTarget.id), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${user.token}` },
        body: JSON.stringify({ adjustedMinutes: minutes, reason: adjustReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể điều chỉnh");
      setAdjustTarget(null);
      if (detailUser) openDetail(detailUser);
      fetchSummary(false);
    } catch (e: any) {
      Alert.alert("Lỗi", e.message);
    } finally {
      setIsAdjusting(false);
    }
  };

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient colors={[Colors.secondary, Colors.secondaryDark]} style={[styles.header, { paddingTop: insets.top + 12 }]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}><ChevronLeft size={24} color="#fff" /></TouchableOpacity>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={styles.headerTitle}>Duyệt chấm công</Text>
          <Text style={styles.headerSubtitle}>Tháng {monthYear}</Text>
        </View>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.iconBtn}><Home size={22} color="#fff" /></TouchableOpacity>
      </LinearGradient>

      <View style={styles.monthBar}>
        <TouchableOpacity onPress={prevMonth} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}><ChevronLeft size={18} color={Colors.text} /></TouchableOpacity>
        <Text style={styles.monthLabel}>Tháng {monthYear}</Text>
        <TouchableOpacity onPress={nextMonth} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}><ChevronRight size={18} color={Colors.text} /></TouchableOpacity>
      </View>

      <View style={styles.actionRow}>
        <TouchableOpacity style={styles.generateBtn} onPress={handleGenerate} disabled={isGenerating}>
          {isGenerating ? <ActivityIndicator color="#fff" size="small" /> : <><RefreshCw size={16} color="#fff" /><Text style={styles.generateText}>Sinh dữ liệu</Text></>}
        </TouchableOpacity>
        {isAdmin && (
          <TouchableOpacity style={styles.lockBtn} onPress={handleLockAll} disabled={isLocking}>
            {isLocking ? <ActivityIndicator color={Colors.secondary} size="small" /> : <><Lock size={16} color={Colors.secondary} /><Text style={styles.lockText}>Khóa tháng</Text></>}
          </TouchableOpacity>
        )}
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}><ActivityIndicator size="large" color={Colors.secondary} /></View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchSummary(false); }} tintColor={Colors.secondary} />}
        >
          {rows.length === 0 ? (
            <Text style={styles.emptyText}>Chưa có dữ liệu chấm công cho tháng này. Bấm "Sinh dữ liệu" để tạo.</Text>
          ) : rows.map((row) => {
            const st = STATUS_META[statusOf(row)];
            return (
              <TouchableOpacity key={row.userId} style={styles.card} onPress={() => openDetail(row)} activeOpacity={0.75}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{row.fullName}</Text>
                    <Text style={styles.code}>{row.userCode}{row.departmentName ? ` · ${row.departmentName}` : ""}</Text>
                  </View>
                  <Badge label={st.label} variant={st.variant} size="sm" />
                </View>
                <View style={styles.cardMeta}>
                  <Text style={styles.metaText}>{row.dayCount} ngày công · {fmtHours(row.totalMinutes)}</Text>
                  <Text style={styles.metaSub}>{row.draftCount} chưa duyệt · {row.approvedCount} đã duyệt · {row.lockedCount} đã khóa</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* Detail modal — per-day breakdown + approve */}
      <Modal visible={detailVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{detailUser?.fullName}</Text>
              <TouchableOpacity onPress={() => setDetailVisible(false)}><X size={22} color={Colors.text} /></TouchableOpacity>
            </View>
            {detailLoading ? (
              <View style={styles.loadingContainer}><ActivityIndicator size="large" color={Colors.secondary} /></View>
            ) : (
              <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
                {dayRows.map((d) => {
                  const st = STATUS_META[d.status];
                  const effective = d.adjustedMinutes ?? d.totalMinutes;
                  return (
                    <TouchableOpacity
                      key={d.id}
                      style={styles.dayRow}
                      disabled={d.status === "locked"}
                      onPress={() => openAdjust(d)}
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.dayDate}>{d.workDate.slice(0, 10)}</Text>
                        {d.adjustedMinutes != null && (
                          <Text style={styles.dayAdjusted}>Đã điều chỉnh: {d.adjustmentReason}</Text>
                        )}
                      </View>
                      <Text style={styles.dayMinutes}>{fmtHours(effective)}</Text>
                      <Badge label={st.label} variant={st.variant} size="sm" />
                    </TouchableOpacity>
                  );
                })}
                {dayRows.length === 0 && <Text style={styles.emptyText}>Chưa có dữ liệu ngày công</Text>}
              </ScrollView>
            )}
            {detailUser && detailUser.draftCount > 0 && (
              <TouchableOpacity style={styles.approveBtn} onPress={handleApprove} disabled={isApproving}>
                {isApproving ? <ActivityIndicator color="#fff" size="small" /> : <><CheckCircle2 size={18} color="#fff" /><Text style={styles.approveText}>Duyệt tháng này</Text></>}
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>

      {/* Adjust modal — override a single day's minutes */}
      <Modal visible={!!adjustTarget} animationType="fade" transparent>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <View style={styles.adjustCard}>
            <Text style={styles.modalTitle}>Điều chỉnh công ngày {adjustTarget?.workDate.slice(0, 10)}</Text>
            <Text style={styles.fieldLabel}>Số phút công</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={adjustValue}
              onChangeText={setAdjustValue}
              placeholderTextColor={Colors.textMuted}
            />
            <Text style={styles.fieldLabel}>Lý do điều chỉnh</Text>
            <TextInput
              style={[styles.input, { height: 80, textAlignVertical: "top" }]}
              multiline
              value={adjustReason}
              onChangeText={setAdjustReason}
              placeholder="VD: quên checkout, lỗi GPS..."
              placeholderTextColor={Colors.textMuted}
            />
            <View style={styles.adjustActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setAdjustTarget(null)}>
                <Text style={styles.cancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={submitAdjust} disabled={isAdjusting}>
                {isAdjusting ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.saveText}>Lưu</Text>}
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: Spacing.sm }}>
              <Clock size={12} color={Colors.textMuted} />
              <Text style={styles.hintText}>Gốc tính từ chấm công: {adjustTarget ? fmtHours(adjustTarget.totalMinutes) : ""}</Text>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingBottom: 14 },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: "#fff" },
  headerSubtitle: { fontSize: 13, color: "rgba(255,255,255,0.75)", marginTop: 2 },

  monthBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.md, paddingVertical: Spacing.sm },
  monthLabel: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },

  actionRow: { flexDirection: "row", gap: 10, paddingHorizontal: Spacing.md, marginBottom: Spacing.sm },
  generateBtn: { flex: 1, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: Colors.secondary, paddingVertical: 12, borderRadius: Radius.md },
  generateText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
  lockBtn: { flex: 1, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: Colors.secondaryLight, borderWidth: 1, borderColor: Colors.secondary, paddingVertical: 12, borderRadius: Radius.md },
  lockText: { color: Colors.secondary, fontSize: 14, fontWeight: "700" as const },

  loadingContainer: { padding: 48, alignItems: "center" },
  scroll: { padding: Spacing.md, paddingBottom: 32, gap: 10 },
  emptyText: { color: Colors.textMuted, textAlign: "center", padding: 24, fontSize: 13 },

  card: { backgroundColor: Colors.card, borderRadius: Radius.lg, padding: 14, borderWidth: 1, borderColor: Colors.border, ...Shadow.xs, marginBottom: 10 },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  name: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  code: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  cardMeta: { gap: 2 },
  metaText: { fontSize: 13, fontWeight: "600" as const, color: Colors.text },
  metaSub: { fontSize: 11, color: Colors.textMuted },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalCard: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "85%" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle: { fontSize: 16, fontWeight: "800" as const, color: Colors.text },

  dayRow: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: Colors.surface, borderRadius: Radius.md, padding: 12 },
  dayDate: { fontSize: 13, fontWeight: "600" as const, color: Colors.text },
  dayAdjusted: { fontSize: 11, color: Colors.warning, marginTop: 2 },
  dayMinutes: { fontSize: 13, fontWeight: "700" as const, color: Colors.text },

  approveBtn: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: Colors.success, margin: 16, paddingVertical: 14, borderRadius: Radius.md },
  approveText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },

  adjustCard: { backgroundColor: Colors.card, borderRadius: 20, margin: 16, padding: 16, gap: 4 },
  fieldLabel: { fontSize: 12, fontWeight: "600" as const, color: Colors.textMuted, marginTop: Spacing.sm, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: Colors.text },
  adjustActions: { flexDirection: "row", gap: 10, marginTop: Spacing.md },
  cancelBtn: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border },
  cancelText: { color: Colors.textMuted, fontSize: 14, fontWeight: "700" as const },
  saveBtn: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: Radius.md, backgroundColor: Colors.secondary },
  saveText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
  hintText: { fontSize: 11, color: Colors.textMuted },
});
