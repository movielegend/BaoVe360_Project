import React, { useState, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Modal, Alert, ActivityIndicator, RefreshControl, Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useAuth } from "@/providers/AuthProvider";
import { useWorkItem } from "@/hooks/work/useWorkItem";
import { useWorkActions } from "@/hooks/work/useWorkActions";
import {
  requestExtension, reviewExtension, performWorkAction,
} from "@/services/workService";
import { API } from "@/constants/api";
import { DateField } from "@/components/ui/DateTimeField";
import { Colors, Typography, Spacing, Radius, Shadow } from "@/constants/theme";
import {
  STATUS_META, PRIORITY_META, TYPE_META, getDeadlineInfo, formatDateTime,
} from "@/utils/workHelpers";
import {
  ArrowLeft, Flag, Clock, User, CheckCircle2, PlayCircle,
  Send, XCircle, RotateCcw, Star, History, Calendar, Hourglass,
  TrendingUp, X, MessageSquare, CheckSquare, Paperclip, BookOpen,
  ChevronRight, ChevronDown, ChevronUp, AlertCircle, Users,
  Archive, AlertTriangle,
} from "lucide-react-native";

const TERMINAL = ["COMPLETED", "CLOSED", "CANCELLED"];

const ACTION_HISTORY_LABEL: Record<string, string> = {
  CREATED: "Tạo mới",
  STATUS_CHANGED: "Đổi trạng thái",
  UPDATED: "Cập nhật",
  ASSIGNED: "Giao việc",
  PROGRESS_UPDATED: "Cập nhật tiến độ",
  EXTENSION_REQUESTED: "Yêu cầu gia hạn",
  EXTENSION_APPROVED: "Duyệt gia hạn",
  EXTENSION_REJECTED: "Từ chối gia hạn",
  DELETED: "Xóa",
};

// ─────────────────────────────────────────────────────────
// Info row cell
// ─────────────────────────────────────────────────────────
function InfoCell({
  Icon, label, value, valueColor,
}: {
  Icon: React.ElementType;
  label: string;
  value: string;
  valueColor?: string;
}) {
  return (
    <View style={s.infoCell}>
      <View style={s.infoCellIcon}>
        <Icon size={13} color={Colors.textMuted} />
      </View>
      <Text style={s.infoCellLabel}>{label}</Text>
      <Text style={[s.infoCellValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
    </View>
  );
}

// ─────────────────────────────────────────────────────────
// Action button variants
// ─────────────────────────────────────────────────────────
function ActionBtn({
  Icon, label, color, outlined, onPress, loading,
}: {
  Icon: React.ElementType;
  label: string;
  color: string;
  outlined?: boolean;
  onPress: () => void;
  loading?: boolean;
}) {
  if (outlined) {
    return (
      <TouchableOpacity
        style={[s.actionBtnOutlined, { borderColor: color + "60" }]}
        onPress={onPress}
        activeOpacity={0.75}
        disabled={loading}
      >
        {loading
          ? <ActivityIndicator size="small" color={color} />
          : <><Icon size={16} color={color} /><Text style={[s.actionBtnOutlinedText, { color }]}>{label}</Text></>
        }
      </TouchableOpacity>
    );
  }
  return (
    <TouchableOpacity
      style={[s.actionBtn, { backgroundColor: color }]}
      onPress={onPress}
      activeOpacity={0.75}
      disabled={loading}
    >
      {loading
        ? <ActivityIndicator size="small" color="#fff" />
        : <><Icon size={16} color="#fff" /><Text style={s.actionBtnText}>{label}</Text></>
      }
    </TouchableOpacity>
  );
}

// ─────────────────────────────────────────────────────────
// Nav card for sub-screens
// ─────────────────────────────────────────────────────────
function NavCard({
  Icon, label, badge, onPress,
}: {
  Icon: React.ElementType;
  label: string;
  badge?: number;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={[s.navCard, Shadow.xs]} onPress={onPress} activeOpacity={0.75}>
      <View style={s.navCardIcon}>
        <Icon size={18} color={Colors.secondary} />
      </View>
      <Text style={s.navCardLabel}>{label}</Text>
      {badge !== undefined && badge > 0 && (
        <View style={s.navBadge}>
          <Text style={s.navBadgeText}>{badge}</Text>
        </View>
      )}
      <ChevronRight size={14} color={Colors.textLight} />
    </TouchableOpacity>
  );
}

// ─────────────────────────────────────────────────────────
// Bottom sheet modal
// ─────────────────────────────────────────────────────────
function BottomModal({
  visible, title, onClose, children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.modalOverlay}>
        <View style={s.modalSheet}>
          <View style={s.modalHandle} />
          <View style={s.modalHeader}>
            <Text style={s.modalTitle}>{title}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <X size={20} color={Colors.textMuted} />
            </TouchableOpacity>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────
// Main screen
// ─────────────────────────────────────────────────────────
export default function WorkItemDetailScreen() {
  const { user, isAdmin, isLeader } = useAuth();
  const router = useRouter();
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const itemId = idParam ? parseInt(idParam) : null;

  const { item, history, loading, error, refresh, updateItemLocally } = useWorkItem(itemId);
  const { dispatch, dispatching } = useWorkActions();

  const [showHistory, setShowHistory] = useState(false);

  // Review modal
  const [showReview, setShowReview]         = useState(false);
  const [reviewScore, setReviewScore]       = useState(5);
  const [reviewNote, setReviewNote]         = useState("");
  const [reviewBusy, setReviewBusy]         = useState(false);

  // Rework modal
  const [showRework, setShowRework]   = useState(false);
  const [reworkNote, setReworkNote]   = useState("");

  // Extension modal
  const [showExt, setShowExt]         = useState(false);
  const [extReason, setExtReason]     = useState("");
  const [extDeadline, setExtDeadline] = useState("");
  const [extBusy, setExtBusy]         = useState(false);

  // Progress modal
  const [showProgress, setShowProgress]   = useState(false);
  const [progressVal, setProgressVal]     = useState("0");
  const [progressBusy, setProgressBusy]   = useState(false);

  // ── Handlers ──────────────────────────────────────────
  const act = useCallback(async (action: Parameters<typeof dispatch>[1], payload?: Parameters<typeof dispatch>[2]) => {
    if (!item) return;
    const updated = await dispatch(item, action, payload, {
      onSuccess: (u) => updateItemLocally(u),
    });
    if (updated) await refresh();
  }, [item, dispatch, updateItemLocally, refresh]);

  const submitReview = useCallback(async () => {
    if (!item || !user?.token) return;
    setReviewBusy(true);
    try {
      const updated = await performWorkAction(user.token, item.id, "approve", {
        score: reviewScore || undefined,
        note: reviewNote || undefined,
      });
      updateItemLocally(updated);
      await refresh();
      setShowReview(false);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message ?? "Không thể duyệt");
    } finally {
      setReviewBusy(false);
    }
  }, [item, user?.token, reviewScore, reviewNote, updateItemLocally, refresh]);

  const submitRework = useCallback(async () => {
    if (!item) return;
    const updated = await dispatch(item, "rework", { note: reworkNote || undefined }, {
      onSuccess: (u) => updateItemLocally(u),
    });
    if (updated) {
      await refresh();
      setShowRework(false);
      setReworkNote("");
    }
  }, [item, dispatch, reworkNote, updateItemLocally, refresh]);

  const submitExtension = useCallback(async () => {
    if (!item || !user?.token) return;
    if (!extReason.trim() || !extDeadline.trim()) {
      Alert.alert("Thiếu thông tin", "Vui lòng nhập lý do và ngày gia hạn"); return;
    }
    const nd = new Date(`${extDeadline}T00:00:00`);
    if (isNaN(nd.getTime())) {
      Alert.alert("Lỗi", "Ngày không hợp lệ"); return;
    }
    setExtBusy(true);
    try {
      await requestExtension(user.token, item.id, extReason.trim(), nd.toISOString());
      await refresh();
      setShowExt(false);
      setExtReason(""); setExtDeadline("");
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message ?? "Không thể yêu cầu gia hạn");
    } finally {
      setExtBusy(false);
    }
  }, [item, user?.token, extReason, extDeadline, refresh]);

  const submitProgress = useCallback(async () => {
    if (!item || !user?.token) return;
    const pct = parseInt(progressVal);
    if (isNaN(pct) || pct < 0 || pct > 100) {
      Alert.alert("Lỗi", "Tiến độ phải từ 0 đến 100"); return;
    }
    setProgressBusy(true);
    try {
      const res = await fetch(
        API.V2.WORK.ITEM_ACTION(item.id, "progress"),
        {
          method: "POST",
          headers: { Authorization: `Bearer ${user.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ progress: pct }),
        },
      );
      if (!res.ok) { const j = await res.json(); throw new Error(j.error ?? "Lỗi cập nhật"); }
      updateItemLocally({ progress: pct });
      await refresh();
      setShowProgress(false);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message ?? "Không thể cập nhật tiến độ");
    } finally {
      setProgressBusy(false);
    }
  }, [item, user?.token, progressVal, updateItemLocally, refresh]);

  const handleApproveExtension = useCallback(async (extId: number, approved: boolean) => {
    if (!item || !user?.token) return;
    try {
      await reviewExtension(user.token, item.id, extId, approved);
      await refresh();
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message ?? "Không thể thực hiện");
    }
  }, [item, user?.token, refresh]);

  // ── Derived ───────────────────────────────────────────
  if (loading && !item) {
    return (
      <View style={s.root}>
        <View style={[s.header, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
            <ArrowLeft size={20} color={Colors.text} />
          </TouchableOpacity>
        </View>
        <View style={s.center}>
          <ActivityIndicator size="large" color={Colors.secondary} />
        </View>
      </View>
    );
  }

  if (error || !item) {
    return (
      <View style={s.root}>
        <View style={[s.header, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
            <ArrowLeft size={20} color={Colors.text} />
          </TouchableOpacity>
        </View>
        <View style={s.center}>
          <AlertCircle size={48} color={Colors.textLight} />
          <Text style={s.centerText}>{error ?? "Không tìm thấy công việc"}</Text>
          <TouchableOpacity onPress={refresh} style={s.retryBtn}>
            <Text style={s.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const sMeta   = STATUS_META[item.status as keyof typeof STATUS_META];
  const pMeta   = PRIORITY_META[item.priority as keyof typeof PRIORITY_META];
  const tMeta   = TYPE_META[item.itemType as keyof typeof TYPE_META];
  const dlInfo  = getDeadlineInfo(item.deadline);
  const isTerminal  = TERMINAL.includes(item.status);
  const isAssignee  = item.assignedTo === (user?.id ? Number(user.id) : -1);
  const isBusy      = !!dispatching;
  const pendingExts = (item.extensions ?? []).filter(e => e.status === "PENDING");

  const canUpdateProgress = (isAssignee || isAdmin) && !isTerminal
    && ["PROCESSING", "PAUSED", "REWORK"].includes(item.status);

  const encodedTitle = encodeURIComponent(item.title);

  return (
    <View style={s.root}>
      {/* ── Header ── */}
      <View style={[s.header, { paddingTop: insets.top + (Platform.OS === "android" ? 8 : 0) }]}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <ArrowLeft size={20} color={Colors.text} />
        </TouchableOpacity>
        <Text style={s.headerCode}>{item.itemCode}</Text>
        <View style={[s.statusPill, { backgroundColor: sMeta?.bgColor ?? Colors.surface }]}>
          <Text style={[s.statusPillText, { color: sMeta?.color ?? Colors.textMuted }]}>
            {sMeta?.label ?? item.status}
          </Text>
        </View>
      </View>

      <ScrollView
        style={s.scroll}
        contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 40 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={refresh} tintColor={Colors.secondary} colors={[Colors.secondary]} />
        }
      >
        {/* ── Hero ── */}
        <View style={[s.heroCard, Shadow.sm]}>
          <View style={s.heroTop}>
            <Text style={s.heroTitle}>{item.title}</Text>
            {pMeta && (
              <View style={[s.priorityBadge, { backgroundColor: pMeta.bgColor }]}>
                <Flag size={11} color={pMeta.color} />
                <Text style={[s.priorityText, { color: pMeta.color }]}>{pMeta.label}</Text>
              </View>
            )}
          </View>
          {tMeta && (
            <View style={[s.typeBadge, { backgroundColor: tMeta.color + "18" }]}>
              <Text style={[s.typeText, { color: tMeta.color }]}>{tMeta.label}</Text>
            </View>
          )}

          {/* Progress */}
          <View style={s.progressSection}>
            <View style={s.progressHeader}>
              <TrendingUp size={13} color={Colors.textMuted} />
              <Text style={s.progressLabel}>Tiến độ: {item.progress}%</Text>
              {canUpdateProgress && (
                <TouchableOpacity
                  onPress={() => { setProgressVal(String(item.progress)); setShowProgress(true); }}
                  style={s.editProgressBtn}
                >
                  <Text style={s.editProgressText}>Cập nhật</Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={s.progressTrack}>
              <View style={[s.progressFill, { width: `${item.progress}%` as `${number}%` }]} />
            </View>
          </View>

          {/* Info grid */}
          <View style={s.infoGrid}>
            <View style={s.infoRow}>
              <InfoCell Icon={User} label="Được giao" value={item.assignedToName ?? "—"} />
              <InfoCell Icon={User} label="Tạo bởi" value={item.createdByName ?? "—"} />
            </View>
            <View style={[s.infoRow, { borderTopWidth: 1, borderTopColor: Colors.divider, paddingTop: Spacing.sm }]}>
              <InfoCell Icon={Calendar} label="Bắt đầu" value={item.startDate ? new Date(item.startDate).toLocaleDateString("vi-VN") : "—"} />
              <InfoCell
                Icon={Clock}
                label="Hạn chót"
                value={item.deadline ? new Date(item.deadline).toLocaleDateString("vi-VN") : "—"}
                valueColor={dlInfo.state === "overdue" && !isTerminal ? Colors.danger : undefined}
              />
            </View>
            {(item.estimatedHours || item.completedAt) && (
              <View style={[s.infoRow, { borderTopWidth: 1, borderTopColor: Colors.divider, paddingTop: Spacing.sm }]}>
                {item.estimatedHours ? (
                  <InfoCell Icon={Hourglass} label="Ước tính" value={`${item.estimatedHours}h`} />
                ) : <View style={{ flex: 1 }} />}
                {item.completedAt ? (
                  <InfoCell Icon={CheckCircle2} label="Hoàn thành" value={new Date(item.completedAt).toLocaleDateString("vi-VN")} />
                ) : <View style={{ flex: 1 }} />}
              </View>
            )}
            {item.reviewScore ? (
              <View style={[s.reviewRow, { borderTopWidth: 1, borderTopColor: Colors.divider, paddingTop: Spacing.sm }]}>
                <Star size={14} color={Colors.warning} />
                <Text style={s.reviewScore}>{"⭐".repeat(item.reviewScore)} {item.reviewScore}/5</Text>
                {item.reviewNote && <Text style={s.reviewNote}>"{item.reviewNote}"</Text>}
              </View>
            ) : null}
          </View>
        </View>

        {/* ── Description ── */}
        {item.description ? (
          <View style={[s.descCard, Shadow.xs]}>
            <Text style={s.descText}>{item.description}</Text>
          </View>
        ) : null}

        {/* ── Actions ── */}
        {!isTerminal && (
          <View style={s.section}>
            <Text style={s.sectionLabel}>THAO TÁC</Text>

            {/* Assignee actions */}
            {isAssignee && !isAdmin && (
              <>
                {item.status === "NEW" && (
                  <ActionBtn Icon={CheckCircle2} label="Nhận công việc" color={Colors.secondary}
                    onPress={() => act("accept")} loading={dispatching === "accept"} />
                )}
                {item.status === "ACCEPTED" && (
                  <ActionBtn Icon={PlayCircle} label="Bắt đầu thực hiện" color={Colors.success}
                    onPress={() => act("start")} loading={dispatching === "start"} />
                )}
                {item.status === "PROCESSING" && (
                  <ActionBtn Icon={Send} label="Nộp việc" color={Colors.secondary}
                    onPress={() =>
                      Alert.alert("Nộp công việc", "Gửi để xem xét?", [
                        { text: "Hủy", style: "cancel" },
                        { text: "Nộp", onPress: () => act("submit_review") },
                      ])
                    }
                    loading={dispatching === "submit_review"}
                  />
                )}
                {item.status === "PAUSED" && (
                  <ActionBtn Icon={PlayCircle} label="Bắt đầu thực hiện" color={Colors.secondary}
                    onPress={() => act("resume")} loading={dispatching === "resume"} />
                )}
                {item.status === "REWORK" && (
                  <ActionBtn Icon={RotateCcw} label="Bắt đầu làm lại" color={Colors.danger}
                    onPress={() => act("start")} loading={dispatching === "start"} />
                )}
                {["PROCESSING", "PAUSED"].includes(item.status) && (
                  <ActionBtn Icon={Calendar} label="Yêu cầu gia hạn" color={Colors.textMuted}
                    outlined onPress={() => setShowExt(true)} />
                )}
              </>
            )}

            {/* Admin actions */}
            {isAdmin && (
              <>
                {item.status === "WAITING_REVIEW" && (
                  <View style={s.actionRow}>
                    <ActionBtn Icon={Star} label="Đánh giá & Duyệt" color={Colors.success}
                      onPress={() => { setReviewScore(5); setReviewNote(""); setShowReview(true); }}
                      loading={reviewBusy}
                    />
                    <ActionBtn Icon={RotateCcw} label="Làm lại" color={Colors.warning}
                      onPress={() => { setReworkNote(""); setShowRework(true); }}
                      loading={dispatching === "rework"}
                    />
                  </View>
                )}
                {item.status === "COMPLETED" && (
                  <ActionBtn Icon={Archive} label="Đóng công việc" color={Colors.textMuted}
                    onPress={() => act("close")} loading={dispatching === "close"} />
                )}
                {!["COMPLETED", "CLOSED", "WAITING_REVIEW"].includes(item.status) && (
                  <ActionBtn Icon={XCircle} label="Hủy công việc" color={Colors.danger}
                    outlined
                    onPress={() =>
                      Alert.alert("Hủy công việc", "Bạn chắc chắn muốn hủy?", [
                        { text: "Không", style: "cancel" },
                        { text: "Hủy", style: "destructive", onPress: () => act("cancel") },
                      ])
                    }
                    loading={dispatching === "cancel"}
                  />
                )}
                {["OVERDUE","COMPLETED","CLOSED","CANCELLED"].includes(item.status) && item.assignedTo && (
                  <ActionBtn
                    Icon={AlertTriangle}
                    label="Đề xuất khấu trừ lương"
                    color={Colors.danger}
                    outlined
                    onPress={() => router.push(
                      `/salary-deduction-propose?workItemId=${item.id}&employeeId=${item.assignedTo}&workItemTitle=${encodeURIComponent(item.title)}&employeeName=${encodeURIComponent(item.assignedToName ?? "")}` as any
                    )}
                    loading={false}
                  />
                )}
              </>
            )}

            {/* Leader-only actions */}
            {isLeader && !isAdmin && ["OVERDUE","COMPLETED","CLOSED","CANCELLED"].includes(item.status) && item.assignedTo && (
              <ActionBtn
                Icon={AlertTriangle}
                label="Đề xuất khấu trừ lương"
                color={Colors.danger}
                outlined
                onPress={() => router.push(
                  `/salary-deduction-propose?workItemId=${item.id}&employeeId=${item.assignedTo}&workItemTitle=${encodeURIComponent(item.title)}&employeeName=${encodeURIComponent(item.assignedToName ?? "")}` as any
                )}
                loading={false}
              />
            )}

            {isBusy && !dispatching && (
              <ActivityIndicator size="small" color={Colors.secondary} style={{ alignSelf: "center" }} />
            )}
          </View>
        )}

        {/* ── Pending extensions ── */}
        {pendingExts.length > 0 && (
          <View style={s.section}>
            <Text style={s.sectionLabel}>YÊU CẦU GIA HẠN</Text>
            {pendingExts.map(ext => (
              <View key={ext.id} style={[s.extCard, Shadow.xs]}>
                <Text style={s.extReason}>{ext.reason}</Text>
                <Text style={s.extDate}>Hạn mới: {new Date(ext.newDeadline).toLocaleDateString("vi-VN")}</Text>
                <Text style={s.extBy}>Bởi: {ext.requestedByName}</Text>
                {(isAdmin || isLeader) && (
                  <View style={s.extActions}>
                    <TouchableOpacity
                      style={[s.extBtn, { backgroundColor: Colors.success }]}
                      onPress={() => handleApproveExtension(ext.id, true)}
                    >
                      <Text style={s.extBtnText}>Duyệt</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[s.extBtn, { backgroundColor: Colors.danger }]}
                      onPress={() => handleApproveExtension(ext.id, false)}
                    >
                      <Text style={s.extBtnText}>Từ chối</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ))}
          </View>
        )}

        {/* ── Navigation grid ── */}
        <View style={s.section}>
          <Text style={s.sectionLabel}>NỘI DUNG</Text>
          <View style={s.navGrid}>
            <NavCard
              Icon={MessageSquare} label="Bình luận"
              badge={item.commentCount}
              onPress={() => router.push(`/work-item-comments?id=${item.id}&title=${encodedTitle}`)}
            />
            <NavCard
              Icon={CheckSquare} label="Checklist"
              onPress={() => router.push(`/work-item-checklist?id=${item.id}&title=${encodedTitle}`)}
            />
            <NavCard
              Icon={Paperclip} label="Đính kèm"
              badge={item.attachmentCount}
              onPress={() => router.push(`/work-item-attachments?id=${item.id}&title=${encodedTitle}`)}
            />
            <NavCard
              Icon={BookOpen} label="SOP / Hướng dẫn"
              onPress={() => router.push(`/work-item-sop?id=${item.id}&title=${encodedTitle}`)}
            />
          </View>
        </View>

        {/* ── History ── */}
        <View style={s.section}>
          <TouchableOpacity style={s.collapseHeader} onPress={() => setShowHistory(v => !v)}>
            <History size={15} color={Colors.textMuted} />
            <Text style={s.sectionLabel}>LỊCH SỬ ({history.length})</Text>
            {showHistory
              ? <ChevronUp size={15} color={Colors.textMuted} />
              : <ChevronDown size={15} color={Colors.textMuted} />}
          </TouchableOpacity>

          {showHistory && history.length > 0 && (
            <View style={[s.historyCard, Shadow.xs]}>
              {history.map((h, idx) => (
                <View key={h.id} style={s.historyEntry}>
                  <View style={s.historyLeft}>
                    <View style={s.historyDot} />
                    {idx < history.length - 1 && <View style={s.historyLine} />}
                  </View>
                  <View style={s.historyBody}>
                    <Text style={s.historyAction}>
                      {ACTION_HISTORY_LABEL[h.action] ?? h.action}
                    </Text>
                    {h.action === "STATUS_CHANGED" && h.fromValue && h.toValue && (
                      <Text style={s.historyChange}>
                        {STATUS_META[h.fromValue as keyof typeof STATUS_META]?.label ?? h.fromValue}
                        {" → "}
                        {STATUS_META[h.toValue as keyof typeof STATUS_META]?.label ?? h.toValue}
                      </Text>
                    )}
                    {h.note ? <Text style={s.historyNote}>{h.note}</Text> : null}
                    <Text style={s.historyMeta}>
                      {h.changedByName} · {formatDateTime(h.createdAt)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* ── Review Modal ── */}
      <BottomModal visible={showReview} title="Đánh giá & Duyệt" onClose={() => setShowReview(false)}>
        <Text style={s.fieldLabel}>Điểm đánh giá</Text>
        <View style={s.starRow}>
          {[1, 2, 3, 4, 5].map(n => (
            <TouchableOpacity key={n} onPress={() => setReviewScore(n)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={[s.star, n <= reviewScore && s.starActive]}>⭐</Text>
            </TouchableOpacity>
          ))}
          <Text style={s.starLabel}>{reviewScore}/5</Text>
        </View>
        <Text style={s.fieldLabel}>Ghi chú</Text>
        <TextInput
          style={[s.textInput, s.textInputMulti]}
          placeholder="Nhận xét về công việc..."
          placeholderTextColor={Colors.textLight}
          value={reviewNote}
          onChangeText={setReviewNote}
          multiline numberOfLines={3}
        />
        <View style={s.modalFooter}>
          <TouchableOpacity style={s.modalCancelBtn} onPress={() => setShowReview(false)}>
            <Text style={s.modalCancelText}>Hủy</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.modalSubmitBtn, reviewBusy && s.modalSubmitDisabled]}
            onPress={submitReview} disabled={reviewBusy}
          >
            {reviewBusy
              ? <ActivityIndicator size="small" color="#fff" />
              : <Text style={s.modalSubmitText}>Duyệt hoàn thành</Text>}
          </TouchableOpacity>
        </View>
      </BottomModal>

      {/* ── Rework Modal ── */}
      <BottomModal visible={showRework} title="Yêu cầu làm lại" onClose={() => setShowRework(false)}>
        <Text style={s.fieldLabel}>Lý do làm lại</Text>
        <TextInput
          style={[s.textInput, s.textInputMulti]}
          placeholder="Mô tả những gì cần được sửa..."
          placeholderTextColor={Colors.textLight}
          value={reworkNote}
          onChangeText={setReworkNote}
          multiline numberOfLines={4}
        />
        <View style={s.modalFooter}>
          <TouchableOpacity style={s.modalCancelBtn} onPress={() => setShowRework(false)}>
            <Text style={s.modalCancelText}>Hủy</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.modalSubmitBtn, { backgroundColor: Colors.warning }, dispatching === "rework" && s.modalSubmitDisabled]}
            onPress={submitRework} disabled={dispatching === "rework"}
          >
            {dispatching === "rework"
              ? <ActivityIndicator size="small" color="#fff" />
              : <Text style={s.modalSubmitText}>Yêu cầu làm lại</Text>}
          </TouchableOpacity>
        </View>
      </BottomModal>

      {/* ── Extension Modal ── */}
      <BottomModal visible={showExt} title="Yêu cầu gia hạn" onClose={() => setShowExt(false)}>
        <Text style={s.fieldLabel}>Lý do gia hạn</Text>
        <TextInput
          style={[s.textInput, s.textInputMulti]}
          placeholder="Lý do cần gia hạn..."
          placeholderTextColor={Colors.textLight}
          value={extReason}
          onChangeText={setExtReason}
          multiline numberOfLines={3}
        />
        <Text style={s.fieldLabel}>Hạn mới</Text>
        <DateField value={extDeadline} onChange={setExtDeadline} minimumDate={new Date()} />
        <View style={s.modalFooter}>
          <TouchableOpacity style={s.modalCancelBtn} onPress={() => setShowExt(false)}>
            <Text style={s.modalCancelText}>Hủy</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.modalSubmitBtn, extBusy && s.modalSubmitDisabled]}
            onPress={submitExtension} disabled={extBusy}
          >
            {extBusy
              ? <ActivityIndicator size="small" color="#fff" />
              : <Text style={s.modalSubmitText}>Gửi yêu cầu</Text>}
          </TouchableOpacity>
        </View>
      </BottomModal>

      {/* ── Progress Modal ── */}
      <BottomModal visible={showProgress} title="Cập nhật tiến độ" onClose={() => setShowProgress(false)}>
        <View style={s.progressInputRow}>
          <TouchableOpacity
            style={s.stepBtn}
            onPress={() => setProgressVal(v => String(Math.max(0, (parseInt(v) || 0) - 5)))}
          >
            <Text style={s.stepBtnText}>-5</Text>
          </TouchableOpacity>
          <TextInput
            style={[s.textInput, s.progressInput]}
            value={progressVal}
            onChangeText={setProgressVal}
            keyboardType="numeric"
            maxLength={3}
          />
          <Text style={s.pctLabel}>%</Text>
          <TouchableOpacity
            style={s.stepBtn}
            onPress={() => setProgressVal(v => String(Math.min(100, (parseInt(v) || 0) + 5)))}
          >
            <Text style={s.stepBtnText}>+5</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          style={[s.modalSubmitBtn, { marginTop: Spacing.md }, progressBusy && s.modalSubmitDisabled]}
          onPress={submitProgress} disabled={progressBusy}
        >
          {progressBusy
            ? <ActivityIndicator size="small" color="#fff" />
            : <Text style={s.modalSubmitText}>Cập nhật</Text>}
        </TouchableOpacity>
      </BottomModal>
    </View>
  );
}

// ─────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },

  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.md,
    backgroundColor: Colors.card,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    ...Shadow.sm,
    zIndex: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    justifyContent: "center",
    alignItems: "center",
  },
  headerCode: {
    flex: 1,
    ...Typography.caption,
    color: Colors.textMuted,
    fontVariant: ["tabular-nums"],
  },
  statusPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  statusPillText: {
    ...Typography.caption,
    fontWeight: "700",
  },

  scroll: { flex: 1 },
  content: {
    padding: Spacing.md,
    gap: Spacing.md,
  },

  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: Spacing.md,
  },
  centerText: {
    ...Typography.body,
    color: Colors.textMuted,
    textAlign: "center",
  },
  retryBtn: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.full,
    backgroundColor: Colors.secondary,
  },
  retryText: {
    ...Typography.bodyMedium,
    color: Colors.textInvert,
  },

  // Hero card
  heroCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  heroTop: { gap: Spacing.sm },
  heroTitle: {
    ...Typography.h3,
    color: Colors.text,
  },
  priorityBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.full,
    alignSelf: "flex-start",
  },
  priorityText: {
    ...Typography.caption,
    fontWeight: "600",
  },
  typeBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.xs,
    alignSelf: "flex-start",
  },
  typeText: {
    ...Typography.caption,
    fontWeight: "600",
  },

  // Progress
  progressSection: { gap: Spacing.xs },
  progressHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  progressLabel: {
    flex: 1,
    ...Typography.bodySmallMedium,
    color: Colors.textMuted,
  },
  editProgressBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.xs,
    backgroundColor: Colors.secondaryLight,
  },
  editProgressText: {
    ...Typography.caption,
    color: Colors.secondary,
    fontWeight: "600",
  },
  progressTrack: {
    height: 8,
    backgroundColor: Colors.surface,
    borderRadius: 4,
    overflow: "hidden",
  },
  progressFill: {
    height: 8,
    backgroundColor: Colors.secondary,
    borderRadius: 4,
  },

  // Info grid
  infoGrid: { gap: Spacing.sm },
  infoRow: {
    flexDirection: "row",
    gap: Spacing.md,
  },
  infoCell: {
    flex: 1,
    gap: 2,
  },
  infoCellIcon: { marginBottom: 1 },
  infoCellLabel: {
    ...Typography.caption,
    color: Colors.textLight,
  },
  infoCellValue: {
    ...Typography.bodySmallMedium,
    color: Colors.text,
  },
  reviewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    flexWrap: "wrap",
  },
  reviewScore: {
    ...Typography.bodySmallMedium,
    color: Colors.warning,
  },
  reviewNote: {
    ...Typography.bodySmall,
    color: Colors.textMuted,
    fontStyle: "italic",
    flex: 1,
  },

  // Description
  descCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
  },
  descText: {
    ...Typography.body,
    color: Colors.textSecond,
    lineHeight: 22,
  },

  // Section
  section: { gap: Spacing.sm },
  sectionLabel: {
    ...Typography.overline,
    color: Colors.textMuted,
    letterSpacing: 0.8,
  },
  collapseHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },

  // Action buttons
  actionRow: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.xs,
    paddingVertical: 13,
    borderRadius: Radius.md,
  },
  actionBtnText: {
    ...Typography.bodyMedium,
    color: Colors.textInvert,
    fontWeight: "700",
  },
  actionBtnOutlined: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.xs,
    paddingVertical: 12,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    backgroundColor: Colors.card,
  },
  actionBtnOutlinedText: {
    ...Typography.bodyMedium,
    fontWeight: "600",
  },

  // Extension card
  extCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.warningLight,
    borderLeftWidth: 3,
    borderLeftColor: Colors.warning,
    padding: Spacing.md,
    gap: Spacing.xxs,
  },
  extReason: { ...Typography.bodySmallMedium, color: Colors.text },
  extDate:   { ...Typography.bodySmall, color: Colors.secondary },
  extBy:     { ...Typography.caption, color: Colors.textMuted },
  extActions:{ flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.sm },
  extBtn:    { flex: 1, paddingVertical: 8, borderRadius: Radius.sm, alignItems: "center" },
  extBtnText:{ ...Typography.bodySmall, fontWeight: "700", color: Colors.textInvert },

  // Nav grid
  navGrid: { gap: Spacing.sm },
  navCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    gap: Spacing.sm,
  },
  navCardIcon: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    backgroundColor: Colors.secondaryLight,
    justifyContent: "center",
    alignItems: "center",
  },
  navCardLabel: {
    flex: 1,
    ...Typography.bodyMedium,
    color: Colors.text,
  },
  navBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.secondary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  navBadgeText: {
    ...Typography.caption,
    color: Colors.textInvert,
    fontWeight: "700",
  },

  // History
  historyCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
  },
  historyEntry: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  historyLeft: {
    alignItems: "center",
    width: 16,
  },
  historyDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.secondary,
    marginTop: 4,
  },
  historyLine: {
    flex: 1,
    width: 2,
    backgroundColor: Colors.border,
    marginTop: 4,
  },
  historyBody: {
    flex: 1,
    paddingBottom: Spacing.md,
    gap: 2,
  },
  historyAction: {
    ...Typography.bodySmallMedium,
    color: Colors.text,
  },
  historyChange: {
    ...Typography.caption,
    color: Colors.secondary,
  },
  historyNote: {
    ...Typography.caption,
    color: Colors.textMuted,
    fontStyle: "italic",
  },
  historyMeta: {
    ...Typography.caption,
    color: Colors.textLight,
    marginTop: 2,
  },

  // Bottom modal
  modalOverlay: {
    flex: 1,
    backgroundColor: Colors.overlayDark,
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: Colors.card,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.lg,
    paddingTop: Spacing.md,
    maxHeight: "85%",
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    alignSelf: "center",
    marginBottom: Spacing.md,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.md,
  },
  modalTitle: {
    ...Typography.h4,
    color: Colors.text,
  },
  fieldLabel: {
    ...Typography.label,
    color: Colors.textMuted,
    marginBottom: Spacing.xs,
    marginTop: Spacing.md,
  },
  textInput: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    color: Colors.text,
    padding: Spacing.md,
    ...Typography.body,
  },
  textInputMulti: {
    height: 90,
    textAlignVertical: "top",
  },
  starRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  star: {
    fontSize: 26,
    opacity: 0.25,
  },
  starActive: {
    opacity: 1,
  },
  starLabel: {
    ...Typography.bodyMedium,
    color: Colors.textMuted,
    marginLeft: Spacing.xs,
  },
  modalFooter: {
    flexDirection: "row",
    gap: Spacing.sm,
    marginTop: Spacing.lg,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: "center",
  },
  modalCancelText: {
    ...Typography.bodyMedium,
    color: Colors.textMuted,
  },
  modalSubmitBtn: {
    flex: 2,
    paddingVertical: 13,
    borderRadius: Radius.md,
    backgroundColor: Colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  modalSubmitDisabled: { opacity: 0.6 },
  modalSubmitText: {
    ...Typography.bodyMedium,
    color: Colors.textInvert,
    fontWeight: "700",
  },

  // Progress modal
  progressInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  stepBtnText: {
    ...Typography.bodyMedium,
    color: Colors.text,
    fontWeight: "700",
  },
  progressInput: {
    flex: 1,
    textAlign: "center",
    ...Typography.numMedium,
  },
  pctLabel: {
    ...Typography.h3,
    color: Colors.textMuted,
  },
});
