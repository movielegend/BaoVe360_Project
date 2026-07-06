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
  Dimensions,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import MLWatermark from "@/components/MLWatermark";
import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import { useRouter } from "expo-router";
import { useAuth } from "@/providers/AuthProvider";
import { API } from "@/constants/api";
import { prepareFacePreview, FACE_HOLD_MS, FACE_CAPTURE_TICK_MS } from "@/utils/faceEmbedding";

const { width: SW } = Dimensions.get("window");

// ─────────────────────────── Step config ─────────────────────────────────────

type Angle = "front" | "left" | "right";

interface Step {
  angle: Angle;
  field: string;           // FormData field name
  stepLabel: string;       // "1/3", "2/3", "3/3"
  title: string;           // header shown while capturing
  instruction: string;     // main instruction
  subInstruction: string;  // sub hint
  arrowDir: "left" | "right" | null;
}

const STEPS: Step[] = [
  {
    angle: "front",
    field: "photo_front",
    stepLabel: "1/3",
    title: "Ảnh chính diện",
    instruction: "Nhìn thẳng vào camera",
    subInstruction: "Giữ đầu thẳng, không nghiêng, không xoay",
    arrowDir: null,
  },
  {
    angle: "left",
    field: "photo_left",
    stepLabel: "2/3",
    title: "Ảnh quay trái",
    instruction: "Quay đầu sang TRÁI nhẹ",
    subInstruction: "Khoảng 15–20°, không quay quá nhiều",
    arrowDir: "left",
  },
  {
    angle: "right",
    field: "photo_right",
    stepLabel: "3/3",
    title: "Ảnh quay phải",
    instruction: "Quay đầu sang PHẢI nhẹ",
    subInstruction: "Khoảng 15–20°, không quay quá nhiều",
    arrowDir: "right",
  },
];

// ─────────────────────────── Types ───────────────────────────────────────────

type ScreenMode = "camera" | "preview" | "review" | "uploading" | "success";

// ─────────────────────────── Component ───────────────────────────────────────

export default function RegisterFaceScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();

  // Multi-step state
  const [stepIdx, setStepIdx]   = useState(0);
  const [mode, setMode]         = useState<ScreenMode>("camera");
  // Photos stores local file:// URIs (one per step, null = not captured yet)
  const [photos, setPhotos]     = useState<(string | null)[]>([null, null, null]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Camera
  const cameraRef           = useRef<CameraView>(null);
  const [cameraReady, setCameraReady] = useState(false);

  // Auto-capture progress
  const [holdMs, setHoldMs]       = useState(0);
  const [autoActive, setAutoActive] = useState(true);
  const progressAnim = useRef(new Animated.Value(0)).current;

  const step = STEPS[stepIdx];
  const allCaptured = photos.every((p) => p !== null);

  // ─── Auto-capture timer ────────────────────────────────────────────────────

  const takePicture = useCallback(async () => {
    if (!cameraRef.current || !cameraReady) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        skipProcessing: false,
      });
      if (!photo?.uri) return;

      // Preprocess: resize to 1280px, apply EXIF rotation, JPEG 0.92
      const preview = await prepareFacePreview(photo.uri);
      if (!preview) {
        Alert.alert("Lỗi", "Không thể xử lý ảnh. Vui lòng thử lại.");
        return;
      }

      setAutoActive(false);
      setHoldMs(0);
      progressAnim.setValue(0);

      setPhotos((prev) => {
        const next = [...prev];
        next[stepIdx] = preview;
        return next;
      });
      setMode("preview");
    } catch (e) {
      console.error("takePicture error:", e);
      Alert.alert("Lỗi", "Không thể chụp ảnh. Vui lòng thử lại.");
    }
  }, [cameraReady, stepIdx, progressAnim]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    if (autoActive && mode === "camera") {
      progressAnim.setValue(0);
      Animated.timing(progressAnim, {
        toValue: 1,
        duration: FACE_HOLD_MS,
        useNativeDriver: false,
      }).start();
      timer = setInterval(() => {
        setHoldMs((prev) => {
          const next = prev + FACE_CAPTURE_TICK_MS;
          if (next >= FACE_HOLD_MS) {
            takePicture();
            return 0;
          }
          return next;
        });
      }, FACE_CAPTURE_TICK_MS);
    } else {
      progressAnim.setValue(0);
      setHoldMs(0);
    }
    return () => { if (timer) clearInterval(timer); };
  }, [autoActive, mode, takePicture, progressAnim]);

  // Reset auto-capture when step changes
  useEffect(() => {
    if (mode === "camera") {
      setAutoActive(true);
      setHoldMs(0);
    }
  }, [stepIdx, mode]);

  // ─── Navigation within steps ───────────────────────────────────────────────

  const confirmCurrentPhoto = () => {
    if (stepIdx < STEPS.length - 1) {
      // Advance to next step
      setStepIdx(stepIdx + 1);
      setMode("camera");
      setAutoActive(true);
    } else {
      // All 3 done → review
      setMode("review");
    }
  };

  const retake = (idx: number = stepIdx) => {
    setPhotos((prev) => {
      const next = [...prev];
      next[idx] = null;
      return next;
    });
    setStepIdx(idx);
    setMode("camera");
    setAutoActive(true);
    setSubmitError(null);
  };

  // ─── Final submission (FormData) ───────────────────────────────────────────

  const submit = async () => {
    if (!allCaptured) return;
    setMode("uploading");
    setSubmitError(null);

    try {
      const formData = new FormData();
      STEPS.forEach((s, i) => {
        formData.append(s.field, {
          uri: photos[i]!,
          name: `${s.field}.jpg`,
          type: "image/jpeg",
        } as any);
      });

      const res = await fetch(API.FACE.REGISTER_MULTI, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${user?.token}`,
          // Do NOT set Content-Type manually — let fetch add multipart boundary
        },
        body: formData,
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.ok) {
        setMode("success");
        setTimeout(() => router.back(), 2500);
        return;
      }

      // Server rejected a specific angle → go back to that step's camera
      const failedAngle: Angle | undefined = data?.failedAngle;
      const failedIdx = failedAngle ? STEPS.findIndex((s) => s.angle === failedAngle) : -1;

      if (failedIdx >= 0) {
        setSubmitError(data?.error || "Ảnh này không đạt yêu cầu. Vui lòng chụp lại.");
        retake(failedIdx);
      } else {
        setSubmitError(data?.error || "Đăng ký thất bại. Vui lòng thử lại.");
        setMode("review");
      }
    } catch (e: any) {
      setSubmitError(e?.message || "Lỗi kết nối. Vui lòng thử lại.");
      setMode("review");
    }
  };

  // ─── Permission guard ──────────────────────────────────────────────────────

  if (!permission) return <View style={styles.root} />;

  if (!permission.granted) {
    return (
      <View style={[styles.root, styles.lightRoot, styles.centerFlex]}>
        <Ionicons name="camera-outline" size={64} color={Colors.textMuted} />
        <Text style={styles.permText}>Cần quyền truy cập camera để đăng ký khuôn mặt</Text>
        <TouchableOpacity style={styles.btnPrimary} onPress={requestPermission}>
          <Text style={styles.btnPrimaryText}>Cấp quyền camera</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ─── Success screen ────────────────────────────────────────────────────────

  if (mode === "success") {
    return (
      <View style={[styles.root, styles.lightRoot, styles.centerFlex]}>
        <View style={styles.successRing}>
          <Ionicons name="checkmark" size={52} color="#fff" />
        </View>
        <Text style={styles.successTitle}>Đăng ký thành công!</Text>
        <Text style={styles.successSub}>Hệ thống đã lưu 3 góc khuôn mặt</Text>
        <Text style={styles.successSub}>Đang quay lại...</Text>
      </View>
    );
  }

  // ─── Uploading screen ──────────────────────────────────────────────────────

  if (mode === "uploading") {
    return (
      <View style={[styles.root, styles.lightRoot, styles.centerFlex]}>
        <ActivityIndicator size="large" color={Colors.secondary} />
        <Text style={styles.uploadTitle}>Đang xử lý khuôn mặt...</Text>
        <Text style={styles.uploadSub}>Phân tích 3 góc và lưu dữ liệu, vui lòng đợi</Text>
      </View>
    );
  }

  // ─── Review screen ─────────────────────────────────────────────────────────

  if (mode === "review") {
    return (
      <View style={[styles.root, styles.lightRoot]}>
        {/* Header */}
        <LinearGradient
          colors={Colors.gradientSecondary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.reviewHeader}
        >
          <TouchableOpacity style={styles.iconBtn} onPress={() => setMode("camera")}>
            <Ionicons name="arrow-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.reviewHeaderText}>Xác nhận 3 ảnh</Text>
          <View style={{ width: 38 }} />
        </LinearGradient>

        <ScrollView contentContainerStyle={styles.reviewBody}>
          <Text style={styles.reviewHint}>
            Kiểm tra lại 3 ảnh trước khi đăng ký.{"\n"}Nhấn vào ảnh để chụp lại.
          </Text>

          {/* 3 thumbnails */}
          <View style={styles.thumbRow}>
            {STEPS.map((s, i) => (
              <TouchableOpacity
                key={s.angle}
                style={styles.thumbCard}
                onPress={() => retake(i)}
                activeOpacity={0.8}
              >
                {photos[i] ? (
                  <Image source={{ uri: photos[i]! }} style={styles.thumbImg} resizeMode="cover" />
                ) : (
                  <View style={styles.thumbEmpty}>
                    <Ionicons name="camera-outline" size={28} color={Colors.textMuted} />
                  </View>
                )}
                <View style={styles.thumbFooter}>
                  <Ionicons
                    name={photos[i] ? "checkmark-circle" : "ellipse-outline"}
                    size={14}
                    color={photos[i] ? Colors.secondary : Colors.textMuted}
                  />
                  <Text style={styles.thumbLabel}>
                    {s.angle === "front" ? "Thẳng" : s.angle === "left" ? "Trái" : "Phải"}
                  </Text>
                </View>

                {/* Step badge */}
                <View style={styles.thumbBadge}>
                  <Text style={styles.thumbBadgeText}>{s.stepLabel}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>

          {/* Error message */}
          {submitError ? (
            <View style={styles.errorBox}>
              <Ionicons name="warning-outline" size={18} color={Colors.warning} />
              <Text style={styles.errorText}>{submitError}</Text>
            </View>
          ) : null}

          {/* Submit button */}
          <TouchableOpacity
            style={[styles.btnSubmit, !allCaptured && styles.btnDisabled]}
            onPress={submit}
            disabled={!allCaptured}
          >
            <Ionicons name="shield-checkmark-outline" size={22} color="#fff" />
            <Text style={styles.btnSubmitText}>Đăng ký khuôn mặt</Text>
          </TouchableOpacity>

          {!allCaptured && (
            <Text style={styles.missingHint}>Chụp đủ 3 ảnh để tiếp tục</Text>
          )}
        </ScrollView>
      </View>
    );
  }

  // ─── Preview screen ────────────────────────────────────────────────────────

  if (mode === "preview") {
    const capturedUri = photos[stepIdx];
    return (
      <View style={styles.root}>
        {capturedUri && (
          <Image source={{ uri: capturedUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        )}

        {/* Dark scrim */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={styles.previewScrimTop} />
          <View style={{ flex: 1 }} />
          <View style={styles.previewScrimBottom} />
        </View>

        {/* Header */}
        <View style={styles.camHeader}>
          <TouchableOpacity style={styles.iconBtn} onPress={() => retake()}>
            <Ionicons name="arrow-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.camHeaderText}>{step.title}</Text>
          <View style={{ width: 38 }} />
        </View>

        {/* Step pills */}
        <StepPills current={stepIdx} photos={photos} />

        {/* Bottom bar */}
        <View style={styles.previewBottom}>
          <Text style={styles.previewCaption}>Ảnh này ổn không?</Text>
          <View style={styles.previewBtnRow}>
            <TouchableOpacity style={styles.btnRetake} onPress={() => retake()}>
              <Ionicons name="camera-reverse-outline" size={20} color="#fff" />
              <Text style={styles.btnSecText}>Chụp lại</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.btnNext} onPress={confirmCurrentPhoto}>
              <Ionicons
                name={stepIdx < STEPS.length - 1 ? "arrow-forward-circle" : "checkmark-circle"}
                size={20}
                color="#fff"
              />
              <Text style={styles.btnPriText}>
                {stepIdx < STEPS.length - 1 ? "Tiếp theo" : "Xem lại"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  // ─── Camera screen ─────────────────────────────────────────────────────────

  const secsLeft = Math.max(0, Math.ceil((FACE_HOLD_MS - holdMs) / 1000));

  return (
    <View style={styles.root}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="front"
        onCameraReady={() => setCameraReady(true)}
        ref={cameraRef}
      />

      {/* Dim surround */}
      <View style={styles.dimSurround} pointerEvents="none" />

      {/* Header */}
      <View style={styles.camHeader}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.camHeaderText}>{step.title}</Text>
        <Text style={styles.stepPillSmall}>{step.stepLabel}</Text>
      </View>

      {/* Step pills */}
      <StepPills current={stepIdx} photos={photos} />

      {/* Direction arrow */}
      {step.arrowDir && (
        <View style={styles.arrowBadge}>
          <Ionicons
            name={step.arrowDir === "left" ? "arrow-back-circle" : "arrow-forward-circle"}
            size={40}
            color={Colors.secondary}
          />
          <Text style={styles.arrowText}>
            {step.arrowDir === "left" ? "← TRÁI" : "PHẢI →"}
          </Text>
        </View>
      )}

      {/* Face oval frame — clear window in the dim surround */}
      <View style={styles.ovalWrap} pointerEvents="none">
        <View style={styles.oval}>
          {/* Corner brackets */}
          <View style={[styles.corner, styles.cTL]} />
          <View style={[styles.corner, styles.cTR]} />
          <View style={[styles.corner, styles.cBL]} />
          <View style={[styles.corner, styles.cBR]} />
        </View>
      </View>

      {/* Instruction bubble */}
      <View style={styles.instructionWrap}>
        <Text style={styles.instructionMain}>{step.instruction}</Text>
        <Text style={styles.instructionSub}>{step.subInstruction}</Text>
      </View>

      {/* Capture button + progress */}
      <View style={styles.camBottom}>
        {submitError ? (
          <View style={styles.errorBox}>
            <Ionicons name="warning-outline" size={16} color={Colors.warning} />
            <Text style={styles.errorText}>{submitError}</Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={[styles.shutterBtn, !cameraReady && { opacity: 0.4 }]}
          onPress={takePicture}
          disabled={!cameraReady}
        >
          <View style={styles.shutterInner} />
        </TouchableOpacity>

        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressFill,
              {
                width: progressAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: ["0%", "100%"],
                }),
              },
            ]}
          />
        </View>
        <Text style={styles.countdownText}>
          {autoActive && secsLeft > 0
            ? `Tự động chụp sau ${secsLeft}s`
            : "Nhấn nút để chụp"}
        </Text>
      </View>
    </View>
  );
}

// ─────────────────────────── Step pills sub-component ────────────────────────

function StepPills({ current, photos }: { current: number; photos: (string | null)[] }) {
  return (
    <View style={styles.pillsRow}>
      {STEPS.map((s, i) => {
        const done = !!photos[i];
        const active = i === current;
        return (
          <View
            key={s.angle}
            style={[
              styles.pill,
              active && styles.pillActive,
              done && !active && styles.pillDone,
            ]}
          >
            {done && !active ? (
              <Ionicons name="checkmark" size={12} color="#fff" />
            ) : (
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {i + 1}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

// ─────────────────────────── Styles ──────────────────────────────────────────

const OVAL_W = Math.round(SW * 0.58);
const OVAL_H = Math.round(OVAL_W * 1.32);

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#000",
  },
  lightRoot: {
    backgroundColor: Colors.background,
  },
  centerFlex: {
    justifyContent: "center",
    alignItems: "center",
    padding: 28,
    gap: 16,
  },

  // ── Camera overlay ─────────────────────────────────────────────────────────
  dimSurround: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  camHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 8,
  },
  camHeaderText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
    flex: 1,
    textAlign: "center",
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
  },
  stepPillSmall: {
    color: Colors.secondary,
    fontWeight: "700",
    fontSize: 14,
    width: 38,
    textAlign: "right",
  },

  // ── Step pills ─────────────────────────────────────────────────────────────
  pillsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
    marginTop: 4,
  },
  pill: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.2)",
    justifyContent: "center",
    alignItems: "center",
  },
  pillActive: { backgroundColor: Colors.secondary },
  pillDone:   { backgroundColor: Colors.success },
  pillText:   { color: "rgba(255,255,255,0.7)", fontSize: 12, fontWeight: "700" },
  pillTextActive: { color: "#fff" },

  // ── Arrow guide ────────────────────────────────────────────────────────────
  arrowBadge: {
    flexDirection: "row",
    alignSelf: "center",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(0,0,0,0.6)",
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 24,
    marginTop: 12,
  },
  arrowText: {
    color: Colors.secondary,
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: 1.5,
  },

  // ── Face oval ──────────────────────────────────────────────────────────────
  ovalWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  oval: {
    width: OVAL_W,
    height: OVAL_H,
    borderRadius: OVAL_W / 2,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.30)",
    // The oval is "punched out" of the dim overlay via React Native's compositing
    backgroundColor: "transparent",
  },
  corner: {
    position: "absolute",
    width: 34,
    height: 34,
    borderColor: Colors.secondary,
  },
  cTL: { top: -1,  left: -1,  borderTopWidth: 4, borderLeftWidth: 4,  borderTopLeftRadius: 10 },
  cTR: { top: -1,  right: -1, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 10 },
  cBL: { bottom: -1, left: -1,  borderBottomWidth: 4, borderLeftWidth: 4,  borderBottomLeftRadius: 10 },
  cBR: { bottom: -1, right: -1, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 10 },

  // ── Instruction ────────────────────────────────────────────────────────────
  instructionWrap: {
    alignItems: "center",
    paddingHorizontal: 24,
    gap: 4,
  },
  instructionMain: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
    paddingHorizontal: 20,
    paddingVertical: 6,
    borderRadius: 20,
    overflow: "hidden",
  },
  instructionSub: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 12,
    textAlign: "center",
  },

  // ── Camera bottom ──────────────────────────────────────────────────────────
  camBottom: {
    alignItems: "center",
    paddingBottom: 36,
    paddingTop: 16,
    gap: 10,
  },
  shutterBtn: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 4,
    borderColor: "#fff",
    backgroundColor: "rgba(255,255,255,0.2)",
    justifyContent: "center",
    alignItems: "center",
  },
  shutterInner: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#fff",
  },
  progressTrack: {
    width: "72%",
    height: 5,
    backgroundColor: "rgba(255,255,255,0.2)",
    borderRadius: 3,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: Colors.secondary,
    borderRadius: 3,
  },
  countdownText: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 11,
  },

  // ── Preview ────────────────────────────────────────────────────────────────
  previewScrimTop: {
    height: 160,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  previewScrimBottom: {
    height: 200,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  previewBottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingBottom: 40,
    paddingTop: 20,
    paddingHorizontal: 24,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    gap: 14,
  },
  previewCaption: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  previewBtnRow: {
    flexDirection: "row",
    gap: 14,
    width: "100%",
  },
  btnRetake: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
  },
  btnNext: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: Colors.secondary,
  },
  btnSecText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  btnPriText: { color: "#fff", fontSize: 15, fontWeight: "700" },

  // ── Review ─────────────────────────────────────────────────────────────────
  reviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.15)",
  },
  reviewHeaderText: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "700",
  },
  reviewBody: {
    padding: 20,
    alignItems: "center",
    gap: 20,
  },
  reviewHint: {
    color: Colors.textMuted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 20,
  },
  thumbRow: {
    flexDirection: "row",
    gap: 10,
    width: "100%",
  },
  thumbCard: {
    flex: 1,
    borderRadius: Radius.md,
    overflow: "hidden",
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadow.sm,
  },
  thumbImg: {
    width: "100%",
    aspectRatio: 3 / 4,
  },
  thumbEmpty: {
    width: "100%",
    aspectRatio: 3 / 4,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: Colors.surface,
  },
  thumbFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 7,
    backgroundColor: Colors.surface,
  },
  thumbLabel: {
    color: Colors.text,
    fontSize: 11,
    fontWeight: "700",
  },
  thumbBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    backgroundColor: "rgba(0,0,0,0.65)",
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  thumbBadgeText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "700",
  },

  // ── Submit button ──────────────────────────────────────────────────────────
  btnSubmit: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: Colors.secondary,
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 16,
    width: "100%",
    marginTop: 4,
  },
  btnDisabled: {
    opacity: 0.4,
  },
  btnSubmitText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  missingHint: {
    color: Colors.textMuted,
    fontSize: 12,
    textAlign: "center",
    marginTop: -10,
  },

  // ── Error box ──────────────────────────────────────────────────────────────
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: "rgba(244,162,97,0.12)",
    borderWidth: 1,
    borderColor: Colors.warning,
    borderRadius: 10,
    padding: 12,
    width: "100%",
  },
  errorText: {
    color: Colors.warning,
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
  },

  // ── Permission screen ──────────────────────────────────────────────────────
  permText: {
    color: Colors.textMuted,
    fontSize: 15,
    textAlign: "center",
    lineHeight: 22,
  },
  btnPrimary: {
    backgroundColor: Colors.secondary,
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 12,
    marginTop: 4,
  },
  btnPrimaryText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },

  // ── Uploading screen ───────────────────────────────────────────────────────
  uploadTitle: {
    color: Colors.text,
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 16,
  },
  uploadSub: {
    color: Colors.textMuted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 20,
  },

  // ── Success screen ─────────────────────────────────────────────────────────
  successRing: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: Colors.secondary,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  successTitle: {
    color: Colors.text,
    fontSize: 22,
    fontWeight: "800",
    textAlign: "center",
  },
  successSub: {
    color: Colors.textMuted,
    fontSize: 14,
    textAlign: "center",
  },
});
