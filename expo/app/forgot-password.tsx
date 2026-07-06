import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import MLWatermark from "@/components/MLWatermark";
import { API } from "@/constants/api";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import {
  ChevronLeft, Phone, CreditCard, Lock, KeyRound,
  Eye, EyeOff, Info,
} from "lucide-react-native";
import React, { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform,
  ScrollView, ActivityIndicator, Alert, StatusBar,
} from "react-native";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [phone,           setPhone]           = useState("");
  const [idCard,          setIdCard]          = useState("");
  const [newPassword,     setNewPassword]     = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew,         setShowNew]         = useState(false);
  const [showConfirm,     setShowConfirm]     = useState(false);
  const [isLoading,       setIsLoading]       = useState(false);

  const [fPhone, setFPhone] = useState(false);
  const [fId,    setFId]    = useState(false);
  const [fNew,   setFNew]   = useState(false);
  const [fConf,  setFConf]  = useState(false);

  const handleReset = async () => {
    if (!phone.trim() || phone.trim().length < 10) {
      Alert.alert("Thiếu thông tin", "Vui lòng nhập số điện thoại hợp lệ (10 số)."); return;
    }
    if (!idCard.trim() || idCard.trim().length < 12) {
      Alert.alert("Thiếu thông tin", "Vui lòng nhập số CCCD hợp lệ (12 số)."); return;
    }
    if (!newPassword || newPassword.length < 6) {
      Alert.alert("Mật khẩu quá ngắn", "Mật khẩu mới tối thiểu 6 ký tự."); return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert("Không khớp", "Mật khẩu xác nhận không khớp."); return;
    }

    setIsLoading(true);
    try {
      const res = await fetch(API.AUTH.FORGOT_PASSWORD, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim(), idCard: idCard.trim(), newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Đặt lại mật khẩu thất bại");
      Alert.alert("Thành công", data.message || "Đã đổi mật khẩu thành công.", [
        { text: "Đăng nhập ngay", onPress: () => router.replace("/login") },
      ]);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Thông tin không khớp hoặc tài khoản không tồn tại.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      <MLWatermark />

      {/* ── HERO ── */}
      <LinearGradient
        colors={Colors.gradientSecondary}
        style={s.hero}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        {/* orbs */}
        <View style={s.orb1} pointerEvents="none" />
        <View style={s.orb2} pointerEvents="none" />

        {/* back button */}
        <TouchableOpacity style={s.backBtn} onPress={() => router.back()}>
          <ChevronLeft size={22} color="#fff" />
        </TouchableOpacity>

        {/* icon */}
        <View style={s.ringOuter}>
          <View style={s.ringInner}>
            <KeyRound size={36} color="#fff" />
          </View>
        </View>

        <Text style={s.heroTitle}>Quên mật khẩu</Text>
        <Text style={s.heroSub}>Xác minh danh tính để đặt lại mật khẩu</Text>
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
            {/* Hint */}
            <View style={s.hint}>
              <Info size={16} color={Colors.secondary} style={{ marginTop: 1 }} />
              <Text style={s.hintTxt}>
                SĐT và CCCD phải khớp với tài khoản đã được admin duyệt. Nếu không nhớ CCCD, liên hệ quản trị viên.
              </Text>
            </View>

            {/* ── Section 1: Xác minh danh tính ── */}
            <View style={s.sectionBadge}>
              <View style={s.sectionNum}><Text style={s.sectionNumTxt}>01</Text></View>
              <Text style={s.sectionTitle}>Xác minh danh tính</Text>
            </View>

            {/* Phone */}
            <Text style={s.label}>Số điện thoại đăng ký</Text>
            <View style={[s.inputWrap, fPhone && s.inputWrapFocus]}>
              <View style={[s.inputIconBox, fPhone && s.inputIconBoxFocus]}>
                <Phone size={16} color={fPhone ? Colors.secondary : Colors.textMuted} />
              </View>
              <TextInput
                style={s.input}
                placeholder="Nhập số điện thoại (10 số)"
                placeholderTextColor={Colors.textLight}
                keyboardType="phone-pad"
                maxLength={10}
                value={phone}
                onChangeText={setPhone}
                onFocus={() => setFPhone(true)}
                onBlur={() => setFPhone(false)}
              />
            </View>

            {/* CCCD */}
            <Text style={s.label}>Số CCCD (12 số)</Text>
            <View style={[s.inputWrap, fId && s.inputWrapFocus]}>
              <View style={[s.inputIconBox, fId && s.inputIconBoxFocus]}>
                <CreditCard size={16} color={fId ? Colors.secondary : Colors.textMuted} />
              </View>
              <TextInput
                style={s.input}
                placeholder="Nhập số căn cước công dân"
                placeholderTextColor={Colors.textLight}
                keyboardType="number-pad"
                maxLength={12}
                value={idCard}
                onChangeText={setIdCard}
                onFocus={() => setFId(true)}
                onBlur={() => setFId(false)}
              />
            </View>

            {/* separator */}
            <View style={s.sep} />

            {/* ── Section 2: Mật khẩu mới ── */}
            <View style={s.sectionBadge}>
              <View style={s.sectionNum}><Text style={s.sectionNumTxt}>02</Text></View>
              <Text style={s.sectionTitle}>Mật khẩu mới</Text>
            </View>

            {/* New password */}
            <Text style={s.label}>Mật khẩu mới</Text>
            <View style={[s.inputWrap, fNew && s.inputWrapFocus]}>
              <View style={[s.inputIconBox, fNew && s.inputIconBoxFocus]}>
                <Lock size={16} color={fNew ? Colors.secondary : Colors.textMuted} />
              </View>
              <TextInput
                style={[s.input, { flex: 1 }]}
                placeholder="Tối thiểu 6 ký tự"
                placeholderTextColor={Colors.textLight}
                secureTextEntry={!showNew}
                value={newPassword}
                onChangeText={setNewPassword}
                onFocus={() => setFNew(true)}
                onBlur={() => setFNew(false)}
              />
              <TouchableOpacity
                onPress={() => setShowNew(!showNew)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={s.eyeBtn}
              >
                {showNew ? <EyeOff size={18} color={Colors.textMuted} /> : <Eye size={18} color={Colors.textMuted} />}
              </TouchableOpacity>
            </View>

            {/* Confirm password */}
            <Text style={s.label}>Xác nhận mật khẩu</Text>
            <View style={[s.inputWrap, fConf && s.inputWrapFocus]}>
              <View style={[s.inputIconBox, fConf && s.inputIconBoxFocus]}>
                <Lock size={16} color={fConf ? Colors.secondary : Colors.textMuted} />
              </View>
              <TextInput
                style={[s.input, { flex: 1 }]}
                placeholder="Nhập lại mật khẩu mới"
                placeholderTextColor={Colors.textLight}
                secureTextEntry={!showConfirm}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                onFocus={() => setFConf(true)}
                onBlur={() => setFConf(false)}
              />
              <TouchableOpacity
                onPress={() => setShowConfirm(!showConfirm)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={s.eyeBtn}
              >
                {showConfirm ? <EyeOff size={18} color={Colors.textMuted} /> : <Eye size={18} color={Colors.textMuted} />}
              </TouchableOpacity>
            </View>

            {/* Submit */}
            <TouchableOpacity
              onPress={handleReset}
              disabled={isLoading}
              activeOpacity={0.85}
              style={[s.btnWrap, { marginTop: Spacing.lg }]}
            >
              <LinearGradient
                colors={Colors.gradientSecondary}
                style={[s.btn, isLoading && s.btnDim]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
              >
                {isLoading
                  ? <ActivityIndicator color="#fff" />
                  : <Text style={s.btnTxt}>Đặt lại mật khẩu</Text>
                }
              </LinearGradient>
            </TouchableOpacity>

            {/* Back to login */}
            <TouchableOpacity style={s.backLink} onPress={() => router.replace("/login")}>
              <Text style={s.backLinkTxt}>← Quay lại đăng nhập</Text>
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
    paddingTop: Platform.OS === "ios" ? 64 : 44,
    paddingBottom: 52,
    paddingHorizontal: Spacing.lg,
    overflow: "hidden",
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  orb1: {
    position: "absolute", width: 200, height: 200, borderRadius: 100,
    backgroundColor: "rgba(255,255,255,0.07)", top: -50, right: -50,
  },
  orb2: {
    position: "absolute", width: 130, height: 130, borderRadius: 65,
    backgroundColor: "rgba(255,255,255,0.05)", bottom: -20, left: -30,
  },
  backBtn: {
    alignSelf: "flex-start",
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.30)",
    alignItems: "center", justifyContent: "center",
    marginBottom: Spacing.md,
  },
  ringOuter: {
    width: 96, height: 96, borderRadius: 48,
    backgroundColor: "rgba(255,255,255,0.10)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.20)",
    alignItems: "center", justifyContent: "center",
    marginBottom: Spacing.md,
  },
  ringInner: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1.5, borderColor: "rgba(255,255,255,0.40)",
    alignItems: "center", justifyContent: "center",
  },
  heroTitle: { fontSize: 22, fontWeight: "800", color: "#fff", letterSpacing: -0.3, marginBottom: 6 },
  heroSub:   { fontSize: 13, color: "rgba(255,255,255,0.70)", textAlign: "center" },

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

  /* Hint */
  hint: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: Colors.secondaryLight,
    borderRadius: Radius.md,
    borderLeftWidth: 3,
    borderLeftColor: Colors.secondary,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    marginBottom: Spacing.md,
  },
  hintTxt: { flex: 1, fontSize: 13, color: Colors.secondary, lineHeight: 19, fontWeight: "500" },

  /* Section badge */
  sectionBadge: {
    flexDirection: "row", alignItems: "center", gap: 8,
    marginBottom: Spacing.sm, marginTop: Spacing.xs,
  },
  sectionNum: {
    width: 24, height: 24, borderRadius: 12,
    backgroundColor: Colors.secondary,
    alignItems: "center", justifyContent: "center",
  },
  sectionNumTxt: { fontSize: 11, fontWeight: "800", color: "#fff" },
  sectionTitle:  { fontSize: 14, fontWeight: "700", color: Colors.text },

  /* Separator */
  sep: { height: 1, backgroundColor: Colors.border, marginVertical: Spacing.md },

  /* Label */
  label: { fontSize: 13, fontWeight: "600", color: Colors.textSecond, marginBottom: 6, marginTop: Spacing.xs },

  /* Input */
  inputWrap: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1.5, borderColor: Colors.border,
    overflow: "hidden", marginBottom: 4,
  },
  inputWrapFocus: { borderColor: Colors.secondary, backgroundColor: "#F5F3FF" },
  inputIconBox: {
    width: 44, alignItems: "center", justifyContent: "center",
    paddingVertical: 14, backgroundColor: "transparent",
    borderRightWidth: 1, borderRightColor: Colors.border,
  },
  inputIconBoxFocus: {
    borderRightColor: `${Colors.secondary}40`,
    backgroundColor: `${Colors.secondary}10`,
  },
  input: { flex: 1, paddingVertical: 14, paddingHorizontal: 12, fontSize: 15, color: Colors.text },
  eyeBtn: { paddingHorizontal: 14 },

  /* Button */
  btnWrap: { borderRadius: Radius.lg, overflow: "hidden", ...Shadow.secondary },
  btn: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "center", gap: 8, paddingVertical: 16,
  },
  btnDim: { opacity: 0.6 },
  btnTxt: { color: "#fff", fontSize: 16, fontWeight: "700", letterSpacing: 0.2 },

  /* Back link */
  backLink: { alignItems: "center", marginTop: Spacing.md },
  backLinkTxt: { fontSize: 14, fontWeight: "600", color: Colors.secondary },
});
