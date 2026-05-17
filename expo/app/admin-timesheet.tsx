import Colors from "@/constants/colors";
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
import { ChevronLeft, Calendar, CheckCircle, Clock, XCircle, MapPin, User } from "lucide-react-native";
import { API } from "@/constants/api";
import { useAuth } from "@/providers/AuthProvider";

interface CheckInFromAPI {
  id: number;
  userId: number;
  checkType: string;
  latitude: number;
  longitude: number;
  checkTime: string;
  photoUri: string | null;
}

interface DayData {
  date: string;
  checkIns: CheckInFromAPI[];
  status: "checked-in" | "absent" | "leave";
}

export default function AdminTimesheetScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { user } = useAuth();
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth() + 1);
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [checkIns, setCheckIns] = useState<CheckInFromAPI[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const monthYear = `${currentMonth}/${currentYear}`;
  const userId = params.id ? parseInt(params.id as string) : null;

  const fetchCheckIns = async () => {
    if (!userId) return;
    
    try {
      setIsLoading(true);
      const response = await fetch(`${API.CHECK_IN.HISTORY_BY_USER(userId)}?monthYear=${monthYear}`, {
        headers: {
          "Authorization": `Bearer ${user?.token}`,
        },
      });
      
      if (response.ok) {
        const data = await response.json();
        setCheckIns(data);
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

  // Tạo dữ liệu ngày trong tháng
  const generateDays = (): DayData[] => {
    const daysInMonth = new Date(currentYear, currentMonth, 0).getDate();
    const days: DayData[] = [];
    
    for (let i = 1; i <= daysInMonth; i++) {
      const dateStr = `${currentYear}-${String(currentMonth).padStart(2, "0")}-${String(i).padStart(2, "0")}`;
      const dayCheckIns = checkIns.filter(ci => ci.checkTime.startsWith(dateStr));
      
      let status: DayData["status"] = "absent";
      if (dayCheckIns.length > 0) {
        status = "checked-in";
      }
      
      days.push({
        date: dateStr,
        checkIns: dayCheckIns,
        status,
      });
    }
    return days;
  };

  const days = generateDays();

  const getDayStyle = (status: DayData["status"]) => {
    switch (status) {
      case "checked-in":
        return { bg: "#10B98120", border: "#10B981", icon: CheckCircle, iconColor: "#10B981" };
      case "leave":
        return { bg: "#F59E0B20", border: "#F59E0B", icon: Clock, iconColor: "#F59E0B" };
      default:
        return { bg: "transparent", border: Colors.border, icon: XCircle, iconColor: Colors.textMuted };
    }
  };

  const previousMonth = () => {
    if (currentMonth === 1) {
      setCurrentMonth(12);
      setCurrentYear(y => y - 1);
    } else {
      setCurrentMonth(m => m - 1);
    }
  };

  const nextMonth = () => {
    if (currentMonth === 12) {
      setCurrentMonth(1);
      setCurrentYear(y => y + 1);
    } else {
      setCurrentMonth(m => m + 1);
    }
  };

  const getFirstDayOfMonth = () => {
    return new Date(currentYear, currentMonth - 1, 1).getDay();
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft size={24} color={Colors.text} />
        </TouchableOpacity>
        <View>
          <Text style={styles.headerTitle}>Bảng chấm công</Text>
          <Text style={styles.headerSubtitle}>{params.name}</Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.monthSelector}>
        <TouchableOpacity style={styles.monthBtn} onPress={previousMonth}>
          <ChevronLeft size={20} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.monthText}>{currentMonth}/{currentYear}</Text>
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
                <Text key={i} style={styles.weekDay}>{d}</Text>
              ))}
            </View>

            <View style={styles.daysGrid}>
              {Array(getFirstDayOfMonth()).fill(null).map((_, index) => (
                <View key={`empty-${index}`} style={[styles.dayCell, { opacity: 0 }]} />
              ))}
              
              {days.map((day, index) => {
                const style = getDayStyle(day.status);
                const Icon = style.icon;
                const dayNumber = parseInt(day.date.split("-")[2]);
                
                const checkIn = day.checkIns.find(ci => ci.checkType === "checkin");
                const checkOut = day.checkIns.find(ci => ci.checkType === "checkout");
                
                return (
                  <TouchableOpacity
                    key={day.date}
                    style={[
                      styles.dayCell,
                      {
                        backgroundColor: style.bg,
                        borderColor: style.border,
                      },
                    ]}
                  >
                    <Text style={styles.dayNumber}>{dayNumber}</Text>
                    <Icon size={16} color={style.iconColor} />
                    {checkIn && <Text style={styles.dayTime}>{checkIn.checkTime.split('T')[1].slice(0, 5)}</Text>}
                    {checkOut && <Text style={[styles.dayTime, { color: Colors.danger }]}>{checkOut.checkTime.split('T')[1].slice(0, 5)}</Text>}
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.legend}>
              <View style={styles.legendItem}>
                <CheckCircle size={16} color="#10B981" />
                <Text style={styles.legendText}>Đi làm</Text>
              </View>
              <View style={styles.legendItem}>
                <Clock size={16} color="#F59E0B" />
                <Text style={styles.legendText}>Nghỉ phép</Text>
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
                <Text style={styles.emptyText}>Chưa có dữ liệu chấm công cho tháng này</Text>
              </View>
            ) : (
              checkIns.map((ci) => (
                <View key={ci.id} style={styles.detailCard}>
                  <View style={styles.detailHeader}>
                    <View style={[styles.typeBadge, ci.checkType === "checkin" ? styles.checkInBadge : styles.checkOutBadge]}>
                      <Text style={styles.typeText}>{ci.checkType === "checkin" ? "Vào ca" : "Ra ca"}</Text>
                    </View>
                    <Text style={styles.detailDate}>{ci.checkTime.split('T')[0]} {ci.checkTime.split('T')[1].slice(0, 5)}</Text>
                  </View>
                  <View style={styles.detailInfo}>
                    <MapPin size={14} color={Colors.textMuted} />
                    <Text style={styles.detailLocation}>{ci.latitude.toFixed(6)}, {ci.longitude.toFixed(6)}</Text>
                  </View>
                  {ci.photoUri && (
                    <Image
                      source={{ uri: ci.photoUri.startsWith('http') ? ci.photoUri : `${API.BASE_URL.replace('/api', '')}${ci.photoUri}` }}
                      style={styles.checkInPhoto}
                      resizeMode="cover"
                    />
                  )}
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingBottom: 12,
  },
  iconBtn: { padding: 6 },
  headerTitle: { fontSize: 18, fontWeight: "800" as const, color: Colors.text },
  headerSubtitle: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  monthSelector: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    marginHorizontal: 16,
    marginBottom: 12,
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
  monthText: {
    fontSize: 16,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  scroll: { padding: 16, paddingBottom: 32 },
  loadingContainer: { padding: 48, alignItems: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12, fontSize: 14 },
  weekHeader: {
    flexDirection: "row",
    marginBottom: 8,
  },
  weekDay: {
    width: "14.28%",
    textAlign: "center",
    fontSize: 12,
    fontWeight: "600" as const,
    color: Colors.textMuted,
  },
  daysGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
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
  dayNumber: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  dayTime: {
    fontSize: 9,
    color: Colors.textMuted,
  },
  legend: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 24,
    marginTop: 24,
    marginBottom: 24,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legendText: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: Colors.textMuted,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  emptyContainer: {
    padding: 32,
    alignItems: "center",
  },
  emptyText: {
    color: Colors.textMuted,
    marginTop: 12,
    textAlign: "center",
  },
  detailCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  typeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  checkInBadge: {
    backgroundColor: "rgba(16,185,129,0.15)",
  },
  checkOutBadge: {
    backgroundColor: "rgba(239,68,68,0.15)",
  },
  typeText: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  detailDate: {
    fontSize: 12,
    color: Colors.textMuted,
    fontWeight: "600" as const,
  },
  detailInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  detailLocation: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  checkInPhoto: {
    width: '100%',
    height: 200,
    borderRadius: 12,
    marginTop: 12,
  },
});