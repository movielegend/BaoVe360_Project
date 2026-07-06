import React, { useCallback } from 'react';
import {
  TouchableOpacity, Text, View, ActivityIndicator,
  StyleSheet, ViewStyle, TextStyle, StyleProp,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, Typography, Radius, Shadow, Spacing } from '@/constants/theme';

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type Size    = 'sm' | 'md' | 'lg';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  iconRight?: React.ReactNode;
  fullWidth?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
}

export default function Button({
  label, onPress, variant = 'primary', size = 'md',
  loading = false, disabled = false,
  icon, iconRight, fullWidth = false,
  style, textStyle,
}: ButtonProps) {

  const handlePress = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onPress();
  }, [onPress]);

  const containerStyle: StyleProp<ViewStyle> = [
    styles.base,
    styles[`size_${size}`],
    styles[`variant_${variant}`],
    fullWidth && styles.fullWidth,
    (disabled || loading) && styles.disabled,
    style as ViewStyle,
  ];

  const labelStyle: TextStyle[] = [
    styles.label,
    styles[`label_${size}`],
    styles[`label_${variant}`],
    textStyle as TextStyle,
  ];

  return (
    <TouchableOpacity
      style={containerStyle}
      onPress={handlePress}
      disabled={disabled || loading}
      activeOpacity={0.8}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'outline' || variant === 'ghost' ? Colors.primary : Colors.textInvert}
        />
      ) : (
        <View style={styles.content}>
          {icon && <View style={styles.iconLeft}>{icon}</View>}
          <Text style={labelStyle}>{label}</Text>
          {iconRight && <View style={styles.iconRight}>{iconRight}</View>}
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  fullWidth: { width: '100%' },
  disabled:  { opacity: 0.5 },
  content:   { flexDirection: 'row', alignItems: 'center' },
  iconLeft:  { marginRight: Spacing.xs },
  iconRight: { marginLeft: Spacing.xs },

  // Sizes
  size_sm: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs + 2, minHeight: 36 },
  size_md: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm + 2, minHeight: 48 },
  size_lg: { paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md - 2, minHeight: 56 },

  // Variants
  variant_primary:   { backgroundColor: Colors.primary, ...Shadow.primary },
  variant_secondary: { backgroundColor: Colors.secondary, ...Shadow.secondary },
  variant_outline:   { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: Colors.primary },
  variant_ghost:     { backgroundColor: 'transparent' },
  variant_danger:    { backgroundColor: Colors.danger, ...Shadow.sm },

  // Labels
  label: { fontWeight: '600' as const },
  label_sm: { fontSize: 13 },
  label_md: { fontSize: 15 },
  label_lg: { fontSize: 16 },
  label_primary:   { color: Colors.textInvert },
  label_secondary: { color: Colors.textInvert },
  label_outline:   { color: Colors.primary },
  label_ghost:     { color: Colors.primary },
  label_danger:    { color: Colors.textInvert },
});
