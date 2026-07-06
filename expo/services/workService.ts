/**
 * Work Management V2 — Data Service
 * Pure async functions. No state, no hooks.
 * All API calls go through here — single source of truth for network.
 *
 * Layer: Data
 * Consumers: hooks/work/*.ts (never call directly from screens)
 */
import { API } from "@/constants/api";

// ─────────────────────────────────────────────────────────
// DOMAIN TYPES  (mirror the DB schema)
// ─────────────────────────────────────────────────────────

export type WorkStatus =
  | "NEW" | "ACCEPTED" | "PROCESSING" | "PAUSED"
  | "WAITING_REVIEW" | "REWORK" | "COMPLETED" | "CLOSED" | "CANCELLED";

export type WorkPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type WorkType = "MANAGEMENT" | "DEPARTMENT" | "REQUEST";

export type AssigneeRole = "OWNER" | "MEMBER" | "REVIEWER" | "OBSERVER";

// ── Lightweight list item ──
export interface WorkItemSummary {
  id: number;
  itemCode: string;
  itemType: WorkType;
  title: string;
  priority: WorkPriority;
  status: WorkStatus;
  progress: number;
  deadline: string | null;
  slaDeadline: string | null;
  slaBreached: boolean;
  assignedToName: string | null;
  assignedTo: number | null;
  departmentId: number | null;
  departmentName: string | null;
  departmentColor: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string | null;
  subtaskTotal?: number;
  subtaskDone?: number;
  checklistTotal?: number;
  checklistDone?: number;
  // Server-computed deadline fields
  isOverdue: boolean;
  deadlineState: "overdue" | "soon" | "ok" | "none";
  minutesUntilDeadline: number | null;
}

// ── Full detail ──
export interface WorkItemDetail extends WorkItemSummary {
  description: string | null;
  startDate: string | null;
  estimatedHours: number | null;
  actualHours: number | null;
  startedAt: string | null;
  completedAt: string | null;
  reviewedAt: string | null;
  closedAt: string | null;
  reviewScore: number | null;
  reviewNote: string | null;
  slaHours: number | null;
  parentId: number | null;
  parentTitle: string | null;
  createdById: number;
  assignees?: WorkItemAssignee[];
  subtasks?: WorkItemSummary[];
  checklists?: WorkChecklist[];
  history?: WorkHistory[];
  extensions?: WorkExtension[];
  crossDeptWorkflow?: CrossDeptWorkflow | null;
  sopContent?: string | null;
  attachmentCount?: number;
  commentCount?: number;
}

export interface WorkItemAssignee {
  userId: number;
  name: string;
  role: AssigneeRole;
  assignedAt: string;
}

export interface WorkChecklist {
  id: number;
  workItemId?: number;
  title: string;
  sortOrder: number;
  totalItems?: number;
  checkedItems?: number;
  items: WorkChecklistItem[];
}

export interface WorkChecklistItem {
  id: number;
  checklistId: number;
  title: string;
  isChecked: boolean;
  checkedBy: number | null;
  checkedAt: string | null;
  checkedByName: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface WorkHistory {
  id: number;
  action: string;
  fromValue: string | null;
  toValue: string | null;
  note: string | null;
  changedByName: string | null;
  createdAt: string;
}

export interface WorkExtension {
  id: number;
  reason: string;
  newDeadline: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  requestedByName: string | null;
  reviewedByName: string | null;
  reviewNote: string | null;
  createdAt: string;
}

export interface CrossDeptWorkflow {
  id: number;
  sourceDeptId: number;
  sourceDeptName: string;
  targetDeptId: number;
  targetDeptName: string;
  requestStatus: string;
  requestingLeaderName: string | null;
  targetLeaderName: string | null;
  handledByName: string | null;
  reviewScore: number | null;
  reviewNote: string | null;
  createdAt: string;
}

export interface WorkComment {
  id: number;
  workItemId: number;
  userId: number;
  parentId: number | null;
  content: string;
  isEdited: boolean;
  authorName: string;
  authorCode: string;
  authorRole: string;
  replyCount?: number;
  replies?: WorkComment[];
  createdAt: string;
  updatedAt: string | null;
}

export interface WorkAttachment {
  id: number;
  workItemId: number;
  fileName: string;
  fileSize: number;
  fileType: string;
  url: string;
  uploadedByName: string;
  createdAt: string;
}

export interface WorkTemplate {
  id: number;
  title: string;
  description: string | null;
  itemType: WorkType;
  priority: WorkPriority;
  estimatedHours: number | null;
  checklistCount: number;
  usageCount: number;
  createdByName: string;
  createdAt: string;
}

// ── Dashboard ──
export interface DashboardStats {
  total: number;
  new: number;
  in_progress: number;    // ACCEPTED+PROCESSING+PAUSED
  waiting_review: number;
  overdue: number;
  completed: number;
  slaBreached: number;
}

export interface DashboardData {
  stats: DashboardStats;
  recent: WorkItemSummary[];
  overdue: WorkItemSummary[];
  deptStats?: DeptStat[];       // admin only
  teamMembers?: TeamMember[];   // admin/leader
}

export interface DeptStat {
  id: number;
  name: string;
  color: string | null;
  total: number;
  completed: number;
  inProgress: number;
  overdueCount: number;
}

export interface TeamMember {
  id: number;
  name: string;
  userCode: string;
  totalActive: number;
  processing: number;
  completed: number;
  rework: number;
}

// ── KPI ──
export interface KPISnapshot {
  userId: number;
  userName: string;
  month: string;
  totalAssigned: number;
  totalCompleted: number;
  totalOverdue: number;
  avgCompletionDays: number | null;
  avgScore: number | null;
  slaBreachCount: number;
}

// ── Kanban ──
export interface KanbanColumn {
  status: WorkStatus;
  label: string;
  items: WorkItemSummary[];
  total: number;
}

// ── List filters ──
export interface WorkListFilters {
  status?: WorkStatus | "overdue";
  type?: WorkType;
  priority?: WorkPriority;
  deptId?: number;
  assignedTo?: number;
  search?: string;
  limit?: number;
  offset?: number;
  sortBy?: "deadline" | "createdAt" | "priority" | "updatedAt";
  sortDir?: "asc" | "desc";
}

export interface WorkListSummary {
  total: number;
  new: number;
  accepted: number;
  processing: number;
  paused: number;
  waitingReview: number;
  rework: number;
  overdue: number;
  completed: number;
  closed: number;
  cancelled: number;
  declined: number;
}

export interface WorkListResponse {
  items: WorkItemSummary[];
  total: number;
  page: number;
  limit: number;
  summary: WorkListSummary;
}

// ─────────────────────────────────────────────────────────
// SERVICE FUNCTIONS
// ─────────────────────────────────────────────────────────

function headers(token: string) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

async function request<T>(
  url: string,
  token: string,
  options?: RequestInit,
): Promise<T> {
  const res = await fetch(url, { ...options, headers: { ...headers(token), ...options?.headers as any } });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error ?? err?.message ?? `HTTP ${res.status}`);
  }
  return res.json();
}

// ── Items ─────────────────────────────────────────────────
export async function fetchWorkItems(token: string, filters?: WorkListFilters): Promise<WorkListResponse> {
  const qs = new URLSearchParams();
  if (filters?.status)     qs.set("status",     filters.status);
  if (filters?.type)       qs.set("type",       filters.type);
  if (filters?.priority)   qs.set("priority",   filters.priority);
  if (filters?.deptId)     qs.set("deptId",     String(filters.deptId));
  if (filters?.assignedTo) qs.set("assignedTo", String(filters.assignedTo));
  if (filters?.search)     qs.set("search",     filters.search);
  if (filters?.limit)      qs.set("limit",      String(filters.limit));
  if (filters?.offset)     qs.set("offset",     String(filters.offset));
  if (filters?.sortBy)     qs.set("sortBy",     filters.sortBy);
  if (filters?.sortDir)    qs.set("sortDir",    filters.sortDir);
  return request<WorkListResponse>(`${API.V2.WORK.ITEMS}?${qs}`, token);
}

export async function fetchWorkItem(token: string, id: number): Promise<WorkItemDetail> {
  return request<WorkItemDetail>(API.V2.WORK.ITEM(id), token);
}

export async function createWorkItem(token: string, data: Partial<WorkItemDetail>): Promise<WorkItemDetail> {
  return request<WorkItemDetail>(API.V2.WORK.ITEMS, token, { method: "POST", body: JSON.stringify(data) });
}

export async function updateWorkItem(token: string, id: number, data: Partial<WorkItemDetail>): Promise<WorkItemDetail> {
  return request<WorkItemDetail>(API.V2.WORK.ITEM(id), token, { method: "PUT", body: JSON.stringify(data) });
}

export async function deleteWorkItem(token: string, id: number): Promise<void> {
  return request<void>(API.V2.WORK.ITEM(id), token, { method: "DELETE" });
}

// ── Actions ───────────────────────────────────────────────
export type WorkAction =
  | "accept" | "start" | "pause" | "resume"
  | "submit_review" | "approve" | "reject" | "rework"
  | "close" | "cancel";

export interface ActionPayload {
  note?: string;
  score?: number;
  newDeadline?: string;
  actualHours?: number;
}

// Frontend action names differ from backend URL path segments
const WORK_ACTION_ENDPOINT: Record<string, string> = {
  submit_review: "submit",
  approve:       "review",
  reject:        "request-rework",
  rework:        "request-rework",
};

export async function performWorkAction(
  token: string,
  id: number,
  action: WorkAction,
  payload?: ActionPayload,
): Promise<WorkItemDetail> {
  const endpoint = WORK_ACTION_ENDPOINT[action] ?? action;
  return request<WorkItemDetail>(
    API.V2.WORK.ITEM_ACTION(id, endpoint),
    token,
    { method: "POST", body: JSON.stringify(payload ?? {}) },
  );
}

// ── Subtasks ──────────────────────────────────────────────
export async function fetchSubtasks(token: string, parentId: number): Promise<WorkItemSummary[]> {
  return request<WorkItemSummary[]>(API.V2.WORK.SUBTASKS(parentId), token);
}

// ── Checklists ────────────────────────────────────────────
export async function fetchChecklists(token: string, id: number): Promise<WorkChecklist[]> {
  return request<WorkChecklist[]>(API.V2.WORK.CHECKLISTS(id), token);
}

export async function createChecklist(token: string, id: number, title: string): Promise<WorkChecklist> {
  return request<WorkChecklist>(API.V2.WORK.CHECKLISTS(id), token, { method: "POST", body: JSON.stringify({ title }) });
}

export async function toggleChecklistItem(
  token: string, id: number, checklistId: number, itemId: number, isChecked: boolean,
): Promise<void> {
  return request<void>(
    API.V2.WORK.CHECKLIST_ITEM(id, checklistId, itemId),
    token,
    { method: "PUT", body: JSON.stringify({ isChecked }) },
  );
}

// ── Comments ──────────────────────────────────────────────
export async function fetchComments(token: string, id: number): Promise<WorkComment[]> {
  return request<WorkComment[]>(API.V2.WORK.COMMENTS(id), token);
}

export async function addComment(token: string, id: number, content: string, parentId?: number): Promise<WorkComment> {
  return request<WorkComment>(API.V2.WORK.COMMENTS(id), token, {
    method: "POST", body: JSON.stringify({ content, parentId }),
  });
}

export async function updateComment(token: string, id: number, commentId: number, content: string): Promise<void> {
  return request<void>(API.V2.WORK.COMMENT(id, commentId), token, {
    method: "PUT", body: JSON.stringify({ content }),
  });
}

export async function deleteComment(token: string, id: number, commentId: number): Promise<void> {
  return request<void>(API.V2.WORK.COMMENT(id, commentId), token, { method: "DELETE" });
}

// ── Attachments ───────────────────────────────────────────
export async function fetchAttachments(token: string, id: number): Promise<WorkAttachment[]> {
  return request<WorkAttachment[]>(API.V2.WORK.ATTACHMENTS(id), token);
}

export async function deleteAttachment(token: string, attachId: number): Promise<void> {
  return request<void>(API.V2.WORK.ATTACHMENT(attachId), token, { method: "DELETE" });
}

// ── History ───────────────────────────────────────────────
export async function fetchHistory(token: string, id: number): Promise<WorkHistory[]> {
  return request<WorkHistory[]>(API.V2.WORK.HISTORY(id), token);
}

// ── Extensions ────────────────────────────────────────────
export async function requestExtension(
  token: string, id: number, reason: string, newDeadline: string,
): Promise<WorkExtension> {
  return request<WorkExtension>(API.V2.WORK.EXTENSIONS(id), token, {
    method: "POST", body: JSON.stringify({ reason, newDeadline }),
  });
}

export async function reviewExtension(
  token: string, id: number, extId: number, approved: boolean, note?: string,
): Promise<WorkExtension> {
  return request<WorkExtension>(API.V2.WORK.EXTENSION(id, extId), token, {
    method: "PUT", body: JSON.stringify({ action: approved ? "APPROVE" : "REJECT", note }),
  });
}

// ── SOP ───────────────────────────────────────────────────
export async function fetchSOP(token: string, id: number): Promise<{ content: string | null }> {
  return request<{ content: string | null }>(API.V2.WORK.SOP(id), token);
}

export async function saveSOP(token: string, id: number, content: string): Promise<void> {
  return request<void>(API.V2.WORK.SOP(id), token, { method: "PUT", body: JSON.stringify({ content }) });
}

// ── Dashboard ─────────────────────────────────────────────
export async function fetchDashboard(
  token: string,
  role: "admin" | "leader" | "employee",
): Promise<DashboardData> {
  const url =
    role === "admin"  ? API.V2.DASHBOARD.ADMIN :
    role === "leader" ? API.V2.DASHBOARD.LEADER :
                        API.V2.DASHBOARD.EMPLOYEE;
  const raw = await request<any>(url, token);
  const s   = raw.summary ?? {};
  const byS = s.byStatus ?? {};
  return {
    stats: {
      total:          s.total         ?? 0,
      new:            byS.NEW         ?? 0,
      in_progress:    s.inProgress    ?? 0,
      waiting_review: s.pendingReview ?? s.waiting ?? 0,
      overdue:        s.overdue       ?? 0,
      completed:      s.completed     ?? 0,
      slaBreached:    s.slaBreached   ?? 0,
    },
    recent:      raw.recentItems ?? raw.upcomingDeadlines ?? raw.myManagementTasks ?? [],
    overdue:     [],
    deptStats:   raw.deptStats ?? [],
    teamMembers: (raw.teamWorkload ?? []).map((m: any) => ({
      id:          m.id,
      name:        m.fullName ?? "",
      userCode:    m.userCode ?? "",
      totalActive: m.totalActive  ?? 0,
      processing:  m.processing   ?? 0,
      completed:   m.completedTotal ?? m.completed ?? 0,
      rework:      m.rework ?? 0,
    })),
  };
}

export async function fetchKanban(token: string): Promise<KanbanColumn[]> {
  const raw = await request<{ columns: Record<string, WorkItemSummary[]> }>(API.V2.DASHBOARD.KANBAN, token);
  const colMap = raw.columns ?? {};
  return Object.keys(colMap).map(status => ({
    status:  status as WorkStatus,
    label:   STATUS_META_LABELS[status] ?? status,
    items:   colMap[status],
    total:   colMap[status].length,
  }));
}

// Status label lookup for fetchKanban (avoids importing workHelpers which would create circular deps)
const STATUS_META_LABELS: Record<string, string> = {
  NEW: "Mới", ACCEPTED: "Đã nhận", PROCESSING: "Đang làm", PAUSED: "Tạm dừng",
  WAITING_REVIEW: "Chờ duyệt", REWORK: "Làm lại", COMPLETED: "Hoàn thành",
  CLOSED: "Đã đóng", CANCELLED: "Đã huỷ",
};

export interface CalendarData {
  month: string;
  byDate: Record<string, WorkItemSummary[]>;
}

export async function fetchCalendar(token: string, month?: string): Promise<CalendarData> {
  const url = month ? `${API.V2.DASHBOARD.CALENDAR}?month=${encodeURIComponent(month)}` : API.V2.DASHBOARD.CALENDAR;
  return request<CalendarData>(url, token);
}

// ── KPI ───────────────────────────────────────────────────
export async function fetchKPI(token: string, _month?: string): Promise<KPISnapshot[]> {
  return request<KPISnapshot[]>(API.V2.KPI.EMPLOYEES, token);
}

// ── Templates ─────────────────────────────────────────────
export async function fetchTemplates(token: string): Promise<WorkTemplate[]> {
  return request<WorkTemplate[]>(API.V2.WORK.TEMPLATES, token);
}

export async function fetchTemplate(token: string, id: number): Promise<WorkTemplate> {
  return request<WorkTemplate>(API.V2.WORK.TEMPLATE(id), token);
}

export async function applyTemplate(
  token: string, id: number, data: { title: string; assignedTo?: number; deadline?: string },
): Promise<WorkItemDetail> {
  return request<WorkItemDetail>(API.V2.WORK.TEMPLATE_APPLY(id), token, {
    method: "POST", body: JSON.stringify(data),
  });
}

// ── Assignable users ──────────────────────────────────────
export interface AssignableUser {
  id: number;
  name: string;
  userCode: string;
  departmentId: number | null;
  departmentName: string | null;
  activeCount: number;
}

export async function fetchAssignableUsers(token: string): Promise<AssignableUser[]> {
  return request<AssignableUser[]>(API.V2.WORK.ASSIGNABLE_USERS, token);
}

// ── Departments (V2) ──────────────────────────────────────
export interface Department {
  id: number;
  name: string;
  description: string | null;
  color: string | null;
  iconName: string | null;
  memberCount: number;
  leaderName: string | null;
}

export async function fetchDepartments(token: string): Promise<Department[]> {
  return request<Department[]>(API.V2.DEPARTMENTS.LIST, token);
}

/** Toàn bộ phòng ban active (bỏ lọc phạm vi leader) — cho picker chọn phòng nhận/gửi ở màn liên phòng. */
export async function fetchAllDepartments(token: string): Promise<Department[]> {
  return request<Department[]>(`${API.V2.DEPARTMENTS.LIST}?scope=all`, token);
}

export async function fetchDepartment(token: string, id: number): Promise<Department> {
  return request<Department>(API.V2.DEPARTMENTS.DETAIL(id), token);
}

export async function fetchDepartmentKPI(token: string, id: number): Promise<KPISnapshot[]> {
  return request<KPISnapshot[]>(API.V2.DEPARTMENTS.KPI(id), token);
}
