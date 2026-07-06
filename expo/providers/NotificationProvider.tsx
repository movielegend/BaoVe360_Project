import React, { createContext, useContext, useState, ReactNode, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import { Platform } from "react-native";
import { X } from 'lucide-react-native';
import { Colors, Radius, Shadow } from '@/constants/theme';
import { useSharedData, AppNotification } from './SharedDataProvider';
import { useAuth } from './AuthProvider';
import { useSocket } from './SocketProvider';
import { notify as playSound } from '@/utils/notify';
import { API } from '@/constants/api';
import { router } from 'expo-router';

interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  route?: string;
}

interface NotificationContextType {
  showNotification: (notification: Omit<Notification, 'id'>) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const useNotification = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotification must be used within NotificationProvider');
  }
  return context;
};

export const NotificationProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [notification, setNotification] = useState<Notification | null>(null);
  const [fadeAnim] = useState(new Animated.Value(0));
  const [slideAnim] = useState(new Animated.Value(-100));
  const { notifications, addNotification } = useSharedData();
  const { user } = useAuth();
  const { socket } = useSocket();
  const seenSocketNotifIds = useRef<Set<number>>(new Set());
  const lastNotificationIdRef = React.useRef<string | null>(null);

  const showNotification = (newNotification: Omit<Notification, 'id'>) => {
    const id = Date.now().toString();
    setNotification({ ...newNotification, id });

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start();

    // Phát âm thanh và rung
    playSound({ title: newNotification.title, message: newNotification.message }).catch(() => {});

    setTimeout(() => {
      hideNotification();
    }, 5000);
  };

  const hideNotification = () => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: -100,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setNotification(null);
    });
  };

  const getAccentColor = (type: string) => {
    switch (type) {
      case 'success': return Colors.success;
      case 'warning': return Colors.warning;
      case 'error': return Colors.danger;
      default: return Colors.secondary;
    }
  };

  const mapAppNotificationType = (type: string): 'info' | 'success' | 'warning' | 'error' => {
    switch (type) {
      case 'registration_approved':
      case 'leave_approved':
      case 'dispatch':
        return 'success';
      case 'registration_rejected':
      case 'leave_rejected':
        return 'error';
      case 'registration':
      case 'leave_request':
      case 'password_reset_request':
      case 'equipment_report':
      case 'broadcast':
      case 'shift':
      case 'salary':
      case 'equipment':
        return 'info';
      default:
        return 'info';
    }
  };

  // Bridge: listen to backend socket notification:new events → add to SharedDataProvider
  useEffect(() => {
    if (!socket || !user) return;

    const handleBackendNotification = (data: Record<string, unknown>) => {
      const notifId = data?.id as number | undefined;
      if (!notifId || seenSocketNotifIds.current.has(notifId)) return;
      seenSocketNotifIds.current.add(notifId);

      // userId=null means admin-broadcast; userId=number means specific user
      // user.id is string (AuthProvider converts with String()), data.userId is DB int
      const isForMe =
        (data.userId == null && user.role === 'admin') ||
        String(data.userId) === user.id;
      if (!isForMe) return;

      const toUserId: AppNotification['toUserId'] =
        data.userId == null ? 'admin' : (data.userId as number);

      addNotification({
        toUserId,
        title: (data.title as string) ?? '',
        message: (data.message as string) ?? '',
        type: ((data.type as AppNotification['type']) ?? 'broadcast'),
        route: data.type === 'registration' ? '/admin-pending-registrations' : undefined,
        payload: notifId ? { dbId: notifId } : undefined,
      });
    };

    socket.on('notification:new', handleBackendNotification);
    return () => { socket.off('notification:new', handleBackendNotification); };
  }, [socket, user, addNotification]);

  // Fetch missed DB notifications on login/reconnect — for ALL roles.
  // Was admin-only, which left employees/leaders unable to see any notification
  // they missed while offline (socket-only had no catch-up for them).
  useEffect(() => {
    if (!user || !user.token) return;

    const fetchMissed = async () => {
      try {
        const res = await fetch(API.NOTIFICATIONS.LIST, {
          headers: { Authorization: `Bearer ${user.token}` },
        });
        if (!res.ok) return;
        const rows: Array<{ id: number; title: string; message: string; type: string; isRead: boolean; userId: number | null }> = await res.json();
        rows
          .filter(r => !r.isRead && !seenSocketNotifIds.current.has(r.id))
          .forEach(r => {
            seenSocketNotifIds.current.add(r.id);
            addNotification({
              toUserId: r.userId == null ? 'admin' : r.userId,
              title: r.title,
              message: r.message,
              type: (r.type as AppNotification['type']) ?? 'broadcast',
              route: r.type === 'registration' ? '/admin-pending-registrations' : undefined,
              payload: { dbId: r.id },
            });
          });
      } catch {}
    };

    fetchMissed();
  }, [user?.id, user?.token, addNotification]);

  // Tự động hiển thị thông báo nổi khi có thông báo mới từ SharedData
  useEffect(() => {
    if (!user || notifications.length === 0) return;

    const userNotifications = notifications.filter((n) =>
      n.toUserId == user.id || (n.toUserId === 'admin' && (user.role === 'admin' || user.role === 'leader')) || n.toUserId === 'all'
    );

    if (userNotifications.length > 0) {
      const latest = userNotifications[0];
      if (latest.id !== lastNotificationIdRef.current && !latest.isRead) {
        lastNotificationIdRef.current = latest.id;
        showNotification({
          title: latest.title,
          message: latest.message,
          type: mapAppNotificationType(latest.type),
          route: latest.route,
        });
      }
    }
  }, [notifications, user]);

  return (
    <NotificationContext.Provider value={{ showNotification }}>
      {children}
      {notification && (
        <Animated.View
          style={[
            styles.notificationContainer,
            {
              opacity: fadeAnim,
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          <TouchableOpacity
            style={[styles.notificationContent, { borderLeftColor: getAccentColor(notification.type) }]}
            activeOpacity={0.85}
            onPress={() => {
              hideNotification();
              if (notification.route) router.push(notification.route as never);
            }}
          >
            <View style={styles.textContainer}>
              <Text style={styles.title}>{notification.title}</Text>
              <Text style={styles.message}>{notification.message}</Text>
            </View>
            <TouchableOpacity onPress={hideNotification} style={styles.closeButton}>
              <X size={20} color={Colors.textMuted} />
            </TouchableOpacity>
          </TouchableOpacity>
        </Animated.View>
      )}
    </NotificationContext.Provider>
  );
};

const styles = StyleSheet.create({
  notificationContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 9999,
    paddingTop: Platform.OS === 'ios' ? 50 : 30,
    paddingHorizontal: 16,
  },
  notificationContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    padding: 14,
    borderLeftWidth: 4,
    ...Shadow.md,
  },
  textContainer: {
    flex: 1,
  },
  title: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  message: {
    color: Colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  closeButton: {
    marginLeft: 8,
    padding: 4,
  },
});
