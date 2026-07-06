import React from 'react';
import { View, Text, Image, StyleSheet, ViewStyle } from 'react-native';
import { Colors, Radius, Typography } from '@/constants/theme';

type Size = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_MAP: Record<Size, number> = {
  xs: 28, sm: 36, md: 44, lg: 56, xl: 72,
};

const FONT_MAP: Record<Size, number> = {
  xs: 11, sm: 13, md: 16, lg: 20, xl: 26,
};

function getInitials(name: string): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function stringToColor(name: string): string {
  const palette = [
    '#0BB783', '#4F46E5', '#F59E0B', '#EF4444',
    '#3B82F6', '#8B5CF6', '#EC4899', '#14B8A6',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return palette[Math.abs(hash) % palette.length];
}

interface AvatarProps {
  name?: string;
  uri?: string | null;
  size?: Size;
  style?: ViewStyle;
  badge?: number;
}

export default function Avatar({ name = '', uri, size = 'md', style, badge }: AvatarProps) {
  const dim   = SIZE_MAP[size];
  const fs    = FONT_MAP[size];
  const color = stringToColor(name || 'User');

  return (
    <View style={[{ width: dim, height: dim }, style]}>
      {uri ? (
        <Image
          source={{ uri }}
          style={{ width: dim, height: dim, borderRadius: dim / 2 }}
          resizeMode="cover"
        />
      ) : (
        <View style={[styles.initials, {
          width: dim, height: dim, borderRadius: dim / 2, backgroundColor: color,
        }]}>
          <Text style={{ fontSize: fs, fontWeight: '700', color: '#fff' }}>
            {getInitials(name)}
          </Text>
        </View>
      )}
      {badge != null && badge > 0 && (
        <View style={[styles.badge, { minWidth: 18, height: 18, borderRadius: 9 }]}>
          <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  initials: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: Colors.card,
  },
  badgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
});
