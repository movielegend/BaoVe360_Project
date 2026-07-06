/**
 * BaoVe360 — Tab 4: Tài khoản
 * Permission-based menu system. Each menu item declares a required capability.
 * Role → capability mapping lives here; UI never checks role strings directly.
 */
import React from "react";
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";

import { useAuth } from "@/providers/AuthProvider";
import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";

import {
  Phone, Mail, CreditCard, Shield, LogOut, ChevronRight,
  Lock, Bell, ScanFace, Clock, Calendar, Wallet, Package,
  FileText, BarChart2, Building2, Users, Target,
  ListTodo, MapPin, UserCheck, LayoutDashboard,
  ArrowLeftRight, AlertTriangle, Briefcase,
} from "lucide-react-native";

// ── Permission constants ──────────────────────────────────────────────

const P = {
  // Section gates — controls section-level visibility
  GATE_PERSONAL:    "GATE_PERSONAL",
  GATE_LEADER:      "GATE_LEADER",
  GATE_ADMIN_SYS:   "GATE_ADMIN_SYS",
  GATE_ADMIN_OPS:   "GATE_ADMIN_OPS",
  // Personal capabilities (all roles)
  VIEW_HISTORY:     "VIEW_HISTORY",
  VIEW_SCHEDULE:    "VIEW_SCHEDULE",
  VIEW_PAYROLL:     "VIEW_PAYROLL",
  VIEW_EQUIPMENT:   "VIEW_EQUIPMENT",
  FACE_REGISTER:    "FACE_REGISTER",
  CHANGE_PASSWORD:  "CHANGE_PASSWORD",
  VIEW_NOTIFS:      "VIEW_NOTIFS",
  // Leader capabilities
  DEPT_TASKS:       "DEPT_TASKS",
  MY_WORK:          "MY_WORK",
  CROSS_DEPT:       "CROSS_DEPT",
  TEMPLATES:        "TEMPLATES",
  KPI:              "KPI",
  // Admin system management
  MANAGE_EMPLOYEES: "MANAGE_EMPLOYEES",
  MANAGE_DEPTS:     "MANAGE_DEPTS",
  MANAGE_SHIFTS:    "MANAGE_SHIFTS",
  MANAGE_ATTEND:    "MANAGE_ATTEND",
  MANAGE_PAYROLL:   "MANAGE_PAYROLL",
  MANAGE_INVENTORY: "MANAGE_INVENTORY",
  EQUIP_REPORTS:    "EQUIP_REPORTS",
  APPROVE_REGS:     "APPROVE_REGS",
  SYS_NOTIFS:       "SYS_NOTIFS",
  // Admin operations
  MANAGE_TARGETS:   "MANAGE_TARGETS",
  ADMIN_MAP:        "ADMIN_MAP",
  MANAGE_WORK:      "MANAGE_WORK",
  WORK_DASHBOARD:   "WORK_DASHBOARD",
} as const;

type Perm = typeof P[keyof typeof P];

// Role → permissions mapping — only change here when adding new roles
const ROLE_PERMS: Record<string, Perm[]> = {
  employee: [
    P.GATE_PERSONAL,
    P.VIEW_HISTORY, P.VIEW_SCHEDULE, P.VIEW_PAYROLL, P.VIEW_EQUIPMENT,
    P.FACE_REGISTER, P.CHANGE_PASSWORD, P.VIEW_NOTIFS,
  ],
  leader: [
    P.GATE_PERSONAL, P.GATE_LEADER,
    P.VIEW_HISTORY, P.VIEW_SCHEDULE, P.VIEW_PAYROLL, P.VIEW_EQUIPMENT,
    P.FACE_REGISTER, P.CHANGE_PASSWORD, P.VIEW_NOTIFS,
    P.DEPT_TASKS, P.MY_WORK, P.CROSS_DEPT, P.TEMPLATES, P.KPI, P.MANAGE_SHIFTS,
  ],
  admin: [
    P.GATE_PERSONAL, P.GATE_ADMIN_SYS, P.GATE_ADMIN_OPS,
    P.VIEW_HISTORY, P.VIEW_SCHEDULE, P.VIEW_PAYROLL,
    P.FACE_REGISTER, P.CHANGE_PASSWORD, P.VIEW_NOTIFS,
    P.MANAGE_EMPLOYEES, P.MANAGE_DEPTS, P.MANAGE_SHIFTS, P.MANAGE_ATTEND,
    P.MANAGE_PAYROLL, P.MANAGE_INVENTORY, P.EQUIP_REPORTS, P.APPROVE_REGS, P.SYS_NOTIFS,
    P.MANAGE_TARGETS, P.ADMIN_MAP, P.MANAGE_WORK, P.WORK_DASHBOARD,
    P.TEMPLATES, P.KPI, P.CROSS_DEPT,
  ],
};

// ── Menu configuration ────────────────────────────────────────────────

interface ItemCfg {
  icon: any; color: string; bg: string;
  label: string; sub?: string;
  perm: Perm; route: string;
}
interface SectionCfg {
  title: string;
  gate: Perm;       // section visible only if user has this gate perm
  items: ItemCfg[];
}

const SECTIONS: SectionCfg[] = [
  {
    title: "Nghiệp vụ",
    gate: P.GATE_PERSONAL,
    items: [
      { icon: Clock,     color: "#0BB783", bg: "#E6FBF4", label: "Lịch sử chấm công", perm: P.VIEW_HISTORY,   route: "/(tabs)/history"   },
      { icon: Calendar,  color: "#F59E0B", bg: "#FFFBEB", label: "Lịch ca làm việc",  perm: P.VIEW_SCHEDULE,  route: "/(tabs)/schedule"  },
      { icon: Wallet,    color: "#22C55E", bg: "#F0FDF4", label: "Phiếu lương",        perm: P.VIEW_PAYROLL,   route: "/(tabs)/salary"    },
      { icon: Package,   color: "#EF4444", bg: "#FEF2F2", label: "Tài sản được cấp",  perm: P.VIEW_EQUIPMENT, route: "/(tabs)/equipment" },
    ],
  },
  {
    title: "Tài khoản & Bảo mật",
    gate: P.GATE_PERSONAL,
    items: [
      { icon: ScanFace, color: "#4F46E5", bg: "#EEF2FF", label: "Đăng ký khuôn mặt", sub: "Chụp 3 góc để tăng độ chính xác chấm công", perm: P.FACE_REGISTER,   route: "/register-face"  },
      { icon: Lock,     color: "#6B7280", bg: "#F3F4F6", label: "Đổi mật khẩu",       perm: P.CHANGE_PASSWORD, route: "/change-password" },
      { icon: Bell,     color: "#F59E0B", bg: "#FFFBEB", label: "Thông báo",           perm: P.VIEW_NOTIFS,     route: "/notifications"   },
    ],
  },
  {
    title: "Quản lý phòng ban",
    gate: P.GATE_LEADER,
    items: [
      { icon: ListTodo,      color: "#059669", bg: "#ECFDF5", label: "Công việc phòng ban", perm: P.DEPT_TASKS,    route: "/leader-dept-tasks"    },
      { icon: Calendar,      color: "#06B6D4", bg: "#ECFEFF", label: "Phân ca nhân viên",   perm: P.MANAGE_SHIFTS, route: "/admin-shifts"         },
      { icon: Briefcase,     color: "#0891B2", bg: "#F0F9FF", label: "Nhiệm vụ của tôi",    perm: P.MY_WORK,       route: "/leader-work"          },
      { icon: ArrowLeftRight,color: "#D97706", bg: "#FFF7ED", label: "Yêu cầu liên phòng",  perm: P.CROSS_DEPT, route: "/cross-dept-requests"  },
      { icon: FileText,      color: "#6366F1", bg: "#EEF2FF", label: "Templates",            perm: P.TEMPLATES,  route: "/work-templates"       },
      { icon: BarChart2,     color: "#8B5CF6", bg: "#F5F3FF", label: "Báo cáo KPI",          perm: P.KPI,        route: "/work-kpi"             },
    ],
  },
  {
    title: "Quản trị hệ thống",
    gate: P.GATE_ADMIN_SYS,
    items: [
      { icon: Users,         color: "#4F46E5", bg: "#EEF2FF", label: "Nhân viên",             perm: P.MANAGE_EMPLOYEES, route: "/admin-users"                 },
      { icon: Building2,     color: "#14B8A6", bg: "#F0FDFA", label: "Phòng ban",             perm: P.MANAGE_DEPTS,     route: "/admin-departments"           },
      { icon: Calendar,      color: "#06B6D4", bg: "#ECFEFF", label: "Ca làm / Xếp ca",       perm: P.MANAGE_SHIFTS,    route: "/admin-shifts"                },
      { icon: Clock,         color: "#0BB783", bg: "#E6FBF4", label: "Quản lý chấm công",     perm: P.MANAGE_ATTEND,    route: "/admin-checkin-history"       },
      { icon: Lock,          color: "#0BB783", bg: "#E6FBF4", label: "Duyệt chấm công",       perm: P.MANAGE_PAYROLL,   route: "/admin-timesheet-review"      },
      { icon: Wallet,        color: "#22C55E", bg: "#F0FDF4", label: "Payroll",               perm: P.MANAGE_PAYROLL,   route: "/admin-payroll"               },
      { icon: Package,       color: "#EC4899", bg: "#FDF2F8", label: "Kho CCHT",              perm: P.MANAGE_INVENTORY, route: "/admin-inventory"             },
      { icon: AlertTriangle, color: "#F97316", bg: "#FFF7ED", label: "Báo cáo thiết bị",      perm: P.EQUIP_REPORTS,    route: "/admin-equipment-reports"     },
      { icon: UserCheck,     color: "#06B6D4", bg: "#ECFEFF", label: "Duyệt đăng ký",         perm: P.APPROVE_REGS,     route: "/admin-pending-registrations" },
      { icon: Bell,          color: "#EF4444", bg: "#FEF2F2", label: "Thông báo hệ thống",    perm: P.SYS_NOTIFS,       route: "/admin-notifications"         },
    ],
  },
  {
    title: "Điều hành",
    gate: P.GATE_ADMIN_OPS,
    items: [
      { icon: Target,         color: "#F59E0B", bg: "#FFFBEB", label: "Mục tiêu chấm công",   perm: P.MANAGE_TARGETS,  route: "/admin-targets"       },
      { icon: MapPin,         color: "#0BB783", bg: "#E6FBF4", label: "Bản đồ giám sát",      perm: P.ADMIN_MAP,       route: "/(tabs)/admin-home"   },
      { icon: Briefcase,      color: "#059669", bg: "#ECFDF5", label: "Tạo công việc",        perm: P.MANAGE_WORK,     route: "/admin-work"          },
      { icon: LayoutDashboard,color: "#7C3AED", bg: "#F5F3FF", label: "Dashboard công việc",  perm: P.WORK_DASHBOARD,  route: "/work-dashboard"      },
      { icon: FileText,       color: "#6366F1", bg: "#EEF2FF", label: "Templates",            perm: P.TEMPLATES,       route: "/work-templates"      },
      { icon: BarChart2,      color: "#8B5CF6", bg: "#F5F3FF", label: "Báo cáo KPI",          perm: P.KPI,             route: "/work-kpi"            },
      { icon: ArrowLeftRight, color: "#D97706", bg: "#FFF7ED", label: "Yêu cầu liên phòng",   perm: P.CROSS_DEPT,      route: "/cross-dept-requests" },
    ],
  },
];

// ── Sub-components ────────────────────────────────────────────────────

function InfoRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIconWrap}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue}>{value}</Text>
      </View>
    </View>
  );
}

function MenuRow({ item, onPress }: { item: ItemCfg; onPress: () => void }) {
  const Icon = item.icon;
  return (
    <TouchableOpacity style={styles.menuRow} onPress={onPress} activeOpacity={0.75}>
      <View style={[styles.menuIconWrap, { backgroundColor: item.bg }]}>
        <Icon size={19} color={item.color} strokeWidth={1.8} />
      </View>
      <View style={styles.menuText}>
        <Text style={styles.menuLabel}>{item.label}</Text>
        {item.sub && <Text style={styles.menuSub}>{item.sub}</Text>}
      </View>
      <ChevronRight size={16} color={Colors.textLight} />
    </TouchableOpacity>
  );
}

function SectionBlock({ section, onPress }: { section: SectionCfg & { items: ItemCfg[] }; onPress: (route: string) => void }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{section.title}</Text>
      <View style={styles.sectionCard}>
        {section.items.map((item, i) => (
          <React.Fragment key={item.label}>
            <MenuRow item={item} onPress={() => onPress(item.route)} />
            {i < section.items.length - 1 && <View style={styles.divider} />}
          </React.Fragment>
        ))}
      </View>
    </View>
  );
}

// ══════════════════════════════════════════════════════════════════════
// Screen
// ══════════════════════════════════════════════════════════════════════
export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const router            = useRouter();
  const insets            = useSafeAreaInsets();

  const userRole    = user?.role ?? "employee";
  const perms       = new Set<Perm>(ROLE_PERMS[userRole] ?? ROLE_PERMS.employee);
  const has         = (p: Perm) => perms.has(p);

  const roleLabel   = userRole === "admin" ? "Quản trị viên" : userRole === "leader" ? "Trưởng bộ phận" : "Nhân viên";
  const roleVariant: "secondary" | "primary" | "neutral" = userRole === "admin" ? "secondary" : userRole === "leader" ? "primary" : "neutral";

  const handleLogout = () => {
    Alert.alert("Đăng xuất", "Bạn có chắc muốn đăng xuất?", [
      { text: "Hủy", style: "cancel" },
      { text: "Đăng xuất", style: "destructive", onPress: async () => { await logout(); router.replace("/login"); } },
    ]);
  };

  const navigate = (route: string) => router.push(route as never);

  const visibleSections = SECTIONS
    .filter(s => has(s.gate))
    .map(s => ({ ...s, items: s.items.filter(item => has(item.perm)) }))
    .filter(s => s.items.length > 0);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>

        {/* ── Hero ── */}
        <LinearGradient
          colors={[Colors.primary, Colors.primaryDark]}
          style={styles.hero}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        >
          <View style={styles.heroBg1} />
          <View style={styles.heroBg2} />
          <Avatar name={user?.name} size="xl" />
          <Text style={styles.heroName}>{user?.name ?? "—"}</Text>
          <Text style={styles.heroTitle}>{user?.title ?? "Nhân viên"}</Text>
          <View style={styles.heroBadges}>
            <Badge label={roleLabel} variant={roleVariant} />
            {user?.departmentName && <Badge label={user.departmentName} variant="neutral" />}
          </View>
        </LinearGradient>

        {/* ── Info card ── */}
        <View style={styles.infoCard}>
          <InfoRow icon={<Phone size={17} color={Colors.primary} />}    label="Điện thoại"   value={user?.phone ?? "—"} />
          <View style={styles.infoDivider} />
          <InfoRow icon={<Mail size={17} color={Colors.primary} />}     label="Email"        value={user?.email ?? "—"} />
          <View style={styles.infoDivider} />
          <InfoRow icon={<CreditCard size={17} color={Colors.primary} />} label="CCCD"       value={user?.idCard ?? "—"} />
          <View style={styles.infoDivider} />
          <InfoRow icon={<Shield size={17} color={Colors.primary} />}   label="Mã nhân viên" value={user?.userCode ?? `#${user?.id ?? "—"}`} />
        </View>

        {/* ── Dynamic sections ── */}
        {visibleSections.map(section => (
          <SectionBlock key={section.title} section={section} onPress={navigate} />
        ))}

        {/* ── Logout ── */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.8}>
          <View style={styles.logoutIcon}><LogOut size={20} color={Colors.danger} /></View>
          <Text style={styles.logoutTxt}>Đăng xuất</Text>
        </TouchableOpacity>

        <Text style={styles.versionTxt}>BaoVe360 v2.0 · Powered by ML</Text>
      </ScrollView>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container:     { flex: 1, backgroundColor: Colors.background },
  scrollContent: { paddingBottom: 40 },

  hero: {
    alignItems: "center",
    paddingTop: Spacing.lg, paddingBottom: Spacing.xl, paddingHorizontal: Spacing.md,
    gap: Spacing.xs, overflow: "hidden",
  },
  heroBg1: { position: "absolute", top: -60, right: -60, width: 200, height: 200, borderRadius: 100, backgroundColor: "rgba(255,255,255,0.08)" },
  heroBg2: { position: "absolute", bottom: -30, left: -30, width: 130, height: 130, borderRadius: 65, backgroundColor: "rgba(255,255,255,0.05)" },
  heroName:   { fontSize: 22, fontWeight: "800", color: "#fff", letterSpacing: -0.3, marginTop: Spacing.xs },
  heroTitle:  { fontSize: 14, color: "rgba(255,255,255,0.75)" },
  heroBadges: { flexDirection: "row", gap: Spacing.xs, marginTop: Spacing.xs },

  infoCard: {
    backgroundColor: Colors.card,
    marginHorizontal: Spacing.md, marginTop: -Spacing.lg,
    borderRadius: Radius.xl, padding: Spacing.md,
    ...Shadow.md,
  },
  infoRow:     { flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingVertical: Spacing.xs + 2 },
  infoIconWrap:{ width: 36, height: 36, borderRadius: Radius.sm, backgroundColor: Colors.primaryLight, alignItems: "center", justifyContent: "center" },
  infoLabel:   { fontSize: 11, color: Colors.textMuted, fontWeight: "500" },
  infoValue:   { fontSize: 14, color: Colors.text, fontWeight: "600", marginTop: 1 },
  infoDivider: { height: 1, backgroundColor: Colors.divider, marginVertical: 2 },

  section:     { marginHorizontal: Spacing.md, marginTop: Spacing.md },
  sectionTitle:{ fontSize: 12, fontWeight: "700", color: Colors.textMuted, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: Spacing.xs },
  sectionCard: { backgroundColor: Colors.card, borderRadius: Radius.lg, overflow: "hidden", ...Shadow.xs },

  menuRow:     { flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md - 2 },
  menuIconWrap:{ width: 38, height: 38, borderRadius: Radius.sm, alignItems: "center", justifyContent: "center" },
  menuText:    { flex: 1 },
  menuLabel:   { fontSize: 15, color: Colors.text, fontWeight: "600" },
  menuSub:     { fontSize: 12, color: Colors.textMuted, marginTop: 1, lineHeight: 16 },
  divider:     { height: 1, backgroundColor: Colors.divider, marginLeft: Spacing.md + 38 + Spacing.md },

  logoutBtn: {
    flexDirection: "row", alignItems: "center", gap: Spacing.md,
    marginHorizontal: Spacing.md, marginTop: Spacing.md,
    backgroundColor: Colors.card, borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.md - 2,
    borderWidth: 1, borderColor: Colors.dangerLight, ...Shadow.xs,
  },
  logoutIcon: { width: 38, height: 38, borderRadius: Radius.sm, backgroundColor: Colors.dangerLight, alignItems: "center", justifyContent: "center" },
  logoutTxt:  { flex: 1, fontSize: 15, fontWeight: "700", color: Colors.danger },

  versionTxt: { textAlign: "center", color: Colors.textLight, fontSize: 12, marginTop: Spacing.xl },
});
