import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Polygon, Stop } from 'react-native-svg';

/**
 * লোগোর পাঁচ কোনা (পেন্টাগন) নকশা: একটি পাঁচ কোনার ভেতরে আরেকটি পাঁচ কোনা — চাঁদ, তারা, লেখা ছাড়া শুধু আকৃতি।
 * প্রোফাইল কার্ড আর সাংগঠনিক কাঠামোর ওপরের কার্ডের পেছনে বসে। রংগুলো এখানে স্থির (ডার্ক মোডেও একই নেভি কার্ড)।
 */
export const BRAND = { navy: '#0C2536', deep: '#081A26', sky: '#00B5F1', red: '#E5383B', ink: '#FEFEFE', sub: '#C9E2EF', soft: '#A9CADB' };

/** কেন্দ্র (cx, cy), ব্যাসার্ধ r — ওপরে একটি কোনা */
export function pentPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let k = 0; k < 5; k++) {
    const a = ((-90 + k * 72) * Math.PI) / 180;
    pts.push((cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1));
  }
  return pts.join(' ');
}

/** কার্ডের পুরো পেছন জুড়ে বসে (absoluteFill)। ধীরে ঘোরে না — শুধু খোলার সময় আলতো ফুটে ওঠে */
export function PentagonBackdrop({ line = BRAND.red, strength = 1 }: { line?: string; strength?: number }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (box.w > 0) Animated.timing(fade, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [box.w, fade]);
  const { w, h } = box;
  const R = Math.max(130, Math.min(175, w * 0.47));
  const bx = w - R * 0.13;
  const by = R * 0.27;
  const r2 = Math.max(60, R * 0.54);
  const sx = r2 * 0.33;
  const sy = h + r2 * 0.02;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {w > 0 ? (
        <Animated.View style={{ flex: 1, opacity: fade, transform: [{ scale: fade.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1] }) }] }}>
          <Svg width={w} height={h}>
            <Defs>
              <LinearGradient id="pgFill" x1="0" y1="0" x2="0.35" y2="1">
                <Stop offset="0" stopColor={BRAND.sky} stopOpacity={0.38 * strength} />
                <Stop offset="1" stopColor={BRAND.sky} stopOpacity={0.05 * strength} />
              </LinearGradient>
              <LinearGradient id="pgEdge" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#5FD4FF" stopOpacity={0.85 * strength} />
                <Stop offset="1" stopColor={BRAND.sky} stopOpacity={0.12 * strength} />
              </LinearGradient>
            </Defs>
            <Polygon points={pentPoints(bx, by, R)} fill="url(#pgFill)" stroke="url(#pgEdge)" strokeWidth={1.4} strokeLinejoin="round" />
            <Polygon points={pentPoints(bx, by, R * 0.8)} fill="none" stroke={line} strokeOpacity={0.85 * strength} strokeWidth={1.8} strokeLinejoin="round" />
            <Polygon points={pentPoints(sx, sy, r2)} fill={BRAND.sky} fillOpacity={0.06 * strength} stroke={BRAND.sky} strokeOpacity={0.22 * strength} strokeWidth={1.2} strokeLinejoin="round" />
            <Polygon points={pentPoints(sx, sy, r2 * 0.8)} fill="none" stroke={line} strokeOpacity={0.35 * strength} strokeWidth={1.2} strokeLinejoin="round" />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** ছোট পাঁচ কোনার চিহ্ন (ব্যাজ, তালিকার আইকনের পেছনে) */
export function PentagonMark({ size = 40, fill = BRAND.sky, line = BRAND.red, children }: { size?: number; fill?: string; line?: string; children?: React.ReactNode }) {
  const c = size / 2;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Polygon points={pentPoints(c, c + size * 0.04, size * 0.5)} fill={fill} />
        <Polygon points={pentPoints(c, c + size * 0.04, size * 0.4)} fill="none" stroke={line} strokeWidth={Math.max(1, size / 30)} strokeLinejoin="round" />
      </Svg>
      {children}
    </View>
  );
}
