import MLWatermark from "@/components/MLWatermark";
import Colors from "@/constants/colors";
import { API } from "@/constants/api";
import { useRouter } from "expo-router";
import React, { useState } from "react";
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
import { ChevronLeft, Phone, CreditCard, Lock, KeyRound } from "lucide-react-native";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [idCard, setIdCard] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleReset = async () => {
    if (!phone.trim() || phone.trim().length < 10) {
      Alert.alert("Lỗi", "Vui lòng nhập số điện thoại hợp lệ (10 số).");
      return;
    }
    if (!idCard.trim() || idCard.trim().length < 12) {
      Alert.alert("Lỗi", "Vui lòng nhập số CCCD hợp lệ (12 số).");
      return;
    }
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
      const res = await fetch(API.AUTH.FORGOT_PASSWORD, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: phone.trim(),
          idCard: idCard.trim(),
          newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Đặt lại mật khẩu thất bại");
      Alert.alert("Thành công", data.message || "Đã đổi mật khẩu.", [
        { text: "Đăng nhập", onPress: () => router.replace("/login") },
      ]);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Thông tin không khớp hoặc tài khoản không tồn tại.");
    } finally {
      setIsLoading(false);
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
            Nhập số điện thoại và CCCD đã đăng ký để xác minh danh tính, sau đó đặt mật khẩu mới.
          </Text>
        </View>

        <View style={styles.hintCard}>
          <Text style={styles.hintText}>
            Mật khẩu chỉ đổi được khi SĐT và CCCD khớp với tài khoản đã được admin duyệt. Nếu không nhớ CCCD, liên hệ quản trị viên.
          </Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.label}>Số điện thoại đăng ký</Text>
          <View style={styles.inputRow}>
            <Phone size={18} color={Colors.textMuted} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Nhập số điện thoại (10 số)"
              placeholderTextColor={Colors.textMuted}
              keyboardType="phone-pad"
              maxLength={10}
              value={phone}
              onChangeText={setPhone}
            />
          </View>

          <Text style={styles.label}>Số CCCD (12 số)</Text>
          <View style={styles.inputRow}>
            <CreditCard size={18} color={Colors.textMuted} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Nhập số CCCD"
              placeholderTextColor={Colors.textMuted}
              keyboardType="number-pad"
              maxLength={12}
              value={idCard}
              onChangeText={setIdCard}
            />
          </View>

          <Text style={styles.label}>Mật khẩu mới</Text>
          <View style={styles.inputRow}>
            <Lock size={18} color={Colors.textMuted} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Tối thiểu 6 ký tự"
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
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scroll: { flexGrow: 1, padding: 24, paddingTop: Platform.OS === "ios" ? 56 : 32 },
  backLink: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 24 },
  backLinkText: { color: Colors.secondary, fontSize: 15, fontWeight: "600" as const },
  logoContainer: { alignItems: "center", marginBottom: 20 },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: `${Colors.secondary}20`,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    shadowColor: Colors.secondary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 18,
    elevation: 8,
  },
  title: { fontSize: 24, fontWeight: "800" as const, color: Colors.text },
  subtitle: { fontSize: 14, color: Colors.textMuted, marginTop: 8, textAlign: "center", lineHeight: 20 },
  hintCard: {
    backgroundColor: `${Colors.secondary}12`,
    borderRadius: 12,
    padding: 14,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: `${Colors.secondary}30`,
  },
  hintText: { fontSize: 13, color: Colors.textMuted, lineHeight: 20 },
  form: { gap: 8 },
  label: { fontSize: 13, fontWeight: "600" as const, color: Colors.textMuted, marginTop: 8, marginBottom: 4 },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
  },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, paddingVertical: 14, fontSize: 16, color: Colors.text },
  button: {
    backgroundColor: Colors.secondary,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 16,
    shadowColor: Colors.secondary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" as const },
});
