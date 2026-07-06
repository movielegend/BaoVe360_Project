/**
 * Work Management V2 — Domain Helpers
 * Pure functions only. No imports from react/rn.
 *
 * Layer: Domain
 * Used by: hooks, components, screens — never import from workService directly
 */
import { Colors } from "@/constants/theme";
import type { WorkStatus, WorkPriority, WorkType, WorkAction, WorkItemSummary, WorkItemDetail } from "@/services/workService";

// ─────────────────────────────────────────────────────────
// STATUS MAPPINGS
// ─────────────────────────────────────────────────────────

export interface StatusMeta {
  label: string;
  color: string;
  bgColor: string;
  /** Badge variant for the Badge component */
  variant: "primary" | "secondary" | "success" | "warning" | "danger" | "info" | "neutral";
  /** Icon name from lucide — consumer must resolve */
  iconKey: string;
}

export const STATUS_META: Record<WorkStatus, StatusMeta> = {
  NEW:            { label: "Mới",          color: Colors.info,      bgColor: Colors.infoLight,      variant: "info",      iconKey: "circle-dot"       },
  ACCEPTED:       { label: "Đã nhận",      color: Colors.primary,   bgColor: Colors.primaryLight,   variant: "primary",   iconKey: "check-circle"     },
  PROCESSING:     { label: "Đang làm",     color: Colors.secondary, bgColor: Colors.secondaryLight, variant: "secondary", iconKey: "play-circle"      },
  PAUSED:         { label: "Tạm dừng",     color: Colors.warning,   bgColor: Colors.warningLight,   variant: "warning",   iconKey: "pause-circle"     },
  WAITING_REVIEW: { label: "Chờ duyệt",    color: "#8B5CF6",        bgColor: "#F5F3FF",             variant: "secondary", iconKey: "eye"              },
  REWORK:         { label: "Làm lại",      color: Colors.danger,    bgColor: Colors.dangerLight,    variant: "danger",    iconKey: "rotate-ccw"       },
  COMPLETED:      { label: "Hoàn thành",   color: Colors.success,   bgColor: Colors.successLight,   variant: "success",   iconKey: "check-circle-2"   },
  CLOSED:         { label: "Đã đóng",      color: Colors.textMuted, bgColor: Colors.surface,        variant: "neutral",   iconKey: "archive"          },
  CANCELLED:      { label: "Đã huỷ",       color: Colors.textLight, bgColor: Colors.surface,        variant: "neutral",   iconKey: "x-circle"         },
};

// ─────────────────────────────────────────────────────────
// PRIORITY MAPPINGS
// ─────────────────────────────────────────────────────────

export interface PriorityMeta {
  label: string;
  color: string;
  bgColor: string;
  iconKey: string;
  weight: number; // for sorting
}

export const PRIORITY_META: Record<WorkPriority, PriorityMeta> = {
  LOW:      { label: "Thấp",   color: Colors.success,   bgColor: Colors.successLight,  iconKey: "arrow-down",    weight: 1 },
  MEDIUM:   { label: "Trung bình", color: Colors.warning, bgColor: Colors.warningLight, iconKey: "minus",         weight: 2 },
  HIGH:     { label: "Cao",    color: Colors.danger,    bgColor: Colors.dangerLight,   iconKey: "arrow-up",      weight: 3 },
  CRITICAL: { label: "Khẩn cấp", color: "#7C3AED",     bgColor: "#F5F3FF",            iconKey: "alert-triangle",weight: 4 },
};

// ─────────────────────────────────────────────────────────
// TYPE MAPPINGS
// ─────────────────────────────────────────────────────────

export const TYPE_META: Record<WorkType, { label: string; color: string; iconKey: string }> = {
  MANAGEMENT: { label: "Quản lý",      color: Colors.secondary, iconKey: "layout-dashboard"   },
  DEPARTMENT: { label: "Bộ phận",      color: Colors.primary,   iconKey: "users"              },
  REQUEST:    { label: "Liên phòng",   color: "#F59E0B",        iconKey: "arrow-left-right"   },
};

// ─────────────────────────────────────────────────────────
// PERMISSION SYSTEM
// ─────────────────────────────────────────────────────────

type UserRole = "admin" | "leader" | "employee";

/** Returns true if a user with `role` and `userId` can perform `action` on `item`. */
export function canPerformAction(
  role: UserRole,
  userId: number,
  item: WorkItemSummary | WorkItemDetail,
  action: WorkAction,
): boolean {
  const isAssigned  = item.assignedTo === userId;
  const isCreatedBy = (item as WorkItemDetail).createdById === userId;

  switch (action) {
    // Assignee only
    case "accept":
      return isAssigned && item.status === "NEW";

    case "start":
    case "resume":
      return isAssigned && (item.status === "ACCEPTED" || item.status === "PAUSED" || item.status === "REWORK");

    case "pause":
      return isAssigned && item.status === "PROCESSING";

    case "submit_review":
      return isAssigned && item.status === "PROCESSING";

    // Admin or creator or leader reviewing
    case "approve":
    case "reject":
    case "rework":
      return (role === "admin" || role === "leader") &&
        item.status === "WAITING_REVIEW";

    // Admin only
    case "close":
      return role === "admin" && (item.status === "COMPLETED" || item.status === "WAITING_REVIEW");

    case "cancel":
      return (role === "admin" || isCreatedBy) &&
        !["COMPLETED", "CLOSED", "CANCELLED"].includes(item.status);

    default:
      return false;
  }
}

/** Returns all actions available to this user for this item. */
export function getAvailableActions(
  role: UserRole,
  userId: number,
  item: WorkItemSummary | WorkItemDetail,
): WorkAction[] {
  const all: WorkAction[] = ["accept","start","pause","resume","submit_review","approve","reject","rework","close","cancel"];
  return all.filter(a => canPerformAction(role, userId, item, a));
}

/** Human-readable action labels */
export const ACTION_LABEL: Record<WorkAction, string> = {
  accept:        "Nhận việc",
  start:         "Bắt đầu làm",
  pause:         "Tạm dừng",
  resume:        "Tiếp tục",
  submit_review: "Nộp duyệt",
  approve:       "Phê duyệt",
  reject:        "Từ chối",
  rework:        "Yêu cầu làm lại",
  close:         "Đóng",
  cancel:        "Huỷ bỏ",
};

/** Icon key per action */
export const ACTION_ICON: Record<WorkAction, string> = {
  accept:        "check",
  start:         "play-circle",
  pause:         "pause-circle",
  resume:        "play-circle",
  submit_review: "send",
  approve:       "check-circle-2",
  reject:        "x-circle",
  rework:        "rotate-ccw",
  close:         "archive",
  cancel:        "x",
};

/** Variant for the action button */
export const ACTION_VARIANT: Record<WorkAction, "primary" | "secondary" | "outline" | "danger" | "ghost"> = {
  accept:        "primary",
  start:         "primary",
  pause:         "outline",
  resume:        "primary",
  submit_review: "secondary",
  approve:       "primary",
  reject:        "danger",
  rework:        "outline",
  close:         "outline",
  cancel:        "danger",
};

// ─────────────────────────────────────────────────────────
// DEADLINE / SLA FORMATTERS
// ─────────────────────────────────────────────────────────

export type DeadlineState = "ok" | "soon" | "overdue" | "none";

export interface DeadlineInfo {
  label: string;
  state: DeadlineState;
  diffDays: number | null;
  color: string;
}

/** Returns a user-friendly deadline string and state. */
export function getDeadlineInfo(deadline: string | null | undefined): DeadlineInfo {
  if (!deadline) return { label: "Không có hạn", state: "none", diffDays: null, color: Colors.textMuted };

  const now = Date.now();
  const dl  = new Date(deadline).getTime();
  const diffMs   = dl - now;
  const diffMins = Math.round(diffMs / 60000);
  const diffHours = Math.round(diffMs / 3600000);
  const diffDays  = Math.round(diffMs / 86400000);

  if (diffMs < 0) {
    const overdueMs   = Math.abs(diffMs);
    const overdueH    = Math.floor(overdueMs / 3600000);
    const overdueD    = Math.floor(overdueMs / 86400000);
    const label = overdueD >= 1 ? `Trễ ${overdueD} ngày` : overdueH >= 1 ? `Trễ ${overdueH}h` : "Vừa quá hạn";
    return { label, state: "overdue", diffDays, color: Colors.danger };
  }

  if (diffMins < 60) {
    return { label: `Còn ${diffMins} phút`, state: "soon", diffDays: 0, color: Colors.danger };
  }
  if (diffHours < 24) {
    return { label: `Còn ${diffHours}h`, state: "soon", diffDays: 0, color: Colors.warning };
  }
  if (diffDays <= 2) {
    return { label: `Còn ${diffDays} ngày`, state: "soon", diffDays, color: Colors.warning };
  }
  return {
    label: `Còn ${diffDays} ngày`,
    state: "ok",
    diffDays,
    color: Colors.textMuted,
  };
}

/** Compact date format: "23/06" */
export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.getDate().toString().padStart(2, "0")}/${(d.getMonth() + 1).toString().padStart(2, "0")}`;
}

/** Compact date + time: "23/06 14:30" */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${formatShortDate(iso)} ${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

/** Relative: "2 giờ trước", "3 ngày trước" */
export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1)  return "Vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24)   return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days < 7)     return `${days} ngày trước`;
  return formatShortDate(iso);
}

/** Hours formatting: 1.5 → "1h 30m" */
export function formatHours(h: number | null | undefined): string {
  if (h == null) return "—";
  const hrs = Math.floor(h);
  const mins = Math.round((h - hrs) * 60);
  if (hrs === 0)  return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

// ─────────────────────────────────────────────────────────
// CHECKLIST HELPERS
// ─────────────────────────────────────────────────────────

export function getChecklistProgress(item: WorkItemDetail): { done: number; total: number; pct: number } {
  const total = item.checklists?.reduce((sum, cl) => sum + cl.items.length, 0) ?? 0;
  const done  = item.checklists?.reduce((sum, cl) => sum + cl.items.filter(i => i.isChecked).length, 0) ?? 0;
  return { done, total, pct: total > 0 ? done / total : 0 };
}

// ─────────────────────────────────────────────────────────
// FILTER HELPERS
// ─────────────────────────────────────────────────────────

/** Kanban column order — follows natural workflow progression. */
export const KANBAN_ORDER: WorkStatus[] = [
  "NEW", "ACCEPTED", "PROCESSING", "PAUSED",
  "WAITING_REVIEW", "REWORK", "COMPLETED",
];

/** Sort items by priority weight desc, then deadline asc. */
export function sortByPriorityAndDeadline(items: WorkItemSummary[]): WorkItemSummary[] {
  return [...items].sort((a, b) => {
    const pw = PRIORITY_META[b.priority]?.weight - PRIORITY_META[a.priority]?.weight;
    if (pw !== 0) return pw;
    if (!a.deadline && !b.deadline) return 0;
    if (!a.deadline) return 1;
    if (!b.deadline) return -1;
    return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
  });
}

/** Count items by status. */
export function countByStatus(items: WorkItemSummary[]): Partial<Record<WorkStatus, number>> {
  return items.reduce((acc, it) => {
    acc[it.status] = (acc[it.status] ?? 0) + 1;
    return acc;
  }, {} as Partial<Record<WorkStatus, number>>);
}

/** Check if an item is overdue. */
export function isOverdue(item: WorkItemSummary): boolean {
  if (!item.deadline) return false;
  if (["COMPLETED","CLOSED","CANCELLED"].includes(item.status)) return false;
  return new Date(item.deadline).getTime() < Date.now();
}

// ─────────────────────────────────────────────────────────
// ITEM CODE COLOR  (deterministic per code prefix)
// ─────────────────────────────────────────────────────────

export function getItemCodeColor(code: string): string {
  if (code.startsWith("WK-M")) return Colors.secondary;
  if (code.startsWith("WK-D")) return Colors.primary;
  if (code.startsWith("WK-R")) return Colors.warning;
  return Colors.textMuted;
}

// ─────────────────────────────────────────────────────────
// CROSS-DEPT WORKFLOW HELPERS
// ─────────────────────────────────────────────────────────

export const CROSS_DEPT_STATUS_LABEL: Record<string, string> = {
  PENDING_SOURCE_APPROVAL: "Chờ duyệt nội bộ",
  PENDING_TARGET_ACCEPT:   "Chờ bộ phận nhận",
  IN_PROGRESS:             "Đang thực hiện",
  PENDING_TARGET_CONFIRM:  "Chờ xác nhận hoàn thành",
  PENDING_SOURCE_REVIEW:   "Chờ đánh giá",
  COMPLETED:               "Hoàn thành",
  REJECTED:                "Bị từ chối",
  CANCELLED:               "Đã huỷ",
};
