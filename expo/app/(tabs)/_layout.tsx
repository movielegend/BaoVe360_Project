import { Tabs } from "expo-router";
import { useAuth } from "@/providers/AuthProvider";
import React from "react";
import { View, StyleSheet, Platform } from "react-native";
import { Colors, Shadow } from "@/constants/theme";
import {
  Home, CheckSquare, BookOpen, User,
} from "lucide-react-native";
import { useUnreadNotifications } from "@/hooks/useUnreadNotifications";

function TabIcon({
  icon, focused, badge,
}: { icon: React.ReactNode; focused: boolean; badge?: number }) {
  return (
    <View style={styles.iconWrap}>
      {icon}
      {badge != null && badge > 0 && (
        <View style={styles.badge}>
        </View>
      )}
    </View>
  );
}

export default function TabLayout() {
  const { isAdmin, isLeader } = useAuth();
  const { unreadCount } = useUnreadNotifications();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.textLight,
        tabBarStyle: {
          backgroundColor: Colors.card,
          borderTopWidth: 0,
          height: Platform.OS === 'ios' ? 84 : 64,
          paddingBottom: Platform.OS === 'ios' ? 28 : 10,
          paddingTop: 10,
          ...Shadow.md,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginTop: 2,
        },
      }}
    >
      {/* Tab 1: Làm việc */}
      <Tabs.Screen
        name="index"
        options={{
          title: "Làm việc",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              icon={<Home size={24} color={color} strokeWidth={focused ? 2.5 : 1.8} />}
              focused={focused}
            />
          ),
        }}
      />

      {/* Tab 2: Công việc */}
      <Tabs.Screen
        name="work"
        options={{
          title: "Công việc",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              icon={<CheckSquare size={24} color={color} strokeWidth={focused ? 2.5 : 1.8} />}
              focused={focused}
            />
          ),
        }}
      />

      {/* Tab 3: Đào tạo */}
      <Tabs.Screen
        name="learning"
        options={{
          title: "Đào tạo",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              icon={<BookOpen size={24} color={color} strokeWidth={focused ? 2.5 : 1.8} />}
              focused={focused}
            />
          ),
        }}
      />

      {/* Tab 4: Tài khoản */}
      <Tabs.Screen
        name="profile"
        options={{
          title: "Tài khoản",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              icon={<User size={24} color={color} strokeWidth={focused ? 2.5 : 1.8} />}
              focused={focused}
              badge={unreadCount}
            />
          ),
        }}
      />

      {/* Hidden screens — still part of tabs group but no tab shown */}
      <Tabs.Screen name="admin-home"    options={{ href: null }} />
      <Tabs.Screen name="tasks"         options={{ href: null }} />
      <Tabs.Screen name="history"       options={{ href: null }} />
      <Tabs.Screen name="schedule"      options={{ href: null }} />
      <Tabs.Screen name="equipment"     options={{ href: null }} />
      <Tabs.Screen name="salary"        options={{ href: null }} />
      <Tabs.Screen name="admin"         options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -6,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.danger,
    borderWidth: 1.5,
    borderColor: Colors.card,
  },
});
