import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { Colors, Radius, Spacing } from '@/constants/theme';

export type BadgeColor = 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const BG: Record<BadgeColor, string> = {
  primary:   Colors.primaryLight,
  secondary: Colors.secondaryLight,
  success:   Colors.successLight,
  warning:   Colors.warningLight,
  danger:    Colors.dangerLight,
  info:      Colors.infoLight,
  neutral:   Colors.surface,
};
const FG: Record<BadgeColor, string> = {
  primary:   Colors.primary,
  secondary: Colors.secondary,
  success:   Colors.success,
  warning:   Colors.warning,
  danger:    Colors.danger,
  info:      Colors.info,
  neutral:   Colors.textMuted,
};

interface BadgeProps {
  label: string;
  /** Alias for color — use either */
  variant?: BadgeColor;
  color?: BadgeColor;
  dot?: boolean;
  size?: 'sm' | 'md';
  style?: ViewStyle;
}

export default function Badge({ label, color, variant, dot = false, size = 'md', style }: BadgeProps) {
  const c: BadgeColor = color ?? variant ?? 'neutral';
  return (
    <View style={[styles.container, { backgroundColor: BG[c] }, size === 'sm' && styles.sm, style]}>
      {dot && <View style={[styles.dot, { backgroundColor: FG[c] }]} />}
      <Text style={[styles.text, { color: FG[c] }, size === 'sm' && styles.textSm]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs + 1,
    borderRadius: Radius.full,
    alignSelf: 'flex-start',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: Spacing.xxs + 2,
  },
  text: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  sm: {
    paddingHorizontal: Spacing.xs + 2,
    paddingVertical: 1,
  },
  textSm: {
    fontSize: 10,
  },
});
