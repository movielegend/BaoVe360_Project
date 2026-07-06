import { useAuth } from "@/providers/AuthProvider";
import { AppProviders } from "@/providers/AppProviders";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import React, { useEffect, useRef } from "react";
import {
  View, Text, StyleSheet,
  Animated, Easing,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { LinearGradient } from "expo-linear-gradient";
import { Shield } from "lucide-react-native";
import { Colors, Spacing, Radius } from "@/constants/theme";

SplashScreen.preventAutoHideAsync();

function AppLoadingScreen() {
  const pulse = useRef(new Animated.Value(1)).current;
  const fade  = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // fade in
    Animated.timing(fade, {
      toValue: 1, duration: 400,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    // pulse ring
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.12, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1.00, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    ).start();
  }, []);

  return (
    <LinearGradient
      colors={Colors.gradientSecondary}
      style={styles.loadingRoot}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
    >
      {/* decorative orbs */}
      <View style={styles.orb1} pointerEvents="none" />
      <View style={styles.orb2} pointerEvents="none" />
      <View style={styles.orb3} pointerEvents="none" />

      <Animated.View style={{ opacity: fade, alignItems: "center" }}>
        {/* pulsing outer ring */}
        <Animated.View style={[styles.ringOuter, { transform: [{ scale: pulse }] }]}>
          <View style={styles.ringInner}>
            <Shield size={44} color="#fff" />
          </View>
        </Animated.View>

        <Text style={styles.loadAppName}>Movie Legend</Text>
        <Text style={styles.loadAppTag}>Hệ thống quản lý bảo vệ thông minh</Text>

        {/* dots indicator */}
        <View style={styles.dotsRow}>
          {[0, 1, 2].map((i) => (
            <BounceDot key={i} delay={i * 160} />
          ))}
        </View>

        <Text style={styles.loadHint}>Đang khởi động...</Text>
      </Animated.View>
    </LinearGradient>
  );
}

function BounceDot({ delay }: { delay: number }) {
  const y = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(y, { toValue: -8, duration: 350, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(y, { toValue:  0, duration: 350, easing: Easing.in(Easing.quad),  useNativeDriver: true }),
        Animated.delay(400),
      ])
    ).start();
  }, []);

  return (
    <Animated.View style={[styles.dot, { transform: [{ translateY: y }] }]} />
  );
}

function AuthFlowWrapper() {
  const { isLoading, isAuthenticated } = useAuth();
  const router   = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (isLoading) return;

    const seg = segments[0] ?? "";

    const inAuthGroup     = seg === "login" || seg === "register" || seg === "forgot-password";
    const inTabsGroup     = seg === "(tabs)";
    const inAdminGroup    = seg.startsWith("admin-");
    const inProtectedGroup =
      seg === "notifications"    ||
      seg === "change-password"  ||
      seg === "register-face"    ||
      seg === "task-detail"      ||
      seg === "leader-tasks"     ||
      seg.startsWith("work-")    ||
      seg.startsWith("salary-")  ||
      seg === "cross-dept-requests" ||
      seg === "leader-work"      ||
      seg === "leader-dept-tasks"||
      seg === "employee-tasks";

    if (!isAuthenticated && !inAuthGroup) {
      router.replace("/login");
    } else if (isAuthenticated && !inTabsGroup && !inAdminGroup && !inProtectedGroup) {
      router.replace("/(tabs)");
    }
  }, [isLoading, isAuthenticated, segments]);

  useEffect(() => {
    if (!isLoading) SplashScreen.hideAsync();
  }, [isLoading]);

  if (isLoading) {
    return <AppLoadingScreen />;
  }

  return (
    <Stack screenOptions={{ headerBackTitle: "Quay lại" }}>
      {/* Auth */}
      <Stack.Screen name="login"            options={{ headerShown: false }} />
      <Stack.Screen name="register"         options={{ headerShown: false }} />
      <Stack.Screen name="forgot-password"  options={{ headerShown: false }} />
      <Stack.Screen name="change-password"  options={{ headerShown: false }} />
      {/* Main tabs */}
      <Stack.Screen name="(tabs)"           options={{ headerShown: false }} />
      {/* Notifications */}
      <Stack.Screen name="notifications"    options={{ headerShown: false }} />
      {/* Admin */}
      <Stack.Screen name="admin-map"                    options={{ headerShown: false }} />
      <Stack.Screen name="admin-users"                  options={{ headerShown: false }} />
      <Stack.Screen name="admin-shifts"                 options={{ headerShown: false }} />
      <Stack.Screen name="admin-shift-templates"        options={{ headerShown: false }} />
      <Stack.Screen name="admin-targets"                options={{ headerShown: false }} />
      <Stack.Screen name="admin-payroll"                options={{ headerShown: false }} />
      <Stack.Screen name="admin-inventory"              options={{ headerShown: false }} />
      <Stack.Screen name="admin-equipment-reports"      options={{ headerShown: false }} />
      <Stack.Screen name="admin-pending-registrations"  options={{ headerShown: false }} />
      <Stack.Screen name="admin-notifications"          options={{ headerShown: false }} />
      <Stack.Screen name="admin-timesheet"              options={{ headerShown: false }} />
      <Stack.Screen name="admin-checkin-history"        options={{ headerShown: false }} />
      <Stack.Screen name="admin-tasks"                  options={{ headerShown: false }} />
      <Stack.Screen name="admin-work"                   options={{ headerShown: false }} />
      <Stack.Screen name="admin-departments"            options={{ headerShown: false }} />
      <Stack.Screen name="admin-audit-log"              options={{ headerShown: false }} />
      <Stack.Screen name="admin-sessions"               options={{ headerShown: false }} />
      {/* Registration */}
      <Stack.Screen name="register-face"    options={{ headerShown: false }} />
      {/* Legacy tasks */}
      <Stack.Screen name="task-detail"      options={{ headerShown: false }} />
      <Stack.Screen name="leader-tasks"     options={{ headerShown: false }} />
      {/* Work Management V2 */}
      <Stack.Screen name="work-dashboard"         options={{ headerShown: false }} />
      <Stack.Screen name="work-kanban"            options={{ headerShown: false }} />
      <Stack.Screen name="work-calendar"          options={{ headerShown: false }} />
      <Stack.Screen name="work-kpi"               options={{ headerShown: false }} />
      <Stack.Screen name="work-templates"         options={{ headerShown: false }} />
      <Stack.Screen name="work-template-detail"   options={{ headerShown: false }} />
      <Stack.Screen name="work-item-detail"       options={{ headerShown: false }} />
      <Stack.Screen name="work-item-comments"     options={{ headerShown: false }} />
      <Stack.Screen name="work-item-checklist"    options={{ headerShown: false }} />
      <Stack.Screen name="work-item-attachments"  options={{ headerShown: false }} />
      <Stack.Screen name="work-item-sop"          options={{ headerShown: false }} />
      <Stack.Screen name="cross-dept-requests"    options={{ headerShown: false }} />
      <Stack.Screen name="leader-work"            options={{ headerShown: false }} />
      <Stack.Screen name="leader-dept-tasks"      options={{ headerShown: false }} />
      <Stack.Screen name="employee-tasks"         options={{ headerShown: false }} />
      {/* Salary Deduction (Bước 7) */}
      <Stack.Screen name="salary-deductions"         options={{ headerShown: false }} />
      <Stack.Screen name="salary-deduction-detail"   options={{ headerShown: false }} />
      <Stack.Screen name="salary-deduction-propose"  options={{ headerShown: false }} />
      {/* Timesheet review/lock (trước Payroll) */}
      <Stack.Screen name="admin-timesheet-review"    options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AppProviders>
      <GestureHandlerRootView style={styles.gesture}>
        <StatusBar style="light" />
        <AuthFlowWrapper />
      </GestureHandlerRootView>
    </AppProviders>
  );
}

const styles = StyleSheet.create({
  gesture: { flex: 1 },

  /* Loading screen */
  loadingRoot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  /* orbs */
  orb1: {
    position: "absolute", width: 300, height: 300, borderRadius: 150,
    backgroundColor: "rgba(255,255,255,0.07)", top: -80, right: -80,
  },
  orb2: {
    position: "absolute", width: 200, height: 200, borderRadius: 100,
    backgroundColor: "rgba(255,255,255,0.05)", bottom: -40, left: -60,
  },
  orb3: {
    position: "absolute", width: 100, height: 100, borderRadius: 50,
    backgroundColor: "rgba(255,255,255,0.08)", top: 60, left: 30,
  },
  /* icon */
  ringOuter: {
    width: 120, height: 120, borderRadius: 60,
    backgroundColor: "rgba(255,255,255,0.10)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.20)",
    alignItems: "center", justifyContent: "center",
    marginBottom: Spacing.lg,
  },
  ringInner: {
    width: 88, height: 88, borderRadius: 44,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1.5, borderColor: "rgba(255,255,255,0.40)",
    alignItems: "center", justifyContent: "center",
  },
  /* text */
  loadAppName: {
    fontSize: 30, fontWeight: "800", color: "#fff",
    letterSpacing: -0.6, marginBottom: 8,
  },
  loadAppTag: {
    fontSize: 13, color: "rgba(255,255,255,0.70)",
    textAlign: "center", marginBottom: Spacing.xl,
  },
  /* dots */
  dotsRow: {
    flexDirection: "row", gap: 10,
    alignItems: "center", marginBottom: Spacing.md,
  },
  dot: {
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: "rgba(255,255,255,0.80)",
  },
  loadHint: {
    fontSize: 13, color: "rgba(255,255,255,0.50)",
    fontWeight: "500",
  },
});
