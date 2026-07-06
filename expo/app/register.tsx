/**
 * Register screen — complete multi-stage wizard:
 *   Stage 1 "info"      → fill in personal details + ID card photos
 *   Stage 2 "face"      → 3-step face capture (front / left / right) with per-step quality check
 *   Stage 3 "review"    → inspect all 3 face photos, retake any individually
 *   Stage 4 "submitting" → upload everything in one FormData request
 *   Stage 5 "success"   → waiting for admin approval
 */

import MLWatermark from "@/components/MLWatermark";
import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Animated,
  Image,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TextInput,
  Dimensions,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import * as ImageManipulator from "expo-image-manipulator";
import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { API } from "@/constants/api";
import {
  prepareFacePreview,
  FACE_HOLD_MS,
  FACE_CAPTURE_TICK_MS,
} from "@/utils/faceEmbedding";

const { width: SW } = Dimensions.get("window");

// ─── Face step config ─────────────────────────────────────────────────────────

type Angle = "front" | "left" | "right";

interface FaceStep {
  angle: Angle;
  field: string;
  stepLabel: string;
  title: string;
  instruction: string;
  subInstruction: string;
  arrowDir: "left" | "right" | null;
}

const FACE_STEPS: FaceStep[] = [
  {
    angle: "front", field: "photo_front", stepLabel: "1/3",
    title: "Khuôn mặt chính diện",
    instruction: "Nhìn thẳng vào camera",
    subInstruction: "Giữ đầu thẳng, đủ sáng, không che mặt",
    arrowDir: null,
  },
  {
    angle: "left", field: "photo_left", stepLabel: "2/3",
    title: "Khuôn mặt quay trái",
    instruction: "Quay đầu sang TRÁI nhẹ",
    subInstruction: "Khoảng 15–20°, không quay quá nhiều",
    arrowDir: "left",
  },
  {
    angle: "right", field: "photo_right", stepLabel: "3/3",
    title: "Khuôn mặt quay phải",
    instruction: "Quay đầu sang PHẢI nhẹ",
    subInstruction: "Khoảng 15–20°, không quay quá nhiều",
    arrowDir: "right",
  },
];

// ─── Validation helpers ───────────────────────────────────────────────────────

const isValidPhone    = (v: string) => /^[0-9]{10}$/.test(v.trim());
const isValidIdCard   = (v: string) => /^[0-9]{12}$/.test(v.trim());
const isValidPassword = (v: string) => v.length >= 6;
const isValidEmail    = (v: string) => !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

// ─── Types ────────────────────────────────────────────────────────────────────

type AppStage = "info" | "face" | "review" | "submitting" | "success";
type IdCaptureMode = "id-front" | "id-back" | "avatar" | null;
type FaceMode = "camera" | "preview" | "validating";

// ─── Component ────────────────────────────────────────────────────────────────

export default function RegisterScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();

  // ── App stage ────────────────────────────────────────────────────────────────
  const [stage, setStage] = useState<AppStage>("info");

  // ── Info form ────────────────────────────────────────────────────────────────
  const [fullName,        setFullName]        = useState("");
  const [phone,           setPhone]           = useState("");
  const [email,           setEmail]           = useState("");
  const [idCard,          setIdCard]          = useState("");
  const [password,        setPassword]        = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword,    setShowPassword]    = useState(false);
  const [avatarPhoto,     setAvatarPhoto]     = useState<string | null>(null);
  const [idCardFront,     setIdCardFront]     = useState<string | null>(null);
  const [idCardBack,      setIdCardBack]      = useState<string | null>(null);
  const [idCaptureMode,   setIdCaptureMode]   = useState<IdCaptureMode>(null);
  const [idPreviewUri,    setIdPreviewUri]    = useState<string | null>(null);

  // ── Face wizard ───────────────────────────────────────────────────────────────
  const [faceStepIdx,  setFaceStepIdx]  = useState(0);
  const [faceMode,     setFaceMode]     = useState<FaceMode>("camera");
  const [facePhotos,   setFacePhotos]   = useState<(string | null)[]>([null, null, null]);
  const [faceErrors,   setFaceErrors]   = useState<(string | null)[]>([null, null, null]);
  const [submitError,  setSubmitError]  = useState<string | null>(null);

  // ── Camera ────────────────────────────────────────────────────────────────────
  const cameraRef   = useRef<CameraView>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [holdMs,      setHoldMs]      = useState(0);
  const [autoActive,  setAutoActive]  = useState(true);
  const progressAnim = useRef(new Animated.Value(0)).current;

  const faceStep = FACE_STEPS[faceStepIdx];

  // ─── Auto-capture timer ───────────────────────────────────────────────────────

  const takeFacePicture = useCallback(async () => {
    if (!cameraRef.current || !cameraReady) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85, skipProcessing: false });
      if (!photo?.uri) return;
      const preview = await prepareFacePreview(photo.uri);
      if (!preview) {
        Alert.alert("Lỗi", "Không thể xử lý ảnh, vui lòng thử lại.");
        return;
      }
      setAutoActive(false);
      setHoldMs(0);
      progressAnim.setValue(0);
      const next = [...facePhotos];
      next[faceStepIdx] = preview;
      setFacePhotos(next);
      setFaceErrors((prev) => { const e = [...prev]; e[faceStepIdx] = null; return e; });
      setFaceMode("preview");
    } catch (e) {
      console.error("takeFacePicture error:", e);
      Alert.alert("Lỗi", "Không thể chụp ảnh.");
    }
  }, [cameraReady, faceStepIdx, facePhotos, progressAnim]);

  useEffect(() => {
    if (stage !== "face" || faceMode !== "camera") {
      progressAnim.setValue(0);
      setHoldMs(0);
      return;
    }
    if (!autoActive) return;

    progressAnim.setValue(0);
    Animated.timing(progressAnim, {
      toValue: 1,
      duration: FACE_HOLD_MS,
      useNativeDriver: false,
    }).start();

    const timer = setInterval(() => {
      setHoldMs((prev) => {
        const next = prev + FACE_CAPTURE_TICK_MS;
        if (next >= FACE_HOLD_MS) {
          takeFacePicture();
          return 0;
        }
        return next;
      });
    }, FACE_CAPTURE_TICK_MS);

    return () => clearInterval(timer);
  }, [stage, faceMode, autoActive, takeFacePicture, progressAnim]);

  // Reset auto-capture when step changes
  useEffect(() => {
    if (stage === "face" && faceMode === "camera") {
      setAutoActive(true);
      setHoldMs(0);
    }
  }, [faceStepIdx, stage]);

  // ─── Info stage validation + transition ───────────────────────────────────────

  const proceedToFace = async () => {
    if (!fullName.trim())               return Alert.alert("Thiếu thông tin", "Vui lòng nhập họ và tên.");
    if (!isValidPhone(phone))           return Alert.alert("Thiếu thông tin", "Số điện thoại phải có đúng 10 số.");
    if (!isValidIdCard(idCard))         return Alert.alert("Thiếu thông tin", "Số CCCD phải có đúng 12 số.");
    if (!isValidEmail(email))           return Alert.alert("Thiếu thông tin", "Email không đúng định dạng.");
    if (!isValidPassword(password))     return Alert.alert("Thiếu thông tin", "Mật khẩu phải có ít nhất 6 ký tự.");
    if (password !== confirmPassword)   return Alert.alert("Thiếu thông tin", "Mật khẩu xác nhận không khớp.");
    if (!avatarPhoto)                   return Alert.alert("Thiếu thông tin", "Vui lòng chụp ảnh cá nhân (ảnh đại diện).");
    if (!idCardFront || !idCardBack)    return Alert.alert("Thiếu thông tin", "Vui lòng chụp ảnh CCCD cả mặt trước và mặt sau.");

    const camPerm = permission?.granted ? permission : await requestPermission();
    if (!camPerm?.granted) {
      Alert.alert("Cần quyền camera", "Ứng dụng cần quyền camera để chụp ảnh khuôn mặt.");
      return;
    }
    setFaceStepIdx(0);
    setFacePhotos([null, null, null]);
    setFaceErrors([null, null, null]);
    setFaceMode("camera");
    setAutoActive(true);
    setCameraReady(false);
    setStage("face");
  };

  // ─── ID photo capture ─────────────────────────────────────────────────────────

  const openIdCamera = async (mode: IdCaptureMode) => {
    const perm = permission?.granted ? permission : await requestPermission();
    if (!perm?.granted) {
      Alert.alert("Cần quyền camera", "Vui lòng cấp quyền truy cập camera.");
      return;
    }
    setIdCaptureMode(mode);
  };

  const takeIdPicture = useCallback(async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      if (!photo?.uri) return;
      if (idCaptureMode === "avatar") {
        const preview = await prepareFacePreview(photo.uri);
        if (preview) setAvatarPhoto(preview);
      } else {
        const compressed = await ImageManipulator.manipulateAsync(
          photo.uri,
          [{ resize: { width: 960 } }],
          { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG }
        );
        if (idCaptureMode === "id-front") setIdCardFront(compressed.uri);
        else setIdCardBack(compressed.uri);
      }
      setIdCaptureMode(null);
    } catch {
      Alert.alert("Lỗi", "Không thể chụp ảnh.");
    }
  }, [idCaptureMode]);

  // ─── Face step: validate quality with server ──────────────────────────────────

  const confirmFacePhoto = async () => {
    const photoUri = facePhotos[faceStepIdx];
    if (!photoUri) return;
    setFaceMode("validating");
    setFaceErrors((prev) => { const e = [...prev]; e[faceStepIdx] = null; return e; });

    try {
      const formData = new FormData();
      formData.append("photo", { uri: photoUri, name: "face.jpg", type: "image/jpeg" } as any);
      formData.append("angle", faceStep.angle);

      const res = await fetch(API.AUTH.VALIDATE_FACE_QUALITY, {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.ok) {
        // Quality OK → advance
        if (faceStepIdx < FACE_STEPS.length - 1) {
          setFaceStepIdx(faceStepIdx + 1);
          setFaceMode("camera");
          setAutoActive(true);
        } else {
          setStage("review");
        }
      } else {
        const errMsg = data?.error || "Ảnh chưa đạt yêu cầu. Vui lòng chụp lại.";
        setFaceErrors((prev) => { const e = [...prev]; e[faceStepIdx] = errMsg; return e; });
        setFaceMode("preview"); // stay on preview, user can retake
      }
    } catch (e: any) {
      setFaceErrors((prev) => {
        const err = [...prev];
        err[faceStepIdx] = e?.message || "Lỗi kết nối. Vui lòng thử lại.";
        return err;
      });
      setFaceMode("preview");
    }
  };

  const retakeFaceStep = (idx: number = faceStepIdx) => {
    setFacePhotos((prev) => { const p = [...prev]; p[idx] = null; return p; });
    setFaceErrors((prev) => { const e = [...prev]; e[idx] = null; return e; });
    setFaceStepIdx(idx);
    setFaceMode("camera");
    setAutoActive(true);
    setCameraReady(false);
  };

  // ─── Final submission ─────────────────────────────────────────────────────────

  const submitRegistration = async () => {
    if (!facePhotos.every(Boolean) || !avatarPhoto) return;
    setStage("submitting");
    setSubmitError(null);

    try {
      const formData = new FormData();
      formData.append("fullName", fullName.trim());
      formData.append("phone",    phone.trim());
      formData.append("idCard",   idCard.trim());
      if (email.trim()) formData.append("email", email.trim().toLowerCase());
      formData.append("password", password);

      const mkFile = (uri: string, name: string) =>
        ({ uri, name, type: "image/jpeg" }) as unknown as Blob;

      formData.append("facePhoto",   mkFile(avatarPhoto!, `avatar_${Date.now()}.jpg`));
      formData.append("idCardFront", mkFile(idCardFront!, `idFront_${Date.now()}.jpg`));
      formData.append("idCardBack",  mkFile(idCardBack!,  `idBack_${Date.now()}.jpg`));

      FACE_STEPS.forEach((s, i) => {
        formData.append(s.field, mkFile(facePhotos[i]!, `${s.field}_${Date.now()}.jpg`));
      });

      const res = await fetch(API.AUTH.REGISTER_WITH_IMAGES, {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setStage("success");
        return;
      }

      // Server rejected a specific face photo → jump to that step
      const failedAngle: Angle | undefined = data?.failedAngle;
      const failedIdx = failedAngle ? FACE_STEPS.findIndex((s) => s.angle === failedAngle) : -1;

      if (failedIdx >= 0) {
        setSubmitError(data?.error || "Ảnh khuôn mặt không đạt. Vui lòng chụp lại.");
        retakeFaceStep(failedIdx);
        setStage("face");
      } else {
        setSubmitError(data?.error || "Đăng ký thất bại. Vui lòng thử lại.");
        setStage("review");
      }
    } catch (e: any) {
      setSubmitError(e?.message || "Lỗi kết nối. Vui lòng thử lại.");
      setStage("review");
    }
  };

  // ─── Render: success ──────────────────────────────────────────────────────────

  if (stage === "success") {
    return (
      <View style={[s.root, s.center]}>
        <MLWatermark />
        <View style={s.successRing}>
          <Ionicons name="checkmark" size={56} color="#fff" />
        </View>
        <Text style={s.successTitle}>Đăng ký thành công!</Text>
        <Text style={s.successBody}>
          Tài khoản của bạn đang chờ Admin xét duyệt.{"\n"}
          Bạn sẽ nhận thông báo khi được duyệt.
        </Text>
        <TouchableOpacity style={s.btnPrimary} onPress={() => router.replace("/login")}>
          <Text style={s.btnPrimaryTxt}>Về trang đăng nhập</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ─── Render: submitting ───────────────────────────────────────────────────────

  if (stage === "submitting") {
    return (
      <View style={[s.root, s.center]}>
        <MLWatermark />
        <ActivityIndicator size="large" color={Colors.secondary} />
        <Text style={s.uploadTitle}>Đang gửi hồ sơ đăng ký...</Text>
        <Text style={s.uploadSub}>Vui lòng không tắt ứng dụng</Text>
      </View>
    );
  }

  // ─── Render: review ───────────────────────────────────────────────────────────

  if (stage === "review") {
    const allReady = facePhotos.every(Boolean) && !!avatarPhoto;
    return (
      <View style={[s.root, { backgroundColor: Colors.background }]}>
        <MLWatermark />
        <View style={s.reviewHeader}>
          <TouchableOpacity style={s.iconBtnLight} onPress={() => { retakeFaceStep(2); setStage("face"); }}>
            <Ionicons name="arrow-back" size={22} color={Colors.text} />
          </TouchableOpacity>
          <Text style={s.reviewTitle}>Xác nhận hồ sơ đăng ký</Text>
          <View style={{ width: 38 }} />
        </View>

        <ScrollView contentContainerStyle={s.reviewBody}>

          {/* Avatar preview */}
          <View style={s.reviewAvatarRow}>
            <TouchableOpacity
              style={s.reviewAvatarWrap}
              onPress={() => openIdCamera("avatar")}
              activeOpacity={0.8}
            >
              {avatarPhoto ? (
                <Image source={{ uri: avatarPhoto }} style={s.reviewAvatarImg} resizeMode="cover" />
              ) : (
                <View style={s.reviewAvatarEmpty}>
                  <Ionicons name="person-outline" size={36} color={Colors.textMuted} />
                </View>
              )}
              <View style={s.reviewAvatarBadge}>
                <Ionicons name="camera-reverse-outline" size={14} color="#fff" />
              </View>
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={s.reviewAvatarLabel}>Ảnh cá nhân (đại diện)</Text>
              <Text style={s.reviewAvatarHint}>Nhấn để chụp lại</Text>
            </View>
          </View>

          {/* Face recognition thumbnails */}
          <Text style={s.reviewSectionLabel}>Ảnh khuôn mặt nhận diện</Text>
          <Text style={s.reviewHint}>Nhấn vào ảnh để chụp lại.</Text>

          <View style={s.thumbRow}>
            {FACE_STEPS.map((step, i) => (
              <TouchableOpacity
                key={step.angle}
                style={s.thumbCard}
                onPress={() => { retakeFaceStep(i); setStage("face"); }}
                activeOpacity={0.8}
              >
                {facePhotos[i] ? (
                  <Image source={{ uri: facePhotos[i]! }} style={s.thumbImg} resizeMode="cover" />
                ) : (
                  <View style={s.thumbEmpty}>
                    <Ionicons name="camera-outline" size={28} color={Colors.textMuted} />
                  </View>
                )}
                <View style={s.thumbFooter}>
                  <Ionicons
                    name={facePhotos[i] ? "checkmark-circle" : "ellipse-outline"}
                    size={14}
                    color={facePhotos[i] ? Colors.secondary : Colors.textMuted}
                  />
                  <Text style={s.thumbLabel}>
                    {step.angle === "front" ? "Thẳng" : step.angle === "left" ? "Trái" : "Phải"}
                  </Text>
                </View>
                <View style={s.thumbBadge}>
                  <Text style={s.thumbBadgeTxt}>{step.stepLabel}</Text>
                </View>
                <View style={s.thumbRetakeHint}>
                  <Ionicons name="camera-reverse-outline" size={12} color="rgba(255,255,255,0.8)" />
                </View>
              </TouchableOpacity>
            ))}
          </View>

          {submitError && (
            <View style={s.errorBox}>
              <Ionicons name="warning-outline" size={18} color={Colors.warning} />
              <Text style={s.errorTxt}>{submitError}</Text>
            </View>
          )}

          <TouchableOpacity
            style={[s.btnSubmit, !allReady && s.btnDisabled]}
            onPress={submitRegistration}
            disabled={!allReady}
          >
            <Ionicons name="person-add-outline" size={22} color="#fff" />
            <Text style={s.btnSubmitTxt}>Tạo tài khoản</Text>
          </TouchableOpacity>

          {!allReady && (
            <Text style={s.missingHint}>Cần ảnh cá nhân và đủ 3 ảnh khuôn mặt</Text>
          )}

          <View style={s.infoSummary}>
            <Text style={s.infoSummaryTitle}>Thông tin đăng ký</Text>
            <SummaryRow label="Họ tên"   value={fullName.trim()} />
            <SummaryRow label="SĐT"      value={phone.trim()} />
            <SummaryRow label="CCCD"     value={idCard.trim()} />
            {email.trim() ? <SummaryRow label="Email" value={email.trim()} /> : null}
          </View>
        </ScrollView>
      </View>
    );
  }

  // ─── Render: face stage ───────────────────────────────────────────────────────

  if (stage === "face") {
    const secsLeft = Math.max(0, Math.ceil((FACE_HOLD_MS - holdMs) / 1000));
    const currentPhoto = facePhotos[faceStepIdx];
    const currentError = faceErrors[faceStepIdx];
    const isValidating = faceMode === "validating";

    return (
      <View style={s.root}>
        <MLWatermark />
        {/* Camera (always mounted, hidden by preview scrim when in preview mode) */}
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="front"
          onCameraReady={() => setCameraReady(true)}
          ref={cameraRef}
        />

        {/* Preview image shown on top of camera in preview/validating mode */}
        {(faceMode === "preview" || faceMode === "validating") && currentPhoto && (
          <Image source={{ uri: currentPhoto }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        )}

        {/* Overlay */}
        <View style={s.faceOverlay}>
          {/* Header */}
          <View style={s.camHeader}>
            <TouchableOpacity
              style={s.iconBtn}
              onPress={() => {
                if (faceStepIdx === 0) { setStage("info"); setIdCaptureMode(null); }
                else { retakeFaceStep(faceStepIdx - 1); }
              }}
            >
              <Ionicons name="arrow-back" size={22} color="#fff" />
            </TouchableOpacity>
            <Text style={s.camHeaderTxt}>{faceStep.title}</Text>
            <Text style={s.stepBadge}>{faceStep.stepLabel}</Text>
          </View>

          {/* Step progress pills */}
          <View style={s.pillsRow}>
            {FACE_STEPS.map((_, i) => (
              <View
                key={i}
                style={[
                  s.pill,
                  i === faceStepIdx && s.pillActive,
                  !!facePhotos[i] && i !== faceStepIdx && s.pillDone,
                ]}
              >
                {facePhotos[i] && i !== faceStepIdx ? (
                  <Ionicons name="checkmark" size={12} color="#fff" />
                ) : (
                  <Text style={[s.pillTxt, i === faceStepIdx && s.pillTxtActive]}>{i + 1}</Text>
                )}
              </View>
            ))}
          </View>

          {/* Arrow direction guide */}
          {faceStep.arrowDir && faceMode === "camera" && (
            <View style={s.arrowBadge}>
              <Ionicons
                name={faceStep.arrowDir === "left" ? "arrow-back-circle" : "arrow-forward-circle"}
                size={42}
                color={Colors.secondary}
              />
              <Text style={s.arrowTxt}>
                {faceStep.arrowDir === "left" ? "← TRÁI" : "PHẢI →"}
              </Text>
            </View>
          )}

          {/* Face oval (shown in camera mode) */}
          {faceMode === "camera" && (
            <View style={s.ovalWrap} pointerEvents="none">
              <View style={s.oval}>
                <View style={[s.corner, s.cTL]} />
                <View style={[s.corner, s.cTR]} />
                <View style={[s.corner, s.cBL]} />
                <View style={[s.corner, s.cBR]} />
              </View>
            </View>
          )}

          {/* Instruction or error */}
          <View style={s.instructionArea}>
            {currentError ? (
              <View style={s.errorBox}>
                <Ionicons name="warning-outline" size={18} color={Colors.warning} />
                <Text style={s.errorTxt}>{currentError}</Text>
              </View>
            ) : (
              <>
                <Text style={s.instructionMain}>{faceStep.instruction}</Text>
                <Text style={s.instructionSub}>{faceStep.subInstruction}</Text>
              </>
            )}
          </View>

          {/* Bottom controls */}
          <View style={s.faceBottom}>
            {faceMode === "camera" ? (
              <>
                <TouchableOpacity
                  style={[s.shutterBtn, !cameraReady && { opacity: 0.4 }]}
                  onPress={takeFacePicture}
                  disabled={!cameraReady}
                >
                  <View style={s.shutterInner} />
                </TouchableOpacity>
                <View style={s.progressTrack}>
                  <Animated.View
                    style={[s.progressFill, {
                      width: progressAnim.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
                    }]}
                  />
                </View>
                <Text style={s.countdownTxt}>
                  {autoActive && secsLeft > 0 ? `Tự động chụp sau ${secsLeft}s` : "Nhấn nút để chụp"}
                </Text>
              </>
            ) : (
              /* Preview mode buttons */
              <View style={s.previewBtnRow}>
                <TouchableOpacity
                  style={s.btnRetake}
                  onPress={() => retakeFaceStep()}
                  disabled={isValidating}
                >
                  <Ionicons name="camera-reverse-outline" size={20} color="#fff" />
                  <Text style={s.btnSecTxt}>Chụp lại</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[s.btnConfirm, isValidating && { opacity: 0.7 }]}
                  onPress={confirmFacePhoto}
                  disabled={isValidating}
                >
                  {isValidating ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <>
                      <Ionicons
                        name={faceStepIdx < FACE_STEPS.length - 1 ? "arrow-forward-circle" : "checkmark-circle"}
                        size={20}
                        color="#fff"
                      />
                      <Text style={s.btnPriTxt}>
                        {faceStepIdx < FACE_STEPS.length - 1 ? "Tiếp theo" : "Hoàn thành"}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </View>
    );
  }

  // ─── Render: info stage — ID camera overlay ───────────────────────────────────

  if (idCaptureMode) {
    const isAvatar = idCaptureMode === "avatar";
    return (
      <View style={s.root}>
        <CameraView
          style={StyleSheet.absoluteFill}
          ref={cameraRef}
          facing={isAvatar ? "front" : "back"}
        />
        <View style={s.idCamOverlay}>
          <TouchableOpacity style={s.idCamBack} onPress={() => setIdCaptureMode(null)}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
            <Text style={s.idCamBackTxt}>Quay lại</Text>
          </TouchableOpacity>
          <Text style={s.idCamTitle}>
            {isAvatar
              ? "Chụp ảnh cá nhân"
              : idCaptureMode === "id-front" ? "Chụp CCCD mặt trước" : "Chụp CCCD mặt sau"}
          </Text>
          {isAvatar ? (
            /* Portrait oval guide for avatar */
            <View style={s.avatarOvalWrap}>
              <View style={s.avatarOval}>
                <View style={[s.corner, s.cTL]} />
                <View style={[s.corner, s.cTR]} />
                <View style={[s.corner, s.cBL]} />
                <View style={[s.corner, s.cBR]} />
              </View>
            </View>
          ) : (
            /* Landscape ID card frame */
            <View style={s.idFrame}>
              <View style={[s.idCorner, s.cTL]} />
              <View style={[s.idCorner, s.cTR]} />
              <View style={[s.idCorner, s.cBL]} />
              <View style={[s.idCorner, s.cBR]} />
            </View>
          )}
          <Text style={s.idCamHint}>
            {isAvatar
              ? "Nhìn thẳng vào camera, khuôn mặt rõ và đủ sáng"
              : "Đặt CCCD vào khung, chụp rõ, không bị mờ"}
          </Text>
          <TouchableOpacity style={s.shutterBtn} onPress={takeIdPicture}>
            <View style={s.shutterInner} />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ─── Render: info stage — full-screen image preview ──────────────────────────

  if (idPreviewUri) {
    return (
      <View style={[s.root, { backgroundColor: "#000" }]}>
        <TouchableOpacity style={s.previewClose} onPress={() => setIdPreviewUri(null)}>
          <Ionicons name="close" size={28} color="#fff" />
        </TouchableOpacity>
        <Image source={{ uri: idPreviewUri }} style={s.previewFullImg} resizeMode="contain" />
      </View>
    );
  }

  // ─── Render: info stage — main form (sticky header + grouped card sections) ──

  return (
    <View style={s.infoRoot}>
      <MLWatermark />

      {/* STICKY header — outside ScrollView */}
      <LinearGradient
        colors={Colors.gradientSecondary}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={s.stickyHeader}
      >
        <View style={s.headerRow}>
          <TouchableOpacity style={s.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1, alignItems: "center" }}>
            <Text style={s.headerTitle}>Đăng ký tài khoản</Text>
            <Text style={s.headerSub}>BaoVe360 · Bước 1/3</Text>
          </View>
          <View style={{ width: 38 }} />
        </View>

        {/* Step pills */}
        <View style={s.stepsRow}>
          {["Thông tin", "Khuôn mặt", "Hoàn tất"].map((label, i) => (
            <React.Fragment key={i}>
              <View style={s.stepItem}>
                <View style={[s.stepCircle, i === 0 && s.stepCircleActive]}>
                  <Text style={[s.stepNum, i === 0 && s.stepNumActive]}>{i + 1}</Text>
                </View>
                <Text style={[s.stepLbl, i === 0 && s.stepLblActive]}>{label}</Text>
              </View>
              {i < 2 && <View style={s.stepLine} />}
            </React.Fragment>
          ))}
        </View>
      </LinearGradient>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={s.formScroll}
          keyboardShouldPersistTaps="handled"
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          {/* Section 1 — Personal info */}
          <Text style={s.sectionHdr}>THÔNG TIN CÁ NHÂN</Text>
          <View style={s.sectionCard}>
            <FormField
              label="Họ và tên *"
              icon="person-outline"
              value={fullName}
              onChangeText={setFullName}
              placeholder="Nhập họ và tên đầy đủ"
            />
            <View style={s.fieldDivider} />
            <FormField
              label="Số CCCD (12 số) *"
              icon="card-outline"
              value={idCard}
              onChangeText={setIdCard}
              placeholder="Nhập số CCCD"
              keyboardType="number-pad"
              maxLength={12}
            />
            <View style={s.fieldDivider} />
            <FormField
              label="Số điện thoại (10 số) *"
              icon="call-outline"
              value={phone}
              onChangeText={setPhone}
              placeholder="Nhập số điện thoại"
              keyboardType="phone-pad"
              maxLength={10}
            />
            <View style={s.fieldDivider} />
            <FormField
              label="Email (tùy chọn)"
              icon="mail-outline"
              value={email}
              onChangeText={setEmail}
              placeholder="example@gmail.com"
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </View>

          {/* Section 2 — Password */}
          <Text style={s.sectionHdr}>BẢO MẬT</Text>
          <View style={s.sectionCard}>
            <FormField
              label="Mật khẩu (ít nhất 6 ký tự) *"
              icon="lock-closed-outline"
              value={password}
              onChangeText={setPassword}
              placeholder="Nhập mật khẩu"
              secureTextEntry={!showPassword}
              rightIcon={showPassword ? "eye-off-outline" : "eye-outline"}
              onRightIconPress={() => setShowPassword(!showPassword)}
            />
            <View style={s.fieldDivider} />
            <FormField
              label="Xác nhận mật khẩu *"
              icon="lock-closed-outline"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Nhập lại mật khẩu"
              secureTextEntry={!showPassword}
            />
          </View>

          {/* Section 3 — Avatar */}
          <Text style={s.sectionHdr}>ẢNH CÁ NHÂN *</Text>
          <TouchableOpacity
            style={s.avatarPickerBtn}
            onPress={() => openIdCamera("avatar")}
            activeOpacity={0.85}
          >
            {avatarPhoto ? (
              <View style={s.avatarPickerHasPhoto}>
                <Image source={{ uri: avatarPhoto }} style={s.avatarPickerImg} resizeMode="cover" />
                <View style={s.avatarPickerOverlay}>
                  <Ionicons name="camera-reverse-outline" size={22} color="#fff" />
                  <Text style={s.avatarPickerOverlayTxt}>Chụp lại</Text>
                </View>
              </View>
            ) : (
              <View style={s.avatarPickerEmpty}>
                <View style={s.avatarPickerIcon}>
                  <Ionicons name="person-circle-outline" size={52} color={Colors.secondary} />
                </View>
                <Text style={s.avatarPickerTxt}>Chụp ảnh cá nhân</Text>
                <Text style={s.avatarPickerSub}>Ảnh rõ mặt, đủ sáng</Text>
              </View>
            )}
          </TouchableOpacity>

          {/* Section 4 — ID cards */}
          <Text style={s.sectionHdr}>ẢNH CCCD *</Text>
          <View style={s.idRow}>
            <IdPhotoCard
              label="Mặt trước"
              uri={idCardFront}
              onCapture={() => openIdCamera("id-front")}
              onPreview={() => idCardFront && setIdPreviewUri(idCardFront)}
            />
            <IdPhotoCard
              label="Mặt sau"
              uri={idCardBack}
              onCapture={() => openIdCamera("id-back")}
              onPreview={() => idCardBack && setIdPreviewUri(idCardBack)}
            />
          </View>

          {/* Face registration hint */}
          <View style={s.faceHintBox}>
            <Ionicons name="scan-outline" size={28} color={Colors.secondary} />
            <View style={{ flex: 1 }}>
              <Text style={s.faceHintTitle}>Bước tiếp theo: Đăng ký khuôn mặt</Text>
              <Text style={s.faceHintBody}>
                Bạn sẽ chụp 3 góc khuôn mặt (thẳng, trái, phải) để hệ thống nhận diện chính xác khi chấm công.
              </Text>
            </View>
          </View>

          {/* Continue button */}
          <TouchableOpacity style={s.btnContinue} onPress={proceedToFace}>
            <Text style={s.btnContinueTxt}>Tiếp tục → Đăng ký khuôn mặt</Text>
            <Ionicons name="arrow-forward" size={20} color="#fff" />
          </TouchableOpacity>

          <Text style={s.formNote}>
            Admin sẽ xét duyệt hồ sơ sau khi bạn hoàn thành đăng ký.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function FormField({
  label, icon, value, onChangeText, placeholder,
  keyboardType, maxLength, secureTextEntry, autoCapitalize,
  rightIcon, onRightIconPress,
}: {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  keyboardType?: any;
  maxLength?: number;
  secureTextEntry?: boolean;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  rightIcon?: React.ComponentProps<typeof Ionicons>["name"];
  onRightIconPress?: () => void;
}) {
  return (
    <View style={s.fieldWrap}>
      <Text style={s.fieldLabel}>{label}</Text>
      <View style={s.fieldRow}>
        <Ionicons name={icon} size={18} color={Colors.textMuted} style={s.fieldIcon} />
        <TextInput
          style={s.fieldInput}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={Colors.textMuted}
          keyboardType={keyboardType}
          maxLength={maxLength}
          secureTextEntry={secureTextEntry}
          autoCapitalize={autoCapitalize ?? "words"}
          autoCorrect={false}
        />
        {rightIcon && onRightIconPress && (
          <TouchableOpacity onPress={onRightIconPress} style={{ paddingHorizontal: 6 }}>
            <Ionicons name={rightIcon} size={20} color={Colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

function IdPhotoCard({
  label, uri, onCapture, onPreview,
}: {
  label: string;
  uri: string | null;
  onCapture: () => void;
  onPreview: () => void;
}) {
  return (
    <View style={s.idCard}>
      <Text style={s.idCardLabel}>{label}</Text>
      {uri ? (
        <View style={s.idCardDone}>
          <Image source={{ uri }} style={s.idCardImg} resizeMode="cover" />
          <View style={s.idCardActions}>
            <TouchableOpacity style={s.idActionBtn} onPress={onPreview}>
              <Text style={s.idActionTxt}>Xem</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.idActionBtn, s.idRetakeBtn]} onPress={onCapture}>
              <Text style={[s.idActionTxt, { color: Colors.secondary }]}>Chụp lại</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <TouchableOpacity style={s.idCardEmpty} onPress={onCapture} activeOpacity={0.8}>
          <Ionicons name="camera-outline" size={26} color={Colors.secondary} />
          <Text style={s.idCardEmptyTxt}>Chụp ảnh</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.summaryRow}>
      <Text style={s.summaryLabel}>{label}</Text>
      <Text style={s.summaryValue}>{value}</Text>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const OVAL_W = Math.round(SW * 0.56);
const OVAL_H = Math.round(OVAL_W * 1.32);

const s = StyleSheet.create({
  // Camera stages use dark root; success/submitting override via s.center bg
  root:   { flex: 1, backgroundColor: "#000" },
  center: { justifyContent: "center", alignItems: "center", padding: 28, gap: 16, backgroundColor: Colors.background },

  // ── Info stage root (sticky header layout) ──────────────────────────────────
  infoRoot: { flex: 1, backgroundColor: Colors.background },

  // ── Sticky header ───────────────────────────────────────────────────────────
  stickyHeader: {
    paddingTop: Platform.OS === "ios" ? 52 : 36,
    paddingBottom: 16,
    paddingHorizontal: Spacing.md,
  },
  headerRow: {
    flexDirection: "row", alignItems: "center", marginBottom: 16,
  },
  backBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center", justifyContent: "center",
  },
  headerTitle: { color: "#fff", fontSize: 17, fontWeight: "700" },
  headerSub:   { color: "rgba(255,255,255,0.75)", fontSize: 11, marginTop: 1 },

  // ── Step progress ───────────────────────────────────────────────────────────
  stepsRow: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: Spacing.sm, paddingBottom: 4,
  },
  stepItem: { alignItems: "center", gap: 4 },
  stepCircle: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.2)", borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    alignItems: "center", justifyContent: "center",
  },
  stepCircleActive: { backgroundColor: "#fff", borderColor: "#fff" },
  stepNum:          { color: "rgba(255,255,255,0.7)", fontSize: 12, fontWeight: "700" },
  stepNumActive:    { color: Colors.secondary },
  stepLbl:          { color: "rgba(255,255,255,0.6)", fontSize: 10, fontWeight: "500" },
  stepLblActive:    { color: "#fff", fontWeight: "700" },
  stepLine:         { flex: 1, height: 1.5, backgroundColor: "rgba(255,255,255,0.3)", marginBottom: 16 },

  // ── Form scroll ─────────────────────────────────────────────────────────────
  formScroll: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xxl,
    gap: 4,
  },

  // ── Section headers + cards ─────────────────────────────────────────────────
  sectionHdr: {
    fontSize: 11, fontWeight: "700", color: Colors.textMuted,
    textTransform: "uppercase", letterSpacing: 1,
    marginTop: Spacing.lg, marginBottom: Spacing.xs,
    paddingHorizontal: 4,
  },
  sectionCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: "hidden",
    ...Shadow.sm,
  },
  fieldDivider: { height: 1, backgroundColor: Colors.divider, marginHorizontal: Spacing.md },

  // ── Form fields (card context — no individual box border) ───────────────────
  fieldWrap:  { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  fieldLabel: { fontSize: 11, fontWeight: "600", color: Colors.textMuted, marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.3 },
  fieldRow:   { flexDirection: "row", alignItems: "center" },
  fieldIcon:  { marginRight: 8 },
  fieldInput: { flex: 1, paddingVertical: 8, color: Colors.text, fontSize: 15 },

  // ── ID cards ────────────────────────────────────────────────────────────────
  idRow:    { flexDirection: "row", gap: 10 },
  idCard:   { flex: 1 },
  idCardLabel: { fontSize: 11, color: Colors.textMuted, fontWeight: "600", marginBottom: 6 },
  idCardEmpty: {
    height: 120, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Colors.border,
    borderStyle: "dashed", backgroundColor: Colors.surface,
    alignItems: "center", justifyContent: "center", gap: 6,
  },
  idCardEmptyTxt: { color: Colors.textMuted, fontSize: 12, fontWeight: "600" },
  idCardDone: { borderRadius: Radius.md, overflow: "hidden", borderWidth: 1, borderColor: Colors.secondary },
  idCardImg: { width: "100%", aspectRatio: 280 / 160 },
  idCardActions: { flexDirection: "row", gap: 4, padding: 4 },
  idActionBtn: { flex: 1, paddingVertical: 7, alignItems: "center", borderRadius: Radius.sm, backgroundColor: Colors.surface },
  idRetakeBtn: { backgroundColor: Colors.secondaryLight },
  idActionTxt: { fontSize: 11, fontWeight: "700", color: Colors.text },

  // ── Face registration hint ──────────────────────────────────────────────────
  faceHintBox: {
    flexDirection: "row", gap: 14, alignItems: "flex-start",
    backgroundColor: Colors.secondaryLight, borderRadius: Radius.md, padding: 14,
    borderWidth: 1, borderColor: "rgba(79,70,229,0.2)", marginTop: 22,
  },
  faceHintTitle: { fontSize: 14, fontWeight: "700", color: Colors.text, marginBottom: 4 },
  faceHintBody:  { fontSize: 12, color: Colors.textMuted, lineHeight: 18 },

  // ── Continue button ─────────────────────────────────────────────────────────
  btnContinue: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
    backgroundColor: Colors.secondary, borderRadius: Radius.md,
    paddingVertical: 16, marginTop: 22,
    ...Shadow.secondary,
  },
  btnContinueTxt: { color: "#fff", fontSize: 16, fontWeight: "700" },
  formNote: { color: Colors.textMuted, fontSize: 12, textAlign: "center", marginTop: 14, lineHeight: 18 },

  // ── ID camera overlay ───────────────────────────────────────────────────────
  idCamOverlay: {
    ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center", justifyContent: "space-between",
    paddingTop: Platform.OS === "ios" ? 60 : 40, paddingBottom: 40, paddingHorizontal: 20,
  },
  idCamBack:    { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  idCamBackTxt: { color: "#fff", fontSize: 14 },
  idCamTitle:   { color: "#fff", fontSize: 20, fontWeight: "700" },
  idFrame: {
    width: 300, height: 190, borderRadius: 8,
    borderWidth: 2, borderColor: "rgba(255,255,255,0.3)",
    position: "relative",
  },
  idCorner: { position: "absolute", width: 28, height: 28, borderColor: Colors.secondary },
  idCamHint: { color: "rgba(255,255,255,0.8)", fontSize: 13, textAlign: "center" },

  // ── Face camera overlay ─────────────────────────────────────────────────────
  faceOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.50)",
    justifyContent: "space-between",
    paddingTop: Platform.OS === "ios" ? 52 : 36,
    paddingBottom: 36,
  },
  camHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 },
  camHeaderTxt: { color: "#fff", fontSize: 16, fontWeight: "700", flex: 1, textAlign: "center" },
  stepBadge: { color: Colors.secondary, fontWeight: "700", fontSize: 14, width: 38, textAlign: "right" },
  // Dark icon button — for use on camera overlay / dark backgrounds
  iconBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", alignItems: "center" },
  // Light icon button — for use on light backgrounds (e.g. review header)
  iconBtnLight: { width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, justifyContent: "center", alignItems: "center" },

  // ── Step pills ──────────────────────────────────────────────────────────────
  pillsRow: { flexDirection: "row", justifyContent: "center", gap: 10, marginTop: 4 },
  pill: { width: 28, height: 28, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.2)", justifyContent: "center", alignItems: "center" },
  pillActive: { backgroundColor: Colors.secondary },
  pillDone:   { backgroundColor: Colors.success },
  pillTxt: { color: "rgba(255,255,255,0.7)", fontSize: 12, fontWeight: "700" },
  pillTxtActive: { color: "#fff" },

  // ── Arrow guide ─────────────────────────────────────────────────────────────
  arrowBadge: { flexDirection: "row", alignSelf: "center", alignItems: "center", gap: 8, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 18, paddingVertical: 8, borderRadius: 24 },
  arrowTxt: { color: Colors.secondary, fontSize: 18, fontWeight: "800", letterSpacing: 1.5 },

  // ── Face oval ───────────────────────────────────────────────────────────────
  ovalWrap: { flex: 1, justifyContent: "center", alignItems: "center" },
  oval: { width: OVAL_W, height: OVAL_H, borderRadius: OVAL_W / 2, borderWidth: 2, borderColor: "rgba(255,255,255,0.3)" },
  corner: { position: "absolute", width: 34, height: 34, borderColor: Colors.secondary },
  cTL: { top: -1,    left: -1,   borderTopWidth: 4, borderLeftWidth: 4,   borderTopLeftRadius: 10 },
  cTR: { top: -1,    right: -1,  borderTopWidth: 4, borderRightWidth: 4,  borderTopRightRadius: 10 },
  cBL: { bottom: -1, left: -1,   borderBottomWidth: 4, borderLeftWidth: 4,  borderBottomLeftRadius: 10 },
  cBR: { bottom: -1, right: -1,  borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 10 },

  // ── Instruction / error ─────────────────────────────────────────────────────
  instructionArea: { alignItems: "center", paddingHorizontal: 20, gap: 4 },
  instructionMain: { color: "#fff", fontSize: 17, fontWeight: "700", textAlign: "center", backgroundColor: "rgba(0,0,0,0.5)", paddingHorizontal: 20, paddingVertical: 7, borderRadius: 20, overflow: "hidden" },
  instructionSub:  { color: "rgba(255,255,255,0.65)", fontSize: 12, textAlign: "center" },

  // ── Face bottom controls ────────────────────────────────────────────────────
  faceBottom: { alignItems: "center", paddingHorizontal: 24, gap: 10 },
  shutterBtn: {
    width: 74, height: 74, borderRadius: 37,
    borderWidth: 4, borderColor: "#fff",
    backgroundColor: "rgba(255,255,255,0.2)",
    justifyContent: "center", alignItems: "center",
  },
  shutterInner: { width: 54, height: 54, borderRadius: 27, backgroundColor: "#fff" },
  progressTrack: { width: "72%", height: 5, backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 3, overflow: "hidden" },
  progressFill:  { height: "100%", backgroundColor: Colors.secondary, borderRadius: 3 },
  countdownTxt:  { color: "rgba(255,255,255,0.6)", fontSize: 11 },

  previewBtnRow: { flexDirection: "row", gap: 14, width: "100%" },
  btnRetake: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    paddingVertical: 14, borderRadius: Radius.md,
    backgroundColor: "rgba(255,255,255,0.12)", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)",
  },
  btnConfirm: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    paddingVertical: 14, borderRadius: Radius.md, backgroundColor: Colors.secondary,
  },
  btnSecTxt: { color: "#fff", fontSize: 15, fontWeight: "600" },
  btnPriTxt: { color: "#fff", fontSize: 15, fontWeight: "700" },

  // ── Review ──────────────────────────────────────────────────────────────────
  reviewHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingTop: Platform.OS === "ios" ? 52 : 36, paddingBottom: 14,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.border,
    ...Shadow.sm,
  },
  reviewTitle: { color: Colors.text, fontSize: 17, fontWeight: "700" },
  reviewBody: { padding: 20, gap: 18, alignItems: "center" },
  reviewHint: { color: Colors.textMuted, fontSize: 13, textAlign: "center", lineHeight: 20 },

  thumbRow: { flexDirection: "row", gap: 10, width: "100%" },
  thumbCard: { flex: 1, borderRadius: Radius.md, overflow: "hidden", backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border, ...Shadow.xs },
  thumbImg: { width: "100%", aspectRatio: 3 / 4 },
  thumbEmpty: { width: "100%", aspectRatio: 3 / 4, justifyContent: "center", alignItems: "center", backgroundColor: Colors.surface },
  thumbFooter: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 7 },
  thumbLabel: { color: Colors.text, fontSize: 11, fontWeight: "700" },
  thumbBadge: { position: "absolute", top: 6, right: 6, backgroundColor: "rgba(0,0,0,0.65)", borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 },
  thumbBadgeTxt: { color: "#fff", fontSize: 10, fontWeight: "700" },
  thumbRetakeHint: { position: "absolute", bottom: 26, right: 6, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 10, padding: 4 },

  // ── Submit button ───────────────────────────────────────────────────────────
  btnSubmit: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: Colors.secondary, paddingVertical: 16, paddingHorizontal: 32, borderRadius: Radius.lg, width: "100%", ...Shadow.secondary },
  btnDisabled: { opacity: 0.4 },
  btnSubmitTxt: { color: "#fff", fontSize: 16, fontWeight: "700" },
  missingHint: { color: Colors.textMuted, fontSize: 12, textAlign: "center", marginTop: -10 },

  // ── Info summary in review ──────────────────────────────────────────────────
  infoSummary: { width: "100%", backgroundColor: Colors.card, borderRadius: Radius.md, padding: 16, borderWidth: 1, borderColor: Colors.border, gap: 8, ...Shadow.sm },
  infoSummaryTitle: { fontSize: 12, fontWeight: "700", color: Colors.textMuted, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  summaryLabel: { fontSize: 13, color: Colors.textMuted },
  summaryValue: { fontSize: 13, fontWeight: "700", color: Colors.text },

  // ── Error box ───────────────────────────────────────────────────────────────
  errorBox: { flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: Colors.warningLight, borderWidth: 1, borderColor: Colors.warning, borderRadius: Radius.sm, padding: 12, width: "100%" },
  errorTxt:  { color: Colors.warningDark, fontSize: 13, flex: 1, lineHeight: 18 },

  // ── ID image preview ────────────────────────────────────────────────────────
  previewClose:   { position: "absolute", top: Platform.OS === "ios" ? 56 : 36, left: 16, zIndex: 10, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 20, padding: 8 },
  previewFullImg: { flex: 1, width: "100%" },

  // ── Success ─────────────────────────────────────────────────────────────────
  successRing: { width: 110, height: 110, borderRadius: 55, backgroundColor: Colors.secondary, justifyContent: "center", alignItems: "center", marginBottom: 8, ...Shadow.secondary },
  successTitle: { color: Colors.text, fontSize: 24, fontWeight: "800", textAlign: "center" },
  successBody:  { color: Colors.textMuted, fontSize: 14, textAlign: "center", lineHeight: 22 },
  btnPrimary: { backgroundColor: Colors.secondary, paddingHorizontal: 32, paddingVertical: 14, borderRadius: Radius.md, marginTop: 8 },
  btnPrimaryTxt: { color: "#fff", fontSize: 15, fontWeight: "700" },

  // ── Uploading ───────────────────────────────────────────────────────────────
  uploadTitle: { color: Colors.text, fontSize: 17, fontWeight: "700", marginTop: 16, textAlign: "center" },
  uploadSub:   { color: Colors.textMuted, fontSize: 13, textAlign: "center" },

  // ── Avatar picker (in info form) ────────────────────────────────────────────
  avatarPickerBtn: {
    borderRadius: Radius.md, overflow: "hidden",
    borderWidth: 1.5, borderColor: Colors.border,
    marginBottom: 4,
  },
  avatarPickerEmpty: {
    backgroundColor: Colors.surface, alignItems: "center",
    justifyContent: "center", paddingVertical: 24, gap: 6,
  },
  avatarPickerIcon: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border,
    alignItems: "center", justifyContent: "center",
  },
  avatarPickerTxt: { color: Colors.secondary, fontSize: 14, fontWeight: "700" },
  avatarPickerSub: { color: Colors.textMuted, fontSize: 12 },
  avatarPickerHasPhoto: { position: "relative" },
  avatarPickerImg: { width: "100%", aspectRatio: 3 / 4 },
  avatarPickerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end", alignItems: "center",
    paddingBottom: 14, gap: 4,
  },
  avatarPickerOverlayTxt: { color: "#fff", fontSize: 12, fontWeight: "600" },

  // ── Avatar oval for camera overlay ─────────────────────────────────────────
  avatarOvalWrap: { flex: 1, justifyContent: "center", alignItems: "center" },
  avatarOval: {
    width: Math.round(SW * 0.52),
    height: Math.round(SW * 0.52 * 1.28),
    borderRadius: Math.round(SW * 0.52 / 2),
    borderWidth: 2, borderColor: "rgba(255,255,255,0.3)",
    position: "relative",
  },

  // ── Review: avatar row ──────────────────────────────────────────────────────
  reviewAvatarRow: {
    flexDirection: "row", alignItems: "center", gap: 16,
    width: "100%", backgroundColor: Colors.card,
    borderRadius: Radius.md, padding: 14, borderWidth: 1, borderColor: Colors.border,
    ...Shadow.sm,
  },
  reviewAvatarWrap: {
    width: 76, height: 76, borderRadius: 38,
    overflow: "hidden", backgroundColor: Colors.surface,
    borderWidth: 2, borderColor: Colors.secondary, position: "relative",
  },
  reviewAvatarImg: { width: "100%", height: "100%" },
  reviewAvatarEmpty: {
    flex: 1, justifyContent: "center", alignItems: "center",
    backgroundColor: Colors.surface,
  },
  reviewAvatarBadge: {
    position: "absolute", bottom: 0, right: 0,
    backgroundColor: Colors.secondary, borderRadius: 10, padding: 4,
  },
  reviewAvatarLabel: { color: Colors.text, fontSize: 14, fontWeight: "700", marginBottom: 2 },
  reviewAvatarHint:  { color: Colors.textMuted, fontSize: 12 },
  reviewSectionLabel: {
    alignSelf: "flex-start",
    fontSize: 12, fontWeight: "700", color: Colors.text,
    textTransform: "uppercase", letterSpacing: 0.5, marginBottom: -6,
  },
});
