import React, { useState, useEffect } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, Modal, FlatList,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import { API } from "@/constants/api";
import { proposeDeduction } from "@/services/salaryDeductionService";
import { ArrowLeft, AlertTriangle, Send, X, CheckCircle2 } from "lucide-react-native";

interface EmpOption { id: number; fullName: string; userCode: string; }

export default function SalaryDeductionProposeScreen() {
  const { user } = useAuth();
  const insets   = useSafeAreaInsets();
  const router   = useRouter();

  // Can be pre-filled from work-item-detail navigation
  const params = useLocalSearchParams<{
    workItemId?: string;
    employeeId?: string;
    workItemTitle?: string;
    employeeName?: string;
  }>();

  const [workItemId,     setWorkItemId]     = useState(params.workItemId ?? "");
  const [employeeId,     setEmployeeId]     = useState(params.employeeId ?? "");
  const [empName,        setEmpName]        = useState(params.employeeName ?? "");
  const [employees,      setEmployees]      = useState<EmpOption[]>([]);
  const [showEmpPicker,  setShowEmpPicker]  = useState(false);
  const [reason,         setReason]         = useState("");
  const [proposedAmount, setProposedAmount] = useState("");
  const [loading,        setLoading]        = useState(false);

  // Danh sách nhân viên để chọn theo tên (bỏ qua nếu đã pre-fill từ màn công việc)
  useEffect(() => {
    if (params.employeeName || !user?.token) return;
    fetch(API.ADMIN.USERS, { headers: { Authorization: `Bearer ${user.token}` } })
      .then(r => (r.ok ? r.json() : []))
      .then(d => setEmployees(Array.isArray(d) ? d.filter((u: any) => u.role !== "admin") : []))
      .catch(() => {});
  }, [user?.token, params.employeeName]);

  async function submit() {
    const token = user?.token;
    const wiId  = parseInt(workItemId, 10);
    const empId = parseInt(employeeId, 10);
    const amount = parseFloat(proposedAmount);

    if (!token) { Alert.alert("Lỗi", "Phiên đăng nhập không hợp lệ"); return; }
    if (!wiId  || wiId  <= 0) { Alert.alert("Lỗi", "ID công việc không hợp lệ");   return; }
    if (!empId || empId <= 0) { Alert.alert("Lỗi", "ID nhân viên không hợp lệ");  return; }
    if (reason.trim().length < 10)  { Alert.alert("Lỗi", "Lý do phải có ít nhất 10 ký tự");  return; }
    if (!amount || amount <= 0)  { Alert.alert("Lỗi", "Số tiền phải lớn hơn 0");  return; }

    Alert.alert(
      "Xác nhận đề xuất",
      `Đề xuất khấu trừ ${amount.toLocaleString("vi-VN")} ₫ từ lương của ${empName || ("nhân viên #" + empId)}?`,
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Xác nhận",
          style: "destructive",
          onPress: async () => {
            setLoading(true);
            try {
              const result = await proposeDeduction(token, {
                workItemId: wiId,
                employeeId: empId,
                reason: reason.trim(),
                proposedAmount: amount,
              });
              Alert.alert("Thành công", `Đề xuất #${result.id} đã được tạo. Nhân viên sẽ được thông báo giải trình.`, [
                { text: "OK", onPress: () => router.back() },
              ]);
            } catch (e: any) {
              Alert.alert("Lỗi", e.message);
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.container, { paddingTop: insets.top }]}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <ArrowLeft size={22} color={Colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerText}>Đề xuất khấu trừ lương</Text>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* Legal notice */}
          <View style={styles.legalBanner}>
            <AlertTriangle size={14} color={Colors.warning} />
            <Text style={styles.legalText}>
              Chỉ đề xuất khi có thiệt hại thực tế và vi phạm Nội quy lao động. Tối đa 30%/tháng.
              Nhân viên có quyền giải trình trước khi Admin duyệt.
            </Text>
          </View>

          {/* Form */}
          <View style={styles.card}>
            <Text style={styles.fieldLabel}>ID công việc bị vi phạm *</Text>
            {params.workItemTitle ? (
              <View style={styles.prefilled}>
                <Text style={styles.prefilledText}>[#{params.workItemId}] {params.workItemTitle}</Text>
              </View>
            ) : (
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                placeholder="VD: 42"
                placeholderTextColor={Colors.textMuted}
                value={workItemId}
                onChangeText={setWorkItemId}
              />
            )}

            <Text style={styles.fieldLabel}>Nhân viên *</Text>
            {params.employeeName ? (
              <View style={styles.prefilled}>
                <Text style={styles.prefilledText}>{params.employeeName} (#{params.employeeId})</Text>
              </View>
            ) : (
              <TouchableOpacity style={[styles.input, styles.pickerBtn]} onPress={() => setShowEmpPicker(true)}>
                <Text style={empName ? styles.pickerText : styles.placeholderText}>
                  {empName || "Chọn nhân viên..."}
                </Text>
              </TouchableOpacity>
            )}

            <Text style={styles.fieldLabel}>Lý do đề xuất * (ít nhất 10 ký tự)</Text>
            <TextInput
              style={styles.textArea}
              multiline
              numberOfLines={4}
              placeholder="Mô tả cụ thể thiệt hại hoặc vi phạm..."
              placeholderTextColor={Colors.textMuted}
              value={reason}
              onChangeText={setReason}
              textAlignVertical="top"
            />

            <Text style={styles.fieldLabel}>Số tiền đề xuất khấu trừ (₫) *</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              placeholder="VD: 500000"
              placeholderTextColor={Colors.textMuted}
              value={proposedAmount}
              onChangeText={setProposedAmount}
            />
            {proposedAmount ? (
              <Text style={styles.amountPreview}>
                = {parseFloat(proposedAmount || "0").toLocaleString("vi-VN")} ₫
              </Text>
            ) : null}
          </View>

          {/* Submit */}
          <TouchableOpacity
            style={[styles.submitBtn, loading && styles.submitDisabled]}
            onPress={submit}
            disabled={loading}
            activeOpacity={0.8}
          >
            {loading
              ? <ActivityIndicator size="small" color="#fff" />
              : <><Send size={16} color="#fff" /><Text style={styles.submitText}>Gửi đề xuất</Text></>
            }
          </TouchableOpacity>

          <Text style={styles.footerNote}>
            Sau khi gửi, nhân viên sẽ nhận thông báo và có cơ hội giải trình. Admin sẽ ra quyết định cuối.
          </Text>
        </ScrollView>

        {/* Employee picker */}
        <Modal visible={showEmpPicker} transparent animationType="slide" onRequestClose={() => setShowEmpPicker(false)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Chọn nhân viên</Text>
                <TouchableOpacity onPress={() => setShowEmpPicker(false)}><X size={22} color={Colors.textMuted} /></TouchableOpacity>
              </View>
              {employees.length === 0 ? (
                <Text style={styles.empEmpty}>Không có nhân viên</Text>
              ) : (
                <FlatList
                  data={employees}
                  keyExtractor={e => String(e.id)}
                  renderItem={({ item: emp }) => (
                    <TouchableOpacity
                      style={[styles.empRow, String(emp.id) === employeeId && styles.empRowSel]}
                      onPress={() => { setEmployeeId(String(emp.id)); setEmpName(emp.fullName); setShowEmpPicker(false); }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.empName}>{emp.fullName}</Text>
                        <Text style={styles.empCode}>{emp.userCode}</Text>
                      </View>
                      {String(emp.id) === employeeId && <CheckCircle2 size={18} color={Colors.secondary} />}
                    </TouchableOpacity>
                  )}
                />
              )}
            </View>
          </View>
        </Modal>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container:  { flex: 1, backgroundColor: Colors.background },

  header:     { flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.divider },
  headerText: { flex: 1, fontSize: 17, fontWeight: "700", color: Colors.text },

  content:    { padding: Spacing.md, paddingBottom: 40 },

  legalBanner: { flexDirection: "row", alignItems: "flex-start", gap: Spacing.xs, backgroundColor: Colors.warningLight, borderRadius: Radius.md, padding: Spacing.sm, marginBottom: Spacing.md },
  legalText:   { flex: 1, fontSize: 12, color: Colors.warning, lineHeight: 18 },

  card:       { backgroundColor: Colors.card, borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.md, ...Shadow.sm, gap: Spacing.xs },

  fieldLabel: { fontSize: 13, fontWeight: "600", color: Colors.textMuted, marginTop: Spacing.xs },
  input:      { borderWidth: 1, borderColor: Colors.divider, borderRadius: Radius.sm, padding: Spacing.sm, fontSize: 14, color: Colors.text, backgroundColor: Colors.surface, marginTop: 4 },
  textArea:   { borderWidth: 1, borderColor: Colors.divider, borderRadius: Radius.sm, padding: Spacing.sm, fontSize: 14, color: Colors.text, backgroundColor: Colors.surface, minHeight: 100, marginTop: 4 },
  prefilled:  { borderRadius: Radius.sm, padding: Spacing.sm, backgroundColor: Colors.surface, marginTop: 4 },
  prefilledText: { fontSize: 14, color: Colors.text, fontWeight: "500" },
  amountPreview: { fontSize: 13, color: Colors.danger, fontWeight: "700", marginTop: 4, textAlign: "right" },

  submitBtn:  { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.xs, backgroundColor: Colors.danger, borderRadius: Radius.md, paddingVertical: Spacing.md, marginBottom: Spacing.sm },
  submitDisabled: { opacity: 0.5 },
  submitText: { fontSize: 15, fontWeight: "700", color: "#fff" },
  footerNote: { fontSize: 12, color: Colors.textMuted, textAlign: "center", lineHeight: 18 },

  pickerBtn:       { justifyContent: "center" },
  pickerText:      { fontSize: 14, color: Colors.text },
  placeholderText: { fontSize: 14, color: Colors.textMuted },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalContent: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: Spacing.md, maxHeight: "70%" },
  modalHeader:  { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: Spacing.sm },
  modalTitle:   { fontSize: 16, fontWeight: "700", color: Colors.text },
  empRow:       { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.divider },
  empRowSel:    { backgroundColor: Colors.secondary + "10" },
  empName:      { fontSize: 14, fontWeight: "600", color: Colors.text },
  empCode:      { fontSize: 12, color: Colors.textMuted },
  empEmpty:     { fontSize: 14, color: Colors.textMuted, textAlign: "center", paddingVertical: 24 },
});
