import { Tabs } from "expo-router";
import { useAuth } from "@/providers/AuthProvider";
import { Camera, CalendarDays, Package, Wallet, User, Shield, Users, Map, Clock, ListTodo } from "lucide-react-native";
import React from "react";
import Colors from "@/constants/colors";

export default function TabLayout() {
  const { isAdmin, isLeader } = useAuth();
  const isManager = isAdmin || isLeader;

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: Colors.secondary,
        tabBarInactiveTintColor: Colors.textMuted,
        headerShown: false,
        tabBarStyle: {
          backgroundColor: Colors.surface,
          borderTopColor: Colors.border,
          borderTopWidth: 1,
          height: 64,
          paddingBottom: 8,
          paddingTop: 8,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" as const },
      }}
    >
      <Tabs.Screen
        name="admin-home"
        options={{
          title: "Bản đồ",
          tabBarIcon: ({ color }) => <Map size={22} color={color} />,
          href: isManager ? "/admin-home" : null,
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: "Chấm công",
          tabBarIcon: ({ color }) => <Camera size={22} color={color} />,
          href: isAdmin ? null : "/(tabs)",
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "Lịch sử",
          tabBarIcon: ({ color }) => <Clock size={22} color={color} />,
          href: isAdmin ? null : "/history",
        }}
      />
      <Tabs.Screen
        name="schedule"
        options={{
          title: isLeader ? "Lịch đội" : "Lịch làm",
          tabBarIcon: ({ color }) => <CalendarDays size={22} color={color} />,
          href: isAdmin ? null : "/schedule",
        }}
      />
      <Tabs.Screen
        name="equipment"
        options={{
          title: isLeader ? "Kho đội" : "Tài sản",
          tabBarIcon: ({ color }) => <Package size={22} color={color} />,
          href: isAdmin ? null : "/equipment",
        }}
      />
      <Tabs.Screen
        name="salary"
        options={{
          title: "Lương",
          tabBarIcon: ({ color }) => <Wallet size={22} color={color} />,
          href: isAdmin ? null : "/salary",
        }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          title: "Công việc",
          tabBarIcon: ({ color }) => <ListTodo size={22} color={color} />,
          href: isAdmin ? null : "/tasks",
        }}
      />
      <Tabs.Screen
        name="admin"
        options={{
          title: isLeader ? "Đội trưởng" : "Quản lý",
          tabBarIcon: ({ color }) =>
            isLeader ? <Users size={22} color={color} /> : <Shield size={22} color={color} />,
          href: null,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Tài khoản",
          tabBarIcon: ({ color }) => <User size={22} color={color} />,
        }}
      />
    </Tabs>
  );
}