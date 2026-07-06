/**
 * SearchBar — Search input with animated clear button.
 * Always renders a compact single-line field.
 */
import React, { useRef, useState, useCallback } from "react";
import {
  View, TextInput, TextInputProps, TouchableOpacity,
  Animated, StyleSheet, ViewStyle,
} from "react-native";
import { Colors, Spacing, Radius, Typography, Animation, HitSlop } from "@/constants/theme";
import { Search, X } from "lucide-react-native";

interface SearchBarProps extends Omit<TextInputProps, "style"> {
  onClear?: () => void;
  containerStyle?: ViewStyle;
}

export default function SearchBar({
  value, onChangeText, onClear, containerStyle, ...rest
}: SearchBarProps) {
  const clearOpacity = useRef(new Animated.Value(value ? 1 : 0)).current;
  const [isFocused, setIsFocused] = useState(false);

  const handleChange = useCallback((text: string) => {
    onChangeText?.(text);
    Animated.timing(clearOpacity, {
      toValue: text.length > 0 ? 1 : 0,
      duration: Animation.fast,
      useNativeDriver: true,
    }).start();
  }, [onChangeText, clearOpacity]);

  const handleClear = useCallback(() => {
    onChangeText?.("");
    onClear?.();
    Animated.timing(clearOpacity, {
      toValue: 0, duration: Animation.fast, useNativeDriver: true,
    }).start();
  }, [onChangeText, onClear, clearOpacity]);

  return (
    <View style={[
      styles.container,
      isFocused && styles.containerFocused,
      containerStyle,
    ]}>
      <Search size={18} color={isFocused ? Colors.primary : Colors.textMuted} strokeWidth={2} />
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={handleChange}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        placeholderTextColor={Colors.textLight}
        returnKeyType="search"
        accessibilityLabel="Tìm kiếm"
        {...rest}
      />
      <Animated.View style={{ opacity: clearOpacity }}>
        <TouchableOpacity onPress={handleClear} hitSlop={HitSlop.standard} accessibilityLabel="Xóa tìm kiếm">
          <View style={styles.clearBtn}>
            <X size={12} color={Colors.card} />
          </View>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: "transparent",
    paddingHorizontal: Spacing.md,
    height: 44,
    gap: Spacing.sm,
  },
  containerFocused: {
    borderColor: Colors.primary,
    backgroundColor: Colors.card,
  },
  input: {
    flex: 1,
    ...Typography.body,
    color: Colors.text,
  },
  clearBtn: {
    width: 18, height: 18, borderRadius: 9,
    backgroundColor: Colors.textLight,
    alignItems: "center", justifyContent: "center",
  },
});
