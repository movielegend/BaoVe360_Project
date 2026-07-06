/**
 * Input — Accessible text input with label, helper, error, icons.
 * Touch target: ≥44pt. Animated focus border.
 */
import React, { useRef, useState, forwardRef } from "react";
import {
  View, Text, TextInput, TextInputProps, TouchableOpacity,
  Animated, StyleSheet, ViewStyle,
} from "react-native";
import { Colors, Spacing, Radius, Typography, Animation, HitSlop } from "@/constants/theme";
import { Eye, EyeOff, AlertCircle, CheckCircle2 } from "lucide-react-native";

export interface InputProps extends TextInputProps {
  label?: string;
  helper?: string;
  error?: string;
  success?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  containerStyle?: ViewStyle;
  /** Show password toggle — set secureTextEntry initially */
  passwordToggle?: boolean;
}

const Input = forwardRef<TextInput, InputProps>(
  (
    {
      label, helper, error, success,
      leftIcon, rightIcon, containerStyle,
      passwordToggle, secureTextEntry, style,
      onFocus, onBlur, ...rest
    },
    ref
  ) => {
    const borderAnim = useRef(new Animated.Value(0)).current;
    const [isFocused, setIsFocused] = useState(false);
    const [secure, setSecure] = useState(secureTextEntry ?? false);

    const handleFocus = (e: any) => {
      setIsFocused(true);
      Animated.timing(borderAnim, {
        toValue: 1, duration: Animation.fast, useNativeDriver: false,
        easing: Animation.easeOut,
      }).start();
      onFocus?.(e);
    };

    const handleBlur = (e: any) => {
      setIsFocused(false);
      Animated.timing(borderAnim, {
        toValue: 0, duration: Animation.fast, useNativeDriver: false,
        easing: Animation.easeOut,
      }).start();
      onBlur?.(e);
    };

    const borderColor = borderAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [
        error ? Colors.danger : Colors.border,
        error ? Colors.danger : Colors.primary,
      ],
    });

    const state = error ? "error" : success ? "success" : isFocused ? "focused" : "idle";

    return (
      <View style={[styles.container, containerStyle]}>
        {label && <Text style={styles.label}>{label}</Text>}

        <Animated.View style={[styles.inputWrap, { borderColor }]}>
          {leftIcon && <View style={styles.leftIcon}>{leftIcon}</View>}

          <TextInput
            ref={ref}
            style={[
              styles.input,
              leftIcon  ? { paddingLeft:  0 } : undefined,
              (rightIcon || passwordToggle) ? { paddingRight: 0 } : undefined,
              style,
            ]}
            secureTextEntry={secure}
            onFocus={handleFocus}
            onBlur={handleBlur}
            placeholderTextColor={Colors.textLight}
            accessibilityLabel={label}
            {...rest}
          />

          {passwordToggle ? (
            <TouchableOpacity
              onPress={() => setSecure(s => !s)}
              style={styles.rightIcon}
              hitSlop={HitSlop.standard}
              accessibilityLabel={secure ? "Hiện mật khẩu" : "Ẩn mật khẩu"}
            >
              {secure
                ? <EyeOff size={18} color={Colors.textMuted} />
                : <Eye size={18} color={Colors.textMuted} />}
            </TouchableOpacity>
          ) : rightIcon ? (
            <View style={styles.rightIcon}>{rightIcon}</View>
          ) : null}

          {/* State indicator icon */}
          {state === "error"   && !rightIcon && !passwordToggle && (
            <View style={styles.rightIcon}>
              <AlertCircle size={18} color={Colors.danger} />
            </View>
          )}
          {state === "success" && !rightIcon && !passwordToggle && (
            <View style={styles.rightIcon}>
              <CheckCircle2 size={18} color={Colors.success} />
            </View>
          )}
        </Animated.View>

        {(error || helper || success) && (
          <Text style={[
            styles.helper,
            error   && styles.helperError,
            success && styles.helperSuccess,
          ]}>
            {error ?? success ?? helper}
          </Text>
        )}
      </View>
    );
  }
);

Input.displayName = "Input";
export default Input;

const styles = StyleSheet.create({
  container: { gap: Spacing.xs },
  label: { ...Typography.label, color: Colors.textSecond },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.card,
    borderWidth: 1.5,
    borderRadius: Radius.md,
    minHeight: 48,
    paddingHorizontal: Spacing.md,
  },
  input: {
    flex: 1,
    ...Typography.body,
    color: Colors.text,
    paddingVertical: Spacing.sm + 2,
  },
  leftIcon:  { marginRight: Spacing.sm },
  rightIcon: { marginLeft: Spacing.sm },
  helper:    { ...Typography.caption, color: Colors.textMuted },
  helperError:   { color: Colors.danger },
  helperSuccess: { color: Colors.success },
});
