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
import TapImage from "@/components/TapImage";
import { formatVietnamTime, getPreferredCheckInImageUri, getPreferredCheckInPhotoUri } from "@/utils/helpers";
import MLWatermark from "@/components/MLWatermark";

interface CheckInRecord {
  id: number;
  checkType: string;
  checkTime: string;
  targetName: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  photoUri: string | null;
  originalPhotoUri?: string | null;
  displayPhotoUri?: string | null;
  faceVerified: boolean;
  isInsideGeofence: boolean;
}

export default function HistoryScreen() {
  const { user, isAuthenticated } = useAuth();
  const [history, setHistory] = useState<CheckInRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchHistory = useCallback(async () => {
    if (!user?.token) return;
    try {
      setIsLoading(true);
      const response = await fetch(API.CHECK_IN.HISTORY, {
        headers: { "Authorization": `Bearer ${user.token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setHistory(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  }, [user?.token]);

  useFocusEffect(
    useCallback(() => {
      fetchHistory();
    }, [fetchHistory])
  );

  if (!isAuthenticated) {
    return <Redirect href="/" />;
  }

  return (
    <View style={styles.container}>
      <MLWatermark />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Lịch sử chấm công</Text>
      </View>
      
      <ScrollView contentContainerStyle={styles.list}>
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={Colors.secondary} />
            <Text style={styles.loadingText}>Đang tải lịch sử...</Text>
          </View>
        ) : history.length === 0 ? (
          <View style={styles.emptyState}>
            <Clock size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có bản ghi chấm công</Text>
          </View>
        ) : (
          history.map((record) => {
            const CheckIcon = record.checkType === "checkin" ? CheckCircle : XCircle;
            const checkColor = record.checkType === "checkin" ? Colors.secondary : Colors.danger;
            const preferredPhotoUri = getPreferredCheckInPhotoUri(record);
            const imageUri = getPreferredCheckInImageUri(record);
            return (
              <View key={record.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={[styles.typeBadge, { backgroundColor: `${checkColor}15` }]}>
                    <CheckIcon size={16} color={checkColor} />
                    <Text style={[styles.typeText, { color: checkColor }]}>
                      {record.checkType === "checkin" ? "Vào ca" : "Ra ca"}
                    </Text>
                  </View>
                </View>
                <Text style={styles.timeText}>{formatVietnamTime(record.checkTime)}</Text>
                <View style={styles.row}>
                  <MapPin size={14} color={Colors.textMuted} />
                  <Text style={styles.rowText}>{record.targetName}</Text>
                </View>
                <View style={styles.row}>
                  <MapPin size={14} color={Colors.textMuted} />
                  <Text style={styles.rowText}>
                    {record.latitude.toFixed(6)}, {record.longitude.toFixed(6)} · {Math.round(record.distanceMeters)}m
                  </Text>
                </View>
                <View style={styles.statusRow}>
                  {record.isInsideGeofence && (
                    <View style={styles.statusBadge}>
                      <CheckCircle size={12} color={Colors.secondary} />
                      <Text style={[styles.statusText, { color: Colors.secondary }]}>Trong vùng</Text>
                    </View>
                  )}
                  {record.faceVerified && (
                    <View style={styles.statusBadge}>
                      <CheckCircle size={12} color={Colors.secondary} />
                      <Text style={[styles.statusText, { color: Colors.secondary }]}>Xác thực khuôn mặt ✓</Text>
                    </View>
                  )}
                </View>
                {imageUri ? (
                  <View style={styles.photoSection}>
                    <View style={styles.photoHeader}>
                      <Camera size={16} color={Colors.textMuted} />
                      <Text style={styles.photoLabel}>Ảnh chụp lúc chấm công</Text>
                    </View>
                    <TapImage
                      uri={preferredPhotoUri}
                      style={styles.photo}
                      showZoomHint
                      label="Ảnh chấm công"
                    />
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  header: {
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 12,
  },
  headerTitle: { fontSize: 20, fontWeight: "800", color: Colors.text },
  list: { paddingHorizontal: 16, paddingBottom: 32 },
  loadingContainer: { paddingVertical: 48, alignItems: "center" },
  loadingText: { color: Colors.textMuted, marginTop: 12 },
  emptyState: { alignItems: "center", paddingVertical: 48 },
  emptyText: { color: Colors.textMuted, marginTop: 12, fontSize: 15 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  typeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  typeText: { fontSize: 13, fontWeight: "800" },
  timeText: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.text,
    marginBottom: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  rowText: { fontSize: 13, color: Colors.textMuted, flexShrink: 1 },
  statusRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 6,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statusText: { fontSize: 12, fontWeight: "700" },
  photoSection: { marginTop: 12 },
  photoHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  photoLabel: { fontSize: 12, color: Colors.textMuted, fontWeight: "600" },
  photo: {
    width: "100%",
    height: 240,
    borderRadius: 12,
  },
});
