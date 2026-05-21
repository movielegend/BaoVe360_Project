import Colors from "@/constants/colors";
import { API } from "@/constants/api";
import { useRouter } from "expo-router";
import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Alert,
} from "react-native";
import { ChevronLeft, Mail, Lock, KeyRound, MessageSquare } from "lucide-react-native";

const validateEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [maskedEmail, setMaskedEmail] = useState("");
  const [resendSec, setResendSec] = useState(0);

  useEffect(() => {
    if (resendSec <= 0) return;
    const t = setInterval(() => setResendSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [resendSec]);

  const handleSendOtp = async () => {
    if (!validateEmail(email)) {
      Alert.alert("Lỗi", "Vui lòng nhập email đăng ký hợp lệ.");
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch(API.AUTH.OTP_SEND, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          purpose: "forgot_password",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) {
        setResendSec(data.retryAfterSec ?? 60);
        throw new Error(data.error || "Vui lòng đợi trước khi gửi lại");
      }
      if (!res.ok) throw new Error(data.error || "Không gửi được mã OTP");
      setMaskedEmail(data.maskedEmail || email);
      setResendSec(data.canResendAfterSec ?? 60);
      setStep(2);
      Alert.alert("Đã gửi OTP", data.message || "Kiểm tra hộp thư email (cả thư rác).");
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Không gửi được mã OTP");
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = () => {
    if (!otp.trim() || otp.trim().length < 6) {
      Alert.alert("Lỗi", "Vui lòng nhập mã OTP 6 số.");
      return;
    }
    setStep(3);
  };

  const handleReset = async () => {
    if (!newPassword || newPassword.length < 6) {
      Alert.alert("Lỗi", "Mật khẩu mới tối thiểu 6 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert("Lỗi", "Mật khẩu xác nhận không khớp.");
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch(API.AUTH.OTP_RESET_PASSWORD, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          code: otp.trim(),
          newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Đặt lại mật khẩu thất bại");
      Alert.alert("Thành công", data.message || "Đã đổi mật khẩu.", [
        { text: "Đăng nhập", onPress: () => router.replace("/login") },
      ]);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Đặt lại mật khẩu thất bại");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={styles.backLink} onPress={() => router.back()}>
          <ChevronLeft size={20} color={Colors.secondary} />
          <Text style={styles.backLinkText}>Quay lại đăng nhập</Text>
        </TouchableOpacity>

        <View style={styles.logoContainer}>
          <View style={styles.iconCircle}>
            <KeyRound size={40} color={Colors.secondary} />
          </View>
          <Text style={styles.title}>Quên mật khẩu</Text>
          <Text style={styles.subtitle}>
            {step === 1 && "Nhập email đăng ký để nhận mã OTP"}
            {step === 2 && `Nhập mã OTP gửi tới ${maskedEmail || email}`}
            {step === 3 && "Đặt mật khẩu mới"}
          </Text>
        </View>

        {step === 1 && (
          <View style={styles.form}>
            <Text style={styles.label}>Email đăng ký</Text>
            <View style={styles.inputRow}>
              <Mail size={18} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="example@gmail.com"
                placeholderTextColor={Colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                value={email}
                onChangeText={setEmail}
              />
            </View>
            <TouchableOpacity style={styles.button} onPress={handleSendOtp} disabled={isLoading}>
              {isLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Gửi mã OTP qua email</Text>}
            </TouchableOpacity>
          </View>
        )}

        {step === 2 && (
          <View style={styles.form}>
            <Text style={styles.label}>Mã OTP (6 số)</Text>
            <View style={styles.inputRow}>
              <MessageSquare size={18} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Nhập mã OTP"
                placeholderTextColor={Colors.textMuted}
                keyboardType="number-pad"
                maxLength={6}
                value={otp}
                onChangeText={setOtp}
              />
            </View>
            <TouchableOpacity
              style={[styles.linkBtn, resendSec > 0 && { opacity: 0.5 }]}
              onPress={handleSendOtp}
              disabled={isLoading || resendSec > 0}
            >
              <Text style={styles.linkText}>
                {resendSec > 0 ? `Gửi lại mã sau ${resendSec}s` : "Gửi lại mã OTP"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.button} onPress={handleVerifyOtp}>
              <Text style={styles.buttonText}>Tiếp tục</Text>
            </TouchableOpacity>
          </View>
        )}

        {step === 3 && (
          <View style={styles.form}>
            <Text style={styles.label}>Mật khẩu mới</Text>
            <View style={styles.inputRow}>
              <Lock size={18} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Nhập mật khẩu mới"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
                value={newPassword}
                onChangeText={setNewPassword}
              />
            </View>
            <Text style={styles.label}>Xác nhận mật khẩu</Text>
            <View style={styles.inputRow}>
              <Lock size={18} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Nhập lại mật khẩu"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              />
            </View>
            <TouchableOpacity style={styles.button} onPress={handleReset} disabled={isLoading}>
              {isLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Đặt lại mật khẩu</Text>}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scroll: { flexGrow: 1, padding: 24, paddingTop: Platform.OS === "ios" ? 60 : 40 },
  backLink: { flexDirection: "row", alignItems: "center", marginBottom: 20, gap: 4 },
  backLinkText: { color: Colors.secondary, fontSize: 14, fontWeight: "600" as const },
  logoContainer: { alignItems: "center", marginBottom: 32 },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.surfaceLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  title: { fontSize: 24, fontWeight: "800" as const, color: Colors.text, marginBottom: 6 },
  subtitle: { fontSize: 14, color: Colors.textMuted, textAlign: "center" },
  form: { gap: 10 },
  label: { fontSize: 13, fontWeight: "600" as const, color: Colors.text, marginTop: 4 },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surfaceLight,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
  },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, paddingVertical: 14, color: Colors.text, fontSize: 15 },
  linkBtn: { alignSelf: "center", paddingVertical: 8 },
  linkText: { color: Colors.secondary, fontSize: 13, fontWeight: "600" as const },
  button: { backgroundColor: Colors.secondary, borderRadius: 12, paddingVertical: 16, alignItems: "center", marginTop: 12 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" as const },
});
