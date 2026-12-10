import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, PanResponder, StyleSheet, useWindowDimensions, View } from 'react-native';

/**
 * নিচ থেকে উঠে আসা পূর্ণ পাতা (যেমন সীরাহর অডিও প্লেয়ার)।
 * খোলার সময় নিচ থেকে স্প্রিংয়ে ওঠে, পেছনের পাতা আলতো অন্ধকার হয়;
 * বন্ধের সময় (তীর, ফোনের ব্যাক বা নিচে টানলে) মসৃণভাবে নেমে যায়, তারপর স্ট্যাক থেকে সরে।
 * App.tsx এই পাতার নিচের পাতাটিকে দেখিয়ে রাখে, তাই ওঠা-নামার সময় পেছনে আগের পাতাই দেখা যায়।
 */
type SheetApi = {
  /** বন্ধ করুন (অ্যানিমেশনসহ) */
  close: () => void;
  /** যে অংশ ধরে নিচে টেনে বন্ধ করা যায় (ওপরের বার) */
  drag: ReturnType<typeof PanResponder.create>['panHandlers'] | Record<string, never>;
};
const SheetCtx = createContext<SheetApi>({ close: () => {}, drag: {} });
export const useSheet = () => useContext(SheetCtx);

let reduce = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((v) => (reduce = v))
  .catch(() => {});

export function SheetIn({ closing, onClosed, onClose, children }: { closing: boolean; onClosed: () => void; onClose: () => void; children: React.ReactNode }) {
  const { height } = useWindowDimensions();
  const y = useRef(new Animated.Value(reduce ? 0 : height)).current;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    Animated.spring(y, { toValue: 0, damping: 28, stiffness: 240, mass: 1, overshootClamping: true, useNativeDriver: true }).start();
  }, [y]);

  useEffect(() => {
    if (!closing) return;
    Animated.timing(y, { toValue: height, duration: reduce ? 120 : 320, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => onClosed());
  }, [closing, height, y, onClosed]);

  // ওপরের বার ধরে নিচে টানলে পাতা আঙুলের সাথে নামে; যথেষ্ট টানলে বা জোরে ছাড়লে বন্ধ
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
        onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 130 || g.vy > 1.05) closeRef.current();
          else Animated.spring(y, { toValue: 0, damping: 22, stiffness: 260, useNativeDriver: true }).start();
        },
        onPanResponderTerminate: () => Animated.spring(y, { toValue: 0, damping: 22, stiffness: 260, useNativeDriver: true }).start(),
      }),
    [y]
  );

  const api = useMemo<SheetApi>(() => ({ close: () => closeRef.current(), drag: pan.panHandlers }), [pan]);
  const dim = y.interpolate({ inputRange: [0, height], outputRange: [1, 0], extrapolate: 'clamp' });
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.dim, { opacity: dim }]} />
      <Animated.View style={[st.sheet, { transform: [{ translateY: y }] }]}>
        <SheetCtx.Provider value={api}>{children}</SheetCtx.Provider>
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  dim: { backgroundColor: 'rgba(4,14,22,0.55)' },
  sheet: { flex: 1, overflow: 'hidden' },
});
