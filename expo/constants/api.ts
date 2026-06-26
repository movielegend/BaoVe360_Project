import { Platform } from "react-native";
import Constants from "expo-constants";

// Kiểm tra xem có phải chạy trên web (laptop) không
const isWeb = typeof window !== 'undefined' && window.location.hostname === 'localhost';
// ======================
// Bước 1: Khai báo hàm trước
// ======================
const getBaseUrl = (): string => {
  if (Platform.OS === "web") {
    return "http://localhost:3001/api";
  } else {
    // Dùng IP từ Expo QR Code
    const expoHost = Constants.expoConfig?.hostUri;
    if (expoHost) {
      const ip = expoHost.split(':')[0];
      return `http://${ip}:3001/api`;
    }
    // Fallback IP (thay bằng IP của bạn nếu cần)
    return "http://192.168.31.112:3001/api";
  }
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
    ASSIGN_LEADER: (id: number) => `${BASE_URL}/users/${id}/leader`,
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
  },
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
    EMPLOYEES: `${BASE_URL}/users/employees`,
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

export const MOCK_DATA = {
  USER: {
    id: "NV001",
    name: "Nguyễn Văn An",
    phone: "0909123456",
    idCard: "079202001234",
    role: "Nhân viên bảo vệ",
    team: "Đội 1 - Khu vực Quận 1",
    joinDate: "2023-03-15",
    avatar: null,
  },
  TARGET: TARGETS[0],
  SHIFT: {
    id: "CA001",
    name: "Ca đêm",
    start: "22:00",
    end: "06:00",
    date: "2026-05-01",
    status: "pending" as const,
  },
  EQUIPMENT: [
    { id: "TB001", name: "Bộ đàm Motorola", status: "active" as const, issuedDate: "2026-01-10" },
    { id: "TB002", name: "Đèn pin siêu sáng", status: "active" as const, issuedDate: "2026-01-10" },
    { id: "TB003", name: "Áo phản quang", status: "active" as const, issuedDate: "2026-02-01" },
  ],
  SALARY: {
    month: "04/2026",
    totalHours: 192,
    normalHours: 160,
    otHours: 24,
    nightHours: 8,
    lateMinutes: 15,
    earlyMinutes: 0,
    estimatedSalary: 5280000,
    targetRate: 25000,
  },
};
