/**
 * BaoVe360 Animation Utilities
 * Lightweight, 60fps-safe hooks and helpers.
 * All animations use useNativeDriver: true unless transform is non-native.
 */
import { useRef, useCallback } from "react";
import { Animated, Platform } from "react-native";
import { Animation } from "@/constants/theme";

// ─────────────────────────────────────────────────────────
// Press Scale — card/button press feedback
// ─────────────────────────────────────────────────────────
export function usePressScale(toScale = 0.96) {
  const scale = useRef(new Animated.Value(1)).current;

  const onPressIn = useCallback(() => {
    Animated.spring(scale, {
      toValue: toScale,
      ...Animation.springSnappy,
    }).start();
  }, [scale, toScale]);

  const onPressOut = useCallback(() => {
    Animated.spring(scale, {
      toValue: 1,
      ...Animation.springSnappy,
    }).start();
  }, [scale]);

  return { scale, onPressIn, onPressOut, animStyle: { transform: [{ scale }] } };
}

// ─────────────────────────────────────────────────────────
// Fade In — mount animation
// ─────────────────────────────────────────────────────────
export function useFadeIn(duration = Animation.normal, delay = 0) {
  const opacity = useRef(new Animated.Value(0)).current;

  const play = useCallback(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration,
      delay,
      easing: Animation.easeOut,
      useNativeDriver: true,
    }).start();
  }, [opacity, duration, delay]);

  return { opacity, play, animStyle: { opacity } };
}

// ─────────────────────────────────────────────────────────
// Slide Up + Fade — used for cards, modals, bottom sheets
// ─────────────────────────────────────────────────────────
export function useSlideUpFade(offset = 24, duration = Animation.normal, delay = 0) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(offset)).current;

  const play = useCallback(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1, duration, delay,
        easing: Animation.easeOut,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        delay,
        ...Animation.springGentle,
      }),
    ]).start();
  }, [opacity, translateY, duration, delay]);

  return {
    opacity, translateY, play,
    animStyle: { opacity, transform: [{ translateY }] },
  };
}

// ─────────────────────────────────────────────────────────
// Stagger List — animate list items in sequence
// ─────────────────────────────────────────────────────────
export function useStaggerList(count: number, staggerMs = 50) {
  const anims = useRef(
    Array.from({ length: count }, () => ({
      opacity: new Animated.Value(0),
      translateY: new Animated.Value(16),
    }))
  ).current;

  const play = useCallback(() => {
    const animations = anims.flatMap(({ opacity, translateY }, i) => [
      Animated.timing(opacity, {
        toValue: 1,
        duration: Animation.normal,
        delay: i * staggerMs,
        easing: Animation.easeOut,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: Animation.normal,
        delay: i * staggerMs,
        easing: Animation.easeOut,
        useNativeDriver: true,
      }),
    ]);
    Animated.parallel(animations).start();
  }, [anims, staggerMs]);

  const getItemStyle = (index: number) => {
    if (!anims[index]) return {};
    return {
      opacity: anims[index].opacity,
      transform: [{ translateY: anims[index].translateY }],
    };
  };

  return { play, getItemStyle };
}

// ─────────────────────────────────────────────────────────
// Pulse — for loading / attention indicators
// ─────────────────────────────────────────────────────────
export function usePulse(minOpacity = 0.4, maxOpacity = 1.0) {
  const opacity = useRef(new Animated.Value(maxOpacity)).current;

  const start = useCallback(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: minOpacity,
          duration: Animation.slow,
          easing: Animation.easeInOut,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: maxOpacity,
          duration: Animation.slow,
          easing: Animation.easeInOut,
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, [opacity, minOpacity, maxOpacity]);

  return { opacity, start, animStyle: { opacity } };
}

// ─────────────────────────────────────────────────────────
// Shake — for validation errors
// ─────────────────────────────────────────────────────────
export function useShake() {
  const translateX = useRef(new Animated.Value(0)).current;

  const shake = useCallback(() => {
    Animated.sequence([
      Animated.timing(translateX, { toValue: -8, duration: 60, useNativeDriver: true }),
      Animated.timing(translateX, { toValue:  8, duration: 60, useNativeDriver: true }),
      Animated.timing(translateX, { toValue: -6, duration: 60, useNativeDriver: true }),
      Animated.timing(translateX, { toValue:  6, duration: 60, useNativeDriver: true }),
      Animated.timing(translateX, { toValue:  0, duration: 60, useNativeDriver: true }),
    ]).start();
  }, [translateX]);

  return { shake, animStyle: { transform: [{ translateX }] } };
}

// ─────────────────────────────────────────────────────────
// Toggle Expand — for accordion / collapsible sections
// ─────────────────────────────────────────────────────────
export function useExpandHeight(collapsedH: number, expandedH: number) {
  const height = useRef(new Animated.Value(collapsedH)).current;
  const isOpen = useRef(false);

  const toggle = useCallback(() => {
    const toValue = isOpen.current ? collapsedH : expandedH;
    isOpen.current = !isOpen.current;
    Animated.spring(height, {
      toValue,
      ...Animation.springGentle,
    }).start();
  }, [height, collapsedH, expandedH]);

  return { height, toggle, animStyle: { height } };
}

// ─────────────────────────────────────────────────────────
// Rotate — for spinners, chevron toggles
// ─────────────────────────────────────────────────────────
export function useRotate(fromDeg = '0deg', toDeg = '180deg') {
  const rotation = useRef(new Animated.Value(0)).current;
  const isFlipped = useRef(false);

  const flip = useCallback(() => {
    const toValue = isFlipped.current ? 0 : 1;
    isFlipped.current = !isFlipped.current;
    Animated.spring(rotation, {
      toValue,
      ...Animation.springSnappy,
    }).start();
  }, [rotation]);

  const rotateStr = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: [fromDeg, toDeg],
  });

  return { flip, animStyle: { transform: [{ rotate: rotateStr }] } };
}
