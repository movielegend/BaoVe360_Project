import MLWatermark from "@/components/MLWatermark";
import Colors from "@/constants/colors";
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
  const { user, isAdmin } = useAuth();
  const [pendingRegistrations, setPendingRegistrations] = useState<PendingRegistration[]>([]);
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
        const list = Array.isArray(data) ? data.map((row) => normalizePendingRegistration(row)) : [];
        setPendingRegistrations(list);
      }
    } catch (e) {
      console.error("Lỗi tải danh sách chờ duyệt:", e);
    } finally {
      setIsLoading(false);
    }
  }, [user?.token]);

  useEffect(() => {
    if (isAdmin) loadPendingRegistrations();
  }, [isAdmin, loadPendingRegistrations]);

  const handleApprove = async (id: number, name: string) => {
    Alert.alert("Duyệt tài khoản", `Xác nhận duyệt tài khoản ${name}?`, [
      { text: "Hủy", style: "cancel" },
      {
        text: "Duyệt",
        onPress: async () => {
          if (!user?.token) return;
          try {
            const response = await fetch(API.ADMIN.APPROVE_REGISTRATION(id), {
              method: "POST",
              headers: {
                Authorization: `Bearer ${user.token}`,
                "Content-Type": "application/json",
              },
            });
            if (response.ok) {
              Alert.alert("Thành công", "Đã duyệt tài khoản!");
              loadPendingRegistrations();
            } else {
              const data = await response.json();
              Alert.alert("Lỗi", data.error || "Không thể duyệt tài khoản");
            }
          } catch {
            Alert.alert("Lỗi", "Không thể kết nối server");
          }
        },
      },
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
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Duyệt yêu cầu</Text>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/admin-home")} style={styles.backBtn}>
          <Home size={22} color={Colors.text} />
        </TouchableOpacity>
      </View>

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
  container: { flex: 1, backgroundColor: Colors.primary },
  unauthorized: { flex: 1, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  unauthorizedText: { color: Colors.danger, fontSize: 16 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingBottom: 12,
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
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
    backgroundColor: Colors.surface,
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 5,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 14 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.surfaceLight,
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
    backgroundColor: Colors.surfaceLight,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  metaChipLabel: { fontSize: 10, color: Colors.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  metaChipValue: { fontSize: 13, fontWeight: "600" as const, color: Colors.text, marginTop: 2 },
  evidenceSection: {
    backgroundColor: Colors.surfaceLight,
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
  faceThumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: Colors.surface },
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
