import { AuthProvider } from "@/providers/AuthProvider";
import { SharedDataProvider } from "@/providers/SharedDataProvider";
import { NotificationProvider } from "@/providers/NotificationProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { StyleSheet } from "react-native";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

function RootLayoutNav() {
  return (
    <Stack screenOptions={{ headerBackTitle: "Quay lại" }}>
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="notifications" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <SharedDataProvider>
        <AuthProvider>
          <NotificationProvider>
            <GestureHandlerRootView style={styles.gesture}>
              <StatusBar style="light" />
              <RootLayoutNav />
            </GestureHandlerRootView>
          </NotificationProvider>
        </AuthProvider>
      </SharedDataProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  gesture: {
    flex: 1,
  },
});