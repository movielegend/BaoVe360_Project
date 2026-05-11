import Colors from "@/constants/colors";
import { useRouter } from "expo-router";
import { useSharedData } from "@/providers/SharedDataProvider";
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
  const { findUserByPhone, submitPasswordReset } = useSharedData();
  const [phone, setPhone] = useState("");
  const [idCard, setIdCard] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);

  const handleVerify = () => {
    if (!phone.trim() || !idCard.trim()) {
      Alert.alert("Lỗi", "Vui lòng nhập đầy đủ số điện thoại và CCCD.");
      return;
    }
    const u = findUserByPhone(phone.trim());
    if (!u || u.idCard !== idCard.trim()) {
      Alert.alert("Lỗi", "Thông tin không khớp với tài khoản nào trong hệ thống.");
      return;
    }
    setStep(2);
  };

  const handleReset = async () => {
    if (!newPassword || newPassword !== confirmPassword) {
      Alert.alert("Lỗi", "Mật khẩu không khớp.");
      return;
    }
    setIsLoading(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 600));
      submitPasswordReset({ phone: phone.trim(), idCard: idCard.trim(), newPassword });
      Alert.alert(
        "Đã gửi yêu cầu",
        "Yêu cầu đặt lại mật khẩu đã được gửi tới Admin. Bạn sẽ nhận được thông báo khi được phê duyệt.",
        [{ text: "OK", onPress: () => router.replace("/login") }]
      );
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
          <Text style={styles.subtitle}>{step === 1 ? "Xác minh danh tính" : "Đặt lại mật khẩu"}</Text>
        </View>

        {step === 1 ? (
          <View style={styles.form}>
            <Text style={styles.label}>Số điện thoại</Text>
            <View style={styles.inputRow}>
              <Phone size={18} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput style={styles.input} placeholder="Nhập số điện thoại" placeholderTextColor={Colors.textMuted} keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
            </View>

            <Text style={styles.label}>Số CCCD</Text>
            <View style={styles.inputRow}>
              <CreditCard size={18} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput style={styles.input} placeholder="Nhập số CCCD" placeholderTextColor={Colors.textMuted} keyboardType="number-pad" value={idCard} onChangeText={setIdCard} />
            </View>

            <TouchableOpacity style={styles.button} onPress={handleVerify}>
              <Text style={styles.buttonText}>Xác minh</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.form}>
            <Text style={styles.label}>Mật khẩu mới</Text>
            <View style={styles.inputRow}>
              <Lock size={18} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput style={styles.input} placeholder="Nhập mật khẩu mới" placeholderTextColor={Colors.textMuted} secureTextEntry value={newPassword} onChangeText={setNewPassword} />
            </View>

            <Text style={styles.label}>Xác nhận mật khẩu mới</Text>
            <View style={styles.inputRow}>
              <Lock size={18} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput style={styles.input} placeholder="Nhập lại mật khẩu mới" placeholderTextColor={Colors.textMuted} secureTextEntry value={confirmPassword} onChangeText={setConfirmPassword} />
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
  iconCircle: { width: 80, height: 80, borderRadius: 40, backgroundColor: Colors.surfaceLight, alignItems: "center", justifyContent: "center", marginBottom: 12, borderWidth: 1, borderColor: Colors.border },
  title: { fontSize: 24, fontWeight: "800" as const, color: Colors.text, marginBottom: 6 },
  subtitle: { fontSize: 14, color: Colors.textMuted },
  form: { gap: 10 },
  label: { fontSize: 13, fontWeight: "600" as const, color: Colors.text, marginTop: 4 },
  inputRow: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.surfaceLight, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 12 },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, paddingVertical: 14, color: Colors.text, fontSize: 15 },
  button: { backgroundColor: Colors.secondary, borderRadius: 12, paddingVertical: 16, alignItems: "center", marginTop: 12 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" as const },
});