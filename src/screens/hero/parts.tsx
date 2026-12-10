import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Mask, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bn } from '../../bn';
import { Icon, IconName } from '../../icons';
import { keep } from '../../palette';
import { pentPoints } from '../../pentagon';
import { C, F } from '../../theme';
import { s as us, useGlass } from '../../ui';

/**
 * ফজরের হিরোর অংশগুলো — অ্যাপের থিম মেনে (ক্লাসিক / লিকুইড গ্লাস / ডার্ক)।
 * রং শুধু অ্যাপের: নেভি, নীল, আকাশি (আর লোগোর লাল শুধু ধারার আগুনে)। কোনো হলুদ/সোনালি নেই।
 */
export const H = {
  /** হালকা কার্ডে উজ্জ্বল লেখা/আইকন (আকাশি-নীল, সাদার ওপর পড়া যায়) */
  ink: '#0879AE',
  soft: '#E6F6FD',
  line: '#BCE4F5',
  sky: '#00B5F1',
  blue: '#0A6A94',
  greenSoft: '#E8F8EF',
  /** ধারার আগুন: লোগোর লাল */
  flame: '#E5383B',
  flameSoft: '#FDECEC',
};

let ids = 0;
const useId = (p: string) => useRef(p + ++ids).current;

// ---------------- ভোরের আকাশ (অ্যাপের রঙে) ----------------
/**
 * রাতের নেভি থেকে দিগন্তের আকাশি — "নীল প্রহর"-এর ভোর। সব রং keep(): ডার্ক মোডেও একই থাকে।
 */
export const SKY = {
  night: keep('#061521'),
  deep: keep('#0A2740'),
  ocean: keep('#0D4466'),
  blue: keep('#11709A'),
  horizon: keep('#1A93C4'),
  glow: keep('#5FD3F7'),
  ice: keep('#E3F7FF'),
  ink: keep('#FFFFFF'),
  sub: keep('#C9E2EF'),
  mute: keep('#93B8CB'),
  hill: keep('#0B3A57'),
  near: keep('#072235'),
  sil: keep('#04121C'),
  green: keep('#5EE7A0'),
  flame: keep('#FF6B6E'),
};

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((v) => (reduceMotion = v))
  .catch(() => {});

// নির্দিষ্ট বীজের এলোমেলো সংখ্যা: তারাগুলো প্রতিবার একই জায়গায়
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** মসজিদের ছায়া-রেখা (গম্বুজ, দুই মিনার, ছোট দুই গম্বুজ) — ভূমি y = g */
function mosquePath(cx: number, g: number, k = 1): string {
  const x = (v: number) => (cx + v * k).toFixed(1);
  const y = (v: number) => (g - v * k).toFixed(1);
  return [
    `M${x(-46)} ${y(0)} V${y(34)} H${x(-34)} C${x(-34)} ${y(62)} ${x(-14)} ${y(74)} ${x(0)} ${y(80)} C${x(14)} ${y(74)} ${x(34)} ${y(62)} ${x(34)} ${y(34)} H${x(46)} V${y(0)} Z`,
    `M${x(-1.2)} ${y(80)} V${y(92)} H${x(1.2)} V${y(80)} Z`,
    `M${x(-66)} ${y(0)} V${y(78)} L${x(-61)} ${y(96)} L${x(-56)} ${y(78)} V${y(0)} Z M${x(-68)} ${y(62)} H${x(-54)} V${y(58)} H${x(-68)} Z`,
    `M${x(56)} ${y(0)} V${y(78)} L${x(61)} ${y(96)} L${x(66)} ${y(78)} V${y(0)} Z M${x(54)} ${y(62)} H${x(68)} V${y(58)} H${x(54)} Z`,
    `M${x(-56)} ${y(0)} V${y(22)} C${x(-56)} ${y(34)} ${x(-46)} ${y(38)} ${x(-46)} ${y(38)} V${y(0)} Z`,
    `M${x(46)} ${y(0)} V${y(38)} C${x(46)} ${y(38)} ${x(56)} ${y(34)} ${x(56)} ${y(22)} V${y(0)} Z`,
  ].join(' ');
}

/**
 * ভোরের আকাশ: ওপরে রাতের নেভি, দিগন্তে আকাশি আলো, তারা, পঞ্চভুজের আভায় ঘেরা চাঁদ,
 * দূরের পাহাড় আর মসজিদের ছায়া। glow (০–১): আজ যত এগোবেন, দিগন্তের আলো তত ওপরে ওঠে।
 */
export function DawnSky({ height, glow = 0.4, mosque = true, stars = 44, seed = 7, moon = [336, 42], halo = 1 }: { height: number; glow?: number; mosque?: boolean; stars?: number; seed?: number; moon?: [number, number]; halo?: number }) {
  const W = 400;
  const Hh = height;
  const pts = useMemo(() => {
    const r = rng(seed);
    return Array.from({ length: stars }, () => ({ x: r() * W, y: r() * Hh * 0.6, rad: 0.45 + r() * 1.15, o: 0.3 + r() * 0.6 }));
  }, [Hh, stars, seed]);
  const g = Hh - 2;
  const sunY = Hh + 46 - Math.max(0, Math.min(1, glow)) * 50;
  const [mx, my] = moon;
  const id = useId('sky');
  return (
    <Svg width="100%" height={Hh} viewBox={`0 0 ${W} ${Hh}`} preserveAspectRatio="xMidYMax slice" style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={id + 'a'} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={SKY.night} />
          <Stop offset="0.4" stopColor={SKY.deep} />
          <Stop offset="0.68" stopColor={SKY.ocean} />
          <Stop offset="0.88" stopColor={SKY.blue} />
          <Stop offset="1" stopColor={SKY.horizon} />
        </LinearGradient>
        <RadialGradient id={id + 'b'} cx="200" cy={sunY} rx="240" ry="150" fx="200" fy={sunY} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={SKY.ice} stopOpacity="0.9" />
          <Stop offset="0.16" stopColor={SKY.glow} stopOpacity="0.6" />
          <Stop offset="0.45" stopColor={keep('#00B5F1')} stopOpacity="0.22" />
          <Stop offset="1" stopColor={keep('#00B5F1')} stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id={id + 'c'} cx={mx} cy={my} r={58 * halo} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={SKY.glow} stopOpacity="0.26" />
          <Stop offset="1" stopColor={SKY.glow} stopOpacity="0" />
        </RadialGradient>
        <Mask id={id + 'm'}>
          <Rect x="0" y="0" width={W} height={Hh} fill={keep('#000000')} />
          <Circle cx={mx} cy={my} r="13" fill={keep('#FFFFFF')} />
          <Circle cx={mx + 6} cy={my - 5} r="11.5" fill={keep('#000000')} />
        </Mask>
      </Defs>
      <Rect x="0" y="0" width={W} height={Hh} fill={`url(#${id}a)`} />
      {pts.map((p, i) => (
        <Circle key={i} cx={p.x} cy={p.y} r={p.rad} fill={SKY.ice} fillOpacity={p.o} />
      ))}
      {/* চাঁদের চারপাশে অ্যাপের প্রতীকের পঞ্চভুজের আভা */}
      <Circle cx={mx} cy={my} r={58 * halo} fill={`url(#${id}c)`} />
      <Polygon points={pentPoints(mx, my + 2, 30 * halo)} fill="none" stroke={SKY.glow} strokeOpacity={0.18} strokeWidth={1} strokeLinejoin="round" />
      <Polygon points={pentPoints(mx, my + 3, 44 * halo)} fill="none" stroke={SKY.glow} strokeOpacity={0.09} strokeWidth={1} strokeLinejoin="round" />
      <Rect x="0" y="0" width={W} height={Hh} fill={SKY.ice} mask={`url(#${id}m)`} />
      <Ellipse cx="200" cy={sunY} rx="240" ry="150" fill={`url(#${id}b)`} />
      {/* দূরের ও কাছের পাহাড় */}
      <Path d={`M0 ${g - 24} Q 60 ${g - 42} 120 ${g - 28} T 240 ${g - 32} T 400 ${g - 26} V ${Hh} H 0 Z`} fill={SKY.hill} fillOpacity={0.85} />
      <Path d={`M0 ${g - 11} Q 80 ${g - 24} 160 ${g - 13} T 300 ${g - 15} T 400 ${g - 9} V ${Hh} H 0 Z`} fill={SKY.near} />
      {mosque ? <Path d={mosquePath(330, g - 5, 0.56)} fill={SKY.sil} /> : null}
      <Rect x="0" y={g - 6} width={W} height={Hh - g + 6} fill={SKY.sil} />
    </Svg>
  );
}

/** ঝিকিমিকি তারা: কয়েকটি বিন্দু ধীরে জ্বলে-নেভে, দুটি চার-কোনা ঝলক */
export function Twinkles({ height, count = 7, seed = 3 }: { height: number; count?: number; seed?: number }) {
  const items = useMemo(() => {
    const r = rng(seed);
    return Array.from({ length: count }, (_, i) => ({ l: 3 + r() * 80, t: 8 + r() * height * 0.42, d: 1300 + r() * 1900, s: 2.2 + r() * 1.8, spark: i < 2 }));
  }, [height, count, seed]);
  if (reduceMotion) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {items.map((it, i) => (
        <Twinkle key={i} {...it} />
      ))}
    </View>
  );
}

function Twinkle({ l, t, d, s, spark }: { l: number; t: number; d: number; s: number; spark: boolean }) {
  const a = useRef(new Animated.Value(0.2)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 1, duration: d, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(a, { toValue: 0.12, duration: d, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [a, d]);
  if (!spark) return <Animated.View style={{ position: 'absolute', left: `${l}%`, top: t, width: s, height: s, borderRadius: s, backgroundColor: SKY.ice, opacity: a }} />;
  const z = 11;
  return (
    <Animated.View style={{ position: 'absolute', left: `${l}%`, top: t, width: z, height: z, alignItems: 'center', justifyContent: 'center', opacity: a, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
      <View style={{ position: 'absolute', width: z, height: 1.4, borderRadius: 1, backgroundColor: SKY.ice }} />
      <View style={{ position: 'absolute', width: 1.4, height: z, borderRadius: 1, backgroundColor: SKY.ice }} />
      <View style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: SKY.ink }} />
    </Animated.View>
  );
}

/** মাঝে মাঝে (৫–১০ সেকেন্ডে একবার) আকাশ চিরে একটি উল্কা */
export function ShootingStar({ height }: { height: number }) {
  const v = useRef(new Animated.Value(0)).current;
  const [pos, setPos] = useState({ x: 60, y: 20 });
  const gid = useId('ss');
  useEffect(() => {
    if (reduceMotion) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const run = () => {
      timer = setTimeout(() => {
        if (!alive) return;
        setPos({ x: 45 + Math.random() * 45, y: 6 + Math.random() * Math.max(10, height * 0.25) });
        v.setValue(0);
        Animated.timing(v, { toValue: 1, duration: 950, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => alive && run());
      }, 4500 + Math.random() * 5500);
    };
    run();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [v, height]);
  if (reduceMotion) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: `${pos.x}%`,
        top: pos.y,
        opacity: v.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 0.8, 0] }),
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, -150] }) }, { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, 64] }) }, { rotate: '156.9deg' }],
      }}
    >
      <Svg width={86} height={4}>
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={SKY.ice} stopOpacity="0" />
            <Stop offset="1" stopColor={SKY.ink} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="1.2" width="86" height="1.6" rx="0.8" fill={`url(#${gid})`} />
        <Circle cx="84.5" cy="2" r="1.8" fill={SKY.ink} />
      </Svg>
    </Animated.View>
  );
}

/** ভোরের আকাশের কার্ড: পেছনে আকাশ, তারা, উল্কা; ভেতরে সাদা লেখা */
export function SkyCard({ children, style, glow, pad = 18, mosque = true, moon, halo }: { children: React.ReactNode; style?: ViewStyle; glow?: number; pad?: number; mosque?: boolean; moon?: [number, number]; halo?: number }) {
  const [h, setH] = useState(0);
  return (
    <View style={[sk.card, style]} onLayout={(e) => setH(Math.round(e.nativeEvent.layout.height))}>
      {h > 0 ? (
        <>
          <DawnSky height={h} glow={glow} mosque={mosque} moon={moon} halo={halo} />
          <Twinkles height={h} />
          <ShootingStar height={h} />
        </>
      ) : null}
      <View style={{ padding: pad, gap: 14 }}>{children}</View>
    </View>
  );
}

/** আকাশের কার্ডে কাচের মতো ছোট ঘর */
export function SkyPill({ children, style, on }: { children: React.ReactNode; style?: ViewStyle | ViewStyle[]; on?: boolean }) {
  return <View style={[sk.pill, on && sk.pillOn, style]}>{children}</View>;
}

/** আকাশের কার্ডের অগ্রগতি-রেখা: আকাশি থেকে বরফ-সাদা */
export function GlowBar({ pct, height = 6 }: { pct: number; height?: number }) {
  const id = useId('gb');
  const v = Math.max(0, Math.min(1, pct));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      {v > 0 ? (
        <View style={{ width: `${Math.max(4, v * 100)}%`, height }}>
          <Svg width="100%" height={height}>
            <Defs>
              <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={SKY.glow} />
                <Stop offset="1" stopColor={SKY.ice} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height={height} rx={height / 2} fill={`url(#${id})`} />
          </Svg>
        </View>
      ) : null}
    </View>
  );
}

export const sk = StyleSheet.create({
  card: {
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: SKY.night,
    ...Platform.select({
      ios: { shadowColor: '#0B2434', shadowOpacity: 0.28, shadowRadius: 22, shadowOffset: { width: 0, height: 12 } },
      android: { elevation: 7, shadowColor: '#0B2434' },
      default: { shadowColor: '#0B2434', shadowOpacity: 0.28, shadowRadius: 22, shadowOffset: { width: 0, height: 12 } },
    }),
  },
  pill: { borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.13)' },
  pillOn: { backgroundColor: 'rgba(94,231,160,0.13)', borderColor: 'rgba(94,231,160,0.35)' },
  kicker: { fontFamily: F.b6, fontSize: 12, color: SKY.sub, letterSpacing: 0.4, lineHeight: 17 },
  title: { fontFamily: F.h7, fontSize: 20, color: SKY.ink, lineHeight: 28 },
  h2: { fontFamily: F.h6, fontSize: 16.5, color: SKY.ink, lineHeight: 23 },
  val: { fontFamily: F.h6, fontSize: 14, color: SKY.ink, lineHeight: 19 },
  small: { fontFamily: F.b4, fontSize: 12, color: SKY.mute, lineHeight: 16 },
  body: { fontFamily: F.b5, fontSize: 13, color: SKY.sub, lineHeight: 18 },
  num: { fontFamily: F.h7, fontSize: 30, color: SKY.ink, lineHeight: 36 },
});

// ---------------- প্রিমিয়াম আইকন (দুই স্তরের রং) ----------------
export type HeroIconName = 'today' | 'progress' | 'board' | 'campaign' | 'sunrise' | 'alarm' | 'pal' | 'rules';

/** দুই রঙের আইকন: on হলে ভরা (নীল + আকাশি), না হলে রেখায় আঁকা */
export function HeroIcon({ name, size = 24, on = true, color = C.blue, soft = '#7FD3F5' }: { name: HeroIconName; size?: number; on?: boolean; color?: string; soft?: string }) {
  const ink = on ? color : C.muted;
  const line = { stroke: ink, strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  const fillA = on ? color : 'none';
  const fillB = on ? soft : 'none';
  let body: React.ReactNode = null;
  switch (name) {
    case 'today':
    case 'sunrise':
      body = (
        <G>
          <Path d="M6.5 16.5a5.5 5.5 0 0 1 11 0Z" {...line} fill={fillB} />
          {on ? <Path d="M8.6 16.5a3.4 3.4 0 0 1 6.8 0Z" fill={fillA} /> : null}
          <Path d="M12 5.5v2.2M5.3 8.6l1.6 1.5M18.7 8.6l-1.6 1.5M2.8 13.6h2.1M19.1 13.6h2.1M3 19.5h18" {...line} />
        </G>
      );
      break;
    case 'progress':
      body = (
        <G>
          <Rect x="3.5" y="13" width="4.2" height="7.5" rx="1.4" {...line} fill={fillB} />
          <Rect x="9.9" y="9.5" width="4.2" height="11" rx="1.4" {...line} fill={fillB} />
          <Rect x="16.3" y="5.5" width="4.2" height="15" rx="1.4" {...line} fill={fillA} />
          <Path d="M3.5 9.5 8 6l3.5 2L16 3.5M13.4 3.2H16v2.6" {...line} />
        </G>
      );
      break;
    case 'board':
      body = (
        <G>
          <Path d="M8.8 10.5h6.4v10H8.8z" {...line} fill={fillA} />
          <Path d="M3 14h5.8v6.5H3zM15.2 15.5H21v5H15.2z" {...line} fill={fillB} />
          <Path d="m12 2.8 1.15 2.33 2.57.37-1.86 1.81.44 2.56L12 8.66l-2.3 1.21.44-2.56L8.28 5.5l2.57-.37z" {...line} stroke={on ? color : C.muted} fill={on ? soft : 'none'} />
        </G>
      );
      break;
    case 'campaign':
      body = (
        <G>
          <Path d="M7 3.8h10v5.2a5 5 0 0 1-10 0z" {...line} fill={fillA} />
          <Path d="M7 5.5H4.6a.6.6 0 0 0-.6.7 4 4 0 0 0 3.4 3.6M17 5.5h2.4a.6.6 0 0 1 .6.7 4 4 0 0 1-3.4 3.6M12 14v3.2" {...line} />
          <Path d="M8.5 20.5h7l-.8-3.3H9.3z" {...line} fill={fillB} />
          {on ? <Path d="M10.2 7.6 12 6.4l1.8 1.2" stroke={soft} strokeWidth={1.4} strokeLinecap="round" fill="none" /> : null}
        </G>
      );
      break;
    case 'alarm':
      body = (
        <G>
          <Circle cx="12" cy="13" r="7.2" {...line} fill={fillB} />
          <Path d="M12 9.2V13l2.6 1.7M4.2 5.6 6.8 3.5M19.8 5.6l-2.6-2.1M7 19.6l-1.3 1.6M17 19.6l1.3 1.6" {...line} />
        </G>
      );
      break;
    case 'pal':
      body = (
        <G>
          <Circle cx="8.5" cy="8" r="3.2" {...line} fill={fillA} />
          <Circle cx="16.3" cy="9.2" r="2.6" {...line} fill={fillB} />
          <Path d="M3 19.5c.6-3.4 2.9-5.4 5.5-5.4s4.9 2 5.5 5.4z" {...line} fill={fillA} />
          <Path d="M14.6 14.4c2.6-.4 5.6.9 6.4 4.7h-5" {...line} />
        </G>
      );
      break;
    case 'rules':
      body = (
        <G>
          <Path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H18v15.5H6.5A1.5 1.5 0 0 0 5 20z" {...line} fill={fillB} />
          <Path d="M5 20a1.5 1.5 0 0 0 1.5 1.5H18v-3M9 7.5h5.5M9 11h5.5" {...line} />
        </G>
      );
      break;
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {body}
    </Svg>
  );
}

// ---------------- পঞ্চভুজ অগ্রগতি ----------------
/** অ্যাপের প্রতীকের আকারে অগ্রগতি: ভোরের সোনালি থেকে আকাশি রেখা, ভেতরে লেখা */
/** অগ্রগতির খালি অংশের রং: কাচে হালকা ছায়া, নইলে হালকা আকাশি */
export function useTrack(): string {
  return useGlass() ? 'rgba(11,36,52,0.09)' : C.sky100;
}

/** পঞ্চভুজের পরিধি ধরে t (০–১) দূরত্বের বিন্দু — ওপরের কোনা থেকে ঘড়ির কাঁটার দিকে (রেখার শুরুর দিকও এটাই) */
function pentPoint(cx: number, cy: number, r: number, t: number): { x: number; y: number } {
  const v = (k: number) => {
    const a = ((-90 + k * 72) * Math.PI) / 180;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  };
  const u = Math.max(0, Math.min(0.9999, t)) * 5;
  const k = Math.floor(u);
  const f = u - k;
  const p = v(k);
  const q = v((k + 1) % 5);
  return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f };
}

/**
 * অ্যাপের প্রতীকের আকারে অগ্রগতি। হালকা কার্ডে আকাশি→নীল রেখা; dark হলে (ভোরের আকাশের কার্ডে)
 * বরফ-সাদা→আকাশি রেখা, পেছনে নরম আলো আর রেখার মাথায় জ্বলজ্বলে বিন্দু।
 */
export function PentRing({ pct, size = 120, stroke = 9, children, dark }: { pct: number; size?: number; stroke?: number; children?: React.ReactNode; dark?: boolean }) {
  const track = useTrack();
  const id = useId('pr');
  const c = size / 2;
  const r = c - stroke - (dark ? 3 : 0);
  const cy = c + 3;
  const len = 2 * r * Math.sin(Math.PI / 5) * 5;
  const p = Math.max(0, Math.min(1, pct));
  const a = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const l = a.addListener(({ value }) => setShown(value));
    Animated.timing(a, { toValue: p, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => a.removeListener(l);
  }, [a, p]);
  const pts = pentPoints(c, cy, r);
  const head = pentPoint(c, cy, r, shown);
  const from = dark ? SKY.ice : H.sky;
  const to = dark ? SKY.glow : H.blue;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
          {dark ? (
            <RadialGradient id={id + 'g'} cx={c} cy={cy} r={r * 1.05} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={SKY.glow} stopOpacity={0.28} />
              <Stop offset="1" stopColor={SKY.glow} stopOpacity={0} />
            </RadialGradient>
          ) : null}
        </Defs>
        {dark ? <Circle cx={c} cy={cy} r={r * 1.05} fill={`url(#${id}g)`} /> : null}
        <Polygon points={pts} fill={dark ? 'rgba(255,255,255,0.04)' : 'none'} stroke={dark ? 'rgba(255,255,255,0.13)' : track} strokeWidth={stroke} strokeLinejoin="round" />
        {dark && shown > 0.005 ? (
          <Polygon points={pts} fill="none" stroke={SKY.glow} strokeOpacity={0.22} strokeWidth={stroke * 2.1} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={`${len * shown} ${len}`} />
        ) : null}
        <Polygon
          points={pts}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={`${Math.max(0.01, len * shown)} ${len}`}
        />
        {dark && shown > 0.02 ? (
          <>
            <Circle cx={head.x} cy={head.y} r={stroke * 0.95} fill={SKY.glow} fillOpacity={0.35} />
            <Circle cx={head.x} cy={head.y} r={stroke * 0.42} fill={SKY.ink} />
          </>
        ) : null}
      </Svg>
      {children}
    </View>
  );
}

/** সংখ্যা ০ থেকে গুনে ওঠে (বাংলা অঙ্কে) */
export function CountUp({ n, style, ms = 900 }: { n: number; style?: object; ms?: number }) {
  const a = useRef(new Animated.Value(0)).current;
  const [v, setV] = useState(0);
  useEffect(() => {
    const l = a.addListener(({ value }) => setV(Math.round(value)));
    Animated.timing(a, { toValue: n, duration: ms, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => a.removeListener(l);
  }, [a, n, ms]);
  return <Text style={style}>{bn(v)}</Text>;
}

/** ছোট গোল অগ্রগতি (ব্যাজ, দলের হার) */
export function MiniRing({ pct, size = 54, color = C.blue, children, stroke = 3.5 }: { pct: number; size?: number; color?: string; children?: React.ReactNode; stroke?: number }) {
  const track = useTrack();
  const r = size / 2 - stroke;
  const len = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${Math.max(0.01, len * Math.max(0, Math.min(1, pct)))} ${len}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

/** সরু অগ্রগতি-রেখা */
export function Bar({ pct, color = C.blue, height = 6, track }: { pct: number; color?: string; height?: number; track?: string }) {
  const tr = useTrack();
  track = track ?? tr;
  const v = Math.max(0, Math.min(1, pct));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: track, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      <View style={{ width: `${v * 100}%`, height, borderRadius: height, backgroundColor: color }} />
    </View>
  );
}

/** গোল আইকন-ঘর; grad হলে আকাশি→নীল ভরাট, সাদা আইকন (কার্ডের প্রধান চিহ্ন) */
export function Orb({ icon, hero, color = C.blue, bg = C.sky100, size = 42, grad }: { icon?: IconName; hero?: HeroIconName; color?: string; bg?: string; size?: number; grad?: boolean }) {
  const id = useId('ob');
  const ink = grad ? C.white : color;
  return (
    <View style={[{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: grad ? H.blue : bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, grad && hs.orbShadow]}>
      {grad ? (
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={H.sky} />
              <Stop offset="1" stopColor={H.blue} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={size} height={size} fill={`url(#${id})`} />
          <Circle cx={size * 0.82} cy={size * 0.14} r={size * 0.42} fill="#FFFFFF" fillOpacity={0.12} />
        </Svg>
      ) : null}
      <View>{hero ? <HeroIcon name={hero} size={size * 0.58} color={ink} soft={grad ? 'rgba(255,255,255,0.45)' : undefined} /> : icon ? <Icon name={icon} size={size * 0.48} width={2} color={ink} /> : null}</View>
    </View>
  );
}

/** আকাশি→নীল ভরাট বাক্স (র‍্যাংক ইত্যাদি) */
export function GradBox({ children, size = 64, radius = 20 }: { children: React.ReactNode; size?: number; radius?: number }) {
  const id = useId('gx');
  return (
    <View style={[{ width: size, height: size, borderRadius: radius, overflow: 'hidden', backgroundColor: H.blue, alignItems: 'center', justifyContent: 'center' }, hs.orbShadow]}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={H.sky} />
            <Stop offset="1" stopColor={H.blue} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={size} height={size} fill={`url(#${id})`} />
        <Circle cx={size * 0.85} cy={size * 0.1} r={size * 0.45} fill="#FFFFFF" fillOpacity={0.12} />
      </Svg>
      <View>{children}</View>
    </View>
  );
}

/** পয়েন্টের ছোট চিহ্ন */
export function PtsTag({ n, on, max }: { n: number; on: boolean; max?: number }) {
  return (
    <View style={[hs.tag, on && hs.tagOn]}>
      <Text style={[hs.tagText, on && { color: H.ink }]}>{on || !max ? '+' + bn(n) : '০/' + bn(max)}</Text>
    </View>
  );
}

/** স্পন্দিত বিন্দু (লাইভ) */
export function Pulse({ color = C.green, size = 8 }: { color?: string; size?: number }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [a]);
  return (
    <View style={{ width: size * 2.4, height: size * 2.4, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: size * 2.4,
          height: size * 2.4,
          borderRadius: size * 1.2,
          backgroundColor: color,
          opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
          transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
        }}
      />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}

/** ট্যাবের মোড়ক (ট্যাব বদলালে ভেতরের অংশ নতুন করে আসে) */
export function FadeUp({ children, k }: { children: React.ReactNode; k: string }) {
  return (
    <View key={k} style={{ gap: 12 }}>
      {children}
    </View>
  );
}

/** কার্ডগুলো একটির পর একটি আলতো ভেসে ওঠে (ট্যাব খুললে) */
export function Stagger({ children }: { children: React.ReactNode }) {
  const items = React.Children.toArray(children);
  return (
    <>
      {items.map((c, i) => (
        <Rise key={i} i={i}>
          {c}
        </Rise>
      ))}
    </>
  );
}

function Rise({ children, i }: { children: React.ReactNode; i: number }) {
  const a = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    Animated.timing(a, { toValue: 1, duration: 380, delay: Math.min(i, 6) * 55, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [a, i]);
  return <Animated.View style={{ gap: 12, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }}>{children}</Animated.View>;
}

/** ছোট বাছাই-চিপ */
export function Chip({ label, on, onPress, icon }: { label: string; on?: boolean; onPress: () => void; icon?: IconName }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} style={({ pressed }) => [hs.chip, on && hs.chipOn, pressed && { opacity: 0.8 }]}>
      {icon ? <Icon name={icon} size={14} width={2.2} color={on ? C.white : C.blue} /> : null}
      <Text style={[hs.chipText, on && { color: C.white }]}>{label}</Text>
    </Pressable>
  );
}

/** দুই/তিন ভাগের বাছাই (ইউনিট/সংগঠন/সারা দেশ ইত্যাদি) */
export function Segment<T extends string>({ items, value, onChange }: { items: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={hs.seg} accessibilityRole="tablist">
      {items.map((it) => {
        const on = it.id === value;
        return (
          <Pressable key={it.id} onPress={() => onChange(it.id)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[hs.segItem, on && hs.segOn]}>
            <Text style={[hs.segText, on && hs.segTextOn]} numberOfLines={1}>
              {it.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------- নিচের মেনু (হোমের মেনুর মতোই) ----------------
export type HeroTabItem<T extends string> = { id: T; label: string; icon: HeroIconName };

/** পাতার নিচের মেনু: অ্যাপের মূল মেনুর মতো ভাসমান বার, পেছনের আকাশি ঘর গড়িয়ে নতুন ট্যাবে যায় */
export function HeroTabBar<T extends string>({ items, value, onChange }: { items: HeroTabItem<T>[]; value: T; onChange: (v: T) => void }) {
  const insets = useSafeAreaInsets();
  const glass = useGlass();
  const idx = Math.max(0, items.findIndex((x) => x.id === value));
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(idx)).current;
  const stretch = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.spring(x, { toValue: idx, useNativeDriver: true, damping: 15, stiffness: 170, mass: 0.9 }),
      Animated.sequence([
        Animated.timing(stretch, { toValue: 1.16, duration: 110, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.spring(stretch, { toValue: 1, useNativeDriver: true, damping: 9, stiffness: 200 }),
      ]),
    ]).start();
  }, [idx, x, stretch]);
  const w = width / items.length;
  const last = Math.max(1, items.length - 1);
  return (
    <View style={[us.tabWrap, { paddingBottom: insets.bottom + 12 }, glass ? us.gTabWrap : hs.barWrap]} pointerEvents="box-none">
      <View style={[us.tabBar, glass && us.gTabBar]}>
        {glass ? <BlurView intensity={45} tint="light" style={[StyleSheet.absoluteFill, us.gTabBlur]} /> : null}
        <View style={us.tabRow} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityRole="tablist">
          {w > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[us.tabPill, glass && us.gTabPill, { width: w, transform: [{ translateX: x.interpolate({ inputRange: [0, last], outputRange: [0, w * last] }) }, { scaleX: stretch }] }]}
            />
          ) : null}
          {items.map((it) => (
            <HeroTabCell key={it.id} item={it} on={it.id === value} onPress={() => onChange(it.id)} />
          ))}
        </View>
      </View>
    </View>
  );
}

function HeroTabCell<T extends string>({ item, on, onPress }: { item: HeroTabItem<T>; on: boolean; onPress: () => void }) {
  const lift = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(lift, { toValue: on ? 1 : 0, useNativeDriver: true, damping: 12, stiffness: 200, mass: 0.8 }).start();
  }, [on, lift]);
  return (
    <View style={us.tabCell}>
      <Pressable onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={item.label} style={[us.tab, { minHeight: 52 }]}>
        <Animated.View style={{ transform: [{ scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }) }, { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -1] }) }] }}>
          <HeroIcon name={item.icon} size={23} on={on} />
        </Animated.View>
        <Text style={[us.tabText, on && { color: C.blue, fontFamily: F.b6 }]} numberOfLines={1}>
          {item.label}
        </Text>
      </Pressable>
    </View>
  );
}

/** নিচের মেনুর জন্য স্ক্রলের শেষে ফাঁক */
export function useBarSpace() {
  const insets = useSafeAreaInsets();
  return 104 + insets.bottom;
}

/** শিরোনাম + ছোট লেখা + ডানে কিছু */
export function Head({ title, sub, right, label }: { title: string; sub?: string; right?: React.ReactNode; label?: string }) {
  return (
    <View style={hs.row}>
      <View style={{ flex: 1, minWidth: 0 }}>
        {label ? <Text style={hs.label}>{label}</Text> : null}
        <Text style={hs.h3}>{title}</Text>
        {sub ? <Text style={hs.small}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/** হালকা রঙিন ছোট বাক্স */
export function Tint({ children, tone = 'sky', style }: { children: React.ReactNode; tone?: 'sky' | 'accent' | 'green'; style?: ViewStyle | ViewStyle[] }) {
  const bg = tone === 'accent' ? H.soft : tone === 'green' ? H.greenSoft : C.infoBg;
  const line = tone === 'accent' ? H.line : tone === 'green' ? C.greenLine : C.infoLine;
  return <View style={[{ backgroundColor: bg, borderColor: line, borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 }, style]}>{children}</View>;
}

export const hs = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  h1: { fontFamily: F.h7, fontSize: 22, color: C.navy, lineHeight: 30 },
  h2: { fontFamily: F.h6, fontSize: 17, color: C.navy, lineHeight: 24 },
  h3: { fontFamily: F.h6, fontSize: 15.5, color: C.navy, lineHeight: 22 },
  p: { fontFamily: F.b4, fontSize: 14, color: C.muted, lineHeight: 21 },
  small: { fontFamily: F.b4, fontSize: 12.5, color: C.muted, lineHeight: 18 },
  label: { fontFamily: F.b6, fontSize: 12, color: H.ink, letterSpacing: 0.2, lineHeight: 17 },
  big: { fontFamily: F.h7, fontSize: 34, color: C.navy, lineHeight: 42 },
  tag: { minWidth: 46, paddingHorizontal: 9, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.lineSoft, backgroundColor: C.ground },
  tagOn: { backgroundColor: H.soft, borderColor: H.line },
  tagText: { fontFamily: F.h6, fontSize: 13.5, color: C.faint },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 34, paddingHorizontal: 13, borderRadius: 17, borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
  chipOn: { backgroundColor: C.navy, borderColor: C.navy },
  chipText: { fontFamily: F.b6, fontSize: 13, color: C.navy2 },
  seg: { flexDirection: 'row', backgroundColor: C.sky100, borderRadius: 16, padding: 4, gap: 4 },
  segItem: { flex: 1, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segOn: { backgroundColor: C.white, ...Platform.select({ ios: { shadowColor: '#0B2434', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }, android: { elevation: 1 }, default: {} }) },
  segText: { fontFamily: F.b5, fontSize: 13, color: C.muted },
  segTextOn: { fontFamily: F.b6, color: C.navy },
  barWrap: { backgroundColor: 'transparent', position: 'absolute', left: 0, right: 0, bottom: 0 },
  sep: { height: 1, backgroundColor: C.lineSoft },
  orbShadow: { ...Platform.select({ ios: { shadowColor: '#0A6A94', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } }, android: { elevation: 3, shadowColor: '#0A6A94' }, default: {} }) },
});
