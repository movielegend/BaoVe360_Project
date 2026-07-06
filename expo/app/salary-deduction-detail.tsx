import React, { useState, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Alert, ActivityIndicator,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import {
  fetchDeductionById, respondToDeduction, approveDeduction, rejectDeduction,
  SalaryDeduction, DeductionStatus,
} from "@/services/salaryDeductionService";
import {
  ArrowLeft, AlertTriangle, CheckCircle2, XCircle, MessageSquare, Clock, User,
} from "lucide-react-native";
import { useFocusEffect } from "expo-router";

// ── Status helpers ────────────────────────────────────────────────────────────

const STATUS_META: Record<DeductionStatus, { label: string; color: string }> = {
  PROPOSED:            { label: "Chờ giải trình", color: Colors.warning  },
  EMPLOYEE_RESPONDED:  { label: "Đã giải trình",   color: Colors.info     },
  APPROVED:            { label: "Đã duyệt",         color: Colors.danger   },
  REJECTED:            { label: "Từ chối",           color: Colors.success  },
};

function formatVND(n: number | null | undefined) {
  if (n == null) return "—";
  return `${n.toLocaleString("vi-VN")} ₫`;
}

function formatDate(s: string | null | undefined) {
  if (!s) return "—";
  return new Date(s).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// ── Section ───────────────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={sec.wrap}>
      <Text style={sec.title}>{title}</Text>
      {children}
    </View>
  );
}

function Row({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <View style={sec.row}>
      <Text style={sec.label}>{label}</Text>
      <Text style={[sec.value, danger && { color: Colors.danger, fontWeight: "700" }]}>{value}</Text>
    </View>
  );
}

const sec = StyleSheet.create({
  wrap:  { backgroundColor: Colors.card, borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.sm, ...Shadow.sm },
  title: { fontSize: 13, fontWeight: "700", color: Colors.textMuted, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: Spacing.sm },
  row:   { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  label: { fontSize: 13, color: Colors.textMuted, flex: 1 },
  value: { fontSize: 13, color: Colors.text, fontWeight: "500", flex: 2, textAlign: "right" },
});

// ── Action Panel ──────────────────────────────────────────────────────────────

function EmployeeActionPanel({ item, token, onDone }: { item: SalaryDeduction; token: string; onDone: () => void }) {
  const [response, setResponse] = useState("");
  const [loading,  setLoading]  = useState(false);

  async function submit() {
    if (response.trim().length < 5) {
      Alert.alert("Lỗi", "Giải trình phải có ít nhất 5 ký tự");
      return;
    }
    setLoading(true);
    try {
      await respondToDeduction(token, item.id, response.trim());
      Alert.alert("Thành công", "Đã gửi giải trình");
      onDone();
    } catch (e: any) {
      Alert.alert("Lỗi", e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.actionPanel}>
      <Text style={styles.actionTitle}>Giải trình của bạn</Text>
      <TextInput
        style={styles.textArea}
        multiline
        numberOfLines={4}
        placeholder="Trình bày lý do hoặc giải thích về công việc..."
        placeholderTextColor={Colors.textMuted}
        value={response}
        onChangeText={setResponse}
        textAlignVertical="top"
      />
      <TouchableOpacity
        style={[styles.btn, styles.btnPrimary, loading && styles.btnDisabled]}
        onPress={submit}
        disabled={loading}
      >
        {loading
          ? <ActivityIndicator size="small" color="#fff" />
          : <><MessageSquare size={16} color="#fff" /><Text style={styles.btnText}>Gửi giải trình</Text></>
        }
      </TouchableOpacity>
    </View>
  );
}

function AdminActionPanel({ item, token, onDone }: { item: SalaryDeduction; token: string; onDone: () => void }) {
  const [finalAmount,      setFinalAmount]      = useState(String(item.proposed_amount));
  const [rejectionReason,  setRejectionReason]  = useState("");
  const [loading,          setLoading]          = useState<"approve" | "reject" | null>(null);

  async function approve() {
    const amount = parseFloat(finalAmount);
    if (!amount || amount <= 0) { Alert.alert("Lỗi", "Số tiền không hợp lệ"); return; }
    setLoading("approve");
    try {
      await approveDeduction(token, item.id, amount);
      Alert.alert("Đã duyệt", `Khấu trừ ${amount.toLocaleString("vi-VN")} ₫ đã được phê duyệt.`);
      onDone();
    } catch (e: any) {
      Alert.alert("Lỗi", e.message);
    } finally {
      setLoading(null);
    }
  }

  function confirmApprove() {
    Alert.alert("Xác nhận duyệt", `Duyệt khấu trừ ${parseFloat(finalAmount).toLocaleString("vi-VN")} ₫?`, [
      { text: "Hủy", style: "cancel" },
      { text: "Duyệt", style: "destructive", onPress: approve },
    ]);
  }

  async function reject() {
    if (rejectionReason.trim().length < 5) { Alert.alert("Lỗi", "Lý do từ chối phải có ít nhất 5 ký tự"); return; }
    setLoading("reject");
    try {
      await rejectDeduction(token, item.id, rejectionReason.trim());
      Alert.alert("Đã từ chối", "Đề xuất khấu trừ đã bị từ chối.");
      onDone();
    } catch (e: any) {
      Alert.alert("Lỗi", e.message);
    } finally {
      setLoading(null);
    }
  }

  return (
    <View style={styles.actionPanel}>
      <Text style={styles.actionTitle}>Quyết định của Admin</Text>

      <Text style={styles.inputLabel}>Số tiền xác nhận (₫)</Text>
      <TextInput
        style={styles.input}
        keyboardType="numeric"
        value={finalAmount}
        onChangeText={setFinalAmount}
        placeholderTextColor={Colors.textMuted}
      />

      <TouchableOpacity
        style={[styles.btn, styles.btnDanger, loading && styles.btnDisabled]}
        onPress={confirmApprove}
        disabled={!!loading}
      >
        {loading === "approve"
          ? <ActivityIndicator size="small" color="#fff" />
          : <><CheckCircle2 size={16} color="#fff" /><Text style={styles.btnText}>Duyệt khấu trừ</Text></>
        }
      </TouchableOpacity>

      <Text style={[styles.inputLabel, { marginTop: Spacing.md }]}>Lý do từ chối</Text>
      <TextInput
        style={styles.textArea}
        multiline
        numberOfLines={3}
        placeholder="Lý do không duyệt..."
        placeholderTextColor={Colors.textMuted}
        value={rejectionReason}
        onChangeText={setRejectionReason}
        textAlignVertical="top"
      />

      <TouchableOpacity
        style={[styles.btn, styles.btnOutline, loading && styles.btnDisabled]}
        onPress={reject}
        disabled={!!loading}
      >
        {loading === "reject"
          ? <ActivityIndicator size="small" color={Colors.textMuted} />
          : <><XCircle size={16} color={Colors.textMuted} /><Text style={[styles.btnText, { color: Colors.textMuted }]}>Từ chối</Text></>
        }
      </TouchableOpacity>
    </View>
  );
}

// ── Screen ────────────────────────────────────────────────────────────────────

export default function SalaryDeductionDetailScreen() {
  const { user, isAdmin } = useAuth();
  const { id }   = useLocalSearchParams<{ id: string }>();
  const insets   = useSafeAreaInsets();
  const router   = useRouter();

  const [item,    setItem]    = useState<SalaryDeduction | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.token || !id) return;
    setLoading(true);
    try {
      const data = await fetchDeductionById(user.token, Number(id));
      setItem(data);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [user?.token, id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={Colors.danger} /></View>;
  if (error || !item) return (
    <View style={styles.center}>
      <AlertTriangle size={40} color={Colors.danger} />
      <Text style={styles.errorText}>{error ?? "Không tìm thấy"}</Text>
      <TouchableOpacity style={[styles.btn, styles.btnPrimary, { marginTop: Spacing.md }]} onPress={() => router.back()}>
        <Text style={styles.btnText}>Quay lại</Text>
      </TouchableOpacity>
    </View>
  );

  const sm = STATUS_META[item.status];
  const authToken = user?.token ?? "";
  const isEmployee = String(user?.id) === String(item.employee_id);
  const canRespond = !!authToken && isEmployee && item.status === "PROPOSED";
  const canAdmin   = !!authToken && isAdmin && (item.status === "PROPOSED" || item.status === "EMPLOYEE_RESPONDED");

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <ArrowLeft size={22} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerText}>Chi tiết khấu trừ #{item.id}</Text>
        <View style={[styles.statusBadge, { backgroundColor: sm.color + "20" }]}>
          <Text style={[styles.statusBadgeText, { color: sm.color }]}>{sm.label}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Overview */}
        <Section title="Tổng quan">
          <Row label="Công việc"       value={`[${item.work_item_code}] ${item.work_item_title}`} />
          <Row label="Nhân viên"       value={item.employee_name} />
          <Row label="Đề xuất bởi"     value={item.proposed_by_name} />
          <Row label="Số tiền đề xuất" value={formatVND(item.proposed_amount)} danger />
          <Row label="Ngày đề xuất"    value={formatDate(item.proposed_at)} />
        </Section>

        {/* Reason */}
        <View style={[sec.wrap]}>
          <Text style={sec.title}>Lý do</Text>
          <Text style={styles.bodyText}>{item.reason}</Text>
        </View>

        {/* Employee response */}
        {item.employee_response ? (
          <View style={[sec.wrap]}>
            <Text style={sec.title}>Giải trình của nhân viên</Text>
            <Text style={styles.bodyText}>{item.employee_response}</Text>
            <Text style={styles.dateSmall}>{formatDate(item.responded_at)}</Text>
          </View>
        ) : item.status === "PROPOSED" && !isEmployee ? (
          <View style={[sec.wrap, { backgroundColor: Colors.warningLight }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Clock size={14} color={Colors.warning} />
              <Text style={{ fontSize: 13, color: Colors.warning }}>Chờ nhân viên giải trình</Text>
            </View>
          </View>
        ) : null}

        {/* Decision */}
        {(item.status === "APPROVED" || item.status === "REJECTED") && (
          <Section title="Quyết định">
            <Row label="Quyết định bởi" value={item.approved_by_name ?? "—"} />
            <Row label="Ngày quyết định" value={formatDate(item.approved_at)} />
            {item.status === "APPROVED" && (
              <Row label="Số tiền cuối cùng" value={formatVND(item.final_amount)} danger />
            )}
            {item.status === "REJECTED" && item.rejection_reason && (
              <>
                <Text style={[sec.label, { marginTop: Spacing.xs }]}>Lý do từ chối</Text>
                <Text style={styles.bodyText}>{item.rejection_reason}</Text>
              </>
            )}
          </Section>
        )}

        {/* Payroll notice */}
        <View style={[sec.wrap, { backgroundColor: Colors.surface }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <AlertTriangle size={13} color={Colors.textMuted} />
            <Text style={{ fontSize: 11, color: Colors.textMuted, flex: 1 }}>
              Kết nối bảng lương chờ xác nhận HR/pháp lý. Khấu trừ chưa tự động trừ vào lương tháng.
            </Text>
          </View>
        </View>

        {/* Action panels */}
        {canRespond && (
          <EmployeeActionPanel item={item} token={authToken} onDone={load} />
        )}
        {canAdmin && (
          <AdminActionPanel item={item} token={authToken} onDone={load} />
        )}
      </ScrollView>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: Colors.background },
  center:       { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.lg },
  errorText:    { fontSize: 14, color: Colors.danger, marginTop: Spacing.sm, textAlign: "center" },

  header:       { flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.divider },
  headerText:   { flex: 1, fontSize: 17, fontWeight: "700", color: Colors.text },
  statusBadge:  { paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.full },
  statusBadgeText: { fontSize: 12, fontWeight: "700" },

  content:      { padding: Spacing.md, paddingBottom: 40 },

  bodyText:     { fontSize: 14, color: Colors.text, lineHeight: 20 },
  dateSmall:    { fontSize: 11, color: Colors.textMuted, marginTop: Spacing.xs },

  actionPanel:  { backgroundColor: Colors.card, borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.sm, ...Shadow.sm },
  actionTitle:  { fontSize: 15, fontWeight: "700", color: Colors.text, marginBottom: Spacing.sm },

  inputLabel:   { fontSize: 13, fontWeight: "600", color: Colors.textMuted, marginBottom: 4 },
  input:        { borderWidth: 1, borderColor: Colors.divider, borderRadius: Radius.sm, padding: Spacing.sm, fontSize: 14, color: Colors.text, backgroundColor: Colors.surface, marginBottom: Spacing.sm },
  textArea:     { borderWidth: 1, borderColor: Colors.divider, borderRadius: Radius.sm, padding: Spacing.sm, fontSize: 14, color: Colors.text, backgroundColor: Colors.surface, minHeight: 80, marginBottom: Spacing.sm },

  btn:          { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.xs, paddingVertical: Spacing.sm, borderRadius: Radius.md, marginTop: Spacing.xs },
  btnPrimary:   { backgroundColor: Colors.secondary },
  btnDanger:    { backgroundColor: Colors.danger },
  btnOutline:   { borderWidth: 1, borderColor: Colors.divider, backgroundColor: Colors.surface },
  btnDisabled:  { opacity: 0.5 },
  btnText:      { fontSize: 14, fontWeight: "700", color: "#fff" },
});
