import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Image, ImageSourcePropType, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SplashScreen from 'expo-splash-screen';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

/**
 * অ্যাপ খোলার অ্যানিমেশন। ফোনের নিজের স্প্ল্যাশ শুধু প্লেইন রঙ (কোনো বড় ছবি নয়); তার ওপরে এটি:
 *   ১. পঞ্চভুজের পাঁচটি কোণ চারদিক থেকে ঘুরে এসে একসাথে জোড়া লাগে, জোড়ার মুহূর্তে আলো ঝলকায়,
 *   ২. ভেতরের রঙ ভরে ওঠে, পাঁচ কোণে পালা করে তারার মতো ঝিলিক,
 *   ৩. ওপরের মিনার-ক্যালিগ্রাফি ওপর থেকে নিচে, তারপর নিচের "كتابك" ডান থেকে বামে দ্রুত লেখা হয়ে যায়
 *      (কলমের ডগায় আলো),
 *   ৪. পেছনে হোম পাতা লোড হয়ে গেলে লোগো একটু বড় হতে হতে পুরো পর্দা মিলিয়ে যায়।
 * সব নড়াচড়া নেটিভ থ্রেডে চলে, তাই পেছনে অ্যাপ লোড হলেও আটকায় না। বাছাই করা লোগোর রঙেই দেখায়।
 */

export const SPLASH_BG = '#071a25';

type Box = [number, number, number, number]; // x0, y0, x1, y1 (লোগোর মাপের ভগ্নাংশ)
type Look = { fillTop: string; fillBottom: string; stroke: string; strokeDeep: string; spark: string; glow: string; top: ImageSourcePropType; bottom: ImageSourcePropType; topBox: Box; bottomBox: Box };
const LOOKS: Record<string, Look> = {
  navy: {
    fillTop: '#1E4D68', fillBottom: '#123446', stroke: '#F6CE77', strokeDeep: '#D4A24C', spark: '#FFE8B0', glow: '#2A6A8C',
    top: require('../assets/splash/navy-top.png'), bottom: require('../assets/splash/navy-bottom.png'),
    topBox: [0.3711, 0.1836, 0.6016, 0.5957], bottomBox: [0.3057, 0.5869, 0.6934, 0.8311],
  },
  ivory: {
    fillTop: '#FFFDF7', fillBottom: '#F1E6CF', stroke: '#E8BE60', strokeDeep: '#C9963C', spark: '#FFF4D6', glow: '#6B5A2E',
    top: require('../assets/splash/ivory-top.png'), bottom: require('../assets/splash/ivory-bottom.png'),
    topBox: [0.3682, 0.1836, 0.6045, 0.5996], bottomBox: [0.3057, 0.5869, 0.6943, 0.835],
  },
  blue: {
    fillTop: '#FDFEFF', fillBottom: '#D8EFFA', stroke: '#A8D8F0', strokeDeep: '#6FB4DA', spark: '#FFFFFF', glow: '#3C8DB8',
    top: require('../assets/splash/blue-top.png'), bottom: require('../assets/splash/blue-bottom.png'),
    topBox: [0.3691, 0.1836, 0.6035, 0.5996], bottomBox: [0.3057, 0.5869, 0.6943, 0.835],
  },
};

// আসল লোগোর পঞ্চভুজ: কেন্দ্র (০.৫, ০.৫২৪৮), বাইরের ব্যাসার্ধ ০.৪৭৫৬
const CX = 0.5;
const CY = 0.5248;
const R = 0.4756;
const vertex = (k: number, r: number) => {
  const a = ((-90 + 72 * k) * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)] as const;
};

/** একটি কোণ: আগের বাহুর মাঝখান → শীর্ষবিন্দু → পরের বাহুর মাঝখান (পাঁচটি মিলে পুরো পঞ্চভুজ) */
function cornerPath(k: number, L: number, r: number) {
  const p = vertex(k, r);
  const a = vertex((k + 4) % 5, r);
  const b = vertex((k + 1) % 5, r);
  const m1 = [(a[0] + p[0]) / 2, (a[1] + p[1]) / 2];
  const m2 = [(b[0] + p[0]) / 2, (b[1] + p[1]) / 2];
  return `M${m1[0] * L} ${m1[1] * L} L${p[0] * L} ${p[1] * L} L${m2[0] * L} ${m2[1] * L}`;
}
function pentagonPath(L: number, r: number) {
  return [0, 1, 2, 3, 4].map((k, i) => `${i ? 'L' : 'M'}${vertex(k, r)[0] * L} ${vertex(k, r)[1] * L}`).join(' ') + ' Z';
}

const timing = (v: Animated.Value, toValue: number, duration: number, delay = 0, easing = Easing.out(Easing.cubic)) =>
  Animated.timing(v, { toValue, duration, delay, easing, useNativeDriver: true });

/**
 * কলমে লেখার মতো প্রকাশ: বাইরের বাক্স সরে, ভেতরের ছবি উল্টো দিকে সরে — ফলে ছবি স্থির থাকে,
 * শুধু দেখা যাওয়া অংশ বাড়ে। dir 'down' = ওপর থেকে নিচে, 'rtl' = ডান থেকে বামে (আরবি লেখার দিক)।
 */
function Writing({ src, box, L, p, dir, ink }: { src: ImageSourcePropType; box: Box; L: number; p: Animated.Value; dir: 'down' | 'rtl'; ink: string }) {
  const w = (box[2] - box[0]) * L;
  const h = (box[3] - box[1]) * L;
  const outer = dir === 'down' ? [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [-h, 0] }) }] : [{ translateX: p.interpolate({ inputRange: [0, 1], outputRange: [w, 0] }) }];
  const inner = dir === 'down' ? [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [h, 0] }) }] : [{ translateX: p.interpolate({ inputRange: [0, 1], outputRange: [-w, 0] }) }];
  const tip = p.interpolate({ inputRange: [0, 0.05, 0.85, 1], outputRange: [0, 1, 1, 0] });
  return (
    <View style={{ position: 'absolute', left: box[0] * L, top: box[1] * L, width: w, height: h, overflow: 'hidden' }}>
      <Animated.View style={{ width: w, height: h, overflow: 'hidden', transform: outer }}>
        <Animated.View style={{ width: w, height: h, transform: inner }}>
          <Image source={src} style={{ width: w, height: h }} resizeMode="stretch" fadeDuration={0} />
        </Animated.View>
        {/* কলমের ডগার আলো: লেখার কিনারায় */}
        <Animated.View
          pointerEvents="none"
          style={[
            dir === 'down' ? { position: 'absolute', left: w * 0.15, width: w * 0.7, bottom: -9, height: 18 } : { position: 'absolute', left: -10, top: h * 0.3, width: 20, height: h * 0.55 },
            { opacity: tip },
          ]}
        >
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id="tip" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.95} />
                <Stop offset="0.35" stopColor={ink} stopOpacity={0.7} />
                <Stop offset="1" stopColor={ink} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#tip)" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** চার কোণা তারা (ঝিলিক) */
function Spark({ x, y, size, color, v }: { x: number; y: number; size: number; color: string; v: Animated.Value }) {
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        opacity: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 0] }),
        transform: [{ scale: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.2, 1, 0.3] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '120deg'] }) }],
      }}
    >
      <Svg width={size} height={size} viewBox="-1 -1 2 2">
        <Path d="M0 -1 C0.1 -0.1 0.1 -0.1 1 0 C0.1 0.1 0.1 0.1 0 1 C-0.1 0.1 -0.1 0.1 -1 0 C-0.1 -0.1 -0.1 -0.1 0 -1Z" fill={color} />
      </Svg>
    </Animated.View>
  );
}

export function Splash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [look, setLook] = useState<Look | null>(null);
  const L = Math.round(Math.min(Dimensions.get('window').width * 0.5, 230));
  const sw = Math.max(2.6, L * 0.014);
  const corners = useRef([0, 1, 2, 3, 4].map(() => new Animated.Value(0))).current;
  const sparks = useRef([0, 1, 2, 3, 4].map(() => new Animated.Value(0))).current;
  const glow = useRef(new Animated.Value(0)).current;
  const join = useRef(new Animated.Value(0)).current;
  const fill = useRef(new Animated.Value(0)).current;
  const top = useRef(new Animated.Value(0)).current;
  const bottom = useRef(new Animated.Value(0)).current;
  const out = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // বাছাই করা লোগো (সেটিংয়ে রাখা); না থাকলে নেভি
  useEffect(() => {
    AsyncStorage.getItem('logo')
      .then((raw) => setLook(LOOKS[(raw && (JSON.parse(raw) as { id?: string }).id) || 'navy'] ?? LOOKS.navy))
      .catch(() => setLook(LOOKS.navy));
  }, []);

  useEffect(() => {
    if (!look) return;
    Animated.parallel([
      timing(glow, 1, 700),
      ...corners.map((v, k) => timing(v, 1, 520, k * 55, Easing.out(Easing.back(1.15)))),
      Animated.sequence([Animated.delay(470), timing(join, 1, 160, 0, Easing.out(Easing.quad)), timing(join, 0, 320, 0, Easing.in(Easing.quad))]),
      timing(fill, 1, 380, 430),
      ...sparks.map((v, k) => timing(v, 1, 560, 620 + k * 85, Easing.out(Easing.quad))),
      timing(top, 1, 420, 640, Easing.inOut(Easing.cubic)),
      timing(bottom, 1, 380, 980, Easing.out(Easing.cubic)),
    ]).start(() => setShown(true));
  }, [look, corners, sparks, glow, join, fill, top, bottom]);

  // অ্যানিমেশন শেষ আর পেছনের পাতা প্রস্তুত — দুটোই হলে মিলিয়ে যায়
  useEffect(() => {
    if (!shown || !ready || leaving) return;
    setLeaving(true);
    timing(out, 1, 480, 120, Easing.in(Easing.cubic)).start(() => onDone());
  }, [shown, ready, leaving, out, onDone]);

  const k = (x: number) => x * L;
  return (
    <Animated.View
      pointerEvents={leaving ? 'none' : 'auto'}
      onLayout={() => SplashScreen.hideAsync().catch(() => {})}
      style={[StyleSheet.absoluteFill, st.back, { opacity: out.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}
      accessibilityLabel="অ্যাপ খুলছে"
    >
      {look ? (
        <Animated.View style={{ width: L, height: L, transform: [{ scale: out.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }) }] }}>
          {/* পেছনের নরম আলো */}
          <Animated.View style={{ position: 'absolute', left: -L * 0.35, top: -L * 0.35, width: L * 1.7, height: L * 1.7, opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.55] }) }}>
            <Svg width="100%" height="100%">
              <Defs>
                <RadialGradient id="halo" cx="50%" cy="52%" r="50%">
                  <Stop offset="0" stopColor={look.glow} stopOpacity={0.9} />
                  <Stop offset="1" stopColor={look.glow} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#halo)" />
            </Svg>
          </Animated.View>

          {/* ভেতরের রঙ */}
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: fill, transform: [{ scale: fill.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}>
            <Svg width={L} height={L}>
              <Defs>
                <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={look.fillTop} />
                  <Stop offset="1" stopColor={look.fillBottom} />
                </LinearGradient>
              </Defs>
              <Path d={pentagonPath(L, R - 0.004)} fill="url(#fill)" />
            </Svg>
          </Animated.View>

          {/* পাঁচটি কোণ: ঘুরে এসে জোড়া লাগে */}
          {corners.map((v, i) => {
            const [vx, vy] = vertex(i, 1);
            const dx = (vx - CX) * L * 0.42;
            const dy = (vy - CY) * L * 0.42;
            return (
              <Animated.View
                key={i}
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  {
                    opacity: v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
                    transform: [
                      { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [dx, 0] }) },
                      { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [dy, 0] }) },
                      { rotate: v.interpolate({ inputRange: [0, 1], outputRange: [i % 2 ? '-28deg' : '28deg', '0deg'] }) },
                    ],
                  },
                ]}
              >
                <Svg width={L} height={L}>
                  <Defs>
                    <LinearGradient id={'g' + i} x1="0" y1="0" x2="1" y2="1">
                      <Stop offset="0" stopColor={look.stroke} />
                      <Stop offset="1" stopColor={look.strokeDeep} />
                    </LinearGradient>
                  </Defs>
                  <Path d={cornerPath(i, L, R - sw / L / 2)} stroke={`url(#g${i})`} strokeWidth={sw} strokeLinejoin="miter" strokeLinecap="butt" fill="none" />
                </Svg>
              </Animated.View>
            );
          })}

          {/* জোড়া লাগার মুহূর্তে পুরো রেখায় আলোর ঝলক */}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: join }]}>
            <Svg width={L} height={L}>
              <Path d={pentagonPath(L, R - sw / L / 2)} stroke={look.spark} strokeWidth={sw * 1.25} strokeLinejoin="round" fill="none" opacity={0.6} />
            </Svg>
          </Animated.View>

          {/* ক্যালিগ্রাফি লেখা হয়ে যায় */}
          <Writing src={look.top} box={look.topBox} L={L} p={top} dir="down" ink={look.stroke} />
          <Writing src={look.bottom} box={look.bottomBox} L={L} p={bottom} dir="rtl" ink={look.stroke} />

          {/* পাঁচ কোণে ঝিলিক */}
          {sparks.map((v, i) => {
            const [x, y] = vertex(i, R);
            return <Spark key={i} x={k(x)} y={k(y)} size={L * 0.16} color={look.spark} v={v} />;
          })}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const st = StyleSheet.create({
  back: { backgroundColor: SPLASH_BG, alignItems: 'center', justifyContent: 'center', zIndex: 1000, elevation: 1000 },
});
