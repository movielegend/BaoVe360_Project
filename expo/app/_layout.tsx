import { AuthProvider, useAuth } from "@/providers/AuthProvider";
import { GpsProvider } from "@/providers/GpsProvider";
import { SharedDataProvider } from "@/providers/SharedDataProvider";
import { NotificationProvider } from "@/providers/NotificationProvider";
import { SocketProvider } from "@/providers/SocketProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Colors from "@/constants/colors";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

function AuthFlowWrapper() {
  const { isLoading, isAuthenticated } = useAuth();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === "login" || segments[0] === "register" || segments[0] === "forgot-password";
    const inTabsGroup = segments[0] === "(tabs)";
    const inAdminGroup = segments[0]?.startsWith("admin-");
    const inNotificationsGroup = segments[0] === "notifications";
    const inChangePasswordGroup = segments[0] === "change-password";
    const inRegisterFaceGroup = segments[0] === "register-face";
    const inTaskDetailGroup = segments[0] === "task-detail";
    const inAdminTasksGroup = segments[0] === "admin-tasks";
    const inLeaderTasksGroup = segments[0] === "leader-tasks";

    if (!isAuthenticated && !inAuthGroup) {
      router.replace("/login");
    } else if (isAuthenticated && !inTabsGroup && !inAdminGroup && !inNotificationsGroup && !inChangePasswordGroup && !inRegisterFaceGroup && !inTaskDetailGroup && !inAdminTasksGroup && !inLeaderTasksGroup) {
      router.replace("/(tabs)");
    }
  }, [isLoading, isAuthenticated, segments]);

  useEffect(() => {
    if (!isLoading) {
      SplashScreen.hideAsync();
    }
  }, [isLoading]);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.secondary} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerBackTitle: "Quay lại" }}>
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="register" options={{ headerShown: false }} />
      <Stack.Screen name="forgot-password" options={{ headerShown: false }} />
      <Stack.Screen name="change-password" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="notifications" options={{ headerShown: false }} />
      <Stack.Screen name="admin-map" options={{ headerShown: false }} />
      <Stack.Screen name="admin-users" options={{ headerShown: false }} />
      <Stack.Screen name="admin-shifts" options={{ headerShown: false }} />
      <Stack.Screen name="admin-targets" options={{ headerShown: false }} />
      <Stack.Screen name="admin-payroll" options={{ headerShown: false }} />
      <Stack.Screen name="admin-inventory" options={{ headerShown: false }} />
      <Stack.Screen name="admin-equipment-reports" options={{ headerShown: false }} />
      <Stack.Screen name="admin-pending-registrations" options={{ headerShown: false }} />
      <Stack.Screen name="admin-notifications" options={{ headerShown: false }} />
      <Stack.Screen name="admin-timesheet" options={{ headerShown: false }} />
      <Stack.Screen name="admin-checkin-history" options={{ headerShown: false }} />
      <Stack.Screen name="register-face" options={{ headerShown: false }} />
      <Stack.Screen name="task-detail" options={{ headerShown: false }} />
      <Stack.Screen name="admin-tasks" options={{ headerShown: false }} />
      <Stack.Screen name="leader-tasks" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <SharedDataProvider>
        <AuthProvider>
          <GpsProvider>
          <SocketProvider>
            <NotificationProvider>
              <GestureHandlerRootView style={styles.gesture}>
                <StatusBar style="light" />
                <AuthFlowWrapper />
              </GestureHandlerRootView>
            </NotificationProvider>
          </SocketProvider>
          </GpsProvider>
        </AuthProvider>
      </SharedDataProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  gesture: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
});