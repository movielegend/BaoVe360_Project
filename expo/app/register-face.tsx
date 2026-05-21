import React, { useState, useRef, useEffect, useCallback } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Animated } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { useRouter } from "expo-router";
import { useAuth } from "@/providers/AuthProvider";
import { API } from "@/constants/api";
import {
  prepareFacePreview,
  uriToBase64DataUrl,
  FACE_HOLD_MS,
  FACE_CAPTURE_TICK_MS,
} from "@/utils/faceEmbedding";
import * as ImageManipulator from "expo-image-manipulator";

export default function RegisterFaceScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<"front" | "back">("front");
  const [isLoading, setIsLoading] = useState(false);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [mode, setMode] = useState<"camera" | "preview" | "success" | "none">("camera");
  
  const cameraRef = useRef<CameraView>(null);
  const [faceHoldProgress, setFaceHoldProgress] = useState(0);
  const [isFaceAutoCaptureActive, setIsFaceAutoCaptureActive] = useState(true);
  const progressAnim = useRef(new Animated.Value(0)).current;

  const takePicture = useCallback(async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.7,
        skipProcessing: false,
      });

      if (!photo) {
        Alert.alert("Lỗi", "Không thể chụp ảnh. Vui lòng thử lại.");
        return;
      }

      setIsLoading(true);
      const previewUri = await prepareFacePreview(photo.uri);
      if (!previewUri) {
        Alert.alert("Lỗi", "Không thể xử lý ảnh. Vui lòng thử lại.");
        setIsLoading(false);
        return;
      }

      setCapturedPhoto(previewUri);
      setMode("preview");
      setIsFaceAutoCaptureActive(false);
      setFaceHoldProgress(0);
      progressAnim.setValue(0);
      setIsLoading(false);
    } catch (e) {
      console.error("takePicture error:", e);
      Alert.alert("Lỗi", "Không thể chụp ảnh. Vui lòng thử lại.");
      setIsLoading(false);
    }
  }, [progressAnim]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isFaceAutoCaptureActive && mode === "camera") {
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
  }, [isFaceAutoCaptureActive, mode, takePicture, progressAnim]);

  if (!permission) {
    return <View />;
  }

  if (!permission.granted) {
    return (
      <View style={styles.container}>
        <Text style={styles.message}>Chúng tôi cần quyền truy cập camera để đăng ký khuôn mặt</Text>
        <TouchableOpacity style={styles.permissionButton} onPress={requestPermission}>
          <Text style={styles.permissionButtonText}>Cấp quyền</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const toggleCameraFacing = () => {
    setFacing((current) => (current === "back" ? "front" : "back"));
  };

  const confirmRegister = async () => {
    if (!capturedPhoto) {
      Alert.alert("Lỗi", "Vui lòng chụp ảnh khuôn mặt.");
      return;
    }

    setIsLoading(true);
    try {
      const photoDataUrl = await uriToBase64DataUrl(capturedPhoto);
      if (!photoDataUrl) {
        throw new Error("Không thể xử lý ảnh");
      }

      const response = await fetch(API.FACE.REGISTER, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${user?.token}`,
        },
        body: JSON.stringify({ photoUri: photoDataUrl }),
      });

      if (response.ok) {
        setMode("success");
        setTimeout(() => {
          router.back();
        }, 2000);
      } else {
        const data = await response.json().catch(() => ({}));
        Alert.alert("Lỗi", data?.error || "Đăng ký khuôn mặt thất bại. Vui lòng thử lại.");
      }
    } catch (e) {
      console.error("confirmRegister error:", e);
      Alert.alert("Lỗi", "Đăng ký khuôn mặt thất bại. Vui lòng thử lại.");
    } finally {
      setIsLoading(false);
    }
  };

  const retake = () => {
    setCapturedPhoto(null);
    setMode("camera");
    setIsFaceAutoCaptureActive(true);
    setFaceHoldProgress(0);
    progressAnim.setValue(0);
  };

  const toBase64ImageDataUrl = async (uri: string): Promise<string | null> => {
    try {
      const result = await ImageManipulator.manipulateAsync(
        uri,
        [],
        { base64: true, format: ImageManipulator.SaveFormat.JPEG, compress: 0.7 }
      );
      if (result.base64) {
        return `data:image/jpeg;base64,${result.base64}`;
      }
      return null;
    } catch {
      return null;
    }
  };

  return (
    <View style={styles.container}>
      {mode === "camera" && (
        <CameraView
          style={styles.camera}
          facing={facing}
          onCameraReady={() => setIsCameraReady(true)}
          ref={cameraRef}
        >
          <View style={styles.cameraOverlay}>
            <View style={styles.cameraHeader}>
              <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
                <Ionicons name="arrow-back" size={28} color="#fff" />
              </TouchableOpacity>
              <Text style={styles.headerText}>Đăng ký khuôn mặt</Text>
              <View style={{ width: 40 }} />
            </View>

            <View style={styles.captureInner}>
              <View style={styles.faceFrameContainer}>
                <View style={styles.faceFrame}>
                  <View style={[styles.faceCorner, styles.faceCornerTL]} />
                  <View style={[styles.faceCorner, styles.faceCornerTR]} />
                  <View style={[styles.faceCorner, styles.faceCornerBL]} />
                  <View style={[styles.faceCorner, styles.faceCornerBR]} />
                </View>
              </View>

              <View style={styles.cameraControls}>
                <TouchableOpacity style={styles.flipButton} onPress={toggleCameraFacing}>
                  <Ionicons name="camera-reverse" size={28} color="#fff" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.captureButton}
                  onPress={takePicture}
                  disabled={!isCameraReady || isLoading}
                >
                  {isLoading ? (
                    <ActivityIndicator color={Colors.secondary} size="large" />
                  ) : (
                    <View style={styles.captureInner} />
                  )}
                </TouchableOpacity>

                <View style={{ width: 44 }} />
              </View>

              <Text style={styles.faceHint}>Đưa mặt vào khung và giữ yên</Text>

              <Animated.View style={[styles.progressBar, { opacity: isFaceAutoCaptureActive ? 1 : 0.5 }]}>
                <Animated.View style={[styles.progressBarInner, { width: progressAnim.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) }]} />
              </Animated.View>
              <Text style={styles.hintText}>Giữ yên {Math.ceil((FACE_HOLD_MS - faceHoldProgress) / 1000)}s để tự động chụp</Text>
            </View>
          </View>
        </CameraView>
      )}

      {mode === "preview" && capturedPhoto && (
        <View style={styles.previewContainer}>
          <View style={styles.previewOverlay}>
            <View style={styles.previewHeader}>
              <TouchableOpacity style={styles.backButton} onPress={retake}>
                <Ionicons name="arrow-back" size={28} color="#fff" />
              </TouchableOpacity>
              <Text style={styles.headerText}>Xác nhận ảnh</Text>
              <View style={{ width: 40 }} />
            </View>

            <View style={styles.previewActions}>
              <TouchableOpacity style={[styles.previewActionButton, { backgroundColor: "rgba(0,0,0,0.5)" }]} onPress={retake}>
                <Ionicons name="refresh" size={24} color="#fff" />
                <Text style={styles.previewActionText}>Chụp lại</Text>
              </TouchableOpacity>

              <TouchableOpacity style={[styles.previewActionButton, { backgroundColor: Colors.secondary }]} onPress={confirmRegister} disabled={isLoading}>
                {isLoading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <>
                    <Ionicons name="checkmark" size={24} color="#fff" />
                    <Text style={styles.previewActionText}>Xác nhận</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {mode === "success" && (
        <View style={styles.successOverlay}>
          <View style={styles.successContent}>
            <View style={styles.successIcon}>
              <Ionicons name="checkmark" size={48} color="#fff" />
            </View>
            <Text style={styles.successTitle}>Đăng ký khuôn mặt thành công!</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  message: {
    textAlign: "center",
    paddingBottom: 10,
    color: "#fff",
  },
  permissionButton: {
    backgroundColor: Colors.secondary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    alignSelf: "center",
  },
  permissionButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "bold",
  },
  camera: {
    flex: 1,
  },
  cameraOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    paddingTop: 50,
    paddingBottom: 40,
    justifyContent: "space-between",
  },
  cameraHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  headerText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "bold",
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  faceFrameContainer: {
    width: 240,
    height: 300,
    position: "relative",
    alignSelf: "center",
  },
  faceFrame: {
    width: 240,
    height: 300,
    position: "relative",
  },
  faceCorner: {
    position: "absolute",
    width: 40,
    height: 40,
    borderColor: Colors.secondary,
  },
  faceCornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
  },
  faceCornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
  },
  faceCornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
  },
  faceCornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
  },
  captureInner: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#fff",
  },
  cameraControls: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 32,
  },
  flipButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  captureButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "rgba(255,255,255,0.3)",
    borderWidth: 4,
    borderColor: "#fff",
    justifyContent: "center",
    alignItems: "center",
  },
  faceHint: {
    color: "#fff",
    textAlign: "center",
    fontSize: 14,
    marginTop: 20,
    backgroundColor: "rgba(0,0,0,0.5)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    alignSelf: "center",
  },
  progressBar: {
    width: "80%",
    height: 8,
    backgroundColor: "#000C8977",
    borderRadius: 4,
    marginTop: 20,
    alignSelf: "center",
    overflow: "hidden",
  },
  progressBarInner: {
    height: "100%",
    backgroundColor: Colors.secondary,
    borderRadius: 4,
  },
  hintText: {
    color: "#fff",
    textAlign: "center",
    fontSize: 12,
    marginTop: 8,
  },
  previewContainer: {
    flex: 1,
    backgroundColor: "#000",
  },
  previewOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    paddingTop: 50,
    paddingBottom: 40,
    justifyContent: "space-between",
  },
  previewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  previewActions: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingHorizontal: 32,
  },
  previewActionButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  previewActionText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  successOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.8)",
    justifyContent: "center",
    alignItems: "center",
  },
  successContent: {
    alignItems: "center",
  },
  successIcon: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: Colors.secondary,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 24,
  },
  successTitle: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "bold",
    textAlign: "center",
  },
});
