import Colors from "@/constants/colors";
import { useRouter } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImageManipulator from "expo-image-manipulator";
import React, { useState, useRef, useCallback } from "react";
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
  Image,
} from "react-native";
import { ChevronLeft, Camera, User, CreditCard, Phone, Lock, Shield } from "lucide-react-native";
import { API } from "@/constants/api";

type CaptureMode = "front" | "back" | null;

export default function RegisterScreen() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [idCard, setIdCard] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [idCardFront, setIdCardFront] = useState<string | null>(null);
  const [idCardBack, setIdCardBack] = useState<string | null>(null);
  const [captureMode, setCaptureMode] = useState<CaptureMode>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();

  const takePicture = useCallback(async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (photo?.uri) {
        const compressed = await ImageManipulator.manipulateAsync(
          photo.uri,
          [{ resize: { width: 800 } }],
          { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG }
        );
        if (captureMode === "front") setIdCardFront(compressed.uri);
        else if (captureMode === "back") setIdCardBack(compressed.uri);
        setCaptureMode(null);
      }
    } catch {
      Alert.alert("Lỗi", "Không thể chụp ảnh.");
    }
  }, [captureMode]);

  const openCamera = async (mode: CaptureMode) => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert("Cần quyền truy cập", "Vui lòng cấp quyền camera.");
        return;
      }
    }
    setCaptureMode(mode);
  };

  const handleRegister = async () => {
    if (!fullName.trim() || !phone.trim() || !idCard.trim() || !password) {
      Alert.alert("Lỗi", "Vui lòng điền đầy đủ thông tin.");
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert("Lỗi", "Mật khẩu xác nhận không khớp.");
      return;
    }
    if (!idCardFront || !idCardBack) {
      Alert.alert("Lỗi", "Vui lòng chụp ảnh CCCD mặt trước và sau.");
      return;
    }
    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append("fullName", fullName.trim());
      formData.append("phone", phone.trim());
      formData.append("password", password);
      formData.append("idCard", idCard.trim());
      
      const frontFile = {
        uri: idCardFront,
        name: "idCardFront.jpg",
        type: "image/jpeg",
      } as any;
      const backFile = {
        uri: idCardBack,
        name: "idCardBack.jpg",
        type: "image/jpeg",
      } as any;
      formData.append("idCardFront", frontFile);
      formData.append("idCardBack", backFile);

      const response = await fetch(API.AUTH.REGISTER_WITH_IMAGES, {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Đăng ký thất bại");
      
      Alert.alert(
        "Đăng ký thành công",
        "Yêu cầu đã được gửi tới Admin để xét duyệt. Bạn sẽ nhận được thông báo khi tài khoản được kích hoạt.",
        [{ text: "OK", onPress: () => router.replace("/login") }]
      );
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Đăng ký thất bại, vui lòng thử lại.");
    } finally {
      setIsLoading(false);
    }
  };

  if (captureMode) {
    return (
      <View style={styles.cameraContainer}>
        <CameraView style={styles.camera} ref={cameraRef} facing="back">
          <View style={styles.cameraOverlay}>
            <TouchableOpacity style={styles.backBtn} onPress={() => setCaptureMode(null)}>
              <ChevronLeft size={28} color="#fff" />
              <Text style={styles.backText}>Quay lại</Text>
            </TouchableOpacity>
            <Text style={styles.captureTitle}>
              {captureMode === "front" ? "Chụp CCCD mặt trước" : "Chụp CCCD mặt sau"}
            </Text>
            <View style={styles.idFrame}>
              <View style={styles.idCornerTL} />
              <View style={styles.idCornerTR} />
              <View style={styles.idCornerBL} />
              <View style={styles.idCornerBR} />
            </View>
            <TouchableOpacity style={styles.captureButton} onPress={takePicture}>
              <View style={styles.captureInner} />
            </TouchableOpacity>
          </View>
        </CameraView>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={styles.backLink} onPress={() => router.back()}>
          <ChevronLeft size={20} color={Colors.secondary} />
          <Text style={styles.backLinkText}>Quay lại đăng nhập</Text>
        </TouchableOpacity>

        <View style={styles.logoContainer}>
          <View style={styles.iconCircle}>
            <Shield size={40} color={Colors.secondary} />
          </View>
          <Text style={styles.title}>Đăng ký tài khoản</Text>
          <Text style={styles.subtitle}>Nhân viên bảo vệ - Bảo Vệ 360</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.label}>Họ và tên</Text>
          <View style={styles.inputRow}>
            <User size={18} color={Colors.textMuted} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Nhập họ và tên"
              placeholderTextColor={Colors.textMuted}
              value={fullName}
              onChangeText={setFullName}
            />
          </View>

          <Text style={styles.label}>Số điện thoại</Text>
          <View style={styles.inputRow}>
            <Phone size={18} color={Colors.textMuted} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Nhập số điện thoại"
              placeholderTextColor={Colors.textMuted}
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />
          </View>

          <Text style={styles.label}>Số CCCD</Text>
          <View style={styles.inputRow}>
            <CreditCard size={18} color={Colors.textMuted} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Nhập số CCCD"
              placeholderTextColor={Colors.textMuted}
              keyboardType="number-pad"
              value={idCard}
              onChangeText={setIdCard}
            />
          </View>

          <Text style={styles.label}>Mật khẩu</Text>
          <View style={styles.inputRow}>
            <Lock size={18} color={Colors.textMuted} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Nhập mật khẩu"
              placeholderTextColor={Colors.textMuted}
              secureTextEntry={!showPassword}
              value={password}
              onChangeText={setPassword}
            />
          </View>

          <Text style={styles.label}>Xác nhận mật khẩu</Text>
          <View style={styles.inputRow}>
            <Lock size={18} color={Colors.textMuted} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Nhập lại mật khẩu"
              placeholderTextColor={Colors.textMuted}
              secureTextEntry={!showPassword}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />
          </View>

          <Text style={styles.label}>Ảnh CCCD</Text>
          <View style={styles.idCardRow}>
            <TouchableOpacity style={styles.idCardBtn} onPress={() => openCamera("front")}>
              {idCardFront ? (
                <Image source={{ uri: idCardFront }} style={styles.idCardImage} />
              ) : (
                <>
                  <Camera size={24} color={Colors.secondary} />
                  <Text style={styles.idCardText}>Mặt trước</Text>
                </>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={styles.idCardBtn} onPress={() => openCamera("back")}>
              {idCardBack ? (
                <Image source={{ uri: idCardBack }} style={styles.idCardImage} />
              ) : (
                <>
                  <Camera size={24} color={Colors.secondary} />
                  <Text style={styles.idCardText}>Mặt sau</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.button} onPress={handleRegister} disabled={isLoading}>
            {isLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Gửi đăng ký</Text>}
          </TouchableOpacity>

          <Text style={styles.note}>
            Sau khi gửi, tài khoản sẽ được gửi đến Admin để xét duyệt trước khi sử dụng.
          </Text>
        </View>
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
  idCardRow: { flexDirection: "row", gap: 12 },
  idCardBtn: { flex: 1, height: 120, borderRadius: 14, backgroundColor: Colors.surfaceLight, borderWidth: 1, borderColor: Colors.border, borderStyle: "dashed", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  idCardText: { color: Colors.textMuted, fontSize: 13, marginTop: 6, fontWeight: "600" as const },
  idCardImage: { width: "100%", height: "100%", resizeMode: "cover" },
  button: { backgroundColor: Colors.secondary, borderRadius: 12, paddingVertical: 16, alignItems: "center", marginTop: 12 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" as const },
  note: { color: Colors.textMuted, fontSize: 12, textAlign: "center", marginTop: 12, lineHeight: 18 },
  cameraContainer: { flex: 1, backgroundColor: "#000" },
  camera: { flex: 1 },
  cameraOverlay: { flex: 1, justifyContent: "space-between", padding: 20, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 40, alignItems: "center" },
  backBtn: { position: "absolute", top: Platform.OS === "ios" ? 60 : 40, left: 16, flexDirection: "row", alignItems: "center", gap: 4 },
  backText: { color: "#fff", fontSize: 14 },
  captureTitle: { color: "#fff", fontSize: 18, fontWeight: "700" as const, marginTop: 60 },
  idFrame: { width: 280, height: 180, position: "relative", marginTop: 40 },
  idCornerTL: { position: "absolute", top: 0, left: 0, width: 30, height: 30, borderTopWidth: 3, borderLeftWidth: 3, borderColor: "#00C897" },
  idCornerTR: { position: "absolute", top: 0, right: 0, width: 30, height: 30, borderTopWidth: 3, borderRightWidth: 3, borderColor: "#00C897" },
  idCornerBL: { position: "absolute", bottom: 0, left: 0, width: 30, height: 30, borderBottomWidth: 3, borderLeftWidth: 3, borderColor: "#00C897" },
  idCornerBR: { position: "absolute", bottom: 0, right: 0, width: 30, height: 30, borderBottomWidth: 3, borderRightWidth: 3, borderColor: "#00C897" },
  captureButton: { width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(255,255,255,0.3)", alignItems: "center", justifyContent: "center", borderWidth: 4, borderColor: "#fff", marginTop: 40 },
  captureInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#fff" },
});