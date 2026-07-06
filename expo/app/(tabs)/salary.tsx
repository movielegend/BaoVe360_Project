import { Colors } from "@/constants/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { API } from "@/constants/api";
import { useAuth } from "@/providers/AuthProvider";
import { useRealtimeData } from "@/hooks/useRealtimeData";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, Platform, Image } from "react-native";
import { Wallet, Calendar, CheckCircle, XCircle, MapPin, ChevronLeft } from "lucide-react-native";
import TapImage from "@/components/TapImage";
import { formatVietnamTime, getPreferredCheckInImageUri, getPreferredCheckInPhotoUri, getVietnamDateKey } from "@/utils/helpers";
import MLWatermark from "@/components/MLWatermark";

interface CheckInFromAPI {
  id: number;
  userId: number;
  checkType: "checkin" | "checkout";
  latitude?: number;
  longitude?: number;
  checkTime: string;
  photoUri?: string | null;
  originalPhotoUri?: string | null;
  displayPhotoUri?: string | null;
  targetName?: string;
  distanceMeters?: number;
  faceVerified?: boolean;
}

interface PayrollRow {
  id: number;
  monthYear: string;
  basicSalaryFixed: number;
  standardWorkDays: number;
  actualWorkDays: number;
  allowedLeaveDays: number;
  unapprovedLeaveDays: number;
  allowance: number;
  nightShiftAllowance: number;
  attendanceBonus: number;
  overtimePay: number;
  lateDeduction: number;
  unapprovedLeaveDeduction: number;
  totalSalary: number;
  status: string;
  lateMinutes: number;
  otHours: number;
}

interface DayData {
  date: string;
  checkIns: CheckInFromAPI[];
  status: "checked-in" | "absent";
}

interface ShiftAssignment {
  id: number;
  userId: number;
  shiftTemplateId: number;
  monthYear: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  isNightShift: boolean;
  overtimeHours?: number;
  targetName?: string;
}

export default function SalaryScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth() + 1);
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [overview, setOverview] = useState<PayrollRow | null>(null);
  const [checkIns, setCheckIns] = useState<CheckInFromAPI[]>([]);
  const [shiftAssignment, setShiftAssignment] = useState<ShiftAssignment | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useRealtimeData({
    onShiftAssignmentUpdated: (data) => {
      console.log('📡 [SALARY] Received shiftAssignment:updated event:', data);
      const monthYear = `${String(currentMonth).padStart(2, '0')}/${currentYear}`;
      console.log('📡 [SALARY] Current user:', user?.id, 'type:', typeof user?.id);
      console.log('📡 [SALARY] Event userId:', data.userId, 'type:', typeof data.userId);
      console.log('📡 [SALARY] Current monthYear:', monthYear);
      console.log('📡 [SALARY] Event monthYear:', data.monthYear);
      
      if (user) {
        const userIdStr = String(user.id);
        const eventUserIdStr = String(data.userId);
        
        console.log('📡 [SALARY] Comparing:', userIdStr, 'vs', eventUserIdStr);
        console.log('📡 [SALARY] Month match:', data.monthYear === monthYear);
        
        if (userIdStr === eventUserIdStr && data.monthYear === monthYear) {
          console.log('📡 [SALARY] MATCH! Calling fetchData...');
          fetchData();
        }
      }
    }
  });

  const monthYear = `${String(currentMonth).padStart(2, '0')}/${currentYear}`;

  const fetchData = useCallback(async () => {
    if (!user?.id) {
      console.log("❌ [SALARY] No user.id, skipping fetchData");
      return;
    }
    console.log("📡 [SALARY] === Starting fetchData ===");
    console.log("📡 [SALARY] User:", user.id, "Month:", monthYear);
    setIsLoading(true);
    try {
      // 1. Fetch overview
      console.log("📡 [SALARY] 1/3 - Fetching overview...");
      const overviewRes = await fetch(`${API.SALARY.OVERVIEW}?month=${encodeURIComponent(monthYear)}`, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      console.log("📡 [SALARY] Overview response status:", overviewRes.status);
      if (overviewRes.ok) {
        const overviewData = await overviewRes.json();
        console.log("📡 [SALARY] Overview data:", overviewData);
        setOverview(overviewData);
      } else {
        console.log("⚠️ [SALARY] Overview not found (404)");
        setOverview(null);
      }
      
      // 2. Fetch shift assignment
      console.log("📡 [SALARY] 2/3 - Fetching shift assignment...");
      const shiftUrl = API.SHIFT_ASSIGNMENTS.ME(monthYear);
      console.log("📡 [SALARY] Shift assignment URL:", shiftUrl);
      const shiftRes = await fetch(shiftUrl, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      console.log("📡 [SALARY] Shift assignment response status:", shiftRes.status);
      if (shiftRes.ok) {
        const shiftData = await shiftRes.json();
        console.log("📡 [SALARY] Shift assignment data:", shiftData);
        setShiftAssignment(shiftData);
      } else {
        console.log("⚠️ [SALARY] No shift assignment found");
        setShiftAssignment(null);
      }
      
      // 3. Fetch check-ins
      console.log("📡 [SALARY] 3/3 - Fetching check-ins...");
      const checkInRes = await fetch(`${API.CHECK_IN.HISTORY}?monthYear=${encodeURIComponent(monthYear)}`, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      console.log("📡 [SALARY] Check-ins response status:", checkInRes.status);
      if (checkInRes.ok) {
        const data = await checkInRes.json();
        console.log("📡 [SALARY] Check-ins data:", data);
        if (Array.isArray(data)) {
          setCheckIns(data);
        } else {
          setCheckIns(data.checkIns || []);
        }
      } else {
        console.log("⚠️ [SALARY] No check-ins found");
        setCheckIns([]);
      }
      
      console.log("✅ [SALARY] === fetchData completed ===");
    } catch (err) {
      console.error("❌ [SALARY] Error fetching data:", err);
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, user?.token, monthYear]);

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  const generateDays = (): DayData[] => {
    const daysInMonth = new Date(currentYear, currentMonth, 0).getDate();
    const days: DayData[] = [];

    for (let i = 1; i <= daysInMonth; i++) {
      const dateStr = `${currentYear}-${String(currentMonth).padStart(2, "0")}-${String(i).padStart(2, "0")}`;
      const dayCheckIns = checkIns.filter((ci) => getVietnamDateKey(ci.checkTime) === dateStr);

      let status: DayData["status"] = "absent";
      if (dayCheckIns.length > 0) {
        status = "checked-in";
      }

      days.push({ date: dateStr, checkIns: dayCheckIns, status });
    }
    return days;
  };

  const days = generateDays();

  const getDayStyle = (status: DayData["status"]) => {
    switch (status) {
      case "checked-in":
        return { bg: "#2563EB20", border: "#2563EB", icon: CheckCircle, iconColor: "#2563EB", label: "Đi làm" };
      default:
        return { bg: "transparent", border: Colors.border, icon: XCircle, iconColor: Colors.textMuted, label: "" };
    }
  };

  const previousMonth = () => {
    if (currentMonth === 1) {
      setCurrentMonth(12);
      setCurrentYear((y) => y - 1);
    } else setCurrentMonth((m) => m - 1);
  };

  const nextMonth = () => {
    if (currentMonth === 12) {
      setCurrentMonth(1);
      setCurrentYear((y) => y + 1);
    } else setCurrentMonth((m) => m + 1);
  };

  const getFirstDayOfMonth = () => new Date(currentYear, currentMonth - 1, 1).getDay();

  const totalSalary = overview?.totalSalary ?? 0;
  const basicSalaryFixed = overview?.basicSalaryFixed ?? 0;
  const standardWorkDays = overview?.standardWorkDays ?? 26;
  const actualWorkDays = overview?.actualWorkDays ?? 0;
  const unapprovedLeaveDays = overview?.unapprovedLeaveDays ?? 0;
  const allowance = overview?.allowance ?? 0;
  const nightShiftAllowance = overview?.nightShiftAllowance ?? 0;
  const attendanceBonus = overview?.attendanceBonus ?? 0;
  const overtimePay = overview?.overtimePay ?? 0;
  const lateDeduction = overview?.lateDeduction ?? 0;
  const unapprovedLeaveDeduction = overview?.unapprovedLeaveDeduction ?? 0;
  const lateMinutes = overview?.lateMinutes ?? 0;
  const otHours = overview?.otHours ?? 0;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <MLWatermark />
      <LinearGradient
        colors={['#22C55E', '#16A34A']}
        style={[styles.header, { paddingTop: insets.top + 12 }]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      >
        <View style={styles.headerCircle} />
        <Wallet size={28} color="rgba(255,255,255,0.85)" />
        <Text style={styles.headerTitle}>Bảng lương</Text>
        <Text style={styles.headerSubtitle}>Tháng {monthYear}</Text>
      </LinearGradient>

      <View style={styles.overviewCard}>
        <View style={styles.overviewHeader}>
          <Wallet size={22} color={Colors.secondary} />
          <Text style={styles.overviewTitle}>Tạm tính lương</Text>
        </View>
        <Text style={styles.salaryAmount}>
          {totalSalary.toLocaleString("vi-VN")} <Text style={styles.currency}>VNĐ</Text>
        </Text>
      </View>

      {isLoading && (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={Colors.secondary} />
          <Text style={styles.loadingText}>Đang tải dữ liệu...</Text>
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Thông tin công</Text>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Công chuẩn</Text>
          <Text style={styles.detailValue}>{standardWorkDays} công</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Ngày đi làm thực tế</Text>
          <Text style={styles.detailValue}>{actualWorkDays} công</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Ngày nghỉ ngoài quy định</Text>
          <Text style={[styles.detailValue, styles.negative]}>{unapprovedLeaveDays} ngày</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Số phút đi trễ</Text>
          <Text style={[styles.detailValue, styles.negative]}>{lateMinutes} phút</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Số giờ tăng ca</Text>
          <Text style={[styles.detailValue, styles.positive]}>{otHours} giờ</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Thành tiền</Text>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Lương cứng</Text>
          <Text style={styles.detailValue}>{basicSalaryFixed.toLocaleString("vi-VN")}đ</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Phụ cấp</Text>
          <Text style={[styles.detailValue, styles.positive]}>{allowance.toLocaleString("vi-VN")}đ</Text>
        </View>
        {nightShiftAllowance > 0 && (
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Phụ cấp ca đêm</Text>
            <Text style={[styles.detailValue, styles.positive]}>{nightShiftAllowance.toLocaleString("vi-VN")}đ</Text>
          </View>
        )}
        {attendanceBonus > 0 && (
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Chuyên cần</Text>
            <Text style={[styles.detailValue, styles.positive]}>{attendanceBonus.toLocaleString("vi-VN")}đ</Text>
          </View>
        )}
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Tăng ca</Text>
          <Text style={[styles.detailValue, styles.positive]}>{overtimePay.toLocaleString("vi-VN")}đ</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Phạt đi trễ</Text>
          <Text style={[styles.detailValue, styles.negative]}>-{lateDeduction.toLocaleString("vi-VN")}đ</Text>
        </View>
        {unapprovedLeaveDeduction > 0 && (
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Phạt nghỉ ngoài quy định</Text>
            <Text style={[styles.detailValue, styles.negative]}>-{unapprovedLeaveDeduction.toLocaleString("vi-VN")}đ</Text>
          </View>
        )}
      </View>

      {shiftAssignment && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Phân ca làm</Text>
          <View style={[styles.detailCard, { backgroundColor: Colors.surface, borderColor: shiftAssignment.isNightShift ? Colors.warning : Colors.secondary, borderWidth: 2 }]}>
            <Text style={styles.shiftName}>{shiftAssignment.shiftName || 'Chưa đặt tên ca'}</Text>
            <Text style={styles.shiftTime}>
              {shiftAssignment.startTime ? shiftAssignment.startTime.slice(0, 5) : '--:--'} – {shiftAssignment.endTime ? shiftAssignment.endTime.slice(0, 5) : '--:--'}
            </Text>
            {shiftAssignment.overtimeHours != null && shiftAssignment.overtimeHours > 0 && (
              <Text style={styles.overtimeText}>Tăng ca: {shiftAssignment.overtimeHours} giờ/tháng</Text>
            )}
            {shiftAssignment.targetName && (
              <Text style={styles.targetText}>Vị trí: {shiftAssignment.targetName}</Text>
            )}
          </View>
        </View>
      )}
      
      {!shiftAssignment && !isLoading && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Phân ca làm</Text>
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>Chưa có phân ca cho tháng này</Text>
          </View>
        </View>
      )}

      <View style={styles.monthSelector}>
        <TouchableOpacity style={styles.monthBtn} onPress={previousMonth}>
          <ChevronLeft size={20} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.monthText}>Tháng {currentMonth}/{currentYear}</Text>
        <TouchableOpacity style={styles.monthBtn} onPress={nextMonth}>
          <ChevronLeft size={20} color={Colors.text} style={{ transform: [{ rotate: "180deg" }] }} />
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Bảng chấm công</Text>
        
        <View style={styles.weekHeader}>
          {["CN", "T2", "T3", "T4", "T5", "T6", "T7"].map((d, i) => (
            <Text key={`weekday-${i}`} style={styles.weekDay}>{d}</Text>
          ))}
        </View>

        <View style={styles.daysGrid}>
          {Array(getFirstDayOfMonth())
            .fill(null)
            .map((_, index) => (
              <View key={`empty-cell-${index}`} style={[styles.dayCell, { opacity: 0 }]} />
            ))}

          {days.map((day) => {
            const style = getDayStyle(day.status);
            const Icon = style.icon;
            const dayNumber = parseInt(day.date.split("-")[2], 10);
            const checkIn = day.checkIns.find((ci) => ci.checkType === "checkin");
            const checkOut = day.checkIns.find((ci) => ci.checkType === "checkout");

            return (
              <View
                key={`day-${day.date}`}
                style={[styles.dayCell, { backgroundColor: style.bg, borderColor: style.border }]}
              >
                <Text style={styles.dayNumber}>{dayNumber}</Text>
                <Icon size={16} color={style.iconColor} />
                {checkIn ? <Text style={styles.dayTime}>{formatVietnamTime(checkIn.checkTime, "short")}</Text> : null}
                {checkOut ? (
                  <Text style={[styles.dayTime, { color: Colors.danger }]}>{formatVietnamTime(checkOut.checkTime, "short")}</Text>
                ) : null}
              </View>
            );
          })}
        </View>

        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <CheckCircle size={16} color="#2563EB" />
            <Text style={styles.legendText}>Đi làm</Text>
          </View>
          <View style={styles.legendItem}>
            <XCircle size={16} color={Colors.textMuted} />
            <Text style={styles.legendText}>Vắng</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Chi tiết chấm công</Text>
        {checkIns.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>Chưa có dữ liệu cho tháng {currentMonth}/{currentYear}</Text>
          </View>
        ) : (
          checkIns.map((ci) => {
            const imageUri = getPreferredCheckInImageUri(ci);
            const preferredPhotoUri = getPreferredCheckInPhotoUri(ci);
            return (
              <View key={`checkin-${ci.id}`} style={styles.detailCard}>
                <View style={styles.detailHeader}>
                  <View style={[styles.typeBadge, ci.checkType === "checkin" ? styles.checkInBadge : styles.checkOutBadge]}>
                    <Text style={styles.typeText}>{ci.checkType === "checkin" ? "Vào ca" : "Ra ca"}</Text>
                  </View>
                  <Text style={styles.detailDate}>{formatVietnamTime(ci.checkTime)}</Text>
                </View>
                <View style={styles.detailInfo}>
                  <MapPin size={14} color={Colors.textMuted} />
                  <Text style={styles.detailLocation}>
                    {typeof ci.latitude === 'number' ? ci.latitude.toFixed(6) : '--'}, {typeof ci.longitude === 'number' ? ci.longitude.toFixed(6) : '--'}
                  </Text>
                </View>
                {imageUri ? (
                  <TapImage uri={preferredPhotoUri} style={styles.checkInPhoto} showZoomHint label="Ảnh chấm công" />
                ) : null}
              </View>
            );
          })
        )}
      </View>

      <Text style={styles.disclaimer}>
        Số liệu trên là tạm tính. Lương thực tế sẽ được chốt vào cuối tháng.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    paddingBottom: 24,
  },
  loading: { marginHorizontal: 16, marginBottom: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  loadingText: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    alignItems: 'center',
    gap: 4,
    overflow: 'hidden',
  },
  headerCircle: {
    position: 'absolute', top: -40, right: -40,
    width: 160, height: 160, borderRadius: 80,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "800" as const,
    color: '#fff',
    marginTop: 6,
  },
  headerSubtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.75)',
    marginTop: 2,
  },
  overviewCard: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    marginHorizontal: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 16,
  },
  overviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  overviewTitle: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: Colors.textMuted,
  },
  salaryAmount: {
    fontSize: 32,
    fontWeight: "800" as const,
    color: Colors.secondary,
  },
  currency: {
    fontSize: 16,
    color: Colors.textMuted,
  },
  section: {
    marginHorizontal: 16,
    marginBottom: 16,
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700" as const,
    color: Colors.text,
    marginBottom: 12,
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  detailLabel: {
    fontSize: 14,
    color: Colors.textMuted,
  },
  detailValue: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  negative: {
    color: Colors.danger,
  },
  positive: {
    color: Colors.success,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 8,
  },
  monthSelector: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  monthBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  monthText: { fontSize: 16, fontWeight: "700" as const, color: Colors.text },
  weekHeader: { flexDirection: "row", marginBottom: 8 },
  weekDay: { width: "14.28%", textAlign: "center", fontSize: 12, fontWeight: "600" as const, color: Colors.textMuted },
  daysGrid: { flexDirection: "row", flexWrap: "wrap" },
  dayCell: {
    width: "14.28%",
    aspectRatio: 1,
    padding: 4,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  dayNumber: { fontSize: 12, fontWeight: "700" as const, color: Colors.text },
  dayTime: { fontSize: 8, color: Colors.textMuted },
  legend: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 16, marginTop: 20, marginBottom: 20 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendText: { fontSize: 12, color: Colors.textMuted },
  emptyContainer: { padding: 32, alignItems: "center" },
  emptyText: { color: Colors.textMuted, marginTop: 12, textAlign: "center" },
  detailCard: {
    backgroundColor: Colors.card,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  shiftName: {
    fontSize: 18,
    fontWeight: "800" as const,
    color: Colors.text,
    marginBottom: 8
  },
  shiftTime: {
    fontSize: 15,
    color: Colors.textMuted,
    fontWeight: "600" as const,
    marginBottom: 4
  },
  overtimeText: {
    fontSize: 14,
    color: Colors.secondary,
    fontWeight: "600" as const,
    marginBottom: 4
  },
  targetText: {
    fontSize: 14,
    color: Colors.text,
    fontWeight: "600" as const
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: "center"
  },
  detailHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  typeBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  checkInBadge: { backgroundColor: "rgba(37,99,235,0.15)" },
  checkOutBadge: { backgroundColor: "rgba(239,68,68,0.15)" },
  typeText: { fontSize: 11, fontWeight: "700" as const, color: Colors.text },
  detailDate: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const },
  detailInfo: { flexDirection: "row", alignItems: "center", gap: 6 },
  detailLocation: { fontSize: 12, color: Colors.textMuted },
  checkInPhoto: { width: "100%", height: 200, borderRadius: 12, marginTop: 12 },
  disclaimer: {
    fontSize: 12,
    color: Colors.textMuted,
    textAlign: "center",
    marginHorizontal: 24,
    marginTop: 4,
    lineHeight: 18,
  },
});
