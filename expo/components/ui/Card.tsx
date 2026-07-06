import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { Colors, Radius, Shadow, Spacing } from '@/constants/theme';

interface CardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  padding?: number;
  radius?: number;
  shadow?: 'none' | 'xs' | 'sm' | 'md' | 'lg';
}

export default function Card({
  children,
  style,
  padding = Spacing.md,
  radius = Radius.lg,
  shadow = 'sm',
}: CardProps) {
  return (
    <View style={[
      styles.card,
      { padding, borderRadius: radius },
      Shadow[shadow],
      style,
    ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
  },
});
