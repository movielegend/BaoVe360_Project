import React, { createContext, useContext, useState, ReactNode, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import { Platform } from "react-native";
import { X } from 'lucide-react-native';
import Colors from '@/constants/colors';
import { useSharedData, AppNotification } from './SharedDataProvider';
import { useAuth } from './AuthProvider';
import { notify as playSound } from '@/utils/notify';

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
  const { notifications } = useSharedData();
  const { user } = useAuth();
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

  const getBackgroundColor = (type: string) => {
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
              backgroundColor: getBackgroundColor(notification.type),
            },
          ]}
        >
          <View style={styles.notificationContent}>
            <View style={styles.textContainer}>
              <Text style={styles.title}>{notification.title}</Text>
              <Text style={styles.message}>{notification.message}</Text>
            </View>
            <TouchableOpacity onPress={hideNotification} style={styles.closeButton}>
              <X size={20} color="#fff" />
            </TouchableOpacity>
          </View>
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
    backgroundColor: 'rgba(0,0,0,0.2)',
    borderRadius: 12,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  textContainer: {
    flex: 1,
  },
  title: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  message: {
    color: '#fff',
    fontSize: 12,
    marginTop: 2,
  },
  closeButton: {
    marginLeft: 8,
    padding: 4,
  },
});