import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  Alert, ActivityIndicator, RefreshControl, Linking,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { Colors } from "@/constants/theme";
import { API } from "@/constants/api";
import {
  ArrowLeft, Paperclip, Image as ImageIcon, Video, FileText,
  Mic, Trash2, Download, Plus, MapPin, Shield,
} from "lucide-react-native";

// ── Types ─────────────────────────────────────────────────────────

interface Attachment {
  id: number;
  workItemId: number;
  fileType: "IMAGE" | "VIDEO" | "AUDIO" | "DOC" | "OTHER";
  fileName: string;
  fileSize: number | null;
  mimeType: string | null;
  fileUri: string;
  thumbnailUri: string | null;
  duration: number | null;
  isEvidence: boolean | number;
  gpsLat: number | null;
  gpsLng: number | null;
  capturedAt: string | null;
  createdAt: string;
  uploadedByName: string;
  uploadedByCode: string;
}

// ── Helpers ────────────────────────────────────────────────────────

function formatSize(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function FileTypeIcon({ type }: { type: string }) {
  const size = 22;
  const color = Colors.secondary;
  switch (type) {
    case "IMAGE": return <ImageIcon size={size} color={color} />;
    case "VIDEO": return <Video     size={size} color={color} />;
    case "AUDIO": return <Mic       size={size} color={color} />;
    case "DOC":   return <FileText  size={size} color={color} />;
    default:      return <Paperclip size={size} color={color} />;
  }
}

const FILE_TYPE_LABEL: Record<string, string> = {
  IMAGE: "Ảnh", VIDEO: "Video", AUDIO: "Âm thanh", DOC: "Tài liệu", OTHER: "File",
};

// ── Screen ────────────────────────────────────────────────────────

export default function WorkItemAttachmentsScreen() {
  const { user } = useAuth();
  const router   = useRouter();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const token    = user?.token;
  const authHeader = { Authorization: `Bearer ${token}` };

  const insets = useSafeAreaInsets();
  const [attachments, setAttachments]   = useState<Attachment[]>([]);
  const [loading, setLoading]           = useState(true);
  const [refreshing, setRefreshing]     = useState(false);
  const [uploading, setUploading]       = useState(false);

  const workItemId = parseInt(id);

  const load = useCallback(async () => {
    try {
      const res  = await fetch(API.V2.WORK.ATTACHMENTS(workItemId), { headers: authHeader });
      const json = await res.json();
      if (res.ok) setAttachments(json);
    } catch (e) {
      console.warn("Attachments load error:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [workItemId, token]);

  useEffect(() => { load(); }, [load]);
  const onRefresh = useCallback(() => { setRefreshing(true); load(); }, [load]);

  // ── Upload helpers ─────────────────────────────────────────────

  async function uploadFile(uri: string, name: string, mimeType: string) {
    if (uploading) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", { uri, name, type: mimeType } as unknown as Blob);

      const res = await fetch(API.V2.WORK.ATTACHMENTS(workItemId), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Upload thất bại");
      await load();
    } catch (e: unknown) {
      Alert.alert("Lỗi upload", e instanceof Error ? e.message : "Không thể upload");
    } finally {
      setUploading(false);
    }
  }

  async function pickImage() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert("Cần quyền truy cập thư viện ảnh"); return; }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      const name  = asset.fileName || `photo_${Date.now()}.jpg`;
      const mime  = asset.mimeType || "image/jpeg";
      await uploadFile(asset.uri, name, mime);
    }
  }

  async function takePhoto() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { Alert.alert("Cần quyền truy cập camera"); return; }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      const name  = `photo_${Date.now()}.jpg`;
      await uploadFile(asset.uri, name, "image/jpeg");
    }
  }

  function confirmDelete(att: Attachment) {
    Alert.alert(
      "Xóa file",
      `Xóa "${att.fileName}"?`,
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Xóa", style: "destructive",
          onPress: async () => {
            try {
              const res = await fetch(API.V2.WORK.ATTACHMENT(att.id), {
                method: "DELETE", headers: authHeader,
              });
              if (!res.ok) throw new Error((await res.json()).error);
              setAttachments(prev => prev.filter(a => a.id !== att.id));
            } catch (e: unknown) {
              Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể xóa");
            }
          },
        },
      ]
    );
  }

  function openFile(att: Attachment) {
    // Lấy base URL từ api constant để build full URL
    const base = API.BASE_URL.replace("/api", "");
    const url  = att.fileUri.startsWith("http") ? att.fileUri : `${base}${att.fileUri}`;
    Linking.openURL(url).catch(() => Alert.alert("Không thể mở file này"));
  }

  function showUploadMenu() {
    Alert.alert("Đính kèm file", "Chọn nguồn", [
      { text: "📷 Chụp ảnh",         onPress: takePhoto },
      { text: "🖼 Chọn từ thư viện", onPress: pickImage },
      { text: "Hủy", style: "cancel" },
    ]);
  }

  // ── Render item ────────────────────────────────────────────────

  function renderAttachment({ item }: { item: Attachment }) {
    const isEvidence = Boolean(item.isEvidence);
    const canDelete  = user?.role === "admin" || item.uploadedByCode === user?.userCode;

    return (
      <TouchableOpacity style={styles.card} onPress={() => openFile(item)} activeOpacity={0.8}>
        <View style={[styles.fileIcon, isEvidence && styles.fileIconEvidence]}>
          <FileTypeIcon type={item.fileType} />
        </View>

        <View style={{ flex: 1 }}>
          <View style={styles.fileNameRow}>
            <Text style={styles.fileName} numberOfLines={1}>{item.fileName}</Text>
            {isEvidence && (
              <View style={styles.evidenceBadge}>
                <Shield size={10} color={Colors.success} />
                <Text style={styles.evidenceBadgeText}>Evidence</Text>
              </View>
            )}
          </View>

          <Text style={styles.fileMeta}>
            {FILE_TYPE_LABEL[item.fileType]}
            {item.fileSize ? ` · ${formatSize(item.fileSize)}` : ""}
            {" · "}
            {item.uploadedByName}
          </Text>

          <Text style={styles.fileTime}>{fmtTime(item.createdAt)}</Text>

          {isEvidence && item.gpsLat != null && item.gpsLng != null && (
            <View style={styles.gpsRow}>
              <MapPin size={11} color={Colors.textMuted} />
              <Text style={styles.gpsText}>
                {item.gpsLat.toFixed(5)}, {item.gpsLng.toFixed(5)}
              </Text>
            </View>
          )}
        </View>

        {canDelete && (
          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={() => confirmDelete(item)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Trash2 size={16} color={Colors.danger} />
          </TouchableOpacity>
        )}

        <Download size={16} color={Colors.textMuted} style={{ marginLeft: 4 }} />
      </TouchableOpacity>
    );
  }

  // ── Group by type ──────────────────────────────────────────────

  const images    = attachments.filter(a => a.fileType === "IMAGE");
  const videos    = attachments.filter(a => a.fileType === "VIDEO");
  const audios    = attachments.filter(a => a.fileType === "AUDIO");
  const docs      = attachments.filter(a => a.fileType === "DOC");
  const others    = attachments.filter(a => a.fileType === "OTHER");
  const evidences = attachments.filter(a => Boolean(a.isEvidence));

  const groups = [
    { label: `🛡 Evidence (${evidences.length})`, data: evidences },
    { label: `🖼 Ảnh (${images.length})`,         data: images   },
    { label: `🎬 Video (${videos.length})`,        data: videos   },
    { label: `🎙 Âm thanh (${audios.length})`,     data: audios   },
    { label: `📄 Tài liệu (${docs.length})`,       data: docs     },
    { label: `📎 Khác (${others.length})`,          data: others   },
  ].filter(g => g.data.length > 0);

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={Colors.secondary} /></View>;
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <ArrowLeft size={22} color={Colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <Paperclip size={20} color={Colors.secondary} />
          <Text style={styles.headerText} numberOfLines={1}>
            {title ? decodeURIComponent(title) : "Đính kèm"}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.uploadBtn, uploading && { opacity: 0.5 }]}
          onPress={showUploadMenu}
          disabled={uploading}
        >
          {uploading
            ? <ActivityIndicator size="small" color={Colors.secondary} />
            : <Plus size={20} color={Colors.secondary} />
          }
        </TouchableOpacity>
      </View>

      {/* Stats bar */}
      {attachments.length > 0 && (
        <View style={styles.statsBar}>
          <Text style={styles.statsText}>{attachments.length} file</Text>
          {evidences.length > 0 && (
            <View style={styles.evidenceChip}>
              <Shield size={12} color={Colors.success} />
              <Text style={styles.evidenceChipText}>{evidences.length} evidence</Text>
            </View>
          )}
        </View>
      )}

      <FlatList
        data={groups}
        keyExtractor={g => g.label}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Paperclip size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có file đính kèm</Text>
            <TouchableOpacity style={styles.emptyBtn} onPress={showUploadMenu}>
              <Text style={styles.emptyBtnText}>+ Đính kèm file đầu tiên</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item: group }) => (
          <View style={styles.group}>
            <Text style={styles.groupTitle}>{group.label}</Text>
            {group.data.map(att => renderAttachment({ item: att }))}
          </View>
        )}
      />
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container:  { flex: 1, backgroundColor: Colors.background },
  center:     { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: Colors.background },

  header: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 14,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerTitle: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 14 },
  headerText:  { fontSize: 17, fontWeight: "700", color: Colors.text, flex: 1 },
  uploadBtn:   { padding: 6 },

  statsBar: {
    flexDirection: "row", alignItems: "center", gap: 10,
    paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  statsText:       { fontSize: 13, color: Colors.textMuted },
  evidenceChip:    { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: Colors.success + "20", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 },
  evidenceChipText:{ fontSize: 12, color: Colors.success, fontWeight: "600" },

  listContent: { padding: 16, gap: 16, paddingBottom: 40 },

  group:      { gap: 8 },
  groupTitle: { fontSize: 13, fontWeight: "700", color: Colors.textMuted, marginBottom: 2 },

  card: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: Colors.card, borderRadius: 12,
    padding: 14, borderWidth: 1, borderColor: Colors.border,
  },
  fileIcon: {
    width: 44, height: 44, borderRadius: 10,
    backgroundColor: Colors.secondary + "15",
    justifyContent: "center", alignItems: "center", flexShrink: 0,
  },
  fileIconEvidence: { backgroundColor: Colors.success + "15" },

  fileNameRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 3 },
  fileName:    { flex: 1, fontSize: 14, fontWeight: "600", color: Colors.text },
  evidenceBadge: { flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: Colors.success + "20", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 },
  evidenceBadgeText: { fontSize: 10, color: Colors.success, fontWeight: "700" },

  fileMeta:   { fontSize: 12, color: Colors.textMuted },
  fileTime:   { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  gpsRow:     { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  gpsText:    { fontSize: 11, color: Colors.textMuted, fontFamily: "monospace" },

  deleteBtn: { padding: 6 },

  empty:     { justifyContent: "center", alignItems: "center", paddingTop: 80, gap: 14 },
  emptyText: { fontSize: 15, color: Colors.textMuted },
  emptyBtn:  { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.secondary + "20", borderWidth: 1, borderColor: Colors.secondary + "40" },
  emptyBtnText: { fontSize: 14, color: Colors.secondary, fontWeight: "600" },
});
