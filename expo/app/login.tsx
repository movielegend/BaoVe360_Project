import Colors from "@/constants/colors";
import MLWatermark from "@/components/MLWatermark";
import { useAuth } from "@/providers/AuthProvider";
import { loadRememberedLogin, saveRememberedLogin } from "@/utils/rememberLogin";
import { useRouter } from "expo-router";
import { Eye, EyeOff, LogIn, Shield } from "lucide-react-native";
import React, { useEffect, useState } from "react";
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

export default function LoginScreen() {
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const { login, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    loadRememberedLogin().then(({ enabled, phone: p, password: pw }) => {
      if (enabled) {
        setRememberMe(true);
        setPhone(p);
        setPassword(pw);
      }
    });
  }, []);

  const handleLogin = async () => {
    if (!phone.trim() || !password.trim()) {
      Alert.alert("Lỗi", "Vui lòng nhập số điện thoại và mật khẩu.");
      return;
    }
    try {
      await login(phone, password);
      await saveRememberedLogin(rememberMe, phone, password);
      router.replace("/(tabs)");
    } catch (e: any) {
      Alert.alert(
        "Lỗi đăng nhập",
        e?.message || "Đăng nhập thất bại. Vui lòng thử lại.\n\nLưu ý: Đảm bảo backend đang chạy!"
      );
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={styles.container}
    >
      <MLWatermark />
      <ScrollView 
        contentContainerStyle={styles.scroll} 
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        <View style={styles.logoContainer}>
          <View style={styles.iconCircle}>
            <Shield size={48} color={Colors.secondary} />
          </View>
          <Text style={styles.title}>Movie Legend</Text>
          <Text style={styles.subtitle}>Hệ thống quản lý bảo vệ thông minh</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.label}>Số điện thoại</Text>
          <TextInput
            style={styles.input}
            placeholder="Nhập số điện thoại"
            placeholderTextColor={Colors.textMuted}
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
            testID="login-phone"
          />

          <Text style={styles.label}>Mật khẩu</Text>
          <View style={styles.passwordContainer}>
            <TextInput
              style={[styles.input, styles.passwordInput]}
              placeholder="Nhập mật khẩu"
              placeholderTextColor={Colors.textMuted}
              secureTextEntry={!showPassword}
              value={password}
              onChangeText={setPassword}
              testID="login-password"
            />
            <TouchableOpacity
              style={styles.eyeButton}
              onPress={() => setShowPassword(!showPassword)}
            >
              {showPassword ? (
                <EyeOff size={20} color={Colors.textMuted} />
              ) : (
                <Eye size={20} color={Colors.textMuted} />
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.rememberRow}
            onPress={() => setRememberMe(!rememberMe)}
            activeOpacity={0.7}
          >
            <View style={[styles.checkbox, rememberMe && styles.checkboxOn]}>
              {rememberMe ? <Text style={styles.checkMark}>✓</Text> : null}
            </View>
            <Text style={styles.rememberText}>Nhớ mật khẩu</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.forgot} onPress={() => router.push("/forgot-password")}>
            <Text style={styles.forgotText}>Quên mật khẩu?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.button}
            onPress={handleLogin}
            disabled={isLoading}
            testID="login-button"
          >
            {isLoading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <LogIn size={20} color="#fff" />
                <Text style={styles.buttonText}>Đăng nhập</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.registerLink} onPress={() => router.push("/register")}>
            <Text style={styles.registerText}>
              Chưa có tài khoản? <Text style={styles.registerHighlight}>Đăng ký</Text>
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scroll: { flexGrow: 1, justifyContent: "center", padding: 24 },
  logoContainer: { alignItems: "center", marginBottom: 40 },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: Colors.surfaceLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.secondary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 10,
  },
  title: { fontSize: 28, fontWeight: "800" as const, color: Colors.text, marginBottom: 8 },
  subtitle: { fontSize: 14, color: Colors.textMuted },
  form: {
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 6,
    backgroundColor: 'transparent',
    borderRadius: 16,
    padding: 16,
  },
  label: { fontSize: 14, fontWeight: "600" as const, color: Colors.text, marginBottom: 4 },
  input: {
    backgroundColor: Colors.surfaceLight,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: Colors.text,
    fontSize: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  passwordContainer: { position: "relative" },
  passwordInput: { paddingRight: 48 },
  eyeButton: { position: "absolute", right: 12, top: 14 },
  rememberRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.surfaceLight,
  },
  checkboxOn: { backgroundColor: Colors.secondary, borderColor: Colors.secondary },
  checkMark: { color: "#fff", fontSize: 14, fontWeight: "800" as const },
  rememberText: { color: Colors.text, fontSize: 14, fontWeight: "600" as const },
  forgot: { alignSelf: "flex-end" },
  forgotText: { color: Colors.secondary, fontSize: 13 },
  button: {
    backgroundColor: Colors.secondary,
    borderRadius: 12,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 8,
    shadowColor: Colors.secondary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" as const },
  registerLink: { alignItems: "center", marginTop: 16 },
  registerText: { color: Colors.textMuted, fontSize: 14 },
  registerHighlight: { color: Colors.secondary, fontWeight: "700" as const },
});
