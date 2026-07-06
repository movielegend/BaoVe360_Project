import createContextHook from "@nkzw/create-context-hook";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useMemo, useState } from "react";
import { TARGETS as INITIAL_TARGETS } from "@/constants/api";
import { notify } from "@/utils/notify";

export type UserRole = "admin" | "employee" | "leader";

export interface StoredUser {
  id: string;
  userCode: string;
  name: string;
  phone: string;
  idCard: string;
  role: UserRole;
  title: string;
  team: string;
  joinDate: string;
  avatar: string | null;
  baseSalary: number;
  bonus: number;
  allowanceCoefficient: number;
  assignedTargetId?: number | string;
  status: "approved" | "pending" | "rejected";
}

export interface PendingRegistration {
  id: string;
  fullName: string;
  phone: string;
  password: string;
  idCard: string;
  idCardFrontImage?: string;
  idCardBackImage?: string;
  createdAt: string;
}

export interface PasswordResetRequest {
  id: string;
  phone: string;
  idCard: string;
  newPassword: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

export interface LeaveRequest {
  id: string;
  userId: string;
  userName: string;
  type: "leave" | "swap" | "ot";
  date: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

export interface TargetData {
  id: number | string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  radius: number;
  ratePerHour: number;
  bonus: number;
  assignedEmployees: (number | string)[];
}

export interface AppNotification {
  id: string;
  toUserId: number | string | "admin" | "all";
  title: string;
  message: string;
  type:
    | "registration"
    | "registration_approved"
    | "registration_rejected"
    | "password_reset_request"
    | "password_reset_approved"
    | "leave_request"
    | "leave_approved"
    | "leave_rejected"
    | "dispatch"
    | "broadcast"
    | "equipment_report"
    | "equipment_assign"
    | "equipment_return"
    | "shift"
    | "equipment"
    | "salary"
    | "target"
    | "inventory"
    | "task"
    | "request";
  isRead: boolean;
  createdAt: string;
  payload?: Record<string, string | number | boolean>;
  route?: string;
}

const STORAGE_KEY = "@bv360_shared_v1";

const ADMIN_SEED: StoredUser = {
  id: "admin-1",
  userCode: "ADMIN001",
  name: "Quản Trị Viên",
  phone: "0909888888",
  idCard: "079202009999",
  role: "admin",
  title: "Giám đốc",
  team: "Ban Quản Trị",
  joinDate: "2020-01-01",
  avatar: null,
  baseSalary: 0,
  bonus: 0,
  allowanceCoefficient: 1,
  status: "approved",
};

interface PersistedState {
  users: StoredUser[];
  pendingRegistrations: PendingRegistration[];
  passwordResets: PasswordResetRequest[];
  leaveRequests: LeaveRequest[];
  notifications: AppNotification[];
  targets: TargetData[];
}

const DEFAULT_STATE: PersistedState = {
  users: [ADMIN_SEED],
  pendingRegistrations: [],
  passwordResets: [],
  leaveRequests: [],
  notifications: [],
  targets: INITIAL_TARGETS.map((t) => ({
    id: t.id,
    name: t.name,
    address: t.address,
    lat: t.lat,
    lng: t.lng,
    radius: t.radius,
    ratePerHour: t.ratePerHour,
    bonus: 0,
    assignedEmployees: [],
  })),
};

export const [SharedDataProvider, useSharedData] = createContextHook(() => {
  const [state, setState] = useState<PersistedState>(DEFAULT_STATE);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as PersistedState;
            // BUG-06: dọn thông báo trùng dbId đã tích lũy trước khi có dedup (giữ bản đầu tiên).
            const seen = new Set<string | number | boolean>();
            const dedupedNotifs = (parsed.notifications ?? []).filter((n) => {
              const dbId = n.payload?.dbId;
              if (dbId == null) return true;
              if (seen.has(dbId)) return false;
              seen.add(dbId);
              return true;
            });
            setState({ ...DEFAULT_STATE, ...parsed, notifications: dedupedNotifs });
          } catch {
            setState(DEFAULT_STATE);
          }
        }
      })
      .finally(() => setIsLoaded(true));
  }, []);

  useEffect(() => {
    if (isLoaded) {
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {});
    }
  }, [state, isLoaded]);

  const addNotification = useCallback(
    (n: Omit<AppNotification, "id" | "createdAt" | "isRead">) => {
      const item: AppNotification = {
        ...n,
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toLocaleString("vi-VN"),
        isRead: false,
      };
      // BUG-06: dedup theo dbId từ backend. Cùng một thông báo server (mở lại app,
      // nhiều thiết bị, socket + fetch trùng) chỉ được thêm/kêu chuông đúng 1 lần.
      const dbId = n.payload?.dbId;
      let isDuplicate = false;
      setState((s) => {
        if (dbId != null && s.notifications.some((x) => x.payload?.dbId === dbId)) {
          isDuplicate = true;
          return s;
        }
        return { ...s, notifications: [item, ...s.notifications] };
      });
      if (!isDuplicate) notify({ title: n.title, message: n.message }).catch(() => {});
      return item;
    },
    []
  );

  // Thông báo về lịch làm (shift)
  const addShiftNotification = useCallback(
    (toUserId: string, title: string, message: string) => {
      return addNotification({
        toUserId,
        title,
        message,
        type: "shift",
        route: "/schedule",
      });
    },
    [addNotification]
  );

  // Thông báo về tài sản (equipment)
  const addEquipmentNotification = useCallback(
    (toUserId: string | "admin", title: string, message: string) => {
      return addNotification({
        toUserId,
        title,
        message,
        type: "equipment",
        route: "/equipment",
      });
    },
    [addNotification]
  );

  // Thông báo về lương (salary)
  const addSalaryNotification = useCallback(
    (toUserId: string, title: string, message: string) => {
      return addNotification({
        toUserId,
        title,
        message,
        type: "salary",
        route: "/salary",
      });
    },
    [addNotification]
  );

  // Thông báo về mục tiêu (target)
  const addTargetNotification = useCallback(
    (toUserId: string, title: string, message: string) => {
      return addNotification({
        toUserId,
        title,
        message,
        type: "target",
        route: "/(tabs)",
      });
    },
    [addNotification]
  );

  // Thông báo về kho (inventory)
  const addInventoryNotification = useCallback(
    (toUserId: string | "admin", title: string, message: string) => {
      return addNotification({
        toUserId,
        title,
        message,
        type: "inventory",
        route: "/admin-inventory",
      });
    },
    [addNotification]
  );

  // Thông báo cho tất cả mọi người (broadcast)
  const addBroadcastNotification = useCallback(
    (title: string, message: string) => {
      return addNotification({
        toUserId: "all",
        title,
        message,
        type: "broadcast",
      });
    },
    [addNotification]
  );

  const submitRegistration = useCallback(
    (reg: Omit<PendingRegistration, "id" | "createdAt">) => {
      const item: PendingRegistration = {
        ...reg,
        id: `${Date.now()}`,
        createdAt: new Date().toLocaleString("vi-VN"),
      };
      setState((s) => ({ ...s, pendingRegistrations: [item, ...s.pendingRegistrations] }));
      addNotification({
        toUserId: "admin",
        title: "Yêu cầu đăng ký tài khoản mới",
        message: `${reg.fullName} (${reg.phone}) đã đăng ký và đang chờ duyệt.`,
        type: "registration",
        route: "/admin-pending-registrations",
      });
      return item;
    },
    [addNotification]
  );

  const approveRegistration = useCallback(
    (id: string) => {
      setState((s) => {
        const reg = s.pendingRegistrations.find((p) => p.id === id);
        if (!reg) return s;
        const userCode = `NV${String(s.users.filter((u) => u.role !== "admin").length + 1).padStart(3, "0")}`;
        const newUser: StoredUser = {
          id: `u_${Date.now()}`,
          userCode,
          name: reg.fullName,
          phone: reg.phone,
          idCard: reg.idCard,
          role: "employee",
          title: "Nhân viên bảo vệ",
          team: "Đội 1",
          joinDate: new Date().toISOString().slice(0, 10),
          avatar: null,
          baseSalary: 5000000,
          bonus: 0,
          allowanceCoefficient: 1,
          status: "approved",
        };
        const approved: AppNotification = {
          id: `${Date.now()}`,
          toUserId: newUser.id,
          title: "Tài khoản đã được duyệt",
          message: `Chào mừng ${reg.fullName}! Tài khoản của bạn đã được Admin duyệt. Bạn có thể đăng nhập.`,
          type: "registration_approved",
          isRead: false,
          createdAt: new Date().toLocaleString("vi-VN"),
        };
        return {
          ...s,
          users: [...s.users, newUser],
          pendingRegistrations: s.pendingRegistrations.filter((p) => p.id !== id),
          notifications: [approved, ...s.notifications],
        };
      });
      notify({ title: "Đã duyệt", message: "Tài khoản đã được kích hoạt." }).catch(() => {});
    },
    []
  );

  const rejectRegistration = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      pendingRegistrations: s.pendingRegistrations.filter((p) => p.id !== id),
    }));
  }, []);

  const submitPasswordReset = useCallback(
    (req: { phone: string; idCard: string; newPassword: string }) => {
      const item: PasswordResetRequest = {
        ...req,
        id: `${Date.now()}`,
        status: "pending",
        createdAt: new Date().toLocaleString("vi-VN"),
      };
      setState((s) => ({ ...s, passwordResets: [item, ...s.passwordResets] }));
      addNotification({
        toUserId: "admin",
        title: "Yêu cầu đặt lại mật khẩu",
        message: `SĐT ${req.phone} yêu cầu đặt lại mật khẩu.`,
        type: "password_reset_request",
        route: "/admin-pending-registrations",
      });
      return item;
    },
    [addNotification]
  );

  const approvePasswordReset = useCallback((id: string) => {
    setState((s) => {
      const r = s.passwordResets.find((x) => x.id === id);
      if (!r) return s;
      const matched = s.users.find((u) => u.phone === r.phone && u.idCard === r.idCard);
      if (!matched) return s;
      const note: AppNotification = {
        id: `${Date.now()}`,
        toUserId: matched.id,
        title: "Mật khẩu đã được đặt lại",
        message: "Quản trị viên đã phê duyệt yêu cầu đặt lại mật khẩu của bạn.",
        type: "password_reset_approved",
        isRead: false,
        createdAt: new Date().toLocaleString("vi-VN"),
      };
      return {
        ...s,
        passwordResets: s.passwordResets.map((x) => (x.id === id ? { ...x, status: "approved" } : x)),
        notifications: [note, ...s.notifications],
      };
    });
  }, []);

  const upsertUser = useCallback((u: StoredUser) => {
    setState((s) => {
      const exists = s.users.some((x) => x.id === u.id);
      return { ...s, users: exists ? s.users.map((x) => (x.id === u.id ? u : x)) : [...s.users, u] };
    });
  }, []);

  const deleteUser = useCallback((id: string) => {
    setState((s) => ({ ...s, users: s.users.filter((u) => u.id !== id) }));
  }, []);

  const upsertTarget = useCallback((t: TargetData) => {
    setState((s) => {
      const exists = s.targets.some((x) => x.id === t.id);
      return { ...s, targets: exists ? s.targets.map((x) => (x.id === t.id ? t : x)) : [...s.targets, t] };
    });
  }, []);

  const deleteTarget = useCallback((id: number | string) => {
    setState((s) => ({ ...s, targets: s.targets.filter((t) => t.id !== id) }));
  }, []);

  /**
   * Dispatch employee to target. Updates user's assignedTargetId AND sends notification
   * with target coordinates so the user knows exactly where to check-in.
   */
  const dispatchEmployee = useCallback(
    (userId: number | string, targetId: number | string) => {
      setState((s) => {
        const target = s.targets.find((t) => t.id === targetId);
        const user = s.users.find((u) => u.id === userId);
        if (!target || !user) return s;
        const updatedUsers = s.users.map((u) => (u.id === userId ? { ...u, assignedTargetId: targetId } : u));
        const updatedTargets = s.targets.map((t) =>
          t.id === targetId
            ? { ...t, assignedEmployees: Array.from(new Set([...t.assignedEmployees, userId])) }
            : { ...t, assignedEmployees: t.assignedEmployees.filter((x) => x !== userId) }
        );
        const note: AppNotification = {
          id: `${Date.now()}`,
          toUserId: userId,
          title: "Bạn được điều động đến mục tiêu mới",
          message: `${target.name} · ${target.address}\nTọa độ: ${target.lat.toFixed(6)}, ${target.lng.toFixed(6)} · bán kính ${target.radius}m`,
          type: "dispatch",
          isRead: false,
          createdAt: new Date().toLocaleString("vi-VN"),
          route: "/(tabs)",
          payload: { targetId, lat: target.lat, lng: target.lng, radius: target.radius },
        };
        return { ...s, users: updatedUsers, targets: updatedTargets, notifications: [note, ...s.notifications] };
      });
      notify({ title: "Đã điều động", message: "Đã thông báo cho nhân viên." }).catch(() => {});
    },
    []
  );

  const submitLeaveRequest = useCallback(
    (req: Omit<LeaveRequest, "id" | "createdAt" | "status">) => {
      const item: LeaveRequest = {
        ...req,
        id: `${Date.now()}`,
        status: "pending",
        createdAt: new Date().toLocaleString("vi-VN"),
      };
      setState((s) => ({ ...s, leaveRequests: [item, ...s.leaveRequests] }));
      addNotification({
        toUserId: "admin",
        title:
          req.type === "leave"
            ? "Yêu cầu nghỉ phép"
            : req.type === "swap"
              ? "Yêu cầu đổi ca"
              : "Đăng ký OT",
        message: `${req.userName} · ${req.date} · ${req.reason}`,
        type: "leave_request",
        route: "/admin-notifications",
        payload: { requestId: item.id },
      });
    },
    [addNotification]
  );

  const decideLeaveRequest = useCallback((id: string, decision: "approved" | "rejected") => {
    setState((s) => {
      const r = s.leaveRequests.find((x) => x.id === id);
      if (!r) return s;
      const note: AppNotification = {
        id: `${Date.now()}`,
        toUserId: r.userId,
        title: decision === "approved" ? "Yêu cầu đã được duyệt" : "Yêu cầu bị từ chối",
        message:
          decision === "approved"
            ? `Đơn ${r.type === "leave" ? "nghỉ phép" : r.type === "swap" ? "đổi ca" : "OT"} ngày ${r.date} đã được phê duyệt.`
            : `Đơn ${r.type === "leave" ? "nghỉ phép" : r.type === "swap" ? "đổi ca" : "OT"} ngày ${r.date} đã bị từ chối.`,
        type: decision === "approved" ? "leave_approved" : "leave_rejected",
        isRead: false,
        createdAt: new Date().toLocaleString("vi-VN"),
      };
      return {
        ...s,
        leaveRequests: s.leaveRequests.map((x) => (x.id === id ? { ...x, status: decision } : x)),
        notifications: [note, ...s.notifications],
      };
    });
    notify({ title: "Đã xử lý", message: "Đã thông báo tới người gửi." }).catch(() => {});
  }, []);

  const markNotificationRead = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    }));
  }, []);

  const clearNotifications = useCallback((forUserId: number | string | "admin") => {
    setState((s) => ({ ...s, notifications: s.notifications.filter((n) => n.toUserId !== forUserId) }));
  }, []);

  const findUserByPhone = useCallback(
    (phone: string) => state.users.find((u) => u.phone === phone),
    [state.users]
  );

  return useMemo(
    () => ({
      ...state,
      isLoaded,
      addNotification,
      addShiftNotification,
      addEquipmentNotification,
      addSalaryNotification,
      addTargetNotification,
      addInventoryNotification,
      addBroadcastNotification,
      submitRegistration,
      approveRegistration,
      rejectRegistration,
      submitPasswordReset,
      approvePasswordReset,
      upsertUser,
      deleteUser,
      upsertTarget,
      deleteTarget,
      dispatchEmployee,
      submitLeaveRequest,
      decideLeaveRequest,
      markNotificationRead,
      clearNotifications,
      findUserByPhone,
    }),
    [
      state,
      isLoaded,
      addNotification,
      addShiftNotification,
      addEquipmentNotification,
      addSalaryNotification,
      addTargetNotification,
      addInventoryNotification,
      addBroadcastNotification,
      submitRegistration,
      approveRegistration,
      rejectRegistration,
      submitPasswordReset,
      approvePasswordReset,
      upsertUser,
      deleteUser,
      upsertTarget,
      deleteTarget,
      dispatchEmployee,
      submitLeaveRequest,
      decideLeaveRequest,
      markNotificationRead,
      clearNotifications,
      findUserByPhone,
    ]
  );
});