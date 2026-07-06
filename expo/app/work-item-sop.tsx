import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Alert, ActivityIndicator, TextInput, RefreshControl,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { Colors } from "@/constants/theme";
import { API } from "@/constants/api";
import {
  ArrowLeft, BookOpen, Edit3, Save, Trash2, History,
  CheckCircle, Clock, User, RefreshCw,
} from "lucide-react-native";

// ── Types ──────────────────────────────────────────────────────────

interface SOP {
  id: number;
  workItemId: number;
  title: string;
  content: string;
  version: number;
  createdAt: string;
  updatedAt: string | null;
  createdByName: string;
  updatedByName: string | null;
}

// ── Helpers ────────────────────────────────────────────────────────

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// Very simple Markdown-to-Text renderer — renders bold and bullets for display
function renderMarkdownLine(line: string, idx: number) {
  const isBullet = /^[\-\*]\s/.test(line);
  const isH1 = line.startsWith("# ");
  const isH2 = line.startsWith("## ");
  const isH3 = line.startsWith("### ");
  const isHR = /^---+$/.test(line.trim());
  const isEmpty = line.trim() === "";

  if (isEmpty) return <View key={idx} style={{ height: 8 }} />;
  if (isHR)    return <View key={idx} style={styles.hr} />;

  let display = line;
  let textStyle: object = styles.mdText;

  if (isH1) { display = line.slice(2); textStyle = styles.mdH1; }
  else if (isH2) { display = line.slice(3); textStyle = styles.mdH2; }
  else if (isH3) { display = line.slice(4); textStyle = styles.mdH3; }

  // Inline bold: **text**
  const parts = display.split(/(\*\*[^*]+\*\*)/g);
  const inlineContent = parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) {
      return <Text key={i} style={styles.mdBold}>{p.slice(2, -2)}</Text>;
    }
    return <Text key={i}>{p}</Text>;
  });

  if (isBullet) {
    return (
      <View key={idx} style={styles.mdBulletRow}>
        <Text style={styles.mdBulletDot}>•</Text>
        <Text style={[styles.mdText, { flex: 1 }]}>{inlineContent}</Text>
      </View>
    );
  }

  return <Text key={idx} style={textStyle}>{inlineContent}</Text>;
}

// ── Screen ────────────────────────────────────────────────────────

export default function WorkItemSOPScreen() {
  const { user }  = useAuth();
  const router    = useRouter();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const token     = user?.token;
  const authHeader = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const [sop, setSOP]                 = useState<SOP | null>(null);
  const [loading, setLoading]         = useState(true);
  const [refreshing, setRefreshing]   = useState(false);
  const [editing, setEditing]         = useState(false);
  const [saving, setSaving]           = useState(false);
  const [showRaw, setShowRaw]         = useState(false);

  const [editTitle, setEditTitle]     = useState("");
  const [editContent, setEditContent] = useState("");

  const insets = useSafeAreaInsets();
  const workItemId = parseInt(id);
  const isAdminOrLeader = user?.role === "admin" || user?.role === "leader";

  const load = useCallback(async () => {
    try {
      const res  = await fetch(API.V2.WORK.SOP(workItemId), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        setSOP(json);
      } else if (res.status !== 404) {
        console.warn("SOP load error:", res.status);
      }
    } catch (e) {
      console.warn("SOP load error:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [workItemId, token]);

  useEffect(() => { load(); }, [load]);
  const onRefresh = useCallback(() => { setRefreshing(true); load(); }, [load]);

  function startEdit() {
    setEditTitle(sop?.title ?? "");
    setEditContent(sop?.content ?? "");
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
    setEditTitle("");
    setEditContent("");
  }

  async function saveSOP() {
    if (!editTitle.trim())   { Alert.alert("Thiếu thông tin", "Vui lòng nhập tiêu đề"); return; }
    if (!editContent.trim()) { Alert.alert("Thiếu thông tin", "Vui lòng nhập nội dung"); return; }

    setSaving(true);
    try {
      const method  = sop ? "PATCH" : "POST";
      const res     = await fetch(API.V2.WORK.SOP(workItemId), {
        method,
        headers: authHeader,
        body: JSON.stringify({ title: editTitle.trim(), content: editContent.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Lỗi lưu SOP");

      setSOP(json.data ?? null);
      setEditing(false);
      await load();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể lưu SOP");
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete() {
    Alert.alert(
      "Xóa SOP",
      "Xóa SOP sẽ không thể khôi phục. Tiếp tục?",
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Xóa", style: "destructive",
          onPress: async () => {
            try {
              const res = await fetch(API.V2.WORK.SOP(workItemId), {
                method: "DELETE",
                headers: { Authorization: `Bearer ${token}` },
              });
              if (!res.ok) throw new Error((await res.json()).error);
              setSOP(null);
              router.back();
            } catch (e: unknown) {
              Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể xóa");
            }
          },
        },
      ]
    );
  }

  // ── Edit mode ─────────────────────────────────────────────────

  if (editing) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity onPress={cancelEdit} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <ArrowLeft size={22} color={Colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerText}>{sop ? `Cập nhật SOP (v${sop.version + 1})` : "Tạo SOP"}</Text>
          <TouchableOpacity
            style={[styles.saveBtn, saving && { opacity: 0.5 }]}
            onPress={saveSOP}
            disabled={saving}
          >
            {saving
              ? <ActivityIndicator size="small" color={Colors.secondary} />
              : <Save size={20} color={Colors.secondary} />
            }
          </TouchableOpacity>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.editContent} keyboardShouldPersistTaps="handled">
          <Text style={styles.editLabel}>Tiêu đề SOP</Text>
          <TextInput
            style={styles.editInput}
            value={editTitle}
            onChangeText={setEditTitle}
            placeholder="VD: Quy trình kiểm tra an ninh"
            placeholderTextColor={Colors.textMuted}
            maxLength={300}
          />

          <View style={styles.editLabelRow}>
            <Text style={styles.editLabel}>Nội dung (Markdown)</Text>
            <TouchableOpacity onPress={() => setShowRaw(p => !p)}>
              <Text style={styles.toggleRawBtn}>{showRaw ? "Preview" : "Raw"}</Text>
            </TouchableOpacity>
          </View>

          {showRaw ? (
            <TextInput
              style={[styles.editInput, styles.editTextArea]}
              value={editContent}
              onChangeText={setEditContent}
              placeholder={"# Bước 1\n**Mô tả bước 1**\n\n# Bước 2\n- Item A\n- Item B"}
              placeholderTextColor={Colors.textMuted}
              multiline
              textAlignVertical="top"
            />
          ) : (
            <View style={styles.previewBox}>
              {editContent.trim()
                ? editContent.split("\n").map((line, i) => renderMarkdownLine(line, i))
                : <Text style={styles.previewPlaceholder}>Nhập nội dung để xem preview...</Text>
              }
            </View>
          )}

          <Text style={styles.mdHint}>
            Hỗ trợ Markdown: **bold**, # Heading, ## Heading2, - bullet, ---
          </Text>
        </ScrollView>
      </View>
    );
  }

  // ── Loading ────────────────────────────────────────────────────

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={Colors.secondary} /></View>;
  }

  // ── View mode ─────────────────────────────────────────────────

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <ArrowLeft size={22} color={Colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitleRow}>
          <BookOpen size={20} color={Colors.secondary} />
          <Text style={styles.headerText} numberOfLines={1}>
            {title ? decodeURIComponent(title) : "SOP"}
          </Text>
        </View>
        {isAdminOrLeader && (
          <View style={styles.headerActions}>
            {sop && (
              <TouchableOpacity onPress={confirmDelete} style={styles.headerAction}>
                <Trash2 size={18} color={Colors.danger} />
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={startEdit} style={styles.headerAction}>
              <Edit3 size={18} color={Colors.secondary} />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* No SOP */}
      {!sop ? (
        <View style={styles.empty}>
          <BookOpen size={52} color={Colors.textMuted} />
          <Text style={styles.emptyTitle}>Chưa có SOP</Text>
          <Text style={styles.emptySubtitle}>
            SOP (Standard Operating Procedure) là quy trình chuẩn{"\n"}
            hướng dẫn thực hiện công việc này.
          </Text>
          {isAdminOrLeader && (
            <TouchableOpacity style={styles.createBtn} onPress={startEdit}>
              <Edit3 size={16} color="#fff" />
              <Text style={styles.createBtnText}>Tạo SOP</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.viewContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
        >
          {/* Version badge */}
          <View style={styles.sopMeta}>
            <View style={styles.versionBadge}>
              <History size={13} color={Colors.secondary} />
              <Text style={styles.versionText}>v{sop.version}</Text>
            </View>
            <TouchableOpacity onPress={() => setShowRaw(p => !p)} style={styles.toggleRawChip}>
              <RefreshCw size={12} color={Colors.textMuted} />
              <Text style={styles.toggleRawChipText}>{showRaw ? "Xem format" : "Xem raw"}</Text>
            </TouchableOpacity>
          </View>

          {/* Title */}
          <Text style={styles.sopTitle}>{sop.title}</Text>

          {/* Info row */}
          <View style={styles.infoRow}>
            <View style={styles.infoItem}>
              <User size={13} color={Colors.textMuted} />
              <Text style={styles.infoText}>Tạo bởi: {sop.createdByName}</Text>
            </View>
            <View style={styles.infoItem}>
              <Clock size={13} color={Colors.textMuted} />
              <Text style={styles.infoText}>{fmtTime(sop.createdAt)}</Text>
            </View>
          </View>

          {sop.updatedByName && (
            <View style={[styles.infoRow, { marginTop: 4 }]}>
              <View style={styles.infoItem}>
                <CheckCircle size={13} color={Colors.success} />
                <Text style={styles.infoText}>Cập nhật bởi: {sop.updatedByName}</Text>
              </View>
              <View style={styles.infoItem}>
                <Clock size={13} color={Colors.textMuted} />
                <Text style={styles.infoText}>{fmtTime(sop.updatedAt)}</Text>
              </View>
            </View>
          )}

          <View style={styles.divider} />

          {/* Content */}
          <View style={styles.contentBox}>
            {showRaw ? (
              <Text style={styles.rawContent}>{sop.content}</Text>
            ) : (
              sop.content.split("\n").map((line, i) => renderMarkdownLine(line, i))
            )}
          </View>

          {/* Edit button at bottom for convenience */}
          {isAdminOrLeader && (
            <TouchableOpacity style={styles.editFab} onPress={startEdit}>
              <Edit3 size={18} color="#fff" />
              <Text style={styles.editFabText}>Chỉnh sửa SOP</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center:    { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: Colors.background },

  header: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 14,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerTitleRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 14 },
  headerText:     { fontSize: 17, fontWeight: "700", color: Colors.text, flex: 1 },
  headerActions:  { flexDirection: "row", gap: 4 },
  headerAction:   { padding: 6 },
  saveBtn:        { padding: 6 },

  empty: {
    flex: 1, justifyContent: "center", alignItems: "center",
    paddingHorizontal: 32, gap: 12,
  },
  emptyTitle:    { fontSize: 18, fontWeight: "700", color: Colors.text },
  emptySubtitle: { fontSize: 14, color: Colors.textMuted, textAlign: "center", lineHeight: 20 },
  createBtn: {
    flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8,
    backgroundColor: Colors.secondary, paddingHorizontal: 20, paddingVertical: 12,
    borderRadius: 12,
  },
  createBtnText: { color: "#fff", fontSize: 15, fontWeight: "700" },

  viewContent:  { padding: 20, paddingBottom: 60 },
  sopMeta:      { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  versionBadge: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: Colors.secondary + "20", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  versionText:  { fontSize: 13, fontWeight: "700", color: Colors.secondary },
  toggleRawChip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, borderWidth: 1, borderColor: Colors.border },
  toggleRawChipText: { fontSize: 12, color: Colors.textMuted },

  sopTitle: { fontSize: 22, fontWeight: "800", color: Colors.text, marginBottom: 10 },

  infoRow:  { flexDirection: "row", gap: 16 },
  infoItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  infoText: { fontSize: 12, color: Colors.textMuted },

  divider:    { height: 1, backgroundColor: Colors.border, marginVertical: 16 },
  contentBox: { gap: 2 },

  rawContent: { fontSize: 13, color: Colors.text, fontFamily: "monospace", lineHeight: 20 },

  editFab: {
    flexDirection: "row", alignItems: "center", gap: 8, justifyContent: "center",
    backgroundColor: Colors.secondary, borderRadius: 12,
    paddingVertical: 14, marginTop: 28,
  },
  editFabText: { color: "#fff", fontSize: 15, fontWeight: "700" },

  // Edit mode
  editContent: { padding: 20, paddingBottom: 60, gap: 8 },
  editLabel:   { fontSize: 13, fontWeight: "600", color: Colors.textMuted, marginBottom: 4 },
  editLabelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8 },
  editInput: {
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12,
    color: Colors.text, fontSize: 15,
  },
  editTextArea: { minHeight: 280, paddingTop: 12, textAlignVertical: "top" as const },
  previewBox: {
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    borderRadius: 10, padding: 16, minHeight: 200, gap: 2,
  },
  previewPlaceholder: { color: Colors.textMuted, fontStyle: "italic" },
  toggleRawBtn: { fontSize: 13, color: Colors.secondary, fontWeight: "600" },
  mdHint: { fontSize: 11, color: Colors.textMuted, marginTop: 6, fontStyle: "italic" },

  // Markdown
  mdText:      { fontSize: 14, color: Colors.text, lineHeight: 22 },
  mdH1:        { fontSize: 20, fontWeight: "800", color: Colors.text, marginTop: 12, marginBottom: 4 },
  mdH2:        { fontSize: 17, fontWeight: "700", color: Colors.text, marginTop: 10, marginBottom: 3 },
  mdH3:        { fontSize: 15, fontWeight: "700", color: Colors.textMuted, marginTop: 8, marginBottom: 2 },
  mdBold:      { fontWeight: "700", color: Colors.text },
  mdBulletRow: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  mdBulletDot: { fontSize: 14, color: Colors.textMuted, marginTop: 4 },
  hr:          { height: 1, backgroundColor: Colors.border, marginVertical: 10 },
});
