/**
 * BaoVe360 — Tab 1: Làm việc (Shift Workspace)
 * Unified for all roles: Admin / Leader / Employee.
 * Business logic (GPS, face recognition, camera check-in) unchanged.
 * Additions: today's work items after check-in, leader team widget.
 */
import React, { useState, useRef, useCallback, useEffect, useMemo } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity, Alert,
  ActivityIndicator, ScrollView, Image, Animated,
  Modal, RefreshControl, Dimensions, Platform, FlatList,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";

import { useAuth } from "@/providers/AuthProvider";
import { useGeofencing } from "@/hooks/useGeofencing";
import { useGps } from "@/hooks/useGps";
import { useUnreadNotifications } from "@/hooks/useUnreadNotifications";
import { useWorkItems } from "@/hooks/work/useWorkItems";
import { useWorkContext } from "@/providers/WorkProvider";
import { API } from "@/constants/api";
import {
  FACE_HOLD_MS, FACE_CAPTURE_TICK_MS,
  prepareFacePreview, syncFaceEmbeddingToServer,
} from "@/utils/faceEmbedding";
import { getVietnamTodayKey, parseShiftDateKey } from "@/utils/dateTime";
import { notify, alertHaptic } from "@/utils/notify";
import { STATUS_META, PRIORITY_META } from "@/utils/workHelpers";
import { WorkItemSummary } from "@/services/workService";

import { Colors, Spacing, Radius, Shadow, Typography } from "@/constants/theme";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";

import {
  Bell, MapPin, Navigation, CheckCircle, XCircle,
  ShieldAlert, Fingerprint, Clock, ChevronRight,
  Calendar, Wallet, Package, ClipboardList, Users,
  LayoutDashboard, ArrowLeftRight, FileText,
  BarChart2, RefreshCw, ListTodo, Briefcase,
  CheckCircle2, ArrowRight,
} from "lucide-react-native";

// ── Types ────────────────────────────────────────────────────────────
type CheckMode = "none" | "camera" | "preview" | "success";

const { width: SW } = Dimensions.get("window");

// ── Role-based shortcuts ─────────────────────────────────────────────
const EMP_SHORTCUTS = [
  { key: "notifs",    label: "Thông báo",    icon: Bell,          color: "#EF4444", route: "/notifications"   },
  { key: "history",   label: "Chấm công",    icon: Clock,         color: "#0BB783", route: "/(tabs)/history"  },
  { key: "schedule",  label: "Lịch ca",      icon: Calendar,      color: "#F59E0B", route: "/(tabs)/schedule" },
  { key: "payroll",   label: "Phiếu lương",  icon: Wallet,        color: "#22C55E", route: "/(tabs)/salary"   },
  { key: "equipment", label: "Tài sản",      icon: Package,       color: "#EF4444", route: "/(tabs)/equipment"},
  { key: "work",      label: "Công việc",    icon: ClipboardList, color: "#8B5CF6", route: "/(tabs)/work"     },
];

const LEADER_SHORTCUTS = [
  { key: "notifs",    label: "Thông báo",    icon: Bell,           color: "#EF4444", route: "/notifications"      },
  { key: "dept",      label: "Việc đội",     icon: ListTodo,       color: "#059669", route: "/leader-dept-tasks"  },
  { key: "dashboard", label: "Dashboard",    icon: LayoutDashboard,color: "#7C3AED", route: "/work-dashboard"     },
  { key: "kpi",       label: "Báo cáo KPI",  icon: BarChart2,      color: "#8B5CF6", route: "/work-kpi"           },
  { key: "schedule",  label: "Lịch ca",      icon: Calendar,       color: "#F59E0B", route: "/(tabs)/schedule"    },
  { key: "cross",     label: "Liên phòng",   icon: ArrowLeftRight, color: "#D97706", route: "/cross-dept-requests"},
];

const ADMIN_SHORTCUTS = [
  { key: "map",       label: "Bản đồ",       icon: MapPin,         color: "#0BB783", route: "/(tabs)/admin-home"  },
  { key: "dashboard", label: "Dashboard",    icon: LayoutDashboard,color: "#7C3AED", route: "/work-dashboard"     },
  { key: "kpi",       label: "Báo cáo KPI",  icon: BarChart2,      color: "#8B5CF6", route: "/work-kpi"           },
  { key: "notifs",    label: "Thông báo",    icon: Bell,           color: "#EF4444", route: "/admin-notifications"},
  { key: "cross",     label: "Liên phòng",   icon: ArrowLeftRight, color: "#D97706", route: "/cross-dept-requests"},
  { key: "work",      label: "Tạo CV",       icon: Briefcase,      color: "#059669", route: "/admin-work"         },
];

// ── Weekly Calendar Strip ─────────────────────────────────────────────
function WeekCalendar({ selectedDate, onSelect }: { selectedDate: Date; onSelect: (d: Date) => void }) {
  const today       = new Date();
  const startOfWeek = new Date(today);
  const day         = today.getDay();
  startOfWeek.setDate(today.getDate() - (day === 0 ? 6 : day - 1));
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + i);
    return d;
  });
  const DOW = ["T2","T3","T4","T5","T6","T7","CN"];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.calStrip}>
      {days.map((d, i) => {
        const isToday    = d.toDateString() === today.toDateString();
        const isSelected = d.toDateString() === selectedDate.toDateString();
        return (
          <TouchableOpacity key={i} onPress={() => onSelect(d)} style={styles.dayCell} activeOpacity={0.7}>
            <Text style={[styles.dowText, isSelected && styles.dowActive]}>{DOW[i]}</Text>
            <View style={[styles.dayCircle, isToday && styles.dayToday, isSelected && !isToday && styles.daySelected]}>
              <Text style={[styles.dayNum, isToday && styles.dayNumToday, isSelected && !isToday && styles.dayNumSelected]}>
                {d.getDate()}
              </Text>
            </View>
            {isToday && <View style={styles.todayDot} />}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

// ── Check-in Hero Card ────────────────────────────────────────────────
function CheckInCard({
  status, target, isInside, distance, gpsStatusText,
  onCheckIn, onCheckOut, isLoading,
}: {
  status: "none" | "checkedin" | "checkedout";
  target: any; isInside: boolean; distance: number | null;
  gpsStatusText: string; onCheckIn: () => void; onCheckOut: () => void; isLoading: boolean;
}) {
  const [elapsed, setElapsed] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (status === "checkedin") { timerRef.current = setInterval(() => setElapsed(e => e + 1), 1000); }
    else { if (timerRef.current) clearInterval(timerRef.current); setElapsed(0); }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [status]);

  const fmtElapsed = (s: number) => {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(sec).padStart(2,"0")}`;
  };
  const timeStr    = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  const gradColors: [string,string] = status === "checkedin" ? ["#0BB783","#089968"]
    : status === "checkedout" ? ["#6B7280","#4B5563"] : ["#4F46E5","#3730A3"];

  return (
    <LinearGradient colors={gradColors} style={styles.checkCard} start={{ x:0,y:0 }} end={{ x:1,y:1 }}>
      <View style={styles.cardCircle1} /><View style={styles.cardCircle2} />
      <View style={styles.checkCardInner}>
        <View style={styles.checkCardTop}>
          <View>
            <Text style={styles.checkCardStatus}>
              {status === "checkedin" ? "Đang làm việc" : status === "checkedout" ? "Đã ra ca" : "Chưa vào ca"}
            </Text>
            <Text style={styles.checkCardTime}>{timeStr}</Text>
            {status === "checkedin" && <Text style={styles.checkCardTimer}>{fmtElapsed(elapsed)}</Text>}
          </View>
          {isLoading ? <ActivityIndicator color="#fff" size="small" /> : (
            <View style={styles.gpsInfo}>
              <Navigation size={14} color={isInside ? "#A7F3D0" : "#FCA5A5"} />
              <Text style={[styles.gpsText, { color: isInside ? "#A7F3D0" : "#FCA5A5" }]}>
                {isInside ? "Trong vùng" : distance != null ? `${distance}m` : gpsStatusText}
              </Text>
            </View>
          )}
        </View>
        {target && (
          <View style={styles.checkCardLoc}>
            <MapPin size={13} color="rgba(255,255,255,0.7)" />
            <Text style={styles.checkCardLocText} numberOfLines={1}>{target.name}</Text>
          </View>
        )}
        {status === "none" && (
          <TouchableOpacity style={styles.checkinBtn} onPress={onCheckIn} activeOpacity={0.85}>
            <Fingerprint size={22} color={Colors.primary} />
            <Text style={styles.checkinBtnText}>Vào ca</Text>
          </TouchableOpacity>
        )}
        {status === "checkedin" && (
          <TouchableOpacity style={[styles.checkinBtn, styles.checkoutBtn]} onPress={onCheckOut} activeOpacity={0.85}>
            <XCircle size={22} color={Colors.danger} />
            <Text style={[styles.checkinBtnText, { color: Colors.danger }]}>Ra ca</Text>
          </TouchableOpacity>
        )}
        {status === "checkedout" && (
          <View style={[styles.checkinBtn, styles.doneBtn]}>
            <CheckCircle size={22} color={Colors.textMuted} />
            <Text style={[styles.checkinBtnText, { color: Colors.textMuted }]}>Đã hoàn thành ca</Text>
          </View>
        )}
      </View>
    </LinearGradient>
  );
}

// ── Shortcut Grid ─────────────────────────────────────────────────────
function ShortcutGrid({ shortcuts, onPress }: { shortcuts: typeof EMP_SHORTCUTS; onPress: (r: string) => void }) {
  return (
    <View style={styles.grid}>
      {shortcuts.map(s => {
        const Icon = s.icon;
        return (
          <TouchableOpacity key={s.key} style={styles.shortcut} onPress={() => onPress(s.route)} activeOpacity={0.75}>
            <View style={[styles.shortcutIcon, { backgroundColor: s.color + "18" }]}>
              <Icon size={22} color={s.color} strokeWidth={1.8} />
            </View>
            <Text style={styles.shortcutLabel}>{s.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ── Camera Modal ──────────────────────────────────────────────────────
function CameraModal({
  mode, cameraRef, isFaceAutoCaptureActive, faceHoldProgress,
  progressAnim, capturedPhoto, currentLocation, selectedTarget,
  pendingCheckType, onRetake, onConfirm, onClose,
}: any) {
  return (
    <Modal visible={mode !== "none"} animationType="slide" statusBarTranslucent>
      {mode === "camera" && (
        <View style={{ flex:1 }}>
          <CameraView style={StyleSheet.absoluteFill} ref={cameraRef} facing="front">
            <LinearGradient colors={["rgba(0,0,0,0.7)","transparent","rgba(0,0,0,0.8)"]} style={StyleSheet.absoluteFill}>
              <SafeAreaView style={styles.camOverlay}>
                <View style={styles.camHeader}>
                  <TouchableOpacity onPress={onClose} style={styles.camClose}><XCircle size={28} color="#fff" /></TouchableOpacity>
                  <Text style={styles.camTitle}>{pendingCheckType === "checkin" ? "Xác thực vào ca" : "Xác thực ra ca"}</Text>
                  <View style={{ width:40 }} />
                </View>
                <View style={styles.faceFrameWrap}>
                  <View style={styles.faceFrame}>
                    {["TL","TR","BL","BR"].map(c => <View key={c} style={[styles.corner, styles[`corner${c}` as keyof typeof styles]]} />)}
                  </View>
                  {isFaceAutoCaptureActive && (
                    <View style={styles.progressBar}>
                      <Animated.View style={[styles.progressFill, {
                        width: progressAnim.interpolate({ inputRange:[0,1], outputRange:["0%","100%"] }),
                      }]} />
                      <Text style={styles.progressText}>{`Giữ yên ${Math.ceil((FACE_HOLD_MS - faceHoldProgress)/1000)}s`}</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.faceHint}>Nhìn thẳng — đặt khuôn mặt vào khung</Text>
              </SafeAreaView>
            </LinearGradient>
          </CameraView>
        </View>
      )}
      {mode === "preview" && (
        <View style={{ flex:1, backgroundColor:"#000" }}>
          <Image source={{ uri: capturedPhoto || "" }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          <LinearGradient colors={["transparent","rgba(0,0,0,0.85)"]} style={styles.previewGrad}>
            <SafeAreaView edges={["bottom"]}>
              <Text style={styles.previewMeta}>
                {new Date().toLocaleString("vi-VN")}{"\n"}{selectedTarget?.name}{"\n"}
                {currentLocation ? `${currentLocation.latitude.toFixed(6)}, ${currentLocation.longitude.toFixed(6)}` : ""}
              </Text>
              <View style={styles.previewActions}>
                <TouchableOpacity style={styles.retakeBtn} onPress={onRetake}>
                  <RefreshCw size={20} color="#fff" /><Text style={styles.retakeTxt}>Chụp lại</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmBtn} onPress={onConfirm}>
                  <CheckCircle size={20} color="#fff" />
                  <Text style={styles.confirmTxt}>{pendingCheckType === "checkin" ? "Vào ca" : "Ra ca"}</Text>
                </TouchableOpacity>
              </View>
            </SafeAreaView>
          </LinearGradient>
        </View>
      )}
      {mode === "success" && (
        <LinearGradient
          colors={pendingCheckType === "checkin" ? ["#0BB783","#089968"] : ["#4F46E5","#3730A3"]}
          style={styles.successScreen}
        >
          <View style={styles.successCircle}><CheckCircle size={72} color="#fff" /></View>
          <Text style={styles.successTitle}>{pendingCheckType === "checkin" ? "Vào ca thành công!" : "Ra ca thành công!"}</Text>
          <Text style={styles.successSub}>Dữ liệu đã được ghi nhận</Text>
        </LinearGradient>
      )}
    </Modal>
  );
}

// ── Checkout Tasks Modal ──────────────────────────────────────────────
function CheckoutTasksModal({ visible, tasks, updates, onUpdate, onConfirm, onSkip, isSubmitting }: any) {
  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.taskModalOverlay}>
        <View style={styles.taskModalSheet}>
          <Text style={styles.taskModalTitle}>Cập nhật công việc trước ra ca</Text>
          <ScrollView style={{ maxHeight:400 }} showsVerticalScrollIndicator={false}>
            {tasks.map((t: any) => (
              <View key={t.id} style={styles.taskItem}>
                <Text style={styles.taskItemTitle}>{t.title}</Text>
                <View style={styles.taskStatusRow}>
                  {["incomplete","completed","extended"].map(s => (
                    <TouchableOpacity key={s}
                      style={[styles.statusChip, updates[t.id]?.status === s && styles.statusChipActive]}
                      onPress={() => onUpdate(t.id, "status", s)}>
                      <Text style={[styles.statusChipTxt, updates[t.id]?.status === s && styles.statusChipTxtActive]}>
                        {s === "incomplete" ? "Chưa xong" : s === "completed" ? "Hoàn thành" : "Gia hạn"}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ))}
          </ScrollView>
          <View style={styles.taskModalActions}>
            <TouchableOpacity style={styles.skipBtn} onPress={onSkip}><Text style={styles.skipTxt}>Bỏ qua</Text></TouchableOpacity>
            <TouchableOpacity style={styles.submitBtn} onPress={onConfirm} disabled={isSubmitting}>
              {isSubmitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitTxt}>Xác nhận ra ca</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ── Today's Work Items Section ────────────────────────────────────────
function TodayWorkSection({
  items, onAccept, onViewAll, router,
}: {
  items: WorkItemSummary[]; onAccept: (id: number) => void; onViewAll: () => void; router: any;
}) {
  const visible = items.slice(0, 5);
  return (
    <View style={styles.todaySection}>
      <View style={styles.todaySectionHeader}>
        <Text style={styles.todaySectionTitle}>Công việc hôm nay</Text>
        {items.length > 5 && (
          <TouchableOpacity onPress={onViewAll} style={styles.viewAllBtn}>
            <Text style={styles.viewAllTxt}>Xem tất cả ({items.length})</Text>
            <ArrowRight size={14} color={Colors.primary} />
          </TouchableOpacity>
        )}
      </View>
      {visible.map(item => {
        const pm = PRIORITY_META[item.priority] ?? { color: Colors.textMuted, bgColor: Colors.surface };
        const sm = STATUS_META[item.status]    ?? { label: item.status, color: Colors.textMuted };
        const isNew = item.status === "NEW";
        return (
          <TouchableOpacity
            key={item.id}
            style={styles.workCard}
            onPress={() => router.push(`/work-item-detail?id=${item.id}`)}
            activeOpacity={0.8}
          >
            <View style={[styles.workPriDot, { backgroundColor: pm.color }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.workTitle} numberOfLines={1}>{item.title}</Text>
              <Text style={[styles.workStatus, { color: sm.color }]}>{sm.label}</Text>
            </View>
            {isNew ? (
              <TouchableOpacity
                style={styles.acceptBtn}
                onPress={(e) => { e.stopPropagation?.(); onAccept(item.id); }}
              >
                <CheckCircle2 size={14} color="#fff" />
                <Text style={styles.acceptBtnTxt}>Nhận</Text>
              </TouchableOpacity>
            ) : (
              <ChevronRight size={16} color={Colors.textLight} />
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ── Leader Team Widget ────────────────────────────────────────────────
function TeamWidget({ online, total }: { online: number; total: number }) {
  if (total === 0) return null;
  return (
    <View style={styles.teamWidget}>
      <View style={styles.teamDot} />
      <Text style={styles.teamOnline}>{online}</Text>
      <Text style={styles.teamLabel}> đang trực</Text>
      <Text style={styles.teamSep}>·</Text>
      <Users size={13} color={Colors.textMuted} />
      <Text style={styles.teamTotal}>{total} nhân viên</Text>
    </View>
  );
}

// ── Pre-Check-In Shift Picker Modal ──────────────────────────────────
function PreCheckInModal({
  visible, target, todayShift, isInside, distance,
  onConfirm, onCancel,
}: {
  visible: boolean; target: any; todayShift: any | null;
  isInside: boolean; distance: number | null;
  onConfirm: () => void; onCancel: () => void;
}) {
  const fmt = (t: string) => (t ? t.slice(0, 5) : "--:--");
  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.preOverlay}>
        <View style={styles.preSheet}>
          <View style={styles.preHandle} />
          <Text style={styles.preTitle}>Xác nhận vào ca</Text>

          <View style={styles.preCard}>
            <View style={[styles.preIcon, { backgroundColor: isInside ? Colors.primaryLight : Colors.dangerLight }]}>
              <MapPin size={20} color={isInside ? Colors.primary : Colors.danger} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.preLabel}>Địa điểm</Text>
              <Text style={styles.preValue}>{target?.name ?? "—"}</Text>
              <Text style={[styles.preSub, { color: isInside ? Colors.primary : Colors.danger }]}>
                {isInside ? "✓ Trong vùng chấm công" : distance != null ? `Cách ${distance}m` : "Đang xác định..."}
              </Text>
            </View>
          </View>

          <View style={styles.preCard}>
            <View style={[styles.preIcon, { backgroundColor: Colors.secondaryLight }]}>
              <Clock size={20} color={Colors.secondary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.preLabel}>Ca làm hôm nay</Text>
              {todayShift ? (
                <>
                  <Text style={styles.preValue}>{todayShift.name ?? todayShift.shiftName ?? "Ca làm"}</Text>
                  <Text style={styles.preSub}>{fmt(todayShift.startTime)} – {fmt(todayShift.endTime)}</Text>
                </>
              ) : (
                <Text style={[styles.preValue, { color: Colors.textMuted }]}>Chưa có ca được phân</Text>
              )}
            </View>
          </View>

          <View style={styles.preActions}>
            <TouchableOpacity style={styles.preCancelBtn} onPress={onCancel}>
              <Text style={styles.preCancelTxt}>Hủy</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.preConfirmBtn} onPress={onConfirm}>
              <Fingerprint size={18} color="#fff" />
              <Text style={styles.preConfirmTxt}>Vào ca</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ══════════════════════════════════════════════════════════════════════
// Main Screen — unified for all roles
// ══════════════════════════════════════════════════════════════════════
export default function HomeScreenWrapper() {
  return <HomeScreen />;
}

function HomeScreen() {
  const { user, isAdmin, isLeader, startLocationTracking, stopLocationTracking, refreshShiftStatusFromServer } = useAuth();
  const router    = useRouter();
  const insets    = useSafeAreaInsets();
  const { unreadCount } = useUnreadNotifications();
  const { refreshIfStale: gpsRefreshIfStale } = useGps();
  const { invalidateList } = useWorkContext();

  // ── Data states ──
  const [targets, setTargets]                   = useState<any[]>([]);
  const [isLoadingTargets, setIsLoadingTargets] = useState(true);
  const [assignedTargetId, setAssignedTargetId] = useState<number | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<number | null>(null);
  const [shifts, setShifts]                     = useState<any[]>([]);
  const [hasLoadedOnce, setHasLoadedOnce]       = useState(false);
  const [isRefreshing, setIsRefreshing]         = useState(false);
  const [selectedDate, setSelectedDate]         = useState(new Date());

  // ── Team widget (leader / admin) ──
  const [teamOnline, setTeamOnline] = useState(0);
  const [teamTotal,  setTeamTotal]  = useState(0);

  // ── Check-in states ──
  const [checkInStatus,       setCheckInStatus]       = useState<"none"|"checkedin"|"checkedout">("none");
  const [mode,                setMode]                = useState<CheckMode>("none");
  const [activeShiftId,       setActiveShiftId]       = useState<number | null>(null);
  const [pendingCheckType,    setPendingCheckType]    = useState<"checkin"|"checkout">("checkin");
  const [capturedPhoto,       setCapturedPhoto]       = useState<string | null>(null);
  const [faceHoldProgress,    setFaceHoldProgress]    = useState(0);
  const [isFaceAutoCaptureActive, setIsFaceAutoCaptureActive] = useState(false);
  const progressAnim   = useRef(new Animated.Value(0)).current;
  const lastOutsideRef = useRef<number>(0);
  const cameraRef      = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();

  // ── Pre check-in modal ──
  const [showShiftModal, setShowShiftModal] = useState(false);

  // ── Checkout task states ──
  const [checkoutPendingTasks,  setCheckoutPendingTasks]  = useState<any[]>([]);
  const [showCheckoutModal,     setShowCheckoutModal]     = useState(false);
  const [checkoutUpdates,       setCheckoutUpdates]       = useState<Record<number, any>>({});
  const [checkoutSubmitting,    setCheckoutSubmitting]    = useState(false);

  // ── Today's work items ──
  const {
    items: workItems, loading: workLoading, refresh: refreshWork,
  } = useWorkItems({ assignedTo: user?.id as any, limit: 20 });
  const todayItems = workItems.filter(i => !["COMPLETED","CLOSED","CANCELLED"].includes(i.status));

  // ── Today's shift (for pre-check-in modal only) ──
  const preCheckInShift = useMemo(() => {
    const today = getVietnamTodayKey();
    return shifts.find(s => parseShiftDateKey(s.shiftDate) === today && ["scheduled","confirmed"].includes(s.status)) ?? null;
  }, [shifts]);

  // ── Derived ──
  const selectedTarget = selectedTargetId ? targets.find(t => t.id === selectedTargetId) : targets[0];
  const assignedTarget = assignedTargetId ? targets.find(t => t.id === assignedTargetId) : null;
  const shortcuts      = isAdmin ? ADMIN_SHORTCUTS : isLeader ? LEADER_SHORTCUTS : EMP_SHORTCUTS;
  const authHeader     = { Authorization: `Bearer ${user?.token}` };

  // ── Geofencing ──
  const {
    currentLocation, distance, isInside, isLoading: geoLoading,
    gpsStatus, gpsStatusText,
  } = useGeofencing({
    lat:    selectedTarget?.lat    ?? 0,
    lng:    selectedTarget?.lng    ?? 0,
    radius: selectedTarget?.radius ?? 50,
  });

  // ── Fetch targets + assignment ──
  const fetchData = useCallback(async (showLoading = true) => {
    if (!user?.token) return;
    try {
      if (showLoading) setIsLoadingTargets(true);
      const [targetsRes, assignRes] = await Promise.all([
        fetch(API.TARGETS.LIST,    { headers: authHeader }),
        fetch(API.ASSIGNMENTS.ME,  { headers: authHeader }),
      ]);
      let fetched: any[] = [];
      if (targetsRes.ok) {
        fetched = await targetsRes.json();
        const seen = new Set<number>();
        setTargets(fetched.filter((t: any) => { if (seen.has(t.id)) return false; seen.add(t.id); return true; }));
      }
      if (assignRes.ok) {
        const a = await assignRes.json();
        const tid = a?.assignedTargetId ?? null;
        setAssignedTargetId(tid);
        if (tid) setSelectedTargetId(tid);
        else if (fetched.length > 0 && !selectedTargetId) setSelectedTargetId(fetched[0].id);
      } else if (fetched.length > 0 && !selectedTargetId) {
        setSelectedTargetId(fetched[0].id);
      }
    } catch {}
    finally { if (showLoading) { setIsLoadingTargets(false); setHasLoadedOnce(true); } }
  }, [user?.token, selectedTargetId]);

  const fetchShifts = useCallback(async () => {
    if (!user?.token) return;
    try {
      const res = await fetch(API.SCHEDULE.LIST, { headers: authHeader });
      if (res.ok) setShifts(await res.json());
    } catch {}
  }, [user?.token]);

  const syncCheckInStatus = useCallback(async () => {
    if (!user?.token) return;
    const s = await refreshShiftStatusFromServer();
    setCheckInStatus(s === "checkedin" ? "checkedin" : s === "checkedout" ? "checkedout" : "none");
  }, [user?.token, refreshShiftStatusFromServer]);

  // ── Team fetch for leader / admin ──
  const fetchTeam = useCallback(async () => {
    if (!user?.token || (!isLeader && !isAdmin)) return;
    try {
      const res = await fetch(API.LOCATION.EMPLOYEES, { headers: authHeader });
      if (res.ok) {
        const locs: any[] = await res.json();
        setTeamTotal(locs.length);
        setTeamOnline(locs.filter(e => e.isOnline).length);
      }
    } catch {}
  }, [user?.token, isLeader, isAdmin]);

  useFocusEffect(useCallback(() => {
    fetchData(!hasLoadedOnce);
    fetchShifts();
    syncCheckInStatus();
    gpsRefreshIfStale();
    fetchTeam();
    refreshWork();
  }, [user?.token, hasLoadedOnce]));

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await Promise.all([fetchData(false), fetchShifts(), syncCheckInStatus(), fetchTeam(), refreshWork()]);
    setIsRefreshing(false);
  }, [fetchData, fetchShifts, syncCheckInStatus, fetchTeam, refreshWork]);

  // ── GPS outside alert ──
  useEffect(() => {
    if (geoLoading || isInside || distance == null || !selectedTarget) return;
    const now = Date.now();
    if (now - lastOutsideRef.current < 30000) return;
    lastOutsideRef.current = now;
    alertHaptic().catch(() => {});
    notify({ title: "Bạn đang ở ngoài vùng chấm công", message: `Cách mục tiêu ${distance}m` }).catch(() => {});
  }, [isInside, distance, geoLoading, selectedTarget]);

  // ── Face ensure ──
  const ensureRegisteredFace = useCallback(async (): Promise<boolean> => {
    if (!user?.token) return false;
    try {
      const res = await fetch(API.FACE.ME, { headers: authHeader });
      if (!res.ok) return false;
      const json = await res.json().catch(() => ({}));
      // Backend trả về { success, data: { photoUri, hasEmbedding, embeddingModel } }
      const data = json?.data ?? json;
      const uri  = data?.photoUri ? String(data.photoUri) : null;
      if (!uri) return false;
      if ((!data?.hasEmbedding || !String(data?.embeddingModel || "").startsWith("face-api")) && uri) {
        // Best-effort sync — không block check-in nếu sync thất bại
        await syncFaceEmbeddingToServer(user.token).catch(() => {});
      }
      return !!uri;
    } catch { return false; }
  }, [user?.token]);

  useEffect(() => { if (user?.token) ensureRegisteredFace().catch(() => {}); }, [user?.token]);

  // ── Face auto-capture ──
  useEffect(() => {
    let interval: any = null;
    if (isFaceAutoCaptureActive && mode === "camera") {
      interval = setInterval(() => {
        setFaceHoldProgress(prev => {
          const next = prev + FACE_CAPTURE_TICK_MS;
          if (next >= FACE_HOLD_MS) { takePicture(); return 0; }
          return next;
        });
      }, FACE_CAPTURE_TICK_MS);
      Animated.timing(progressAnim, { toValue:1, duration:FACE_HOLD_MS, useNativeDriver:false }).start();
    } else {
      setFaceHoldProgress(0); progressAnim.setValue(0);
    }
    return () => { if (interval) clearInterval(interval); };
  }, [isFaceAutoCaptureActive, mode]);

  // ── Camera ──
  const takePicture = useCallback(async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (photo?.uri) {
        const previewUri = await prepareFacePreview(photo.uri);
        if (!previewUri) { Alert.alert("Lỗi","Không thể xử lý ảnh."); return; }
        setIsFaceAutoCaptureActive(false); setFaceHoldProgress(0); progressAnim.setValue(0);
        setCapturedPhoto(previewUri); setMode("preview");
        return previewUri;
      }
    } catch { Alert.alert("Lỗi","Không thể chụp ảnh."); }
    return null;
  }, [progressAnim]);

  const toBase64 = useCallback(async (uri: string): Promise<string|null> => {
    try {
      const clean = uri.trim();
      if (clean.startsWith("data:image/")) return clean;
      if (!clean.startsWith("file://")) return null;
      const b64  = await FileSystem.readAsStringAsync(clean, { encoding: "base64" as any });
      const mime = clean.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
      return `data:${mime};base64,${b64}`;
    } catch { return null; }
  }, []);

  // ── Start check-in ──
  const startCheckIn = useCallback(async (type: "checkin"|"checkout") => {
    if (!selectedTarget) {
      Alert.alert("Chưa có mục tiêu", "Vui lòng kéo xuống để làm mới.");
      return;
    }
    const effectiveTargetId = selectedTargetId ?? selectedTarget.id;
    const okFace = await ensureRegisteredFace();
    if (!okFace) { Alert.alert("Chưa có khuôn mặt","Bạn chưa có dữ liệu khuôn mặt hoặc chưa được admin duyệt."); return; }
    const today      = getVietnamTodayKey();
    const todayShift = shifts.find(s => parseShiftDateKey(s.shiftDate) === today && ["scheduled","confirmed"].includes(s.status));
    if (todayShift) {
      setActiveShiftId(todayShift.id);
      if (todayShift.targetId && targets.some(t => t.id === todayShift.targetId)) setSelectedTargetId(todayShift.targetId);
    } else setActiveShiftId(null);
    if (assignedTargetId && effectiveTargetId !== assignedTargetId) {
      Alert.alert("Không thể chấm công", `Bạn chỉ được chấm công tại: ${assignedTarget?.name ?? assignedTargetId}.`);
      return;
    }
    if (!isInside) {
      alertHaptic().catch(() => {});
      Alert.alert("Ngoài vùng chấm công", `Cách ${selectedTarget.name} ${distance ?? "?"}m. Vào trong bán kính ${selectedTarget.radius}m.`);
      return;
    }
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) { Alert.alert("Cần quyền truy cập camera"); return; }
    }
    setPendingCheckType(type); setCapturedPhoto(null); setMode("camera");
    setIsFaceAutoCaptureActive(true); setFaceHoldProgress(0); progressAnim.setValue(0);
  }, [selectedTargetId, selectedTarget, ensureRegisteredFace, shifts, targets, assignedTargetId,
      assignedTarget, isInside, distance, permission, requestPermission, progressAnim]);

  // ── Checkout flow ──
  const handleCheckoutPress = useCallback(async () => {
    try {
      const res = await fetch(API.TASKS.CHECKOUT_PENDING, { headers: authHeader });
      if (res.ok) {
        const pending = await res.json();
        if (Array.isArray(pending) && pending.length > 0) {
          setCheckoutPendingTasks(pending);
          const defaults: Record<number, any> = {};
          pending.forEach((t: any) => { defaults[t.id] = { status: "incomplete", note: "" }; });
          setCheckoutUpdates(defaults);
          setShowCheckoutModal(true);
          return;
        }
      }
    } catch {}
    startCheckIn("checkout");
  }, [user?.token, startCheckIn]);

  const submitCheckoutTasks = useCallback(async () => {
    setCheckoutSubmitting(true);
    try {
      const updates = Object.entries(checkoutUpdates).map(([id, u]) => ({
        id: parseInt(id), status: u.status, note: u.note || undefined,
      }));
      await fetch(API.TASKS.CHECKOUT_SUBMIT, {
        method: "POST",
        headers: { ...authHeader, "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
    } catch {}
    setShowCheckoutModal(false); setCheckoutSubmitting(false);
    startCheckIn("checkout");
  }, [checkoutUpdates, user?.token, startCheckIn]);

  // ── Confirm check-in ──
  const confirmCheckIn = useCallback(async () => {
    if (!capturedPhoto || !currentLocation || !selectedTarget) { Alert.alert("Lỗi","Chưa có ảnh chấm công."); return; }
    const photoDataUrl = await toBase64(capturedPhoto);
    if (!photoDataUrl) { Alert.alert("Lỗi","Không thể xử lý ảnh."); return; }

    // GPS debug: log everything sent to the API so issues can be diagnosed from device logs.
    console.info("[CHECKIN_GPS]", JSON.stringify({
      type:            pendingCheckType,
      userLat:         currentLocation.latitude,
      userLng:         currentLocation.longitude,
      accuracy:        currentLocation.accuracy,
      targetId:        selectedTarget.id,
      targetName:      selectedTarget.name,
      targetLat:       selectedTarget.lat,
      targetLng:       selectedTarget.lng,
      radius:          selectedTarget.radius,
      distanceMeters:  distance ?? null,
      isInside,
      shiftId:         activeShiftId,
      gpsAgeMs:        Date.now() - currentLocation.timestamp,
    }));

    try {
      const response = await fetch(API.CHECK_IN.CREATE, {
        method: "POST",
        headers: { "Content-Type":"application/json", Authorization:`Bearer ${user?.token}` },
        body: JSON.stringify({
          targetId: selectedTarget.id, checkType: pendingCheckType,
          lat: currentLocation.latitude, lng: currentLocation.longitude,
          distanceMeters: distance || 0, photoUri: photoDataUrl, shiftId: activeShiftId,
        }),
      });
      if (response.ok) {
        if (pendingCheckType === "checkin") { await startLocationTracking(); setCheckInStatus("checkedin"); }
        else { await stopLocationTracking(); setCheckInStatus("checkedout"); }
        notify({ title: pendingCheckType === "checkin" ? "Đã vào ca" : "Đã ra ca", message: selectedTarget.name }).catch(() => {});
        setCapturedPhoto(null); setActiveShiftId(null); setMode("success");
        setTimeout(() => setMode("none"), 2000);
        if (pendingCheckType === "checkin") { setTimeout(() => refreshWork(), 500); }
      } else {
        const data = await response.json().catch(() => ({}));
        console.warn("[CHECKIN_REJECTED]", JSON.stringify({
          status:        response.status,
          code:          data?.code,
          error:         data?.error,
          gpsDistance:   data?.gpsDistance,
          faceDistance:  data?.faceDistance,
          retake:        data?.retake ?? false,
        }));
        if (data?.retake) { Alert.alert("Cần chụp lại", data?.error || "Khuôn mặt chưa rõ nét.", [{ text: "Chụp lại", onPress: retake }]); return; }
        setMode("none"); setCapturedPhoto(null);
        Alert.alert("Xác thực bị từ chối", data?.error || "Chấm công thất bại.");
      }
    } catch {
      setMode("none"); setCapturedPhoto(null);
      Alert.alert("Cần kết nối mạng","Chấm công yêu cầu xác thực trực tuyến.");
    }
  }, [capturedPhoto, currentLocation, selectedTarget, toBase64, user?.token,
      pendingCheckType, distance, activeShiftId, startLocationTracking, stopLocationTracking]);

  const retake = useCallback(() => {
    setCapturedPhoto(null); setFaceHoldProgress(0); progressAnim.setValue(0);
    setMode("camera"); setIsFaceAutoCaptureActive(true);
  }, [progressAnim]);

  // ── Accept work item inline ──
  const acceptWorkItem = useCallback(async (itemId: number) => {
    try {
      const res = await fetch(API.V2.WORK.ITEM_ACTION(itemId, "accept"), {
        method: "POST",
        headers: { Authorization: `Bearer ${user?.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (res.ok) { invalidateList(); refreshWork(); }
    } catch {}
  }, [user?.token, invalidateList, refreshWork]);

  // ── Render ──
  return (
    <View style={styles.container}>
      <ScrollView
        style={{ flex:1 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        {/* ── Header ── */}
        <LinearGradient
          colors={[Colors.primary, Colors.primaryDark]}
          style={[styles.header, { paddingTop: insets.top + Spacing.sm }]}
          start={{ x:0,y:0 }} end={{ x:1,y:1 }}
        >
          <View style={styles.headerContent}>
            <Avatar name={user?.name} size="md" />
            <View style={styles.headerText}>
              <Text style={styles.greetSmall}>Xin chào,</Text>
              <Text style={styles.greetName}>{user?.name?.split(" ").pop() ?? "Bạn"}</Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push(isAdmin ? "/admin-notifications" : "/notifications")}
              style={styles.bellBtn}
            >
              <Bell size={22} color="#fff" />
              {unreadCount > 0 && (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeTxt}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
          <View style={styles.calWrap}>
            <WeekCalendar selectedDate={selectedDate} onSelect={setSelectedDate} />
          </View>
        </LinearGradient>

        <View style={styles.body}>
          {/* ── Check-in card ── */}
          {isLoadingTargets ? (
            <View style={[styles.checkCard, styles.checkCardLoading]}>
              <ActivityIndicator color={Colors.primary} size="large" />
              <Text style={styles.loadingTxt}>Đang tải dữ liệu...</Text>
            </View>
          ) : !selectedTarget ? (
            <View style={[styles.checkCard, styles.checkCardLoading]}>
              <ShieldAlert size={36} color={Colors.warning} />
              <Text style={styles.loadingTxt}>Chưa có mục tiêu chấm công</Text>
            </View>
          ) : (
            <CheckInCard
              status={checkInStatus}
              target={selectedTarget}
              isInside={isInside}
              distance={distance}
              gpsStatusText={gpsStatusText}
              onCheckIn={() => setShowShiftModal(true)}
              onCheckOut={handleCheckoutPress}
              isLoading={geoLoading}
            />
          )}

          {/* ── Leader / Admin team widget ── */}
          {(isLeader || isAdmin) && <TeamWidget online={teamOnline} total={teamTotal} />}

          {/* ── Today's work items (shown after check-in) ── */}
          {checkInStatus === "checkedin" && !workLoading && todayItems.length > 0 && (
            <TodayWorkSection
              items={todayItems}
              onAccept={acceptWorkItem}
              onViewAll={() => router.push(isLeader ? "/leader-work" : "/employee-tasks")}
              router={router}
            />
          )}

          {/* ── Shortcuts ── */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Truy cập nhanh</Text>
            <ShortcutGrid shortcuts={shortcuts} onPress={(route) => router.push(route as any)} />
          </View>
        </View>
      </ScrollView>

      {/* ── Camera Modal ── */}
      <CameraModal
        mode={mode} cameraRef={cameraRef}
        isFaceAutoCaptureActive={isFaceAutoCaptureActive} faceHoldProgress={faceHoldProgress}
        progressAnim={progressAnim} capturedPhoto={capturedPhoto}
        currentLocation={currentLocation} selectedTarget={selectedTarget}
        pendingCheckType={pendingCheckType}
        onRetake={retake} onConfirm={confirmCheckIn} onClose={() => setMode("none")}
      />

      {/* ── Pre Check-In Modal ── */}
      <PreCheckInModal
        visible={showShiftModal}
        target={selectedTarget}
        todayShift={preCheckInShift}
        isInside={isInside}
        distance={distance}
        onConfirm={() => { setShowShiftModal(false); startCheckIn("checkin"); }}
        onCancel={() => setShowShiftModal(false)}
      />

      {/* ── Checkout Tasks Modal ── */}
      <CheckoutTasksModal
        visible={showCheckoutModal} tasks={checkoutPendingTasks}
        updates={checkoutUpdates}
        onUpdate={(id: number, key: string, val: string) =>
          setCheckoutUpdates(prev => ({ ...prev, [id]: { ...prev[id], [key]: val } }))
        }
        onConfirm={submitCheckoutTasks}
        onSkip={() => { setShowCheckoutModal(false); startCheckIn("checkout"); }}
        isSubmitting={checkoutSubmitting}
      />
    </View>
  );
}

// ── Styles ───────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex:1, backgroundColor: Colors.background },

  // Header
  header:        { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm },
  headerContent: { flexDirection:"row", alignItems:"center" },
  headerText:    { flex:1, marginLeft: Spacing.sm },
  greetSmall:    { fontSize:12, color:"rgba(255,255,255,0.75)", fontWeight:"500" },
  greetName:     { fontSize:20, color:"#fff", fontWeight:"700", letterSpacing:-0.3 },
  bellBtn:       { padding: Spacing.xs, position:"relative" },
  bellBadge:     { position:"absolute", top:0, right:0, minWidth:16, height:16, borderRadius:8, backgroundColor: Colors.danger, alignItems:"center", justifyContent:"center", borderWidth:1.5, borderColor: Colors.primary },
  bellBadgeTxt:  { fontSize:9, color:"#fff", fontWeight:"700" },

  // Calendar
  calWrap:    { marginTop: Spacing.sm },
  calStrip:   { paddingVertical: Spacing.xs, gap:4 },
  dayCell:    { alignItems:"center", paddingHorizontal:6, paddingVertical:4 },
  dowText:    { fontSize:11, fontWeight:"600", color:"rgba(255,255,255,0.65)", marginBottom:4 },
  dowActive:  { color:"#fff" },
  dayCircle:  { width:34, height:34, borderRadius:17, alignItems:"center", justifyContent:"center" },
  dayToday:   { backgroundColor:"#fff" },
  daySelected:{ backgroundColor:"rgba(255,255,255,0.25)" },
  dayNum:     { fontSize:14, fontWeight:"600", color:"rgba(255,255,255,0.85)" },
  dayNumToday:{ color: Colors.primary, fontWeight:"700" },
  dayNumSelected:{ color:"#fff" },
  todayDot:   { width:4, height:4, borderRadius:2, backgroundColor:"#fff", marginTop:2 },

  // Body
  body: { padding: Spacing.md, gap: Spacing.lg },

  // Check-in card
  checkCard:         { borderRadius: Radius.xl, overflow:"hidden", minHeight:180, ...Shadow.primary },
  checkCardLoading:  { backgroundColor: Colors.card, alignItems:"center", justifyContent:"center", gap: Spacing.sm },
  checkCardInner:    { padding: Spacing.lg, gap: Spacing.md },
  checkCardTop:      { flexDirection:"row", justifyContent:"space-between", alignItems:"flex-start" },
  checkCardStatus:   { fontSize:13, color:"rgba(255,255,255,0.75)", fontWeight:"500" },
  checkCardTime:     { fontSize:36, color:"#fff", fontWeight:"700", letterSpacing:-1, marginTop:2 },
  checkCardTimer:    { fontSize:18, color:"rgba(255,255,255,0.9)", fontWeight:"600", fontVariant:["tabular-nums"] },
  gpsInfo:           { flexDirection:"row", alignItems:"center", gap:4 },
  gpsText:           { fontSize:12, fontWeight:"600" },
  checkCardLoc:      { flexDirection:"row", alignItems:"center", gap:4 },
  checkCardLocText:  { fontSize:13, color:"rgba(255,255,255,0.75)", flex:1 },
  checkinBtn:        { flexDirection:"row", alignItems:"center", justifyContent:"center", gap: Spacing.sm, backgroundColor:"#fff", borderRadius: Radius.lg, paddingVertical: Spacing.md - 4, paddingHorizontal: Spacing.lg, ...Shadow.sm },
  checkinBtnText:    { fontSize:16, fontWeight:"700", color: Colors.primary },
  checkoutBtn:       {},
  doneBtn:           { backgroundColor:"rgba(255,255,255,0.15)" },
  loadingTxt:        { fontSize:14, color: Colors.textMuted, marginTop: Spacing.sm },
  cardCircle1:       { position:"absolute", top:-40, right:-40, width:160, height:160, borderRadius:80, backgroundColor:"rgba(255,255,255,0.08)" },
  cardCircle2:       { position:"absolute", bottom:-20, left:-20, width:100, height:100, borderRadius:50, backgroundColor:"rgba(255,255,255,0.05)" },

  // Team widget
  teamWidget: { flexDirection:"row", alignItems:"center", gap:6, backgroundColor: Colors.card, borderRadius: Radius.md, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, borderWidth:1, borderColor: Colors.border },
  teamDot:    { width:8, height:8, borderRadius:4, backgroundColor:"#0BB783" },
  teamOnline: { fontSize:15, fontWeight:"800", color:"#0BB783" },
  teamLabel:  { fontSize:13, color: Colors.textMuted },
  teamSep:    { fontSize:13, color: Colors.textLight },
  teamTotal:  { fontSize:13, color: Colors.textMuted, marginLeft:2 },

  // Today's work
  todaySection:       { gap: Spacing.sm },
  todaySectionHeader: { flexDirection:"row", alignItems:"center", justifyContent:"space-between" },
  todaySectionTitle:  { fontSize:16, fontWeight:"700", color: Colors.text },
  viewAllBtn:         { flexDirection:"row", alignItems:"center", gap:4 },
  viewAllTxt:         { fontSize:13, color: Colors.primary, fontWeight:"600" },
  workCard:           { flexDirection:"row", alignItems:"center", gap:12, backgroundColor: Colors.card, borderRadius: Radius.md, padding: Spacing.md, borderWidth:1, borderColor: Colors.border },
  workPriDot:         { width:10, height:10, borderRadius:5, flexShrink:0 },
  workTitle:          { fontSize:14, fontWeight:"600", color: Colors.text, marginBottom:2 },
  workStatus:         { fontSize:12, fontWeight:"500" },
  acceptBtn:          { flexDirection:"row", alignItems:"center", gap:4, backgroundColor: Colors.secondary, paddingHorizontal:10, paddingVertical:6, borderRadius: Radius.sm },
  acceptBtnTxt:       { fontSize:12, fontWeight:"700", color:"#fff" },

  // Section
  section:      {},
  sectionTitle: { fontSize:16, fontWeight:"700", color: Colors.text, marginBottom: Spacing.md },

  // Shortcuts
  grid:         { flexDirection:"row", flexWrap:"wrap", gap: Spacing.sm },
  shortcut:     { width:(SW - Spacing.md * 2 - Spacing.sm * 3) / 4, alignItems:"center", gap: Spacing.xs },
  shortcutIcon: { width:52, height:52, borderRadius: Radius.md, alignItems:"center", justifyContent:"center" },
  shortcutLabel:{ fontSize:11, fontWeight:"600", color: Colors.textSecond, textAlign:"center" },

  // Camera
  camOverlay:    { flex:1, justifyContent:"space-between", paddingHorizontal: Spacing.md, paddingBottom: Spacing.xl },
  camHeader:     { flexDirection:"row", alignItems:"center", justifyContent:"space-between", paddingTop: Spacing.sm },
  camClose:      { padding: Spacing.xs },
  camTitle:      { fontSize:17, color:"#fff", fontWeight:"700" },
  faceFrameWrap: { flex:1, alignItems:"center", justifyContent:"center" },
  faceFrame:     { width:240, height:280, borderRadius:120, borderWidth:2, borderColor:"rgba(255,255,255,0.3)", position:"relative" },
  corner:        { position:"absolute", width:24, height:24, borderColor:"#fff" },
  cornerTL:      { top:-2, left:-2, borderTopWidth:3, borderLeftWidth:3, borderTopLeftRadius:6 },
  cornerTR:      { top:-2, right:-2, borderTopWidth:3, borderRightWidth:3, borderTopRightRadius:6 },
  cornerBL:      { bottom:-2, left:-2, borderBottomWidth:3, borderLeftWidth:3, borderBottomLeftRadius:6 },
  cornerBR:      { bottom:-2, right:-2, borderBottomWidth:3, borderRightWidth:3, borderBottomRightRadius:6 },
  progressBar:   { marginTop: Spacing.md, width:240, height:4, borderRadius:2, backgroundColor:"rgba(255,255,255,0.2)", overflow:"hidden" },
  progressFill:  { height:"100%", backgroundColor: Colors.primary, borderRadius:2 },
  progressText:  { fontSize:12, color:"rgba(255,255,255,0.75)", textAlign:"center", marginTop: Spacing.sm },
  faceHint:      { fontSize:14, color:"rgba(255,255,255,0.8)", textAlign:"center", lineHeight:20 },

  // Preview
  previewGrad:    { position:"absolute", bottom:0, left:0, right:0, paddingHorizontal: Spacing.md, paddingTop: Spacing.xl },
  previewMeta:    { fontSize:12, color:"rgba(255,255,255,0.7)", textAlign:"center", marginBottom: Spacing.lg, lineHeight:18 },
  previewActions: { flexDirection:"row", gap: Spacing.md, paddingBottom: Spacing.md },
  retakeBtn:      { flex:1, flexDirection:"row", alignItems:"center", justifyContent:"center", gap: Spacing.xs, borderWidth:1.5, borderColor:"#fff", borderRadius: Radius.lg, paddingVertical: Spacing.md - 4 },
  retakeTxt:      { color:"#fff", fontWeight:"600" },
  confirmBtn:     { flex:2, flexDirection:"row", alignItems:"center", justifyContent:"center", gap: Spacing.xs, backgroundColor: Colors.primary, borderRadius: Radius.lg, paddingVertical: Spacing.md - 4 },
  confirmTxt:     { color:"#fff", fontWeight:"700", fontSize:16 },

  // Success
  successScreen: { flex:1, alignItems:"center", justifyContent:"center", gap: Spacing.md },
  successCircle: { width:120, height:120, borderRadius:60, backgroundColor:"rgba(255,255,255,0.2)", alignItems:"center", justifyContent:"center" },
  successTitle:  { fontSize:26, fontWeight:"700", color:"#fff" },
  successSub:    { fontSize:15, color:"rgba(255,255,255,0.75)" },

  // Checkout tasks modal
  taskModalOverlay: { flex:1, backgroundColor:"rgba(0,0,0,0.5)", justifyContent:"flex-end" },
  taskModalSheet:   { backgroundColor: Colors.card, borderTopLeftRadius: Radius.xxl, borderTopRightRadius: Radius.xxl, padding: Spacing.lg, paddingBottom: Spacing.xl },
  taskModalTitle:   { fontSize:18, fontWeight:"700", color: Colors.text, textAlign:"center", marginBottom: Spacing.lg },
  taskItem:         { marginBottom: Spacing.md },
  taskItemTitle:    { fontSize:15, fontWeight:"600", color: Colors.text, marginBottom: Spacing.xs },
  taskStatusRow:    { flexDirection:"row", gap: Spacing.xs },
  statusChip:       { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs - 2, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth:1, borderColor: Colors.border },
  statusChipActive: { backgroundColor: Colors.primaryLight, borderColor: Colors.primary },
  statusChipTxt:    { fontSize:12, fontWeight:"500", color: Colors.textMuted },
  statusChipTxtActive:{ color: Colors.primary, fontWeight:"600" },
  taskModalActions: { flexDirection:"row", gap: Spacing.md, marginTop: Spacing.lg },
  skipBtn:          { flex:1, alignItems:"center", paddingVertical: Spacing.md - 2, borderRadius: Radius.lg, borderWidth:1.5, borderColor: Colors.border },
  skipTxt:          { fontWeight:"600", color: Colors.textMuted },
  submitBtn:        { flex:2, alignItems:"center", paddingVertical: Spacing.md - 2, borderRadius: Radius.lg, backgroundColor: Colors.primary },
  submitTxt:        { fontWeight:"700", color:"#fff", fontSize:15 },

  // Pre check-in modal
  preOverlay:     { flex:1, backgroundColor:"rgba(0,0,0,0.5)", justifyContent:"flex-end" },
  preSheet:       { backgroundColor: Colors.card, borderTopLeftRadius: Radius.xxl, borderTopRightRadius: Radius.xxl, padding: Spacing.lg, paddingBottom: 36 },
  preHandle:      { width:40, height:4, borderRadius:2, backgroundColor: Colors.border, alignSelf:"center", marginBottom: Spacing.lg },
  preTitle:       { fontSize:20, fontWeight:"800", color: Colors.text, marginBottom: Spacing.md },
  preCard:        { flexDirection:"row", alignItems:"center", gap: Spacing.md, backgroundColor: Colors.surface, borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.sm, borderWidth:1, borderColor: Colors.border },
  preIcon:        { width:44, height:44, borderRadius: Radius.md, justifyContent:"center", alignItems:"center" },
  preLabel:       { fontSize:11, color: Colors.textMuted, fontWeight:"600", marginBottom:2 },
  preValue:       { fontSize:15, fontWeight:"700", color: Colors.text },
  preSub:         { fontSize:12, color: Colors.textMuted, marginTop:2 },
  preActions:     { flexDirection:"row", gap: Spacing.sm, marginTop: Spacing.md },
  preCancelBtn:   { flex:1, paddingVertical: Spacing.md, borderRadius: Radius.lg, backgroundColor: Colors.surface, alignItems:"center", justifyContent:"center", borderWidth:1, borderColor: Colors.border },
  preCancelTxt:   { fontSize:15, fontWeight:"700", color: Colors.textMuted },
  preConfirmBtn:  { flex:2, flexDirection:"row", alignItems:"center", justifyContent:"center", gap: Spacing.xs, paddingVertical: Spacing.md, borderRadius: Radius.lg, backgroundColor: Colors.primary },
  preConfirmTxt:  { fontSize:15, fontWeight:"700", color:"#fff" },
});
