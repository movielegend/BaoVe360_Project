/**
 * BaoVe360 Design System — Theme v2.1
 * iOS Human Interface Guidelines + Glassmorphism + Enterprise Premium
 * Single source of truth for all design decisions.
 */
import { Easing as RNEasing, Platform } from "react-native";

// ─────────────────────────────────────────────────────────
// COLORS
// ─────────────────────────────────────────────────────────
export const Colors = {
  // Brand
  primary:       '#0BB783',
  primaryDark:   '#089968',
  primaryLight:  '#E6FBF4',
  secondary:     '#4F46E5',
  secondaryDark: '#3730A3',
  secondaryLight:'#EEF2FF',

  // Semantic
  success:       '#22C55E',
  successDark:   '#16A34A',
  successLight:  '#F0FDF4',
  warning:       '#F59E0B',
  warningDark:   '#D97706',
  warningLight:  '#FFFBEB',
  danger:        '#EF4444',
  dangerDark:    '#DC2626',
  dangerLight:   '#FEF2F2',
  info:          '#3B82F6',
  infoDark:      '#2563EB',
  infoLight:     '#EFF6FF',

  // Neutral
  background:    '#F5F7FA',
  card:          '#FFFFFF',
  surface:       '#F0F2F5',
  surfaceAlt:    '#FAFAFA',
  border:        '#E5E7EB',
  borderDark:    '#D1D5DB',
  divider:       '#F3F4F6',

  // Text
  text:          '#111827',
  textSecond:    '#374151',
  textMuted:     '#6B7280',
  textLight:     '#9CA3AF',
  textInvert:    '#FFFFFF',
  textDisabled:  '#D1D5DB',

  // Overlay
  overlay:       'rgba(0,0,0,0.5)',
  overlayLight:  'rgba(0,0,0,0.08)',
  overlayDark:   'rgba(0,0,0,0.72)',

  // Gradient presets (typed tuples for LinearGradient)
  gradientPrimary:   ['#0BB783', '#089968']   as [string, string],
  gradientSecondary: ['#4F46E5', '#7C3AED']   as [string, string],
  gradientCard:      ['#FFFFFF', '#F9FAFB']   as [string, string],
  gradientDark:      ['#1F2937', '#111827']   as [string, string],
  gradientWarm:      ['#F59E0B', '#D97706']   as [string, string],
  gradientDanger:    ['#EF4444', '#DC2626']   as [string, string],
};

// ─────────────────────────────────────────────────────────
// TYPOGRAPHY
// ─────────────────────────────────────────────────────────
export const Typography = {
  // Display
  display:   { fontSize: 34, fontWeight: '700' as const, letterSpacing: -1.0, lineHeight: 42 },
  // Headings
  h1:        { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.5, lineHeight: 36 },
  h2:        { fontSize: 22, fontWeight: '700' as const, letterSpacing: -0.3, lineHeight: 30 },
  h3:        { fontSize: 18, fontWeight: '600' as const, letterSpacing: -0.2, lineHeight: 26 },
  h4:        { fontSize: 15, fontWeight: '600' as const, letterSpacing: 0,    lineHeight: 22 },
  // Body
  body:      { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  bodyMedium:{ fontSize: 15, fontWeight: '500' as const, lineHeight: 22 },
  bodySemiBold:{ fontSize: 15, fontWeight: '600' as const, lineHeight: 22 },
  bodySmall: { fontSize: 13, fontWeight: '400' as const, lineHeight: 20 },
  bodySmallMedium: { fontSize: 13, fontWeight: '500' as const, lineHeight: 20 },
  // Utility
  caption:   { fontSize: 11, fontWeight: '500' as const, letterSpacing: 0.2, lineHeight: 16 },
  label:     { fontSize: 12, fontWeight: '600' as const, letterSpacing: 0.5, lineHeight: 18 },
  overline:  { fontSize: 10, fontWeight: '700' as const, letterSpacing: 1.5, lineHeight: 14, textTransform: 'uppercase' as const },
  // Numeric
  numLarge:  { fontSize: 32, fontWeight: '700' as const, letterSpacing: -1, fontVariant: ['tabular-nums'] as any },
  numMedium: { fontSize: 20, fontWeight: '700' as const, letterSpacing: -0.5, fontVariant: ['tabular-nums'] as any },
  numSmall:  { fontSize: 14, fontWeight: '600' as const, fontVariant: ['tabular-nums'] as any },
};

// ─────────────────────────────────────────────────────────
// SPACING
// ─────────────────────────────────────────────────────────
export const Spacing = {
  xxs: 2,
  xs:  4,
  sm:  8,
  md:  16,
  lg:  24,
  xl:  32,
  xxl: 48,
  xxxl:64,
};

// ─────────────────────────────────────────────────────────
// RADIUS
// ─────────────────────────────────────────────────────────
export const Radius = {
  xs:   6,
  sm:   10,
  md:   14,
  lg:   18,
  xl:   24,
  xxl:  32,
  full: 9999,
};

// ─────────────────────────────────────────────────────────
// SHADOW
// ─────────────────────────────────────────────────────────
export const Shadow = {
  none: {},
  xs: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  sm: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  md: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  lg: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.10,
    shadowRadius: 24,
    elevation: 8,
  },
  xl: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.14,
    shadowRadius: 40,
    elevation: 16,
  },
  primary: {
    shadowColor: '#0BB783',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.30,
    shadowRadius: 20,
    elevation: 10,
  },
  secondary: {
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 8,
  },
};

// ─────────────────────────────────────────────────────────
// ANIMATION
// ─────────────────────────────────────────────────────────
export const Animation = {
  // Durations (ms)
  micro:  100,
  fast:   200,
  normal: 300,
  slow:   500,
  lazy:   700,

  // Spring presets (for Animated.spring)
  springSnappy: { damping: 18, stiffness: 260, useNativeDriver: true },
  springBouncy: { damping: 12, stiffness: 200, useNativeDriver: true },
  springGentle: { damping: 22, stiffness: 180, useNativeDriver: true },

  // Easing curves
  easeOut:     RNEasing.out(RNEasing.cubic),
  easeIn:      RNEasing.in(RNEasing.cubic),
  easeInOut:   RNEasing.inOut(RNEasing.cubic),
  easeElastic: RNEasing.elastic(1.2),
};

// ─────────────────────────────────────────────────────────
// ICON SIZES  — standard sizes across the entire app
// ─────────────────────────────────────────────────────────
export const IconSizes = {
  xs:  14,   // meta info, inline text
  sm:  16,   // list item accessory
  md:  20,   // button icon, nav bar
  lg:  24,   // tab bar, card header
  xl:  32,   // empty state, badge button
  xxl: 48,   // hero / splash
};

// ─────────────────────────────────────────────────────────
// Z-INDEX  — layer stack
// ─────────────────────────────────────────────────────────
export const ZIndex = {
  base:       0,
  card:       10,
  header:     20,
  dropdown:   30,
  fab:        40,
  modal:      50,
  toast:      60,
  tooltip:    70,
};

// ─────────────────────────────────────────────────────────
// HIT SLOP  — accessibility minimum touch target 44×44pt
// ─────────────────────────────────────────────────────────
export const HitSlop = {
  /** Expands a small element to 44×44pt touch target */
  standard: { top: 8, bottom: 8, left: 8, right: 8 } as const,
  /** For very small icons or text links */
  generous: { top: 12, bottom: 12, left: 12, right: 12 } as const,
};

// ─────────────────────────────────────────────────────────
// BREAKPOINTS  — responsive layout
// ─────────────────────────────────────────────────────────
export const Breakpoints = {
  phoneSm:  375,   // iPhone SE
  phone:    390,   // iPhone 14 Pro
  phoneLg:  430,   // iPhone 14 Pro Max
  tablet:   768,   // iPad / Android tablet
};

// ─────────────────────────────────────────────────────────
// LAYOUT HELPERS
// ─────────────────────────────────────────────────────────
export const Layout = {
  /** Standard content horizontal padding */
  contentPad: Spacing.md,
  /** Max card width on wide screens */
  maxCardWidth: 560,
  /** Standard list item min height (accessibility) */
  listItemHeight: 56,
  /** Standard tab bar height */
  tabBarHeight: Platform.OS === 'ios' ? 84 : 64,
  /** Standard header height */
  headerHeight: 56,
};
