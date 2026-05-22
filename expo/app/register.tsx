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
  Dimensions,
} from "react-native";
import {
  ChevronLeft,
  Camera,
  User,
  CreditCard,
  Phone,
  Mail,
  Lock,
  Shield,
} from "lucide-react-native";
import { API } from "@/constants/api";
import { cropPhotoToOverlayFrame, type FrameRect } from "@/utils/cameraFrameCrop";

type CaptureMode = "id-front" | "id-back" | "face" | null;

const validatePhone = (p: string) => /^[0-9]{10}$/.test(p);
const validateIdCard = (id: string) => /^[0-9]{12}$/.test(id);
const validatePassword = (p: string) => p.length >= 6;
const validateEmail = (e: string) => !e.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

function IdPhotoSlot({
  label,
  uri,
  onCapture,
  onPreview,
}: {
  label: string;
  uri: string | null;
  onCapture: () => void;
  onPreview: () => void;
}) {
  return (
    <View style={styles.idSlot}>
      <Text style={styles.idSlotLabel}>{label}</Text>
      {uri ? (
        <View style={styles.idPreviewWrap}>
          <Image source={{ uri }} style={styles.idPreviewImg} resizeMode="cover" />
          <View style={styles.idPreviewActions}>
            <TouchableOpacity style={styles.idPreviewBtn} onPress={onPreview}>
              <Text style={styles.idPreviewBtnText}>Xem ảnh</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.idPreviewBtn, styles.idRetakeBtn]} onPress={onCapture}>
              <Text style={styles.idRetakeBtnText}>Chụp lại</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <TouchableOpacity style={styles.idEmptyBtn} onPress={onCapture} activeOpacity={0.8}>
          <Camera size={28} color={Colors.secondary} />
          <Text style={styles.idEmptyText}>Chụp {label}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export default function RegisterScreen() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [idCard, setIdCard] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [idCardFront, setIdCardFront] = useState<string | null>(null);
  const [idCardBack, setIdCardBack] = useState<string | null>(null);
  const [facePhoto, setFacePhoto] = useState<string | null>(null);
  const [captureMode, setCaptureMode] = useState<CaptureMode>(null);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const cameraRef = useRef<CameraView>(null);
  const idFrameRef = useRef<View>(null);
  const faceFrameRef = useRef<View>(null);
  const idFrameLayoutRef = useRef<FrameRect | null>(null);
  const faceFrameLayoutRef = useRef<FrameRect | null>(null);
  const [permission, requestPermission] = useCameraPermissions();

  const measureFrame = useCallback((ref: React.RefObject<View | null>, target: React.MutableRefObject<FrameRect | null>) => {
    ref.current?.measureInWindow((x, y, width, height) => {
      target.current = { x, y, width, height };
    });
  }, []);

  const measureFrameAsync = useCallback(
    (ref: React.RefObject<View | null>, target: React.MutableRefObject<FrameRect | null>) =>
      new Promise<void>((resolve) => {
        if (!ref.current) {
          resolve();
          return;
        }
        ref.current.measureInWindow((x, y, width, height) => {
          target.current = { x, y, width, height };
          resolve();
        });
      }),
    []
  );

  const takePicture = useCallback(async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      if (!photo?.uri || !photo.width || !photo.height) return;

      const { width: sw, height: sh } = Dimensions.get("window");
      let uri = photo.uri;

      if (captureMode === "id-front" || captureMode === "id-back") {
        await measureFrameAsync(idFrameRef, idFrameLayoutRef);
        const frame = idFrameLayoutRef.current;
        if (frame) {
          uri = await cropPhotoToOverlayFrame(photo.uri, photo.width, photo.height, frame, sw, sh);
        }
      } else if (captureMode === "face") {
        await measureFrameAsync(faceFrameRef, faceFrameLayoutRef);
        const frame = faceFrameLayoutRef.current;
        if (frame) {
          uri = await cropPhotoToOverlayFrame(photo.uri, photo.width, photo.height, frame, sw, sh);
        }
      }

      const compressed = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: captureMode === "face" ? 640 : 960 } }],
        { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG }
      );

      if (captureMode === "id-front") setIdCardFront(compressed.uri);
      else if (captureMode === "id-back") setIdCardBack(compressed.uri);
      else if (captureMode === "face") setFacePhoto(compressed.uri);
      setCaptureMode(null);
    } catch {
      Alert.alert("Lỗi", "Không thể chụp ảnh.");
    }
  }, [captureMode, measureFrameAsync]);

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
    if (!fullName.trim()) {
      Alert.alert("Lỗi", "Vui lòng nhập họ và tên.");
      return;
    }
    if (!validatePhone(phone.trim())) {
      Alert.alert("Lỗi", "Số điện thoại phải có đúng 10 số.");
      return;
    }
    if (!validateIdCard(idCard.trim())) {
      Alert.alert("Lỗi", "Số CCCD phải có đúng 12 số.");
      return;
    }
    if (!validateEmail(email)) {
      Alert.alert("Lỗi", "Email không hợp lệ (hoặc để trống).");
      return;
    }
    if (!validatePassword(password)) {
      Alert.alert("Lỗi", "Mật khẩu phải có ít nhất 6 ký tự.");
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
    if (!facePhoto) {
      Alert.alert("Lỗi", "Vui lòng chụp ảnh khuôn mặt.");
      return;
    }
    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append("fullName", fullName.trim());
      formData.append("phone", phone.trim());
      if (email.trim()) formData.append("email", email.trim().toLowerCase());
      formData.append("password", password);
      formData.append("idCard", idCard.trim());

      const mkFile = (uri: string, name: string) =>
        ({ uri, name, type: "image/jpeg" }) as unknown as Blob;

      formData.append("idCardFront", mkFile(idCardFront, `idCardFront_${Date.now()}.jpg`));
      formData.append("idCardBack", mkFile(idCardBack, `idCardBack_${Date.now()}.jpg`));
      formData.append("facePhoto", mkFile(facePhoto, `facePhoto_${Date.now()}.jpg`));

      const response = await fetch(API.AUTH.REGISTER_WITH_IMAGES, {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Đăng ký thất bại");

      Alert.alert(
        "Đăng ký thành công",
        "Yêu cầu đã gửi tới Admin để xét duyệt.",
        [{ text: "OK", onPress: () => router.replace("/login") }]
      );
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Đăng ký thất bại.");
    } finally {
      setIsLoading(false);
    }
  };

  if (previewUri) {
    return (
      <View style={styles.previewFull}>
        <TouchableOpacity style={styles.previewClose} onPress={() => setPreviewUri(null)}>
          <ChevronLeft size={24} color="#fff" />
          <Text style={styles.previewCloseText}>Đóng</Text>
        </TouchableOpacity>
        <Image source={{ uri: previewUri }} style={styles.previewFullImg} resizeMode="contain" />
      </View>
    );
  }

  if (captureMode) {
    const isFaceMode = captureMode === "face";
    const modeTitle =
      captureMode === "face"
        ? "Chụp ảnh khuôn mặt"
        : captureMode === "id-front"
          ? "Chụp CCCD mặt trước"
          : "Chụp CCCD mặt sau";

    return (
      <View style={styles.cameraContainer}>
        <CameraView style={styles.camera} ref={cameraRef} facing={isFaceMode ? "front" : "back"} />
        <View style={styles.cameraOverlay}>
          <TouchableOpacity style={styles.backBtn} onPress={() => setCaptureMode(null)}>
            <ChevronLeft size={28} color="#fff" />
            <Text style={styles.backText}>Quay lại</Text>
          </TouchableOpacity>
          <Text style={styles.captureTitle}>{modeTitle}</Text>
          {isFaceMode ? (
            <View style={styles.faceFrameContainer}>
              <View
                ref={faceFrameRef}
                style={styles.faceFrame}
                onLayout={() => measureFrame(faceFrameRef, faceFrameLayoutRef)}
              >
                <View style={styles.faceCornerTL} />
                <View style={styles.faceCornerTR} />
                <View style={styles.faceCornerBL} />
                <View style={styles.faceCornerBR} />
              </View>
            </View>
          ) : (
            <View
              ref={idFrameRef}
              style={styles.idFrame}
              onLayout={() => measureFrame(idFrameRef, idFrameLayoutRef)}
            >
              <View style={styles.idCornerTL} />
              <View style={styles.idCornerTR} />
              <View style={styles.idCornerBL} />
              <View style={styles.idCornerBR} />
            </View>
          )}
          <Text style={styles.faceHint}>
            {isFaceMode ? "Đặt khuôn mặt vào khung" : "Đặt CCCD vào khung — chụp rõ, không bị mờ"}
          </Text>
          <TouchableOpacity style={styles.captureButton} onPress={takePicture}>
            <View style={styles.captureInner} />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === "ios" ? "padding" : "height"} 
      style={styles.container}
    >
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
            <Shield size={40} color={Colors.secondary} />
          </View>
          <Text style={styles.title}>Đăng ký tài khoản</Text>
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

          <Text style={styles.label}>Số điện thoại (10 số)</Text>
          <View style={styles.inputRow}>
            <Phone size={18} color={Colors.textMuted} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Nhập số điện thoại"
              placeholderTextColor={Colors.textMuted}
              keyboardType="phone-pad"
              maxLength={10}
              value={phone}
              onChangeText={setPhone}
            />
          </View>

          <Text style={styles.label}>Email (tùy chọn)</Text>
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

          <Text style={styles.label}>Mật khẩu (ít nhất 6 ký tự)</Text>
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
            <IdPhotoSlot
              label="Mặt trước"
              uri={idCardFront}
              onCapture={() => openCamera("id-front")}
              onPreview={() => idCardFront && setPreviewUri(idCardFront)}
            />
            <IdPhotoSlot
              label="Mặt sau"
              uri={idCardBack}
              onCapture={() => openCamera("id-back")}
              onPreview={() => idCardBack && setPreviewUri(idCardBack)}
            />
          </View>

          <Text style={styles.label}>Ảnh khuôn mặt</Text>
          {facePhoto ? (
            <View style={styles.facePreviewWrap}>
              <Image source={{ uri: facePhoto }} style={styles.facePreviewImg} resizeMode="cover" />
              <View style={styles.idPreviewActions}>
                <TouchableOpacity style={styles.idPreviewBtn} onPress={() => setPreviewUri(facePhoto)}>
                  <Text style={styles.idPreviewBtnText}>Xem ảnh</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.idPreviewBtn, styles.idRetakeBtn]} onPress={() => openCamera("face")}>
                  <Text style={styles.idRetakeBtnText}>Chụp lại</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity style={styles.faceEmptyBtn} onPress={() => openCamera("face")}>
              <User size={40} color={Colors.secondary} />
              <Text style={styles.faceEmptyText}>Chụp ảnh khuôn mặt</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity style={styles.button} onPress={handleRegister} disabled={isLoading}>
            {isLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Gửi đăng ký</Text>}
          </TouchableOpacity>

          <Text style={styles.note}>Admin sẽ duyệt tài khoản sau khi kiểm tra hồ sơ và ảnh.</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scroll: { flexGrow: 1, padding: 24, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 40 },
  backLink: { flexDirection: "row", alignItems: "center", marginBottom: 16, gap: 4 },
  backLinkText: { color: Colors.secondary, fontSize: 14, fontWeight: "600" },
  logoContainer: { alignItems: "center", marginBottom: 16 },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.surfaceLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  title: { fontSize: 22, fontWeight: "800", color: Colors.text },
  form: { gap: 8 },
  label: { fontSize: 13, fontWeight: "600", color: Colors.text, marginTop: 6 },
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
  idCardRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  idSlot: { flex: 1 },
  idSlotLabel: { fontSize: 12, color: Colors.textMuted, marginBottom: 6, fontWeight: "600" },
  idEmptyBtn: {
    height: 130,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    borderStyle: "dashed",
    backgroundColor: Colors.surfaceLight,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  idEmptyText: { color: Colors.textMuted, fontSize: 12, fontWeight: "600" },
  idPreviewWrap: {
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: Colors.secondary,
    backgroundColor: Colors.surfaceLight,
  },
  idPreviewImg: { width: "100%", aspectRatio: 280 / 180, borderRadius: 8 },
  idPreviewActions: { flexDirection: "row", gap: 6, padding: 6 },
  idPreviewBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: Colors.surface,
    alignItems: "center",
  },
  idPreviewBtnText: { fontSize: 12, fontWeight: "600", color: Colors.text },
  idRetakeBtn: { backgroundColor: "rgba(42,157,143,0.12)" },
  idRetakeBtnText: { fontSize: 12, fontWeight: "600", color: Colors.secondary },
  facePreviewWrap: {
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: Colors.secondary,
    marginTop: 4,
  },
  facePreviewImg: { width: "100%", height: 160 },
  faceEmptyBtn: {
    height: 140,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    borderStyle: "dashed",
    backgroundColor: Colors.surfaceLight,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
  },
  faceEmptyText: { color: Colors.textMuted, fontSize: 14, fontWeight: "600" },
  button: {
    backgroundColor: Colors.secondary,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 16,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  note: { color: Colors.textMuted, fontSize: 12, textAlign: "center", marginTop: 12, lineHeight: 18 },
  previewFull: { flex: 1, backgroundColor: "#000" },
  previewClose: {
    position: "absolute",
    top: Platform.OS === "ios" ? 56 : 40,
    left: 16,
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  previewCloseText: { color: "#fff", fontSize: 14 },
  previewFullImg: { flex: 1, width: "100%" },
  cameraContainer: { flex: 1, backgroundColor: "#000" },
  camera: { flex: 1 },
  cameraOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "space-between",
    padding: 20,
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingBottom: 40,
    alignItems: "center",
  },
  backBtn: { position: "absolute", top: Platform.OS === "ios" ? 60 : 40, left: 16, flexDirection: "row", alignItems: "center", gap: 4 },
  backText: { color: "#fff", fontSize: 14 },
  captureTitle: { color: "#fff", fontSize: 18, fontWeight: "700", marginTop: 60 },
  idFrame: { width: 280, height: 180, position: "relative", marginTop: 40 },
  faceFrameContainer: { width: 240, height: 340, position: "relative", marginTop: 40, alignItems: "center" },
  faceFrame: { width: 240, height: 300, position: "relative" },
  idCornerTL: { position: "absolute", top: 0, left: 0, width: 30, height: 30, borderTopWidth: 3, borderLeftWidth: 3, borderColor: "#00C897" },
  idCornerTR: { position: "absolute", top: 0, right: 0, width: 30, height: 30, borderTopWidth: 3, borderRightWidth: 3, borderColor: "#00C897" },
  idCornerBL: { position: "absolute", bottom: 0, left: 0, width: 30, height: 30, borderBottomWidth: 3, borderLeftWidth: 3, borderColor: "#00C897" },
  idCornerBR: { position: "absolute", bottom: 0, right: 0, width: 30, height: 30, borderBottomWidth: 3, borderRightWidth: 3, borderColor: "#00C897" },
  faceCornerTL: { position: "absolute", top: 0, left: 0, width: 40, height: 40, borderTopWidth: 4, borderLeftWidth: 4, borderColor: "#00C897" },
  faceCornerTR: { position: "absolute", top: 0, right: 0, width: 40, height: 40, borderTopWidth: 4, borderRightWidth: 4, borderColor: "#00C897" },
  faceCornerBL: { position: "absolute", bottom: 0, left: 0, width: 40, height: 40, borderBottomWidth: 4, borderLeftWidth: 4, borderColor: "#00C897" },
  faceCornerBR: { position: "absolute", bottom: 0, right: 0, width: 40, height: 40, borderBottomWidth: 4, borderRightWidth: 4, borderColor: "#00C897" },
  faceHint: { color: "#fff", fontSize: 14, marginTop: 20, fontWeight: "600" },
  captureButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "rgba(255,255,255,0.3)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 4,
    borderColor: "#fff",
    marginBottom: 20,
  },
  captureInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#fff" },
});
