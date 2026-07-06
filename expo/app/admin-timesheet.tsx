import MLWatermark from "@/components/MLWatermark";
import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
  Image,
} from "react-native";
import { ChevronLeft, Calendar, CheckCircle, XCircle, MapPin, User } from "lucide-react-native";
import { API } from "@/constants/api";
import { useAuth } from "@/providers/AuthProvider";
import TapImage from "@/components/TapImage";
import { formatVietnamTime, getPreferredCheckInImageUri, getPreferredCheckInPhotoUri, getVietnamDateKey } from "@/utils/helpers";
import { formatDateKeyDisplay } from "@/utils/dateTime";

interface CheckInFromAPI {
  id: number;
  userId: number;
  checkType: string;
  latitude: number;
  longitude: number;
  checkTime: string;
  photoUri: string | null;
  originalPhotoUri?: string | null;
  displayPhotoUri?: string | null;
}

interface DayData {
  date: string;
  checkIns: CheckInFromAPI[];
  status: "checked-in" | "absent";
}

export default function AdminTimesheetScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { user } = useAuth();
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth() + 1);
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [checkIns, setCheckIns] = useState<CheckInFromAPI[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const monthYear = `${String(currentMonth).padStart(2, '0')}/${currentYear}`;
  const userId = params.id ? parseInt(params.id as string, 10) : null;

  const fetchCheckIns = async () => {
    if (!userId) return;

    try {
      setIsLoading(true);
      const response = await fetch(`${API.CHECK_IN.HISTORY_BY_USER(userId)}?monthYear=${monthYear}`, {
        headers: { Authorization: `Bearer ${user?.token}` },
      });

      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data)) {
          setCheckIns(data);
        } else {
          setCheckIns(data.checkIns || []);
        }
      }
    } catch (e) {
      console.error(e);
      Alert.alert("Lỗi", "Không thể lấy dữ liệu chấm công");
    } finally {
      setIsLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchCheckIns();
    }, [currentMonth, currentYear, userId, user?.token])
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

  return (
    <View style={styles.container}>
      <MLWatermark />
      <LinearGradient colors={Colors.gradientSecondary} style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft size={24} color={Colors.textInvert} />
        </TouchableOpacity>
        <View>
          <Text style={styles.headerTitle}>Bảng chấm công</Text>
          <Text style={styles.headerSubtitle}>{params.name}</Text>
        </View>
        <View style={{ width: 36 }} />
      </LinearGradient>

      <View style={styles.monthSelector}>
        <TouchableOpacity style={styles.monthBtn} onPress={previousMonth}>
          <ChevronLeft size={20} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.monthText}>Tháng {currentMonth}/{currentYear}</Text>
        <TouchableOpacity style={styles.monthBtn} onPress={nextMonth}>
          <ChevronLeft size={20} color={Colors.text} style={{ transform: [{ rotate: "180deg" }] }} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={Colors.secondary} />
            <Text style={styles.loadingText}>Đang tải dữ liệu...</Text>
          </View>
        ) : (
          <>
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
                <User size={36} color={Colors.textMuted} />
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
                        {ci.latitude.toFixed(6)}, {ci.longitude.toFixed(6)}
                      </Text>
                    </View>
                    {imageUri ? (
                      <TapImage uri={preferredPhotoUri} style={styles.checkInPhoto} showZoomHint label="Ảnh chấm công" />
                    ) : null}
                  </View>
                );
              })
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
    paddingHorizontal: 12,
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingBottom: 16,
  },
  iconBtn: { padding: 6 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.textInvert },
  headerSubtitle: { fontSize: 13, color: "rgba(255,255,255,0.75)", marginTop: 2 },
  monthSelector: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    marginHorizontal: Spacing.md,
    marginTop: Spacing.md,
    marginBottom: Spacing.sm,
  },
  monthBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: "center",
    justifyContent: "center",
    ...Shadow.xs,
  },
  monthText: { fontSize: 16, fontWeight: "700" as const, color: Colors.text },
  scroll: { padding: Spacing.md, paddingBottom: 32 },
  loadingContainer: { padding: 48, alignItems: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
  weekHeader: { flexDirection: "row", marginBottom: 8 },
  weekDay: { width: "14.28%", textAlign: "center", fontSize: 12, fontWeight: "600" as const, color: Colors.textMuted },
  daysGrid: { flexDirection: "row", flexWrap: "wrap" },
  dayCell: {
    width: "14.28%",
    aspectRatio: 1,
    padding: 4,
    borderRadius: Radius.sm,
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
  sectionTitle: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: Colors.textMuted,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  emptyContainer: { padding: 32, alignItems: "center" },
  emptyText: { color: Colors.textMuted, marginTop: 12, textAlign: "center" },
  detailCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadow.sm,
  },
  leaveTitle: { fontSize: 14, fontWeight: "700" as const, color: "#F59E0B", marginBottom: 4 },
  detailHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  typeBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  checkInBadge: { backgroundColor: "rgba(37,99,235,0.15)" },
  checkOutBadge: { backgroundColor: "rgba(239,68,68,0.15)" },
  typeText: { fontSize: 11, fontWeight: "700" as const, color: Colors.text },
  detailDate: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" as const },
  detailInfo: { flexDirection: "row", alignItems: "center", gap: 6 },
  detailLocation: { fontSize: 12, color: Colors.textMuted },
  checkInPhoto: { width: "100%", height: 200, borderRadius: 12, marginTop: 12 },
});
