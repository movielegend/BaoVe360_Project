import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from "react";
import { API } from "@/constants/api";
import * as Location from "expo-location";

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
  team: string;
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
      console.log("🔐 Đang đăng nhập với:", phone);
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

        console.log("📡 Response status:", response.status);
        const text = await response.text();
        console.log("📡 Response raw:", text);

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
          team: data.user.team,
          joinDate: data.user.joinDate,
          avatar: data.user.avatar,
          token: data.token,
        };
        await AsyncStorage.setItem("@auth_user", JSON.stringify(u));
        setUser(u);
        console.log("✅ Đăng nhập thành công!");
      } catch (error) {
        console.error("❌ Lỗi đăng nhập:", error);
        throw error;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const logout = useCallback(async () => {
    await stopLocationTracking();
    await AsyncStorage.removeItem("@auth_user");
    setUser(null);
  }, [stopLocationTracking]);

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
