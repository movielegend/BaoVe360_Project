import { Platform } from "react-native";
import Constants from "expo-constants";

// ======================
// Bước 1: Khai báo hàm trước
// ======================
const getBaseUrl = (): string => {
  const publicUrl = process.env.EXPO_PUBLIC_API_URL;
  if (publicUrl) {
    return publicUrl.endsWith('/api') ? publicUrl : `${publicUrl.replace(/\/$/, '')}/api`;
  }

  if (Platform.OS === "web") {
    return "http://localhost:3001/api";
  }

  const expoHost = Constants.expoConfig?.hostUri;
  if (expoHost) {
    const normalizedHost = expoHost.replace(/^https?:\/\//, '');
    const host = normalizedHost.split(':')[0];
    return `http://${host}:3001/api`;
  }

  return "http://localhost:3001/api";
};


// ======================
// Bước 2: Khai báo BASE_URL sau khi có hàm
// ======================
const BASE_URL = getBaseUrl();

// ======================
// Bước 3: Dùng BASE_URL
// ======================
export const API = {
  BASE_URL,
  AUTH: {
    LOGIN: `${BASE_URL}/auth/login`,
    REGISTER: `${BASE_URL}/auth/register`,
    REGISTER_WITH_IMAGES: `${BASE_URL}/auth/register-with-images`,
    VALIDATE_FACE_QUALITY: `${BASE_URL}/auth/validate-face-quality`,
    FORGOT_PASSWORD: `${BASE_URL}/auth/forgot-password`,
    CHANGE_PASSWORD: `${BASE_URL}/auth/change-password`,
    PROFILE: `${BASE_URL}/auth/profile`,
  },
  CHECK_IN: {
    CREATE: `${BASE_URL}/checkin`,
    TODAY_STATUS: `${BASE_URL}/checkin/today-status`,
    HISTORY: `${BASE_URL}/checkin/history`,
    HISTORY_BY_USER: (userId: number | string) => `${BASE_URL}/checkin/history/${userId}`,
    OFFLINE_SYNC: `${BASE_URL}/checkin/sync`,
  },
  FACE: {
    ME: `${BASE_URL}/face-data/me`,
    REGISTER: `${BASE_URL}/face-data/register`,
    REGISTER_MULTI: `${BASE_URL}/face-data/register-multi`,
    VALIDATE_PHOTO: `${BASE_URL}/face-data/validate-photo`,
    SYNC_EMBEDDING: `${BASE_URL}/face-data/sync-embedding`,
    COMPUTE: `${BASE_URL}/face-data/compute-embedding`,
    VERIFY: `${BASE_URL}/face-data/verify`,
  },
  TARGETS: {
    LIST: `${BASE_URL}/targets`,
    CREATE: `${BASE_URL}/targets`,
    UPDATE: (id: number) => `${BASE_URL}/targets/${id}`,
    DELETE: (id: number) => `${BASE_URL}/targets/${id}`,
  },
  ASSIGNMENTS: {
    LIST: `${BASE_URL}/assignments`,
    ME: `${BASE_URL}/assignments/me`,
    ASSIGN: `${BASE_URL}/assignments`,
    REVOKE: (userId: number | string) => `${BASE_URL}/assignments/${userId}/revoke`,
  },
  SCHEDULE: {
    LIST: `${BASE_URL}/schedule`,
    REQUESTS: `${BASE_URL}/schedule/requests`,
    REQUEST: (id: number) => `${BASE_URL}/schedule/requests/${id}`,
  },
  EQUIPMENT: {
    LIST: `${BASE_URL}/equipment`,
    REPORT: `${BASE_URL}/equipment/report`,
  },
  SALARY: {
    OVERVIEW: `${BASE_URL}/salary/overview`,
    DETAIL: `${BASE_URL}/salary/detail`,
  },
  NOTIFICATIONS: {
    LIST: `${BASE_URL}/notifications`,
    READ: (id: number) => `${BASE_URL}/notifications/${id}/read`,
  },
  LOCATION: {
    UPDATE: `${BASE_URL}/location/update`,
    EMPLOYEES: `${BASE_URL}/location/employees`,
    OFFLINE: `${BASE_URL}/location/offline`,
  },
  ADMIN: {
    DASHBOARD: `${BASE_URL}/admin/dashboard`,
    USERS: `${BASE_URL}/users`,
    USER: (id: number) => `${BASE_URL}/users/${id}`,
    APPROVE_USER: (id: number) => `${BASE_URL}/users/${id}/approve`,
    ASSIGN_LEADER: (id: number) => `${BASE_URL}/admin/users/${id}/set-leader`,
    LIST_LEADERS: `${BASE_URL}/leaders`,
    PENDING_REGISTRATIONS: `${BASE_URL}/admin/pending-registrations`,
    APPROVE_REGISTRATION: (id: number) => `${BASE_URL}/admin/pending-registrations/${id}/approve`,
    REJECT_REGISTRATION: (id: number) => `${BASE_URL}/admin/pending-registrations/${id}/reject`,
    PAYROLL: `${BASE_URL}/admin/payroll`,
    GENERATE_PAYROLL: `${BASE_URL}/admin/payroll/generate`,
    EXPORT_PAYROLL: `${BASE_URL}/admin/payroll/export`,
    EXPORT_PAYROLL_INDIVIDUAL: (payrollId: number | string) => `${BASE_URL}/admin/payroll/${payrollId}/export`,
    UPDATE_PAYROLL_STATUS: (payrollId: number | string) => `${BASE_URL}/admin/payroll/${payrollId}/status`,
    DELETE_USER: (id: number | string) => `${BASE_URL}/users/${id}`,
    INVENTORY: `${BASE_URL}/admin/inventory`,
    INVENTORY_ASSIGN: (id: number | string) => `${BASE_URL}/admin/inventory/${id}/assign`,
    INVENTORY_RETURN: (id: number | string) => `${BASE_URL}/admin/inventory/${id}/return`,
    EQUIPMENT_REPORTS: `${BASE_URL}/admin/equipment-reports`,
    APPROVE_EQUIPMENT_REPORT: (id: number) => `${BASE_URL}/admin/equipment-reports/${id}/approve`,
    REJECT_EQUIPMENT_REPORT: (id: number) => `${BASE_URL}/admin/equipment-reports/${id}/reject`,
    UPDATE_USER: (id: number) => `${BASE_URL}/users/${id}`,
    SHIFTS: `${BASE_URL}/admin/shifts`,
    SHIFT: (id: number) => `${BASE_URL}/admin/shifts/${id}`,
    CHECKIN_HISTORY: `${BASE_URL}/admin/checkin-history`,
    CHECKIN_DELETE: (id: number) => `${BASE_URL}/admin/checkins/${id}`,
    AUDIT_LOGS: `${BASE_URL}/admin/audit-logs`,
    SESSIONS: `${BASE_URL}/admin/sessions`,
    SESSION_REVOKE: (id: number | string) => `${BASE_URL}/admin/sessions/${id}/revoke`,
  },
  PUSH_TOKEN: `${BASE_URL}/users/push-token`,
  TASKS: {
    MY_TASKS: (date?: string) => date ? `${BASE_URL}/tasks/my-tasks?date=${date}` : `${BASE_URL}/tasks/my-tasks`,
    DETAIL: (id: number) => `${BASE_URL}/tasks/${id}`,
    VIEW: (id: number) => `${BASE_URL}/tasks/${id}/view`,
    START: (id: number) => `${BASE_URL}/tasks/${id}/start`,
    PAUSE: (id: number) => `${BASE_URL}/tasks/${id}/pause`,
    COMPLETE: (id: number) => `${BASE_URL}/tasks/${id}/complete`,
    CANCEL: (id: number) => `${BASE_URL}/tasks/${id}/cancel`,
    EXTEND_REQUEST: (id: number) => `${BASE_URL}/tasks/${id}/extend-request`,
    CHECKOUT_PENDING: `${BASE_URL}/tasks/checkout-pending`,
    CHECKOUT_SUBMIT: `${BASE_URL}/tasks/checkout-submit`,
    ADMIN_LIST: `${BASE_URL}/admin/tasks`,
    ADMIN_TASK: (id: number) => `${BASE_URL}/admin/tasks/${id}`,
    ADMIN_STATS: `${BASE_URL}/admin/tasks/stats`,
    ADMIN_ASSIGNMENTS: `${BASE_URL}/admin/task-assignments`,
    ADMIN_ASSIGNMENT: (id: number) => `${BASE_URL}/admin/task-assignments/${id}`,
    ADMIN_LEADER_KPI: (date?: string) => date ? `${BASE_URL}/admin/tasks/leader-kpi?date=${date}` : `${BASE_URL}/admin/tasks/leader-kpi`,
    ADMIN_LEADER_OVERVIEW: (leaderId: number) => `${BASE_URL}/admin/tasks/leader-overview/${leaderId}`,
    ADMIN_DEPARTMENTS: `${BASE_URL}/admin/departments`,
    EMPLOYEES: `${BASE_URL}/admin/employees`,
  },
  LEADER: {
    TEAM: `${BASE_URL}/leader/team`,
    MY_TASKS: `${BASE_URL}/leader/my-tasks`,
    TEAM_TASKS: `${BASE_URL}/leader/team-tasks`,
    TASKS: (date?: string) => date ? `${BASE_URL}/leader/tasks?date=${date}` : `${BASE_URL}/leader/tasks`,
    ASSIGN: `${BASE_URL}/leader/task-assignments`,
    TEAM_PROGRESS: `${BASE_URL}/leader/team-progress`,
    EXTENSIONS_PENDING: `${BASE_URL}/leader/extensions/pending`,
    REVIEW_EXTENSION: (id: number) => `${BASE_URL}/leader/extensions/${id}/review`,
    ACCEPT: (id: number) => `${BASE_URL}/leader/tasks/${id}/accept`,
    SUBTASKS: (id: number) => `${BASE_URL}/leader/tasks/${id}/subtasks`,
    LEADERS: `${BASE_URL}/admin/users/leaders`,
    SET_LEADER: (id: number) => `${BASE_URL}/admin/users/${id}/set-leader`,
  },
  SHIFT_ASSIGNMENTS: {
    LIST: (monthYear: string) => `${BASE_URL}/shift-assignments/${encodeURIComponent(monthYear)}`,
    ME: (monthYear: string) => `${BASE_URL}/my-shift-assignments/${encodeURIComponent(monthYear)}`,
    MY_SHIFTS: (monthYear: string) => `${BASE_URL}/my-shifts/${encodeURIComponent(monthYear)}`,
    CREATE: `${BASE_URL}/shift-assignments`,
    DELETE: (id: number) => `${BASE_URL}/shift-assignments/${id}`,
  },

  SHIFT_TEMPLATES: {
    LIST:   `${BASE_URL}/shift-templates`,
    SYNC:   `${BASE_URL}/shift-templates/sync`,
    CREATE: `${BASE_URL}/shift-templates`,
    UPDATE: (id: number) => `${BASE_URL}/shift-templates/${id}`,
    DELETE: (id: number) => `${BASE_URL}/shift-templates/${id}`,
  },

  // ── Work Management V2 ─────────────────────────────────────────
  V2: {
    DEPARTMENTS: {
      LIST:    `${BASE_URL}/v2/departments`,
      CREATE:  `${BASE_URL}/v2/departments`,
      DETAIL:  (id: number) => `${BASE_URL}/v2/departments/${id}`,
      UPDATE:  (id: number) => `${BASE_URL}/v2/departments/${id}`,
      DELETE:  (id: number) => `${BASE_URL}/v2/departments/${id}`,
      MEMBERS: (id: number) => `${BASE_URL}/v2/departments/${id}/members`,
      MEMBER:  (id: number, uid: number) => `${BASE_URL}/v2/departments/${id}/members/${uid}`,
      KPI:     (id: number) => `${BASE_URL}/v2/departments/${id}/kpi`,
    },
    WORK: {
      ITEMS:         `${BASE_URL}/v2/work/items`,
      ITEM:          (id: number) => `${BASE_URL}/v2/work/items/${id}`,
      ITEM_ACTION:   (id: number, action: string) => `${BASE_URL}/v2/work/items/${id}/${action}`,
      SUBTASKS:      (id: number) => `${BASE_URL}/v2/work/items/${id}/subtasks`,
      CHECKLISTS:    (id: number) => `${BASE_URL}/v2/work/items/${id}/checklists`,
      CHECKLIST:     (id: number, cid: number) => `${BASE_URL}/v2/work/items/${id}/checklists/${cid}`,
      CHECKLIST_ITEM:(id: number, cid: number, iid: number) => `${BASE_URL}/v2/work/items/${id}/checklists/${cid}/items/${iid}`,
      COMMENTS:      (id: number) => `${BASE_URL}/v2/work/items/${id}/comments`,
      COMMENT:       (id: number, cid: number) => `${BASE_URL}/v2/work/items/${id}/comments/${cid}`,
      HISTORY:       (id: number) => `${BASE_URL}/v2/work/items/${id}/history`,
      EXTENSIONS:    (id: number) => `${BASE_URL}/v2/work/items/${id}/extensions`,
      EXTENSION:     (id: number, eid: number) => `${BASE_URL}/v2/work/items/${id}/extensions/${eid}`,
      // Phase 2
      ATTACHMENTS:   (id: number) => `${BASE_URL}/v2/work/items/${id}/attachments`,
      ATTACHMENT:    (attachId: number) => `${BASE_URL}/v2/work/attachments/${attachId}`,
      SOP:           (id: number) => `${BASE_URL}/v2/work/items/${id}/sop`,
      // Phase 3
      TEMPLATES:     `${BASE_URL}/v2/work/templates`,
      TEMPLATE:      (id: number) => `${BASE_URL}/v2/work/templates/${id}`,
      TEMPLATE_APPLY:(id: number) => `${BASE_URL}/v2/work/templates/${id}/apply`,
      ASSIGNABLE_USERS: `${BASE_URL}/v2/work/assignable-users`,
    },
    REQUESTS: {
      LIST:          `${BASE_URL}/v2/work/requests`,
      CREATE:        `${BASE_URL}/v2/work/requests`,
      DETAIL:        (id: number) => `${BASE_URL}/v2/work/requests/${id}`,
      ACTION:        (id: number, action: string) => `${BASE_URL}/v2/work/requests/${id}/${action}`,
    },
    DASHBOARD: {
      ADMIN:    `${BASE_URL}/v2/work/dashboard/admin`,
      LEADER:   `${BASE_URL}/v2/work/dashboard/leader`,
      EMPLOYEE: `${BASE_URL}/v2/work/dashboard/employee`,
      KANBAN:   `${BASE_URL}/v2/work/dashboard/kanban`,
      CALENDAR: `${BASE_URL}/v2/work/dashboard/calendar`,
    },
    EXPORT: {
      KPI:   (month: string) => `${BASE_URL}/v2/work/export/kpi?month=${encodeURIComponent(month)}`,
      ITEMS: (params: { month?: string; status?: string; type?: string; deptId?: number }) => {
        const qs = new URLSearchParams();
        if (params.month)  qs.set('month',  params.month);
        if (params.status) qs.set('status', params.status);
        if (params.type)   qs.set('type',   params.type);
        if (params.deptId) qs.set('deptId', String(params.deptId));
        return `${BASE_URL}/v2/work/export/items?${qs.toString()}`;
      },
    },
    KPI: {
      DEPARTMENTS: `${BASE_URL}/v2/work/kpi/departments`,
      DEPARTMENT:  (id: number) => `${BASE_URL}/v2/work/kpi/departments/${id}`,
      LEADERS:     `${BASE_URL}/v2/work/kpi/leaders`,
      EMPLOYEES:   `${BASE_URL}/v2/work/kpi/employees`,
      USER:        (id: number) => `${BASE_URL}/v2/work/kpi/users/${id}`,
      SUMMARY:     (month: string) => `${BASE_URL}/v2/work/kpi/summary?month=${encodeURIComponent(month)}`,
    },
    SALARY_DEDUCTIONS: {
      LIST:    `${BASE_URL}/v2/salary-deductions`,
      DETAIL:  (id: number) => `${BASE_URL}/v2/salary-deductions/${id}`,
      RESPOND: (id: number) => `${BASE_URL}/v2/salary-deductions/${id}/respond`,
      APPROVE: (id: number) => `${BASE_URL}/v2/salary-deductions/${id}/approve`,
      REJECT:  (id: number) => `${BASE_URL}/v2/salary-deductions/${id}/reject`,
    },
    TIMESHEET: {
      LIST:     (month: string) => `${BASE_URL}/v2/timesheet?month=${encodeURIComponent(month)}`,
      USER:     (userId: number, month: string) => `${BASE_URL}/v2/timesheet/user/${userId}?month=${encodeURIComponent(month)}`,
      GENERATE: `${BASE_URL}/v2/timesheet/generate`,
      ADJUST:   (id: number) => `${BASE_URL}/v2/timesheet/${id}/adjust`,
      APPROVE:  `${BASE_URL}/v2/timesheet/approve`,
      LOCK:     `${BASE_URL}/v2/timesheet/lock`,
      UNLOCK:   `${BASE_URL}/v2/timesheet/unlock`,
    },
  },
};

export const TARGETS = [
  {
    id: 1,
    targetCode: "MT001",
    name: "Vị trí A",
    address: "21°25'09.9\"N 105°34'37.8\"E",
    lat: 21.419417,
    lng: 105.577167,
    radius: 50,
    ratePerHour: 25000,
  },
  {
    id: 2,
    targetCode: "MT002",
    name: "Vị trí B",
    address: "21°19'20.2\"N 105°35'56.5\"E",
    lat: 21.322278,
    lng: 105.599028,
    radius: 50,
    ratePerHour: 20000,
  },
];

