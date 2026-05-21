import createContextHook from "@nkzw/create-context-hook";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useState, useEffect, useCallback, useRef } from "react";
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

interface AuthState {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isLeader: boolean;
  login: (phone: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (oldPwd: string, newPwd: string) => Promise<void>;
}

export const [AuthProvider, useAuth] = createContextHook<AuthState>(() => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const locationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const locationBusyRef = useRef<boolean>(false);

  const stopLocationPresence = useCallback(async (u?: User | null) => {
    if (locationTimerRef.current) {
      clearInterval(locationTimerRef.current);
      locationTimerRef.current = null;
    }
    const cur = u ?? user;
    if (cur?.token && cur.role !== "admin") {
      try {
        await fetch(API.LOCATION.OFFLINE, {
          method: "POST",
          headers: { Authorization: `Bearer ${cur.token}` },
        });
      } catch {}
    }
  }, [user]);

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

  const login = useCallback(
    async (phone: string, password: string) => {
      console.log("🔐 Đang đăng nhập với:", phone);
      setIsLoading(true);
      try {
        const response = await fetch(API.AUTH.LOGIN, {
          method: "POST",
          headers: { 
            "Content-Type": "application/json",
            "Accept": "application/json"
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
    await stopLocationPresence(user);
    await AsyncStorage.removeItem("@auth_user");
    setUser(null);
  }, [stopLocationPresence, user]);

  const changePassword = useCallback(
    async (oldPwd: string, newPwd: string) => {
      if (!user?.token) throw new Error("Chưa đăng nhập");
      const response = await fetch(API.AUTH.CHANGE_PASSWORD, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${user.token}`,
        },
        body: JSON.stringify({ oldPassword: oldPwd, newPassword: newPwd }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Đổi mật khẩu thất bại");
    },
    [user]
  );

  useEffect(() => {
    if (!user?.token) return;
    if (user.role === "admin") return;

    let cancelled = false;

    const send = async () => {
      if (cancelled) return;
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
            Authorization: `Bearer ${user.token}`,
          },
          body: JSON.stringify({ lat: latitude, lng: longitude, accuracy: accuracy ?? null }),
        });
      } catch {
      } finally {
        locationBusyRef.current = false;
      }
    };

    send();
    locationTimerRef.current = setInterval(send, 60000);

    return () => {
      cancelled = true;
      stopLocationPresence(user);
    };
  }, [stopLocationPresence, user]);

  return {
    user,
    isLoading,
    isAuthenticated: !!user,
    isAdmin: user?.role === "admin",
    isLeader: user?.role === "leader",
    login,
    logout,
    changePassword,
  };
});
