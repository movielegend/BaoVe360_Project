import { useMemo } from "react";
import { useSharedData } from "@/providers/SharedDataProvider";
import { useAuth } from "@/providers/AuthProvider";

export function useUnreadNotifications() {
  const { notifications } = useSharedData();
  const { user } = useAuth();

  const unreadCount = useMemo(() => {
    if (!user) return 0;
    return notifications.filter((n) => {
      const isForUser = 
        n.toUserId == user.id || 
        (n.toUserId === "admin" && (user.role === "admin" || user.role === "leader")) ||
        n.toUserId === "all";
      return isForUser && !n.isRead;
    }).length;
  }, [notifications, user]);

  return { unreadCount };
}
