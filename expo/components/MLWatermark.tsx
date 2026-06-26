import React from "react";
import { View, Text, StyleSheet } from "react-native";

export default function MLWatermark() {
  return (
    <View style={styles.wrapper} pointerEvents="none">
      <Text style={styles.text} allowFontScaling={false}>ML</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 0,
  },
  text: {
    fontSize: 210,
    fontWeight: "900" as const,
    color: "rgba(255,255,255,0.045)",
    letterSpacing: -12,
    includeFontPadding: false,
  },
});
