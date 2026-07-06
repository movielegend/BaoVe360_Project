/**
 * Toast — in-app notification overlay.
 * Slide-down from top, auto-dismiss after timeout.
 * Use via ToastProvider + useToast hook.
 *
 * Architecture:
 *   1. Wrap app with <ToastProvider>
 *   2. Call useToast().show({ ... }) from any component
 *
 * The existing notify.ts (push notifications) is NOT replaced —
 * Toast is for in-app ephemeral messages only.
 */
import React, {
  createContext, useContext, useCallback, useRef, useState, useEffect,
} from "react";
import {
  View, Text, Animated, StyleSheet, TouchableOpacity,
  Dimensions, Platform, PanResponder,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Colors, Spacing, Radius, Typography, Shadow, ZIndex, Animation } from "@/constants/theme";
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from "lucide-react-native";

type ToastVariant = "success" | "error" | "warning" | "info" | "default";

interface ToastOptions {
  message: string;
  title?: string;
  variant?: ToastVariant;
  duration?: number; // ms, 0 = persistent
  action?: { label: string; onPress: () => void };
}

interface ToastState extends ToastOptions {
  id: number;
}

const ICON_MAP: Record<ToastVariant, { icon: any; color: string; bg: string; border: string }> = {
  success: { icon: CheckCircle2,  color: Colors.success,  bg: Colors.successLight,  border: Colors.success  },
  error:   { icon: XCircle,       color: Colors.danger,   bg: Colors.dangerLight,   border: Colors.danger   },
  warning: { icon: AlertTriangle, color: Colors.warning,  bg: Colors.warningLight,  border: Colors.warning  },
  info:    { icon: Info,          color: Colors.info,     bg: Colors.infoLight,     border: Colors.info     },
  default: { icon: Info,          color: Colors.textMuted,bg: Colors.card,          border: Colors.border   },
};

const SCREEN_W = Dimensions.get("window").width;

// ── Context ───────────────────────────────────────────────
interface ToastContextValue {
  show: (opts: ToastOptions) => void;
  hide: () => void;
}

const ToastContext = createContext<ToastContextValue>({
  show: () => {},
  hide: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

// ── Toast item ────────────────────────────────────────────
function ToastItem({ toast, onDismiss }: { toast: ToastState; onDismiss: () => void }) {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(-120)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const meta = ICON_MAP[toast.variant ?? "default"];
  const Icon = meta.icon;

  const dismiss = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    Animated.parallel([
      Animated.timing(translateY, { toValue: -120, duration: Animation.fast, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0, duration: Animation.fast, useNativeDriver: true }),
    ]).start(() => onDismiss());
  }, [translateY, opacity, onDismiss]);

  useEffect(() => {
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, ...Animation.springSnappy }),
      Animated.timing(opacity, { toValue: 1, duration: Animation.fast, useNativeDriver: true }),
    ]).start();

    if ((toast.duration ?? 3500) > 0) {
      timerRef.current = setTimeout(dismiss, toast.duration ?? 3500);
    }
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [toast.id]);

  const panResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 5 && g.dy < 0,
    onPanResponderMove: (_, g) => { if (g.dy < 0) dragY.setValue(g.dy); },
    onPanResponderRelease: (_, g) => {
      if (g.dy < -40 || g.vy < -0.5) { dismiss(); }
      else { Animated.spring(dragY, { toValue: 0, ...Animation.springSnappy }).start(); }
    },
  })).current;

  return (
    <Animated.View
      style={[
        styles.toast,
        {
          top: insets.top + Spacing.md,
          backgroundColor: meta.bg,
          borderColor: meta.border + "60",
          opacity,
          transform: [
            { translateY: Animated.add(translateY, dragY) },
          ],
        },
      ]}
      {...panResponder.panHandlers}
      accessibilityRole="alert"
      accessibilityLabel={`${toast.title ?? ""} ${toast.message}`}
    >
      <View style={[styles.iconWrap, { backgroundColor: meta.color + "20" }]}>
        <Icon size={20} color={meta.color} strokeWidth={2} />
      </View>

      <View style={styles.textWrap}>
        {toast.title && <Text style={styles.toastTitle}>{toast.title}</Text>}
        <Text style={styles.toastMsg} numberOfLines={2}>{toast.message}</Text>
        {toast.action && (
          <TouchableOpacity onPress={() => { toast.action!.onPress(); dismiss(); }}>
            <Text style={[styles.actionTxt, { color: meta.color }]}>{toast.action.label}</Text>
          </TouchableOpacity>
        )}
      </View>

      <TouchableOpacity onPress={dismiss} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        <X size={16} color={Colors.textMuted} />
      </TouchableOpacity>
    </Animated.View>
  );
}

// ── Provider ──────────────────────────────────────────────
let _idCounter = 0;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);

  const show = useCallback((opts: ToastOptions) => {
    setToast({ ...opts, id: ++_idCounter });
  }, []);

  const hide = useCallback(() => setToast(null), []);

  return (
    <ToastContext.Provider value={{ show, hide }}>
      {children}
      {toast && (
        <ToastItem key={toast.id} toast={toast} onDismiss={hide} />
      )}
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    left: Spacing.md,
    right: Spacing.md,
    zIndex: ZIndex.toast,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.xl,
    borderWidth: 1,
    ...Shadow.lg,
  },
  iconWrap: {
    width: 40, height: 40, borderRadius: Radius.md,
    alignItems: "center", justifyContent: "center",
    flexShrink: 0,
  },
  textWrap: { flex: 1, gap: 2 },
  toastTitle: { ...Typography.bodyMedium, color: Colors.text, fontWeight: "700" },
  toastMsg: { ...Typography.bodySmall, color: Colors.textSecond },
  actionTxt: { ...Typography.bodySmallMedium, fontWeight: "700", marginTop: 3 },
  closeBtn: { alignSelf: "flex-start", padding: 2 },
});
