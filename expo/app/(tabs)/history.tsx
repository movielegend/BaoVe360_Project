import Colors from "@/constants/colors";
import { useAuth } from "@/providers/AuthProvider";
import { Redirect, useFocusEffect } from "expo-router";
import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  ActivityIndicator,
} from "react-native";
import {
  MapPin,
  Clock,
  CheckCircle,
  XCircle,
  Camera,
} from "lucide-react-native";
import { API } from "@/constants/api";

export default function HistoryScreenWrapper() {
  const { isAdmin } = useAuth();
  if (isAdmin) return <Redirect href="/(tabs)/admin-home" />;
  return <HistoryScreen />;
}

interface CheckInRecord {
  id: number;
  checkType: string;
  checkTime: string;
  targetName: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  photoUri: string | null;
  faceVerified: boolean;
  isInsideGeofence: boolean;
}

function HistoryScreen() {
  const { user } = useAuth();
  const [history, setHistory] = useState<CheckInRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchHistory = useCallback(async () => {
    if (!user?.token) return;
    try {
      setIsLoading(true);
      const response = await fetch(API.CHECK_IN.HISTORY, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setHistory(data);
      }
    } catch (e) {
      console.error("Lỗi lấy lịch sử chấm công:", e);
    } finally {
      setIsLoading(false);
    }
  }, [user?.token]);

  useFocusEffect(
    useCallback(() => {
      fetchHistory();
    }, [fetchHistory])
  );

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleString("vi-VN");
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Lịch sử chấm công</Text>
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.secondary} />
          <Text style={styles.loadingText}>Đang tải lịch sử...</Text>
        </View>
      ) : history.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Clock size={48} color={Colors.textMuted} />
          <Text style={styles.emptyTitle}>Chưa có lịch sử</Text>
          <Text style={styles.emptyText}>Bạn chưa chấm công lần nào.</Text>
        </View>
      ) : (
        history.map((record) => (
          <View key={record.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={[
                styles.typeIcon,
                record.checkType === "checkin" ? styles.checkInIcon : styles.checkOutIcon
              ]}>
                {record.checkType === "checkin" ? (
                  <CheckCircle size={20} color="#fff" />
                ) : (
                  <XCircle size={20} color="#fff" />
                )}
              </View>
              <View style={styles.headerInfo}>
                <Text style={styles.typeText}>
                  {record.checkType === "checkin" ? "Vào ca" : "Ra ca"}
                </Text>
                <Text style={styles.timeText}>{formatDate(record.checkTime)}</Text>
              </View>
            </View>

            <View style={styles.detailRow}>
              <MapPin size={16} color={Colors.textMuted} />
              <Text style={styles.detailText}>{record.targetName}</Text>
            </View>

            <View style={styles.detailRow}>
              <MapPin size={16} color={Colors.textMuted} />
              <Text style={styles.detailText}>
                {record.latitude.toFixed(6)}, {record.longitude.toFixed(6)} · {record.distanceMeters}m
              </Text>
            </View>

            <View style={styles.statusRow}>
              <Text style={[
                styles.statusText,
                record.isInsideGeofence ? styles.successStatus : styles.dangerStatus
              ]}>
                {record.isInsideGeofence ? "Trong vùng" : "Ngoài vùng"}
              </Text>
              <Text style={[
                styles.statusText,
                record.faceVerified ? styles.successStatus : styles.dangerStatus
              ]}>
                {record.faceVerified ? "Xác thực khuôn mặt ✓" : "Xác thực khuôn mặt ✗"}
              </Text>
            </View>

            {record.photoUri && (
              <View style={styles.photoSection}>
                <View style={styles.photoHeader}>
                  <Camera size={16} color={Colors.textMuted} />
                  <Text style={styles.photoLabel}>Ảnh chụp lúc chấm công</Text>
                </View>
                <Image source={{ uri: record.photoUri }} style={styles.photo} resizeMode="cover" />
              </View>
            )}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scroll: { paddingBottom: 24 },
  header: { paddingHorizontal: 20, paddingTop: 40, paddingBottom: 16 },
  headerTitle: { fontSize: 20, fontWeight: "800", color: Colors.text },
  loadingContainer: { padding: 48, alignItems: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12 },
  emptyContainer: { padding: 48, alignItems: "center" },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: Colors.text, marginTop: 12 },
  emptyText: { fontSize: 14, color: Colors.textMuted, textAlign: "center", marginTop: 8, lineHeight: 20 },
  card: { backgroundColor: Colors.surface, borderRadius: 16, marginHorizontal: 16, marginTop: 12, padding: 16, borderWidth: 1, borderColor: Colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  typeIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  checkInIcon: { backgroundColor: Colors.success },
  checkOutIcon: { backgroundColor: Colors.accent },
  headerInfo: { flex: 1 },
  typeText: { fontSize: 16, fontWeight: "700", color: Colors.text },
  timeText: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  detailText: { fontSize: 13, color: Colors.textMuted, flex: 1 },
  statusRow: { flexDirection: "row", gap: 12, marginTop: 12 },
  statusText: { fontSize: 12, fontWeight: "600" },
  successStatus: { color: Colors.success },
  dangerStatus: { color: Colors.danger },
  photoSection: { marginTop: 12, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 12 },
  photoHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  photoLabel: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" },
  photo: { width: "100%", height: 200, borderRadius: 12 },
});