import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import MLWatermark from "@/components/MLWatermark";
import { useAuth } from "@/providers/AuthProvider";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { ChevronLeft, Lock, Eye, EyeOff, ShieldCheck } from "lucide-react-native";
import React, { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform,
  ScrollView, ActivityIndicator, Alert, StatusBar,
} from "react-native";

export default function ChangePasswordScreen() {
  const router = useRouter();
  const { logout, changePassword } = useAuth();
  const [oldPassword,     setOldPassword]     = useState("");
  const [newPassword,     setNewPassword]     = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showOld,         setShowOld]         = useState(false);
  const [showNew,         setShowNew]         = useState(false);
  const [showConfirm,     setShowConfirm]     = useState(false);
  const [isLoading,       setIsLoading]       = useState(false);

  const [fOld,  setFOld]  = useState(false);
  const [fNew,  setFNew]  = useState(false);
  const [fConf, setFConf] = useState(false);

  const handleChange = async () => {
    if (!oldPassword || !newPassword || !confirmPassword) {
      Alert.alert("Thiếu thông tin", "Vui lòng nhập đầy đủ thông tin."); return;
    }
    if (newPassword.length < 6) {
      Alert.alert("Mật khẩu quá ngắn", "Mật khẩu mới tối thiểu 6 ký tự."); return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert("Không khớp", "Mật khẩu mới không khớp."); return;
    }
    setIsLoading(true);
    try {
      await changePassword(oldPassword, newPassword);
      Alert.alert("Thành công", "Mật khẩu đã được thay đổi. Vui lòng đăng nhập lại.", [
        { text: "Đăng nhập lại", onPress: async () => { await logout(); router.replace("/login"); } },
      ]);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message ?? "Không thể đổi mật khẩu.");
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
        <View style={s.orb1} pointerEvents="none" />
        <View style={s.orb2} pointerEvents="none" />

        <TouchableOpacity style={s.backBtn} onPress={() => router.back()}>
          <ChevronLeft size={22} color="#fff" />
        </TouchableOpacity>

        <View style={s.ringOuter}>
          <View style={s.ringInner}>
            <ShieldCheck size={36} color="#fff" />
          </View>
        </View>

        <Text style={s.heroTitle}>Đổi mật khẩu</Text>
        <Text style={s.heroSub}>Cập nhật mật khẩu để bảo mật tài khoản</Text>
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
              <Text style={s.hintTxt}>
                Sau khi đổi mật khẩu, bạn sẽ được đăng xuất và cần đăng nhập lại.
              </Text>
            </View>

            {/* Mật khẩu hiện tại */}
            <Text style={s.label}>Mật khẩu hiện tại</Text>
            <View style={[s.inputWrap, fOld && s.inputWrapFocus]}>
              <View style={[s.inputIconBox, fOld && s.inputIconBoxFocus]}>
                <Lock size={16} color={fOld ? Colors.secondary : Colors.textMuted} />
              </View>
              <TextInput
                style={[s.input, { flex: 1 }]}
                placeholder="Nhập mật khẩu hiện tại"
                placeholderTextColor={Colors.textLight}
                secureTextEntry={!showOld}
                value={oldPassword}
                onChangeText={setOldPassword}
                onFocus={() => setFOld(true)}
                onBlur={() => setFOld(false)}
              />
              <TouchableOpacity onPress={() => setShowOld(!showOld)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={s.eyeBtn}>
                {showOld ? <EyeOff size={18} color={Colors.textMuted} /> : <Eye size={18} color={Colors.textMuted} />}
              </TouchableOpacity>
            </View>

            <View style={s.sep} />

            {/* Mật khẩu mới */}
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
              <TouchableOpacity onPress={() => setShowNew(!showNew)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={s.eyeBtn}>
                {showNew ? <EyeOff size={18} color={Colors.textMuted} /> : <Eye size={18} color={Colors.textMuted} />}
              </TouchableOpacity>
            </View>

            {/* Xác nhận */}
            <Text style={s.label}>Xác nhận mật khẩu mới</Text>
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
              <TouchableOpacity onPress={() => setShowConfirm(!showConfirm)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={s.eyeBtn}>
                {showConfirm ? <EyeOff size={18} color={Colors.textMuted} /> : <Eye size={18} color={Colors.textMuted} />}
              </TouchableOpacity>
            </View>

            {/* Submit */}
            <TouchableOpacity
              onPress={handleChange}
              disabled={isLoading}
              activeOpacity={0.85}
              style={s.btnWrap}
            >
              <LinearGradient
                colors={Colors.gradientSecondary}
                style={[s.btn, isLoading && s.btnDim]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
              >
                {isLoading
                  ? <ActivityIndicator color="#fff" />
                  : <Text style={s.btnTxt}>Xác nhận đổi mật khẩu</Text>
                }
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity style={s.backLink} onPress={() => router.back()}>
              <Text style={s.backLinkTxt}>← Quay lại</Text>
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
    paddingVertical: Spacing.lg,
    marginTop: Spacing.md,
    ...Shadow.xl,
  },

  /* Hint */
  hint: {
    backgroundColor: Colors.warningLight,
    borderRadius: Radius.md,
    borderLeftWidth: 3,
    borderLeftColor: Colors.warning,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    marginBottom: Spacing.md,
  },
  hintTxt: { fontSize: 13, color: Colors.warningDark, lineHeight: 19, fontWeight: "500" },

  /* Sep */
  sep: { height: 1, backgroundColor: Colors.border, marginVertical: Spacing.sm },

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
    paddingVertical: 14,
    borderRightWidth: 1, borderRightColor: Colors.border,
  },
  inputIconBoxFocus: {
    borderRightColor: `${Colors.secondary}40`,
    backgroundColor: `${Colors.secondary}10`,
  },
  input: { flex: 1, paddingVertical: 14, paddingHorizontal: 12, fontSize: 15, color: Colors.text },
  eyeBtn: { paddingHorizontal: 14 },

  /* Button */
  btnWrap: { borderRadius: Radius.lg, overflow: "hidden", ...Shadow.secondary, marginTop: Spacing.lg },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 16 },
  btnDim: { opacity: 0.6 },
  btnTxt: { color: "#fff", fontSize: 16, fontWeight: "700", letterSpacing: 0.2 },

  /* Back link */
  backLink: { alignItems: "center", marginTop: Spacing.md },
  backLinkTxt: { fontSize: 14, fontWeight: "600", color: Colors.secondary },
});
