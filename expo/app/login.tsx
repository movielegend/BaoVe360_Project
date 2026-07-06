import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import MLWatermark from "@/components/MLWatermark";
import { useAuth } from "@/providers/AuthProvider";
import { loadRememberedLogin, saveRememberedLogin } from "@/utils/rememberLogin";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Eye, EyeOff, LogIn, Phone, Lock, Shield } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform,
  ScrollView, ActivityIndicator, Alert, StatusBar,
  Modal, Animated, Easing,
} from "react-native";

function SigningInOverlay({ visible }: { visible: boolean }) {
  const pulse = useRef(new Animated.Value(1)).current;
  const fade  = useRef(new Animated.Value(0)).current;
  const dots  = [
    useRef(new Animated.Value(0)).current,
    useRef(new Animated.Value(0)).current,
    useRef(new Animated.Value(0)).current,
  ];

  useEffect(() => {
    if (!visible) { fade.setValue(0); return; }

    Animated.timing(fade, {
      toValue: 1, duration: 300,
      easing: Easing.out(Easing.cubic), useNativeDriver: true,
    }).start();

    const pulseAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.12, duration: 800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1.00, duration: 800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    pulseAnim.start();

    const dotAnims = dots.map((d, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 160),
          Animated.timing(d, { toValue: -9, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(d, { toValue:  0, duration: 320, easing: Easing.in(Easing.quad),  useNativeDriver: true }),
          Animated.delay(480),
        ])
      )
    );
    dotAnims.forEach(a => a.start());

    return () => { pulseAnim.stop(); dotAnims.forEach(a => a.stop()); };
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <Animated.View style={[overlay.root, { opacity: fade }]}>
        <LinearGradient
          colors={["rgba(79,70,229,0.97)", "rgba(124,58,237,0.97)"]}
          style={overlay.inner}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        >
          {/* orbs */}
          <View style={overlay.orb1} pointerEvents="none" />
          <View style={overlay.orb2} pointerEvents="none" />

          {/* pulsing icon */}
          <Animated.View style={[overlay.ringOuter, { transform: [{ scale: pulse }] }]}>
            <View style={overlay.ringInner}>
              <Shield size={40} color="#fff" />
            </View>
          </Animated.View>

          <Text style={overlay.title}>Đang xác thực</Text>
          <Text style={overlay.sub}>Vui lòng chờ trong giây lát...</Text>

          {/* bounce dots */}
          <View style={overlay.dotsRow}>
            {dots.map((d, i) => (
              <Animated.View key={i} style={[overlay.dot, { transform: [{ translateY: d }] }]} />
            ))}
          </View>
        </LinearGradient>
      </Animated.View>
    </Modal>
  );
}

export default function LoginScreen() {
  const [phone,        setPhone]        = useState("");
  const [password,     setPassword]     = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe,   setRememberMe]   = useState(false);
  const [phoneFocus,   setPhoneFocus]   = useState(false);
  const [passFocus,    setPassFocus]    = useState(false);
  const [isSigning,    setIsSigning]    = useState(false);
  const { login } = useAuth();
  const router = useRouter();

  useEffect(() => {
    loadRememberedLogin().then(({ enabled, phone: p, password: pw }) => {
      if (enabled) { setRememberMe(true); setPhone(p); setPassword(pw); }
    });
  }, []);

  const handleLogin = async () => {
    if (!phone.trim() || !password.trim()) {
      Alert.alert("Thiếu thông tin", "Vui lòng nhập số điện thoại và mật khẩu."); return;
    }
    setIsSigning(true);
    try {
      await login(phone.trim(), password);
      await saveRememberedLogin(rememberMe, phone.trim(), password);
      router.replace("/(tabs)");
    } catch (e: any) {
      setIsSigning(false);
      Alert.alert("Đăng nhập thất bại", e?.message || "Số điện thoại hoặc mật khẩu không đúng.");
    }
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      <MLWatermark />
      <SigningInOverlay visible={isSigning} />

      {/* ── HERO ── */}
      <LinearGradient
        colors={Colors.gradientSecondary}
        style={s.hero}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        {/* decorative orbs */}
        <View style={s.orb1} pointerEvents="none" />
        <View style={s.orb2} pointerEvents="none" />
        <View style={s.orb3} pointerEvents="none" />

        {/* double ring icon */}
        <View style={s.ringOuter}>
          <View style={s.ringInner}>
            <Shield size={40} color="#fff" />
          </View>
        </View>

        <Text style={s.appName}>Movie Legend</Text>
        <Text style={s.appTag}>Hệ thống quản lý bảo vệ thông minh</Text>

        <View style={s.badgeRow}>
          {["Bảo mật", "Thông minh", "Tin cậy"].map((t) => (
            <View key={t} style={s.badge}>
              <Text style={s.badgeTxt}>{t}</Text>
            </View>
          ))}
        </View>
      </LinearGradient>

      {/* ── FORM ── */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <View style={s.card}>
            {/* header */}
            <View style={s.cardHeader}>
              <View>
                <Text style={s.cardTitle}>Chào mừng trở lại</Text>
                <Text style={s.cardSub}>Đăng nhập để tiếp tục</Text>
              </View>
              <View style={s.headerBadge}>
                <Shield size={18} color={Colors.secondary} />
              </View>
            </View>

            {/* Phone */}
            <Text style={s.label}>Số điện thoại</Text>
            <View style={[s.inputWrap, phoneFocus && s.inputWrapFocus]}>
              <View style={[s.inputIconBox, phoneFocus && s.inputIconBoxFocus]}>
                <Phone size={16} color={phoneFocus ? Colors.secondary : Colors.textMuted} />
              </View>
              <TextInput
                style={s.input}
                placeholder="Nhập số điện thoại"
                placeholderTextColor={Colors.textLight}
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
                onFocus={() => setPhoneFocus(true)}
                onBlur={() => setPhoneFocus(false)}
                testID="login-phone"
              />
            </View>

            {/* Password */}
            <Text style={s.label}>Mật khẩu</Text>
            <View style={[s.inputWrap, passFocus && s.inputWrapFocus]}>
              <View style={[s.inputIconBox, passFocus && s.inputIconBoxFocus]}>
                <Lock size={16} color={passFocus ? Colors.secondary : Colors.textMuted} />
              </View>
              <TextInput
                style={[s.input, { flex: 1 }]}
                placeholder="Nhập mật khẩu"
                placeholderTextColor={Colors.textLight}
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
                onFocus={() => setPassFocus(true)}
                onBlur={() => setPassFocus(false)}
                testID="login-password"
              />
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={s.eyeBtn}
              >
                {showPassword
                  ? <EyeOff size={18} color={Colors.textMuted} />
                  : <Eye    size={18} color={Colors.textMuted} />
                }
              </TouchableOpacity>
            </View>

            {/* Options */}
            <View style={s.optRow}>
              <TouchableOpacity style={s.remRow} onPress={() => setRememberMe(!rememberMe)} activeOpacity={0.7}>
                <View style={[s.cb, rememberMe && s.cbOn]}>
                  {rememberMe && <Text style={s.cbCheck}>✓</Text>}
                </View>
                <Text style={s.remTxt}>Nhớ mật khẩu</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.push("/forgot-password")}>
                <Text style={s.forgotTxt}>Quên mật khẩu?</Text>
              </TouchableOpacity>
            </View>

            {/* Login button — gradient */}
            <TouchableOpacity
              onPress={handleLogin}
              disabled={isSigning}
              activeOpacity={0.85}
              style={s.btnWrap}
              testID="login-button"
            >
              <LinearGradient
                colors={Colors.gradientSecondary}
                style={s.btn}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
              >
                <LogIn size={20} color="#fff" />
                <Text style={s.btnTxt}>Đăng nhập</Text>
              </LinearGradient>
            </TouchableOpacity>

            {/* Register link */}
            <TouchableOpacity style={s.regRow} onPress={() => router.push("/register")}>
              <Text style={s.regTxt}>Chưa có tài khoản? </Text>
              <Text style={s.regHl}>Đăng ký ngay →</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },

  /* Hero */
  hero: {
    alignItems: "center",
    paddingTop: Platform.OS === "ios" ? 72 : 52,
    paddingBottom: 56,
    paddingHorizontal: Spacing.lg,
    overflow: "hidden",
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  /* decorative orbs */
  orb1: {
    position: "absolute", width: 220, height: 220, borderRadius: 110,
    backgroundColor: "rgba(255,255,255,0.07)", top: -60, right: -60,
  },
  orb2: {
    position: "absolute", width: 160, height: 160, borderRadius: 80,
    backgroundColor: "rgba(255,255,255,0.05)", bottom: -20, left: -40,
  },
  orb3: {
    position: "absolute", width: 90, height: 90, borderRadius: 45,
    backgroundColor: "rgba(255,255,255,0.08)", top: 20, left: 20,
  },
  /* icon */
  ringOuter: {
    width: 104, height: 104, borderRadius: 52,
    backgroundColor: "rgba(255,255,255,0.10)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.20)",
    alignItems: "center", justifyContent: "center",
    marginBottom: Spacing.md,
  },
  ringInner: {
    width: 78, height: 78, borderRadius: 39,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1.5, borderColor: "rgba(255,255,255,0.40)",
    alignItems: "center", justifyContent: "center",
  },
  appName: { fontSize: 28, fontWeight: "800", color: "#fff", letterSpacing: -0.6, marginBottom: 6 },
  appTag:  { fontSize: 13, color: "rgba(255,255,255,0.70)", textAlign: "center", marginBottom: Spacing.md },
  badgeRow: { flexDirection: "row", gap: 8 },
  badge: {
    paddingHorizontal: 12, paddingVertical: 4,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: Radius.full,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.25)",
  },
  badgeTxt: { fontSize: 11, color: "rgba(255,255,255,0.85)", fontWeight: "600" },

  /* Scroll + Card */
  scroll: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xxl },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.xl,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.lg,
    paddingTop: Spacing.lg,
    marginTop: Spacing.md,
    ...Shadow.xl,
  },

  /* card header */
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: Spacing.sm,
  },
  cardTitle: { fontSize: 21, fontWeight: "800", color: Colors.text, letterSpacing: -0.4 },
  cardSub:   { fontSize: 13, color: Colors.textMuted, marginTop: 3 },
  headerBadge: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.secondaryLight,
    alignItems: "center", justifyContent: "center",
  },

  /* Label */
  label: { fontSize: 13, fontWeight: "600", color: Colors.textSecond, marginBottom: 6, marginTop: Spacing.sm },

  /* Input */
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: Colors.border,
    overflow: "hidden",
  },
  inputWrapFocus: {
    borderColor: Colors.secondary,
    backgroundColor: "#F5F3FF",
  },
  inputIconBox: {
    width: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    backgroundColor: "transparent",
    borderRightWidth: 1,
    borderRightColor: Colors.border,
  },
  inputIconBoxFocus: {
    borderRightColor: `${Colors.secondary}40`,
    backgroundColor: `${Colors.secondary}10`,
  },
  input: { flex: 1, paddingVertical: 14, paddingHorizontal: 12, fontSize: 15, color: Colors.text },
  eyeBtn: { paddingHorizontal: 14 },

  /* Options */
  optRow: {
    flexDirection: "row", justifyContent: "space-between",
    alignItems: "center", marginTop: Spacing.md, marginBottom: Spacing.md,
  },
  remRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  cb: {
    width: 20, height: 20, borderRadius: 6, borderWidth: 1.5,
    borderColor: Colors.border, backgroundColor: Colors.card,
    alignItems: "center", justifyContent: "center",
  },
  cbOn:    { backgroundColor: Colors.secondary, borderColor: Colors.secondary },
  cbCheck: { color: "#fff", fontSize: 11, fontWeight: "800" },
  remTxt:  { fontSize: 13, fontWeight: "500", color: Colors.textSecond },
  forgotTxt: { fontSize: 13, fontWeight: "600", color: Colors.secondary },

  /* Button */
  btnWrap: { borderRadius: Radius.lg, overflow: "hidden", ...Shadow.secondary },
  btn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 16,
  },
  btnDim: { opacity: 0.6 },
  btnTxt: { color: "#fff", fontSize: 16, fontWeight: "700", letterSpacing: 0.2 },

  /* Register link */
  regRow: {
    flexDirection: "row", justifyContent: "center",
    alignItems: "center", marginTop: Spacing.md,
  },
  regTxt: { fontSize: 14, color: Colors.textMuted },
  regHl:  { fontSize: 14, color: Colors.secondary, fontWeight: "700" },
});

/* ── Signing-in overlay styles ── */
const overlay = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.3)",
  },
  inner: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  orb1: {
    position: "absolute", width: 280, height: 280, borderRadius: 140,
    backgroundColor: "rgba(255,255,255,0.07)", top: -80, right: -70,
  },
  orb2: {
    position: "absolute", width: 180, height: 180, borderRadius: 90,
    backgroundColor: "rgba(255,255,255,0.05)", bottom: -40, left: -50,
  },
  ringOuter: {
    width: 116, height: 116, borderRadius: 58,
    backgroundColor: "rgba(255,255,255,0.10)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.22)",
    alignItems: "center", justifyContent: "center",
    marginBottom: Spacing.lg,
  },
  ringInner: {
    width: 84, height: 84, borderRadius: 42,
    backgroundColor: "rgba(255,255,255,0.20)",
    borderWidth: 1.5, borderColor: "rgba(255,255,255,0.42)",
    alignItems: "center", justifyContent: "center",
  },
  title: { fontSize: 22, fontWeight: "800", color: "#fff", letterSpacing: -0.3, marginBottom: 8 },
  sub:   { fontSize: 14, color: "rgba(255,255,255,0.68)", marginBottom: Spacing.xl },
  dotsRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  dot: {
    width: 9, height: 9, borderRadius: 5,
    backgroundColor: "rgba(255,255,255,0.85)",
  },
});
