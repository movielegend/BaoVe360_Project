import Colors from "@/constants/colors";
import { useRouter } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImageManipulator from "expo-image-manipulator";
import React, { useState, useRef, useEffect, useCallback } from "react";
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
  Animated,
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
  MessageSquare,
} from "lucide-react-native";
import { API } from "@/constants/api";
import { FACE_HOLD_MS, FACE_CAPTURE_TICK_MS } from "@/utils/faceEmbedding";
import { cropPhotoToOverlayFrame, type FrameRect } from "@/utils/cameraFrameCrop";

type CaptureMode = "id-front" | "id-back" | "face" | null;
type RegisterStep = 1 | 2 | 3;

const validatePhone = (p: string) => /^[0-9]{10}$/.test(p);
const validateIdCard = (id: string) => /^[0-9]{12}$/.test(id);
const validateEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
const validatePassword = (p: string) => p.length >= 6;

const OTP_RESEND_SEC = 60;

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
  const [step, setStep] = useState<RegisterStep>(1);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [idCard, setIdCard] = useState("");
  const [otp, setOtp] = useState("");
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [idCardFront, setIdCardFront] = useState<string | null>(null);
  const [idCardBack, setIdCardBack] = useState<string | null>(null);
  const [facePhoto, setFacePhoto] = useState<string | null>(null);
  const [captureMode, setCaptureMode] = useState<CaptureMode>(null);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [resendSec, setResendSec] = useState(0);
  const cameraRef = useRef<CameraView>(null);
  const idFrameRef = useRef<View>(null);
  const faceFrameRef = useRef<View>(null);
  const idFrameLayoutRef = useRef<FrameRect | null>(null);
  const faceFrameLayoutRef = useRef<FrameRect | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [faceHoldProgress, setFaceHoldProgress] = useState(0);
  const [isFaceAutoCaptureActive, setIsFaceAutoCaptureActive] = useState(false);
  const progressAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (resendSec <= 0) return;
    const t = setInterval(() => setResendSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [resendSec]);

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
      setIsFaceAutoCaptureActive(false);
      setFaceHoldProgress(0);
      progressAnim.setValue(0);
    } catch {
      Alert.alert("Lỗi", "Không thể chụp ảnh.");
    }
  }, [captureMode, progressAnim, measureFrameAsync]);

  const openCamera = async (mode: CaptureMode) => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert("Cần quyền truy cập", "Vui lòng cấp quyền camera.");
        return;
      }
    }
    setCaptureMode(mode);
    if (mode === "face") {
      setIsFaceAutoCaptureActive(true);
      setFaceHoldProgress(0);
      progressAnim.setValue(0);
    }
  };

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isFaceAutoCaptureActive && captureMode === "face") {
      interval = setInterval(() => {
        setFaceHoldProgress((prev) => {
          const next = prev + FACE_CAPTURE_TICK_MS;
          if (next >= FACE_HOLD_MS) {
            takePicture();
            return 0;
          }
          return next;
        });
      }, FACE_CAPTURE_TICK_MS);
      Animated.timing(progressAnim, {
        toValue: 1,
        duration: FACE_HOLD_MS,
        useNativeDriver: false,
      }).start();
    } else {
      setFaceHoldProgress(0);
      progressAnim.setValue(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isFaceAutoCaptureActive, captureMode, takePicture, progressAnim]);

  const handleSendOtp = async () => {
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
      Alert.alert("Lỗi", "Vui lòng nhập email hợp lệ.");
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch(API.AUTH.OTP_SEND, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          purpose: "register",
          fullName: fullName.trim(),
          idCard: idCard.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) {
        setResendSec(data.retryAfterSec ?? OTP_RESEND_SEC);
        throw new Error(data.error || "Vui lòng đợi trước khi gửi lại");
      }
      if (!res.ok) throw new Error(data.error || "Không gửi được OTP");
      setResendSec(data.canResendAfterSec ?? OTP_RESEND_SEC);
      setMaskedEmail(data.maskedEmail || email);
      setStep(2);
      setOtp("");
      Alert.alert("Đã gửi OTP", data.message || "Kiểm tra hộp thư email (cả thư rác).");
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Không gửi được mã OTP");
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otp.trim() || otp.trim().length < 6) {
      Alert.alert("Lỗi", "Vui lòng nhập mã OTP 6 số.");
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch(API.AUTH.OTP_VERIFY_REGISTER, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), code: otp.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Mã OTP không đúng");
      setVerificationToken(data.verificationToken);
      setStep(3);
      Alert.alert("Xác minh thành công", "Tiếp tục tạo mật khẩu và chụp ảnh đăng ký.");
    } catch (e: any) {
      Alert.alert("Mã OTP sai", e?.message || "Vui lòng nhập lại mã OTP.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegister = async () => {
    if (!verificationToken) {
      Alert.alert("Lỗi", "Chưa xác minh OTP.");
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
      formData.append("email", email.trim().toLowerCase());
      formData.append("password", password);
      formData.append("idCard", idCard.trim());
      formData.append("verificationToken", verificationToken);

      // Lấy giờ hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh)
      const nowVN = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).replace(" ", "T") + ":00";
      formData.append("registeredAt", nowVN);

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
              {isFaceAutoCaptureActive && (
                <View style={styles.progressContainer}>
                  <Animated.View
                    style={[
                      styles.progressBar,
                      {
                        width: progressAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: ["0%", "100%"],
                        }),
                      },
                    ]}
                  />
                  <Text style={styles.progressText}>
                    Giữ yên {Math.ceil((FACE_HOLD_MS - faceHoldProgress) / 1000)}s
                  </Text>
                </View>
              )}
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

  const stepLabels = ["Thông tin", "Xác minh OTP", "Mật khẩu & ảnh"];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={styles.backLink} onPress={() => (step > 1 ? setStep((step - 1) as RegisterStep) : router.back())}>
          <ChevronLeft size={20} color={Colors.secondary} />
          <Text style={styles.backLinkText}>{step > 1 ? "Quay lại bước trước" : "Quay lại đăng nhập"}</Text>
        </TouchableOpacity>

        <View style={styles.logoContainer}>
          <View style={styles.iconCircle}>
            <Shield size={40} color={Colors.secondary} />
          </View>
          <Text style={styles.title}>Đăng ký tài khoản</Text>
          <Text style={styles.subtitle}>Bước {step}/3 — {stepLabels[step - 1]}</Text>
        </View>

        <View style={styles.stepRow}>
          {[1, 2, 3].map((n) => (
            <View key={`step-${n}`} style={[styles.stepDot, step >= n && styles.stepDotActive]} />
          ))}
        </View>

        {step === 1 && (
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

            <Text style={styles.label}>Email (nhận mã OTP)</Text>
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
              {isLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Nhận mã OTP qua email</Text>}
            </TouchableOpacity>
          </View>
        )}

        {step === 2 && (
          <View style={styles.form}>
            <Text style={styles.infoText}>
              Mã OTP đã gửi tới <Text style={styles.infoBold}>{maskedEmail || email}</Text>. Nhập mã 6 số từ email (kiểm tra cả thư rác).
            </Text>

            <Text style={styles.label}>Mã OTP</Text>
            <View style={styles.inputRow}>
              <MessageSquare size={18} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Nhập 6 số OTP"
                placeholderTextColor={Colors.textMuted}
                keyboardType="number-pad"
                maxLength={6}
                value={otp}
                onChangeText={setOtp}
              />
            </View>

            <TouchableOpacity
              style={[styles.linkBtn, resendSec > 0 && styles.linkBtnDisabled]}
              onPress={handleSendOtp}
              disabled={resendSec > 0 || isLoading}
            >
              <Text style={styles.linkText}>
                {resendSec > 0 ? `Gửi lại mã sau ${resendSec}s` : "Gửi lại mã OTP"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.button} onPress={handleVerifyOtp} disabled={isLoading}>
              {isLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Xác nhận OTP</Text>}
            </TouchableOpacity>
          </View>
        )}

        {step === 3 && (
          <View style={styles.form}>
            <View style={styles.verifiedBanner}>
              <Text style={styles.verifiedText}>✓ Đã xác minh: {fullName} · {email}</Text>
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
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scroll: { flexGrow: 1, padding: 24, paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 40 },
  backLink: { flexDirection: "row", alignItems: "center", marginBottom: 16, gap: 4 },
  backLinkText: { color: Colors.secondary, fontSize: 14, fontWeight: "600" as const },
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
  title: { fontSize: 22, fontWeight: "800" as const, color: Colors.text },
  subtitle: { fontSize: 14, color: Colors.textMuted, marginTop: 4 },
  stepRow: { flexDirection: "row", justifyContent: "center", gap: 8, marginBottom: 20 },
  stepDot: { width: 32, height: 6, borderRadius: 3, backgroundColor: Colors.border },
  stepDotActive: { backgroundColor: Colors.secondary },
  form: { gap: 8 },
  label: { fontSize: 13, fontWeight: "600" as const, color: Colors.text, marginTop: 6 },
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
  infoText: { fontSize: 13, color: Colors.textMuted, lineHeight: 20, marginBottom: 8 },
  infoBold: { color: Colors.text, fontWeight: "700" as const },
  linkBtn: { alignSelf: "center", paddingVertical: 8 },
  linkBtnDisabled: { opacity: 0.5 },
  linkText: { color: Colors.secondary, fontSize: 13, fontWeight: "600" as const },
  verifiedBanner: {
    backgroundColor: "rgba(42,157,143,0.15)",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.secondary,
    marginBottom: 8,
  },
  verifiedText: { color: Colors.secondary, fontSize: 13, fontWeight: "600" as const },
  idCardRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  idSlot: { flex: 1 },
  idSlotLabel: { fontSize: 12, color: Colors.textMuted, marginBottom: 6, fontWeight: "600" as const },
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
  idEmptyText: { color: Colors.textMuted, fontSize: 12, fontWeight: "600" as const },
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
  idPreviewBtnText: { fontSize: 12, fontWeight: "600" as const, color: Colors.text },
  idRetakeBtn: { backgroundColor: "rgba(42,157,143,0.12)" },
  idRetakeBtnText: { fontSize: 12, fontWeight: "600" as const, color: Colors.secondary },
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
  faceEmptyText: { color: Colors.textMuted, fontSize: 14, fontWeight: "600" as const },
  button: {
    backgroundColor: Colors.secondary,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 16,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" as const },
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
  captureTitle: { color: "#fff", fontSize: 18, fontWeight: "700" as const, marginTop: 60 },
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
  faceHint: { color: "#fff", fontSize: 14, marginTop: 20, fontWeight: "600" as const },
  progressContainer: { width: 240, marginTop: 10, alignItems: "center" },
  progressBar: { height: 8, backgroundColor: "#00C897", borderRadius: 4, alignSelf: "stretch" },
  progressText: { color: "#fff", fontSize: 12, marginTop: 8, fontWeight: "600" as const },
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
