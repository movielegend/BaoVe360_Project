import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from "react";
import { Platform, Alert } from "react-native";
import { API } from "@/constants/api";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { installAuthInterceptor, setSessionRevokedHandler } from "@/utils/authInterceptor";

export type UserRole = "admin" | "employee" | "leader";

export interface User {
  id: string;
  userCode: string;
  name: string;
  phone: string;
  email?: string | null;
  idCard: string;
  role: UserRole;
  title: string;
  departmentId?: number | null;
  departmentName?: string | null;
  joinDate: string;
  avatar: string | null;
  token?: string;
}

export type ShiftTrackingStatus = "none" | "checkedin" | "checkedout";

const SHIFT_KEY_PREFIX = "@on_shift_";

function shiftStorageKey(userId: string) {
  return `${SHIFT_KEY_PREFIX}${userId}`;
}

interface AuthState {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isLeader: boolean;
  /** Đang trong ca — GPS được gửi lên server */
  isOnShift: boolean;
  login: (phone: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (oldPwd: string, newPwd: string) => Promise<void>;
  startLocationTracking: () => Promise<void>;
  stopLocationTracking: () => Promise<void>;
  refreshShiftStatusFromServer: () => Promise<ShiftTrackingStatus>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isOnShift, setIsOnShift] = useState(false);
  const locationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const locationBusyRef = useRef<boolean>(false);
  const userRef = useRef<User | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const clearLocationTimer = useCallback(() => {
    if (locationTimerRef.current) {
      clearInterval(locationTimerRef.current);
      locationTimerRef.current = null;
    }
  }, []);

  const sendLocationUpdate = useCallback(async () => {
    const cur = userRef.current;
    if (!cur?.token || cur.role === "admin") return;
    if (locationBusyRef.current) return;
    locationBusyRef.current = true;
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (!perm.granted) {
        const req = await Location.requestForegroundPermissionsAsync();
        if (!req.granted) return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude, accuracy } = pos.coords;
      await fetch(API.LOCATION.UPDATE, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cur.token}`,
        },
        body: JSON.stringify({ lat: latitude, lng: longitude, accuracy: accuracy ?? null }),
      });
    } catch {
      // ignore network / permission errors
    } finally {
      locationBusyRef.current = false;
    }
  }, []);

  const markOfflineOnServer = useCallback(async (u?: User | null) => {
    const cur = u ?? userRef.current;
    if (!cur?.token || cur.role === "admin") return;
    try {
      await fetch(API.LOCATION.OFFLINE, {
        method: "POST",
        headers: { Authorization: `Bearer ${cur.token}` },
      });
    } catch {
      // ignore
    }
  }, []);

  const startLocationTracking = useCallback(async () => {
    const cur = userRef.current;
    if (!cur?.token || cur.role === "admin") return;

    setIsOnShift(true);
    await AsyncStorage.setItem(shiftStorageKey(cur.id), "1");

    if (locationTimerRef.current) return;

    await sendLocationUpdate();
    locationTimerRef.current = setInterval(() => {
      sendLocationUpdate();
    }, 60000);
  }, [sendLocationUpdate]);

  const stopLocationTracking = useCallback(async () => {
    const cur = userRef.current;
    clearLocationTimer();
    setIsOnShift(false);
    if (cur?.id) {
      await AsyncStorage.removeItem(shiftStorageKey(cur.id));
    }
    await markOfflineOnServer(cur);
  }, [clearLocationTimer, markOfflineOnServer]);

  const refreshShiftStatusFromServer = useCallback(async (): Promise<ShiftTrackingStatus> => {
    const cur = userRef.current;
    if (!cur?.token || cur.role === "admin") {
      setIsOnShift(false);
      return "none";
    }

    try {
      const res = await fetch(API.CHECK_IN.TODAY_STATUS, {
        headers: { Authorization: `Bearer ${cur.token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const status = (data?.status || "none") as ShiftTrackingStatus;
        if (status === "checkedin") {
          await startLocationTracking();
        } else {
          clearLocationTimer();
          setIsOnShift(false);
          await AsyncStorage.removeItem(shiftStorageKey(cur.id));
          if (status === "checkedout" || status === "none") {
            await markOfflineOnServer(cur);
          }
        }
        return status;
      }
    } catch {
      // fallback below
    }

    const local = await AsyncStorage.getItem(shiftStorageKey(cur.id));
    if (local === "1") {
      await startLocationTracking();
      return "checkedin";
    }
    setIsOnShift(false);
    return "none";
  }, [clearLocationTimer, markOfflineOnServer, startLocationTracking]);

  useEffect(() => {
    AsyncStorage.getItem("@auth_user")
      .then((stored) => {
        if (stored) {
          try {
            setUser(JSON.parse(stored) as User);
          } catch {
            setUser(null);
          }
        }
      })
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    if (!user?.token || user.role === "admin") {
      clearLocationTimer();
      setIsOnShift(false);
      return;
    }

    let cancelled = false;
    (async () => {
      if (cancelled) return;
      await refreshShiftStatusFromServer();
    })();

    return () => {
      cancelled = true;
      clearLocationTimer();
    };
  }, [user?.id, user?.token, user?.role, clearLocationTimer, refreshShiftStatusFromServer]);

  const login = useCallback(
    async (phone: string, password: string) => {
      setIsLoading(true);
      try {
        const response = await fetch(API.AUTH.LOGIN, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ phone, password }),
        });

        const text = await response.text();

        let data;
        try {
          data = JSON.parse(text);
        } catch (e) {
          throw new Error("Server trả về dữ liệu không hợp lệ: " + text);
        }

        if (!response.ok) throw new Error(data.error || "Đăng nhập thất bại");

        const u: User = {
          id: String(data.user.id),
          userCode: data.user.userCode,
          name: data.user.name,
          phone: data.user.phone,
          email: data.user.email ?? null,
          idCard: data.user.idCard,
          role: data.user.role as UserRole,
          title: data.user.title,
          departmentId: data.user.departmentId ?? null,
          departmentName: data.user.departmentName ?? null,
          joinDate: data.user.joinDate,
          avatar: data.user.avatar,
          token: data.token,
        };
        await AsyncStorage.setItem("@auth_user", JSON.stringify(u));
        setUser(u);

        // Register push token (fire-and-forget — don't block login)
        registerPushToken(data.token).catch(() => {});
      } catch (error) {
        throw error;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  async function registerPushToken(authToken: string) {
    try {
      const existing = await Notifications.getPermissionsAsync() as unknown as { granted: boolean };
      let allowed = existing.granted;
      if (!allowed) {
        const requested = await Notifications.requestPermissionsAsync() as unknown as { granted: boolean };
        allowed = requested.granted;
      }
      if (!allowed) return;

      const tokenData = await Notifications.getExpoPushTokenAsync();
      const pushToken = tokenData.data;

      await fetch(API.PUSH_TOKEN, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ token: pushToken, platform: Platform.OS }),
      });
    } catch {
      // Non-fatal — push is optional
    }
  }

  const logout = useCallback(async () => {
    await stopLocationTracking();
    // Deactivate push token before clearing auth
    try {
      const tokenData = await Notifications.getExpoPushTokenAsync().catch(() => null);
      if (tokenData && user?.token) {
        await fetch(API.PUSH_TOKEN, {
          method: "DELETE",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${user.token}` },
          body: JSON.stringify({ token: tokenData.data }),
        }).catch(() => {});
      }
    } catch { /* non-fatal */ }
    await AsyncStorage.removeItem("@auth_user");
    setUser(null);
  }, [stopLocationTracking, user]);

  // SEC-03: bọc fetch một lần + đăng ký handler đăng xuất khi phiên bị thu hồi.
  useEffect(() => {
    installAuthInterceptor();
    setSessionRevokedHandler(() => {
      if (!userRef.current) return; // đã đăng xuất rồi thì bỏ qua
      Alert.alert(
        "Phiên đăng nhập kết thúc",
        "Phiên của bạn đã bị thu hồi (do đổi mật khẩu hoặc quản trị viên thu hồi). Vui lòng đăng nhập lại."
      );
      logout();
    });
    return () => setSessionRevokedHandler(null);
  }, [logout]);

  const changePassword = useCallback(
    async (oldPwd: string, newPwd: string) => {
      if (!user?.token) throw new Error("Chưa đăng nhập");
      const response = await fetch(API.AUTH.CHANGE_PASSWORD, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({ oldPassword: oldPwd, newPassword: newPwd }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Đổi mật khẩu thất bại");
      // SEC-03: token cũ đã bị thu hồi; server cấp token mới cho thiết bị hiện tại.
      // Lưu lại để phiên này tiếp tục hoạt động (các thiết bị khác vẫn bị đăng xuất).
      if (data.token && user) {
        const updated = { ...user, token: data.token };
        await AsyncStorage.setItem("@auth_user", JSON.stringify(updated));
        setUser(updated);
      }
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        isAdmin: user?.role === "admin",
        isLeader: user?.role === "leader",
        isOnShift,
        login,
        logout,
        changePassword,
        startLocationTracking,
        stopLocationTracking,
        refreshShiftStatusFromServer,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
