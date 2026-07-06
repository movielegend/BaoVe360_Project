import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput,
  Alert, ActivityIndicator, RefreshControl, KeyboardAvoidingView,
  Platform, Modal,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/AuthProvider";
import { Colors } from "@/constants/theme";
import { API } from "@/constants/api";
import { ArrowLeft, Send, MessageSquare, CornerDownRight, Pencil, Trash2, X, Reply } from "lucide-react-native";

// ── Types ─────────────────────────────────────────────────────────

interface Reply {
  id: number;
  userId: number;
  parentId: number;
  content: string;
  isEdited: boolean;
  authorName: string | null;
  authorCode: string | null;
  authorRole: string | null;
  createdAt: string;
}

interface Comment {
  id: number;
  userId: number;
  parentId: number | null;
  content: string;
  isEdited: boolean;
  authorName: string | null;
  authorCode: string | null;
  authorRole: string | null;
  createdAt: string;
  replyCount: number;
  replies: Reply[];
}

// ── Helpers ────────────────────────────────────────────────────────

function fmtAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "vừa xong";
  if (m < 60) return `${m} phút trước`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} giờ trước`;
  const d = Math.floor(h / 24);
  return `${d} ngày trước`;
}

function avatar(name: string | null, code: string | null) {
  const n = name || code || "?";
  return n.charAt(0).toUpperCase();
}

function roleColor(role: string | null) {
  if (role === "admin")  return "#E63946";
  if (role === "leader") return "#F4A261";
  return Colors.secondary;
}

// ── Screen ────────────────────────────────────────────────────────

export default function WorkItemCommentsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const token = user?.token;
  const flatRef = useRef<FlatList>(null);

  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: number; name: string | null } | null>(null);
  const [expandedReplies, setExpandedReplies] = useState<Set<number>>(new Set());

  // Edit modal
  const [editComment, setEditComment] = useState<{ id: number; content: string } | null>(null);
  const [editText, setEditText] = useState("");
  const [editing, setEditing] = useState(false);

  const insets = useSafeAreaInsets();
  const authHeader = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const itemId = parseInt(id || "0");

  const loadComments = useCallback(async () => {
    if (!itemId) return;
    try {
      const res = await fetch(API.V2.WORK.COMMENTS(itemId), { headers: authHeader });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi tải bình luận");
      setComments(Array.isArray(data) ? data : []);
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể tải bình luận");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [itemId, token]);

  useEffect(() => { loadComments(); }, [loadComments]);
  const onRefresh = useCallback(() => { setRefreshing(true); loadComments(); }, [loadComments]);

  async function sendComment() {
    if (!inputText.trim()) return;
    setSending(true);
    try {
      const body: Record<string, unknown> = { content: inputText.trim() };
      if (replyTo) body.parentId = replyTo.id;
      const res = await fetch(API.V2.WORK.COMMENTS(itemId), {
        method: "POST", headers: authHeader, body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi gửi bình luận");
      setInputText("");
      setReplyTo(null);
      await loadComments();
      setTimeout(() => flatRef.current?.scrollToEnd({ animated: true }), 300);
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể gửi bình luận");
    } finally {
      setSending(false);
    }
  }

  async function saveEdit() {
    if (!editComment || !editText.trim()) return;
    setEditing(true);
    try {
      const res = await fetch(API.V2.WORK.COMMENT(itemId, editComment.id), {
        method: "PUT", headers: authHeader, body: JSON.stringify({ content: editText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lỗi chỉnh sửa");
      setEditComment(null);
      await loadComments();
    } catch (e: unknown) {
      Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể chỉnh sửa");
    } finally {
      setEditing(false);
    }
  }

  async function deleteComment(commentId: number) {
    Alert.alert("Xóa bình luận", "Bạn chắc chắn muốn xóa?", [
      { text: "Hủy", style: "cancel" },
      {
        text: "Xóa", style: "destructive", onPress: async () => {
          try {
            const res = await fetch(API.V2.WORK.COMMENT(itemId, commentId), {
              method: "DELETE", headers: authHeader,
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Lỗi xóa bình luận");
            await loadComments();
          } catch (e: unknown) {
            Alert.alert("Lỗi", e instanceof Error ? e.message : "Không thể xóa");
          }
        },
      },
    ]);
  }

  function toggleReplies(commentId: number) {
    setExpandedReplies(prev => {
      const next = new Set(prev);
      next.has(commentId) ? next.delete(commentId) : next.add(commentId);
      return next;
    });
  }

  function renderComment(item: Comment | Reply, isReply = false) {
    const isOwn = item.userId === parseInt(user?.id || "0");
    const canDelete = isOwn || user?.role === "admin";
    const aColor = roleColor(item.authorRole);
    const comment = item as Comment;
    const showReplies = !isReply && expandedReplies.has(item.id);

    return (
      <View key={item.id} style={[styles.commentBlock, isReply && styles.replyBlock]}>
        {isReply && <CornerDownRight size={14} color={Colors.textMuted} style={styles.replyIcon} />}
        <View style={styles.commentCard}>
          {/* Author row */}
          <View style={styles.authorRow}>
            <View style={[styles.avatar, { backgroundColor: aColor + "30" }]}>
              <Text style={[styles.avatarText, { color: aColor }]}>{avatar(item.authorName, item.authorCode)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.authorMeta}>
                <Text style={styles.authorName}>{item.authorName || item.authorCode}</Text>
                {item.isEdited && <Text style={styles.editedTag}> (đã sửa)</Text>}
              </View>
              <Text style={styles.timeAgo}>{fmtAgo(item.createdAt)}</Text>
            </View>
            <View style={styles.commentActions}>
              {!isReply && (
                <TouchableOpacity onPress={() => { setReplyTo({ id: item.id, name: item.authorName }); }} style={styles.actionIconBtn}>
                  <Reply size={14} color={Colors.textMuted} />
                </TouchableOpacity>
              )}
              {isOwn && (
                <TouchableOpacity onPress={() => { setEditComment({ id: item.id, content: item.content }); setEditText(item.content); }} style={styles.actionIconBtn}>
                  <Pencil size={14} color={Colors.textMuted} />
                </TouchableOpacity>
              )}
              {canDelete && (
                <TouchableOpacity onPress={() => deleteComment(item.id)} style={styles.actionIconBtn}>
                  <Trash2 size={14} color={Colors.danger} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Content */}
          <Text style={styles.commentContent}>{item.content}</Text>

          {/* Replies toggle */}
          {!isReply && comment.replies && comment.replies.length > 0 && (
            <TouchableOpacity style={styles.repliesToggle} onPress={() => toggleReplies(item.id)}>
              <MessageSquare size={13} color={Colors.secondary} />
              <Text style={styles.repliesToggleText}>
                {showReplies ? "Ẩn phản hồi" : `${comment.replies.length} phản hồi`}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Replies */}
        {!isReply && showReplies && comment.replies?.map(r => renderComment(r, true))}
      </View>
    );
  }

  const totalCount = comments.reduce((acc, c) => acc + 1 + (c.replies?.length || 0), 0);

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={Colors.secondary} /></View>;
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={0}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <ArrowLeft size={22} color={Colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <MessageSquare size={18} color={Colors.secondary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.headerText} numberOfLines={1}>{title || "Bình luận"}</Text>
            <Text style={styles.headerSub}>{totalCount} bình luận</Text>
          </View>
        </View>
      </View>

      {/* List */}
      <FlatList
        ref={flatRef}
        data={comments}
        keyExtractor={c => String(c.id)}
        renderItem={({ item }) => renderComment(item)}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.secondary} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <MessageSquare size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có bình luận nào</Text>
            <Text style={styles.emptySubText}>Hãy là người đầu tiên bình luận</Text>
          </View>
        }
      />

      {/* Reply banner */}
      {replyTo && (
        <View style={styles.replyBanner}>
          <Reply size={14} color={Colors.secondary} />
          <Text style={styles.replyBannerText} numberOfLines={1}>Phản hồi {replyTo.name}</Text>
          <TouchableOpacity onPress={() => setReplyTo(null)}>
            <X size={16} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>
      )}

      {/* Input */}
      <View style={styles.inputBar}>
        <View style={[styles.inputAvatar, { backgroundColor: roleColor(user?.role || null) + "30" }]}>
          <Text style={[styles.inputAvatarText, { color: roleColor(user?.role || null) }]}>
            {avatar(user?.name || null, user?.userCode || null)}
          </Text>
        </View>
        <TextInput
          style={styles.textInput}
          placeholder={replyTo ? `Phản hồi ${replyTo.name}...` : "Nhập bình luận..."}
          placeholderTextColor={Colors.textMuted}
          value={inputText}
          onChangeText={setInputText}
          multiline
          maxLength={2000}
        />
        <TouchableOpacity
          style={[styles.sendBtn, (!inputText.trim() || sending) && styles.sendBtnDisabled]}
          onPress={sendComment}
          disabled={!inputText.trim() || sending}
        >
          {sending ? <ActivityIndicator size="small" color="#fff" /> : <Send size={18} color="#fff" />}
        </TouchableOpacity>
      </View>

      {/* Edit Modal */}
      <Modal visible={!!editComment} transparent animationType="slide" onRequestClose={() => setEditComment(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chỉnh sửa bình luận</Text>
              <TouchableOpacity onPress={() => setEditComment(null)}><X size={22} color={Colors.textMuted} /></TouchableOpacity>
            </View>
            <TextInput
              style={[styles.input, styles.inputMultiline]}
              value={editText}
              onChangeText={setEditText}
              multiline
              numberOfLines={4}
              autoFocus
            />
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setEditComment(null)}>
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, editing && styles.saveBtnDisabled]}
                onPress={saveEdit} disabled={editing}
              >
                {editing ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Lưu</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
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
  headerTitle: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 14 },
  headerText:  { fontSize: 15, fontWeight: "700", color: Colors.text },
  headerSub:   { fontSize: 12, color: Colors.textMuted },

  listContent: { padding: 16, gap: 12 },

  commentBlock: { gap: 0 },
  replyBlock:   { flexDirection: "row", marginLeft: 44, marginTop: 8 },
  replyIcon:    { marginTop: 14, marginRight: 6 },

  commentCard: {
    flex: 1, backgroundColor: Colors.card, borderRadius: 12,
    padding: 12, borderWidth: 1, borderColor: Colors.border,
  },
  authorRow:   { flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 8 },
  avatar:      { width: 34, height: 34, borderRadius: 17, justifyContent: "center", alignItems: "center" },
  avatarText:  { fontSize: 14, fontWeight: "700" },
  authorMeta:  { flexDirection: "row", alignItems: "center" },
  authorName:  { fontSize: 13, fontWeight: "700", color: Colors.text },
  editedTag:   { fontSize: 11, color: Colors.textMuted, fontStyle: "italic" },
  timeAgo:     { fontSize: 11, color: Colors.textMuted, marginTop: 1 },

  commentActions:{ flexDirection: "row", gap: 4 },
  actionIconBtn: { padding: 4 },

  commentContent: { fontSize: 14, color: Colors.text, lineHeight: 21 },

  repliesToggle:     { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 },
  repliesToggleText: { fontSize: 12, color: Colors.secondary, fontWeight: "600" },

  empty:       { justifyContent: "center", alignItems: "center", paddingTop: 80, gap: 8 },
  emptyText:   { fontSize: 16, color: Colors.textMuted },
  emptySubText:{ fontSize: 13, color: Colors.textMuted + "80" },

  replyBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    paddingHorizontal: 16, paddingVertical: 8,
    backgroundColor: Colors.secondary + "15", borderTopWidth: 1, borderTopColor: Colors.secondary + "40",
  },
  replyBannerText: { flex: 1, fontSize: 13, color: Colors.secondary, fontWeight: "500" },

  inputBar: {
    flexDirection: "row", alignItems: "flex-end", gap: 8,
    paddingHorizontal: 12, paddingVertical: 10,
    backgroundColor: Colors.card, borderTopWidth: 1, borderTopColor: Colors.border,
  },
  inputAvatar:     { width: 34, height: 34, borderRadius: 17, justifyContent: "center", alignItems: "center", flexShrink: 0 },
  inputAvatarText: { fontSize: 14, fontWeight: "700" },
  textInput: {
    flex: 1, backgroundColor: Colors.surface, borderRadius: 20,
    borderWidth: 1, borderColor: Colors.border, color: Colors.text,
    paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, maxHeight: 100,
  },
  sendBtn:         { width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.secondary, justifyContent: "center", alignItems: "center" },
  sendBtnDisabled: { opacity: 0.5 },

  // Modal
  modalOverlay:  { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalContent:  { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20 },
  modalHeader:   { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle:    { fontSize: 17, fontWeight: "700", color: Colors.text },
  input: {
    backgroundColor: Colors.surface, borderRadius: 8, borderWidth: 1,
    borderColor: Colors.border, color: Colors.text, padding: 12, fontSize: 14,
  },
  inputMultiline: { height: 100, textAlignVertical: "top" },
  modalFooter:   { flexDirection: "row", gap: 10, marginTop: 16 },
  cancelBtn:     { flex: 1, paddingVertical: 13, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, alignItems: "center" },
  cancelBtnText: { color: Colors.textMuted, fontSize: 14, fontWeight: "600" },
  saveBtn:       { flex: 2, paddingVertical: 13, borderRadius: 8, backgroundColor: Colors.secondary, alignItems: "center" },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText:   { color: "#fff", fontSize: 14, fontWeight: "700" },
});
