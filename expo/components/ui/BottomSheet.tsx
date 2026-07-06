import React, { useEffect, useRef, useCallback } from 'react';
import {
  Modal, View, Text, TouchableOpacity, Animated,
  PanResponder, StyleSheet, Dimensions, Platform,
} from 'react-native';
import { Colors, Radius, Shadow, Spacing } from '@/constants/theme';

const SCREEN_H = Dimensions.get('window').height;

interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  snapTo?: number; // 0-1 fraction of screen height
}

export default function BottomSheet({
  visible, onClose, title, children, snapTo = 0.5,
}: BottomSheetProps) {
  const translateY = useRef(new Animated.Value(SCREEN_H)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;

  const open = useCallback(() => {
    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0, useNativeDriver: true, damping: 18, stiffness: 200,
      }),
      Animated.timing(overlayOpacity, {
        toValue: 1, duration: 250, useNativeDriver: true,
      }),
    ]).start();
  }, [translateY, overlayOpacity]);

  const close = useCallback(() => {
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: SCREEN_H, duration: 280, useNativeDriver: true,
      }),
      Animated.timing(overlayOpacity, {
        toValue: 0, duration: 250, useNativeDriver: true,
      }),
    ]).start(() => onClose());
  }, [translateY, overlayOpacity, onClose]);

  useEffect(() => {
    if (visible) open(); else translateY.setValue(SCREEN_H);
  }, [visible]);

  const panResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 5,
    onPanResponderMove: (_, g) => {
      if (g.dy > 0) translateY.setValue(g.dy);
    },
    onPanResponderRelease: (_, g) => {
      if (g.dy > 80 || g.vy > 0.5) close();
      else open();
    },
  })).current;

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent>
      <View style={styles.container}>
        <Animated.View style={[styles.overlay, { opacity: overlayOpacity }]}>
          <TouchableOpacity style={StyleSheet.absoluteFill} onPress={close} />
        </Animated.View>
        <Animated.View
          style={[styles.sheet, { maxHeight: SCREEN_H * snapTo, transform: [{ translateY }] }]}
          {...panResponder.panHandlers}
        >
          <View style={styles.handle} />
          {title && (
            <View style={styles.header}>
              <Text style={styles.title}>{title}</Text>
            </View>
          )}
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Colors.overlay,
  },
  sheet: {
    backgroundColor: Colors.card,
    borderTopLeftRadius: Radius.xxl,
    borderTopRightRadius: Radius.xxl,
    paddingBottom: Platform.OS === 'ios' ? 34 : Spacing.lg,
    ...Shadow.xl,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    alignSelf: 'center',
    marginTop: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  header: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'center',
  },
});
