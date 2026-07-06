import MLWatermark from "@/components/MLWatermark";
import { Colors } from "@/constants/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { API } from "@/constants/api";
import TapImage from "@/components/TapImage";
import { useAuth } from "@/providers/AuthProvider";
import { useRouter } from "expo-router";
import { formatVietnamDateTime, formatRequestApplyDate } from "@/utils/dateTime";
import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
  ActivityIndicator,
} from "react-native";
import {
  ChevronLeft,
  Home,
  UserCheck,
  XCircle,
  CheckCircle,
  CreditCard,
  Clock,
  Mail,
  ScanLine,
  Building2,
} from "lucide-react-native";
import { ID_CARD_ASPECT } from "@/utils/cameraFrameCrop";

interface PendingRegistration {
  id: number;
  fullName: string;
  phone: string;
  email?: string | null;
  idCard: string;
  idCardFrontImage?: string | null;
  idCardBackImage?: string | null;
  facePhoto?: string | null;
  createdAt: string;
}

interface DepartmentOption {
  id: number;
  name: string;
  code?: string | null;
}

function normalizePendingRegistration(raw: Record<string, unknown>): PendingRegistration {
  const pick = (keys: string[]) => {
    for (const k of keys) {
      const v = raw[k];
      if (v != null && String(v).trim() !== "") return String(v).trim();
    }
    return null;
  };
  return {
    id: Number(raw.id),
    fullName: String(raw.fullName ?? raw.fullname ?? ""),
    phone: String(raw.phone ?? ""),
    email: pick(["email"]) ?? null,
    idCard: String(raw.idCard ?? raw.idcard ?? ""),
    idCardFrontImage: pick(["idCardFrontImage", "idcardfrontimage", "IdCardFrontImage"]),
    idCardBackImage: pick(["idCardBackImage", "idcardbackimage", "IdCardBackImage"]),
    facePhoto: pick(["facePhoto", "facephoto", "FacePhoto"]),
    createdAt: String(raw.createdAt ?? raw.createdat ?? ""),
  };
}

function FrameCorners() {
  const c = "#2563EB";
  const s = 22;
  const t = 3;
  return (
    <>
      <View style={[styles.corner, styles.cornerTL, { width: s, height: s, borderTopWidth: t, borderLeftWidth: t, borderColor: c }]} />
      <View style={[styles.corner, styles.cornerTR, { width: s, height: s, borderTopWidth: t, borderRightWidth: t, borderColor: c }]} />
      <View style={[styles.corner, styles.cornerBL, { width: s, height: s, borderBottomWidth: t, borderLeftWidth: t, borderColor: c }]} />
      <View style={[styles.corner, styles.cornerBR, { width: s, height: s, borderBottomWidth: t, borderRightWidth: t, borderColor: c }]} />
    </>
  );
}

function IdCardDocument({
  title,
  subtitle,
  uri,
}: {
  title: string;
  subtitle: string;
  uri: string | null | undefined;
}) {
  return (
    <View style={styles.docBlock}>
      <View style={styles.docHeader}>
        <ScanLine size={16} color={Colors.secondary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.docTitle}>{title}</Text>
          <Text style={styles.docSubtitle}>{subtitle}</Text>
        </View>
      </View>
      <View style={styles.docFrame}>
        <FrameCorners />
        {uri ? (
          <TapImage
            uri={uri}
            style={styles.docImage}
            resizeMode="cover"
            showZoomHint
            label={title}
            containerStyle={styles.docImageTouch}
          />
        ) : (
          <View style={styles.docMissing}>
            <CreditCard size={32} color={Colors.textMuted} />
            <Text style={styles.docMissingText}>Chưa có ảnh trong khung chụp</Text>
          </View>
        )}
      </View>
    </View>
  );
}

export default function AdminPendingRegistrationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAdmin } = useAuth();
  const [pendingRegistrations, setPendingRegistrations] = useState<PendingRegistration[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [selectedDepartmentByReg, setSelectedDepartmentByReg] = useState<Record<number, number>>({});
  const [isLoading, setIsLoading] = useState(false);

  const loadPendingRegistrations = useCallback(async () => {
    if (!user?.token) return;
    setIsLoading(true);
    try {
      const response = await fetch(API.ADMIN.PENDING_REGISTRATIONS, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      if (response.ok) {
        const data = await response.json();
        const raw = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
        const list = (raw as Record<string, unknown>[]).map((row) => normalizePendingRegistration(row));
        setPendingRegistrations(list);
      }
    } catch (e) {
      console.error("Lỗi tải danh sách chờ duyệt:", e);
    } finally {
      setIsLoading(false);
    }
  }, [user?.token]);

  const loadDepartments = useCallback(async () => {
    if (!user?.token) return;
    try {
      const response = await fetch(API.V2.DEPARTMENTS.LIST, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      if (!response.ok) return;
      const data = await response.json();
      const raw = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
      setDepartments(raw.map((d: any) => ({
        id: Number(d.id),
        name: String(d.name ?? ""),
        code: d.code ? String(d.code) : null,
      })).filter((d: DepartmentOption) => d.id && d.name));
    } catch (e) {
      console.error("Lỗi tải phòng ban:", e);
    }
  }, [user?.token]);

  useEffect(() => {
    if (isAdmin) {
      loadPendingRegistrations();
      loadDepartments();
    }
  }, [isAdmin, loadPendingRegistrations, loadDepartments]);

  const submitApprove = async (id: number, departmentId: number, resolution?: "restore" | "new") => {
    if (!user?.token) return;
    try {
      const response = await fetch(API.ADMIN.APPROVE_REGISTRATION(id), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${user.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ departmentId, ...(resolution ? { resolution } : {}) }),
      });
      const data = await response.json();
      if (response.status === 409 && data.conflict) {
        const du = data.deletedUser;
        Alert.alert(
          "Phát hiện tài khoản đã xóa",
          `Số điện thoại/CCCD này từng thuộc tài khoản "${du?.fullName ?? ""}" (${du?.userCode ?? ""}) đã bị xóa trước đó. Bạn muốn khôi phục lại dữ liệu cũ của tài khoản đó, hay tạo một tài khoản hoàn toàn mới (không liên quan tới dữ liệu cũ)?`,
          [
            { text: "Hủy", style: "cancel" },
            { text: "Tạo mới hoàn toàn", onPress: () => submitApprove(id, departmentId, "new") },
            { text: "Khôi phục dữ liệu cũ", onPress: () => submitApprove(id, departmentId, "restore") },
          ]
        );
        return;
      }
      if (response.ok) {
        Alert.alert("Thành công", data.faceWarning || "Đã duyệt tài khoản!");
        loadPendingRegistrations();
      } else {
        Alert.alert("Lỗi", data.error || data.message || "Không thể duyệt tài khoản");
      }
    } catch {
      Alert.alert("Lỗi", "Không thể kết nối server");
    }
  };

  const handleApprove = async (id: number, name: string) => {
    const departmentId = selectedDepartmentByReg[id];
    if (!departments.length) {
      Alert.alert("Chưa có phòng ban", "Vui lòng tạo phòng ban trước khi duyệt nhân viên.");
      return;
    }
    if (!departmentId) {
      Alert.alert("Chọn phòng ban", "Vui lòng chọn phòng ban cho nhân viên trước khi duyệt.");
      return;
    }
    const dept = departments.find(d => d.id === departmentId);
    Alert.alert("Duyệt tài khoản", `Xác nhận duyệt tài khoản ${name}?`, [
      { text: "Hủy", style: "cancel" },
      { text: `Duyệt${dept?.name ? ` vào ${dept.name}` : ""}`, onPress: () => submitApprove(id, departmentId) },
    ]);
  };

  const handleReject = async (id: number, name: string) => {
    Alert.prompt(
      "Từ chối tài khoản",
      `Nhập lý do từ chối tài khoản ${name}:`,
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Từ chối",
          onPress: async (reason?: string) => {
            if (!user?.token) return;
            try {
              const response = await fetch(API.ADMIN.REJECT_REGISTRATION(id), {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${user.token}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({ reason: reason || "Không cung cấp lý do" }),
              });
              if (response.ok) {
                Alert.alert("Thành công", "Đã từ chối tài khoản!");
                loadPendingRegistrations();
              } else {
                const data = await response.json();
                Alert.alert("Lỗi", data.error || "Không thể từ chối tài khoản");
              }
            } catch {
              Alert.alert("Lỗi", "Không thể kết nối server");
            }
          },
        },
      ],
      "plain-text"
    );
  };

  if (!isAdmin) {
    return (
      <View style={styles.unauthorized}>
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient colors={[Colors.secondary, Colors.secondaryDark]} style={[styles.header, { paddingTop: insets.top + 12 }]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Duyệt yêu cầu</Text>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.backBtn}>
          <Home size={22} color="#fff" />
        </TouchableOpacity>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.list}>
        {isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={Colors.secondary} size="large" />
            <Text style={styles.loadingText}>Đang tải...</Text>
          </View>
        ) : pendingRegistrations.length === 0 ? (
          <View style={styles.empty}>
            <CheckCircle size={48} color={Colors.success} />
            <Text style={styles.emptyText}>Không có yêu cầu nào đang chờ</Text>
          </View>
        ) : (
          <>
            <Text style={styles.sectionLabel}>Hồ sơ chờ duyệt ({pendingRegistrations.length})</Text>
            {pendingRegistrations.map((reg) => (
              <View key={reg.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.avatar}>
                    <UserCheck size={20} color={Colors.secondary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{reg.fullName}</Text>
                    <Text style={styles.phone}>{reg.phone}</Text>
                  </View>
                  <View style={styles.pendingBadge}>
                    <Text style={styles.pendingText}>Chờ duyệt</Text>
                  </View>
                </View>

                <View style={styles.metaGrid}>
                  {reg.email ? (
                    <MetaChip icon={<Mail size={13} color={Colors.secondary} />} label="Email" value={reg.email} />
                  ) : null}
                  <MetaChip icon={<CreditCard size={13} color={Colors.secondary} />} label="CCCD" value={reg.idCard} />
                  <MetaChip
                    icon={<Clock size={13} color={Colors.secondary} />}
                    label="Ngày đăng ký"
                    value={formatRequestApplyDate(reg.createdAt)}
                  />
                </View>

                <View style={styles.evidenceSection}>
                  <Text style={styles.evidenceTitle}>Minh chứng định danh</Text>
                  <Text style={styles.evidenceHint}>
                    Ảnh hiển thị đúng vùng khung xanh khi chụp (tỷ lệ CCCD chuẩn)
                  </Text>

                  <IdCardDocument
                    title="CCCD — Mặt trước"
                    subtitle="Khung chụp 280×180"
                    uri={reg.idCardFrontImage}
                  />
                  <IdCardDocument
                    title="CCCD — Mặt sau"
                    subtitle="Khung chụp 280×180"
                    uri={reg.idCardBackImage}
                  />

                  {reg.facePhoto ? (
                    <View style={styles.faceRow}>
                      <Text style={styles.faceRowLabel}>Ảnh khuôn mặt (tham chiếu)</Text>
                      <TapImage
                        uri={reg.facePhoto}
                        style={styles.faceThumb}
                        resizeMode="cover"
                        showZoomHint
                        label="Ảnh khuôn mặt"
                        containerStyle={styles.faceThumbTouch}
                      />
                    </View>
                  ) : null}
                </View>

                <View style={styles.departmentSection}>
                  <View style={styles.departmentHeader}>
                    <Building2 size={15} color={Colors.secondary} />
                    <Text style={styles.departmentTitle}>Phòng ban tiếp nhận</Text>
                  </View>
                  {departments.length === 0 ? (
                    <Text style={styles.departmentEmpty}>Chưa có phòng ban active. Tạo phòng ban trước khi duyệt.</Text>
                  ) : (
                    <View style={styles.departmentChips}>
                      {departments.map((dept) => {
                        const selected = selectedDepartmentByReg[reg.id] === dept.id;
                        return (
                          <TouchableOpacity
                            key={dept.id}
                            style={[styles.departmentChip, selected && styles.departmentChipActive]}
                            onPress={() => setSelectedDepartmentByReg(prev => ({ ...prev, [reg.id]: dept.id }))}
                          >
                            <Text style={[styles.departmentChipText, selected && styles.departmentChipTextActive]} numberOfLines={1}>
                              {dept.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </View>

                <View style={styles.actions}>
                  <TouchableOpacity style={styles.rejectBtn} onPress={() => handleReject(reg.id, reg.fullName)}>
                    <XCircle size={18} color={Colors.danger} />
                    <Text style={styles.rejectText}>Từ chối</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.approveBtn} onPress={() => handleApprove(reg.id, reg.fullName)}>
                    <CheckCircle size={18} color="#fff" />
                    <Text style={styles.approveText}>Duyệt</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function MetaChip({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.metaChip}>
      {icon}
      <View style={{ flex: 1 }}>
        <Text style={styles.metaChipLabel}>{label}</Text>
        <Text style={styles.metaChipValue} numberOfLines={2}>
          {value}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  unauthorized: { flex: 1, backgroundColor: Colors.background, alignItems: "center", justifyContent: "center" },
  unauthorizedText: { color: Colors.danger, fontSize: 16 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: "#fff" },
  list: { padding: 16, paddingBottom: 32 },
  loading: { alignItems: "center", justifyContent: "center", paddingVertical: 60, gap: 12 },
  loadingText: { color: Colors.textMuted, fontSize: 14 },
  sectionLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: "700" as const,
    marginBottom: 10,
    textTransform: "uppercase" as const,
    letterSpacing: 1,
  },
  empty: { alignItems: "center", justifyContent: "center", paddingVertical: 60 },
  emptyText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 5,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 14 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { fontSize: 16, fontWeight: "700" as const, color: Colors.text },
  phone: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  pendingBadge: { backgroundColor: "rgba(244,162,97,0.15)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  pendingText: { fontSize: 11, fontWeight: "700" as const, color: Colors.warning },
  metaGrid: { gap: 8, marginBottom: 14 },
  metaChip: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: Colors.surface,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  metaChipLabel: { fontSize: 10, color: Colors.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  metaChipValue: { fontSize: 13, fontWeight: "600" as const, color: Colors.text, marginTop: 2 },
  evidenceSection: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
    marginBottom: 14,
  },
  evidenceTitle: { fontSize: 14, fontWeight: "800" as const, color: Colors.text },
  evidenceHint: { fontSize: 11, color: Colors.textMuted, lineHeight: 16, marginTop: -4 },
  docBlock: { gap: 8 },
  docHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  docTitle: { fontSize: 13, fontWeight: "700" as const, color: Colors.text },
  docSubtitle: { fontSize: 10, color: Colors.textMuted, marginTop: 1 },
  docFrame: {
    width: "100%",
    aspectRatio: ID_CARD_ASPECT,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#0a1628",
    borderWidth: 1,
    borderColor: "rgba(37,99,235,0.35)",
    position: "relative",
  },
  docImageTouch: { width: "100%", height: "100%" },
  docImage: { width: "100%", height: "100%" },
  docMissing: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 120,
  },
  docMissingText: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const },
  corner: { position: "absolute", zIndex: 2 },
  cornerTL: { top: 8, left: 8 },
  cornerTR: { top: 8, right: 8 },
  cornerBL: { bottom: 8, left: 8 },
  cornerBR: { bottom: 8, right: 8 },
  faceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  faceRowLabel: { flex: 1, fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const },
  faceThumbTouch: { borderRadius: 8, overflow: "hidden" },
  faceThumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: Colors.card },
  departmentSection: {
    gap: 10,
    padding: 12,
    backgroundColor: Colors.background,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  departmentHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  departmentTitle: { fontSize: 13, fontWeight: "800" as const, color: Colors.text },
  departmentEmpty: { fontSize: 12, color: Colors.danger, fontWeight: "600" as const },
  departmentChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  departmentChip: {
    maxWidth: "100%",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  departmentChipActive: {
    borderColor: Colors.secondary,
    backgroundColor: "rgba(20,184,166,0.12)",
  },
  departmentChipText: { fontSize: 12, color: Colors.textMuted, fontWeight: "700" as const },
  departmentChipTextActive: { color: Colors.secondary },
  actions: { flexDirection: "row", gap: 10 },
  rejectBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(230,57,70,0.1)",
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(230,57,70,0.2)",
  },
  rejectText: { color: Colors.danger, fontSize: 14, fontWeight: "700" as const },
  approveBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: Colors.success,
    paddingVertical: 12,
    borderRadius: 10,
  },
  approveText: { color: "#fff", fontSize: 14, fontWeight: "700" as const },
});
