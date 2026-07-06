import { Colors } from "@/constants/theme";
import { getValidImageUri } from "@/utils/helpers";
import { X, ZoomIn } from "lucide-react-native";
import React, { useState } from "react";
import {
  Image,
  ImageResizeMode,
  Modal,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
  ImageStyle,
} from "react-native";

type TapImageProps = {
  uri: string | null | undefined;
  style?: StyleProp<ImageStyle>;
  resizeMode?: ImageResizeMode;
  label?: string;
  showZoomHint?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
};

/**
 * Ảnh có thể bấm để xem toàn màn hình (ảnh gốc).
 */
export default function TapImage({
  uri,
  style,
  resizeMode = "cover",
  label,
  showZoomHint = false,
  containerStyle,
}: TapImageProps) {
  const [visible, setVisible] = useState(false);
  const trimmed = uri?.trim() || "";
  const resolved =
    trimmed.startsWith("file://") ? trimmed : getValidImageUri(uri ?? null);

  if (!resolved) return null;

  return (
    <>
      <TouchableOpacity
        style={containerStyle}
        onPress={() => setVisible(true)}
        activeOpacity={0.85}
      >
        <Image source={{ uri: resolved }} style={style} resizeMode={resizeMode} />
        {showZoomHint && (
          <View style={styles.hint}>
            <ZoomIn size={12} color="#fff" />
            <Text style={styles.hintText}>Nhấn xem ảnh gốc</Text>
          </View>
        )}
      </TouchableOpacity>

      <Modal visible={visible} animationType="fade" transparent onRequestClose={() => setVisible(false)}>
        <View style={styles.overlay}>
          <TouchableOpacity style={styles.closeBtn} onPress={() => setVisible(false)} hitSlop={16}>
            <X size={28} color="#fff" />
          </TouchableOpacity>
          {label ? <Text style={styles.fullLabel}>{label}</Text> : null}
          <Image source={{ uri: resolved }} style={styles.fullImage} resizeMode="contain" />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  closeBtn: {
    position: "absolute",
    top: 48,
    right: 20,
    zIndex: 10,
    padding: 8,
  },
  fullLabel: {
    position: "absolute",
    top: 52,
    left: 20,
    right: 56,
    color: Colors.textInvert,
    fontSize: 14,
    fontWeight: "600" as const,
  },
  fullImage: {
    width: "100%",
    height: "80%",
  },
  hint: {
    position: "absolute",
    bottom: 8,
    right: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  hintText: { color: "#fff", fontSize: 10, fontWeight: "600" as const },
});
