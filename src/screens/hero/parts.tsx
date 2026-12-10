import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Mask, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { bn } from '../../bn';
import { Icon, IconName } from '../../icons';
import { keep } from '../../palette';
import { pentPoints } from '../../pentagon';
import { F } from '../../theme';

/**
 * ফজরের হিরোর নিজস্ব রূপ: রাতের আকাশ থেকে ভোরের আলো।
 * সব রং keep() দিয়ে মোড়া — ডার্ক মোডেও এই পাতার রং একই থাকে।
 */
export const D = {
  night: keep('#070D24'),
  deep: keep('#0E1438'),
  indigo: keep('#1B1E57'),
  violet: keep('#3A2470'),
  plum: keep('#6A2A6E'),
  rose: keep('#C9507A'),
  coral: keep('#F08A5D'),
  amber: keep('#F7B267'),
  gold: keep('#F4C95D'),
  cream: keep('#FFF4DF'),
  ink: keep('#FFFFFF'),
  sub: keep('#CFCBF0'),
  mute: keep('#9A96C8'),
  green: keep('#5EE6A8'),
  red: keep('#FF8A8A'),
  sil: keep('#060A1F'),
  card: 'rgba(255,255,255,0.07)',
  card2: 'rgba(255,255,255,0.11)',
  line: 'rgba(255,255,255,0.13)',
  goldSoft: 'rgba(244,201,93,0.16)',
  greenSoft: 'rgba(94,230,168,0.14)',
};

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

let skyIds = 0;

/** মসজিদের ছায়া-রেখা (গম্বুজ, দুই মিনার, ছোট দুই গম্বুজ) — W চওড়া, ভূমি y = g */
function mosquePath(cx: number, g: number, k = 1): string {
  const x = (v: number) => (cx + v * k).toFixed(1);
  const y = (v: number) => (g - v * k).toFixed(1);
  return [
    // মূল ভবন ও গম্বুজ
    `M${x(-46)} ${y(0)} V${y(34)} H${x(-34)} C${x(-34)} ${y(62)} ${x(-14)} ${y(74)} ${x(0)} ${y(80)} C${x(14)} ${y(74)} ${x(34)} ${y(62)} ${x(34)} ${y(34)} H${x(46)} V${y(0)} Z`,
    // গম্বুজের চূড়া
    `M${x(-1.2)} ${y(80)} V${y(92)} H${x(1.2)} V${y(80)} Z`,
    // বাঁ মিনার
    `M${x(-66)} ${y(0)} V${y(78)} L${x(-61)} ${y(96)} L${x(-56)} ${y(78)} V${y(0)} Z M${x(-68)} ${y(62)} H${x(-54)} V${y(58)} H${x(-68)} Z`,
    // ডান মিনার
    `M${x(56)} ${y(0)} V${y(78)} L${x(61)} ${y(96)} L${x(66)} ${y(78)} V${y(0)} Z M${x(54)} ${y(62)} H${x(68)} V${y(58)} H${x(54)} Z`,
    // ছোট গম্বুজ
    `M${x(-56)} ${y(0)} V${y(22)} C${x(-56)} ${y(34)} ${x(-46)} ${y(38)} ${x(-46)} ${y(38)} V${y(0)} Z`,
    `M${x(46)} ${y(0)} V${y(38)} C${x(46)} ${y(38)} ${x(56)} ${y(34)} ${x(56)} ${y(22)} V${y(0)} Z`,
  ].join(' ');
}

/**
 * ভোরের আকাশ: ওপরে রাতের নীল, দিগন্তে গোলাপি-কমলা আভা, তারা, চাঁদ, দূরের পাহাড় আর মসজিদের ছায়া।
 * glow (০–১): আজ যত এগোবেন, দিগন্তের সূর্যের আলো তত ওপরে ওঠে।
 */
export function DawnSky({ height, glow = 0, mosque = true, stars = 46, seed = 7, moonX = 338, moonY = 44 }: { height: number; glow?: number; mosque?: boolean; stars?: number; seed?: number; moonX?: number; moonY?: number }) {
  const W = 400;
  const H = height;
  const pts = useMemo(() => {
    const r = rng(seed);
    return Array.from({ length: stars }, () => ({ x: r() * W, y: r() * H * 0.62, rad: 0.5 + r() * 1.3, o: 0.35 + r() * 0.6 }));
  }, [H, stars, seed]);
  const sunY = H + 34 - Math.max(0, Math.min(1, glow)) * 46;
  const g = H - 2;
  // প্রতিটি আকাশের নিজস্ব id (একই পাতায় একাধিক আকাশ থাকলে যেন গুলিয়ে না যায়)
  const id = useRef('d' + ++skyIds).current;
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={id + 'sky'} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={D.night} />
          <Stop offset="0.42" stopColor={D.indigo} />
          <Stop offset="0.7" stopColor={D.violet} />
          <Stop offset="0.86" stopColor={D.plum} />
          <Stop offset="1" stopColor={D.rose} />
        </LinearGradient>
        <RadialGradient id={id + 'sun'} cx="200" cy={sunY} rx="190" ry="120" fx="200" fy={sunY} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={D.cream} stopOpacity="0.95" />
          <Stop offset="0.18" stopColor={D.gold} stopOpacity="0.8" />
          <Stop offset="0.45" stopColor={D.coral} stopOpacity="0.45" />
          <Stop offset="1" stopColor={D.rose} stopOpacity="0" />
        </RadialGradient>
        <Mask id={id + 'moon'}>
          <Rect x="0" y="0" width={W} height={H} fill={keep('#000000')} />
          <Circle cx={moonX} cy={moonY} r="15" fill={keep('#FFFFFF')} />
          <Circle cx={moonX + 7} cy={moonY - 6} r="13" fill={keep('#000000')} />
        </Mask>
      </Defs>
      <Rect x="0" y="0" width={W} height={H} fill={`url(#${id}sky)`} />
      {pts.map((p, i) => (
        <Circle key={i} cx={p.x} cy={p.y} r={p.rad} fill={D.ink} fillOpacity={p.o} />
      ))}
      <Rect x="0" y="0" width={W} height={H} fill={D.cream} mask={`url(#${id}moon)`} />
      <Circle cx={moonX} cy={moonY} r="26" fill={D.cream} fillOpacity={0.06} />
      <Ellipse cx="200" cy={sunY} rx="190" ry="120" fill={`url(#${id}sun)`} />
      {/* দূরের পাহাড় */}
      <Path d={`M0 ${g - 26} Q 60 ${g - 44} 120 ${g - 30} T 240 ${g - 34} T 400 ${g - 28} V ${H} H 0 Z`} fill={D.violet} fillOpacity={0.55} />
      <Path d={`M0 ${g - 12} Q 80 ${g - 26} 160 ${g - 14} T 300 ${g - 16} T 400 ${g - 10} V ${H} H 0 Z`} fill={D.deep} fillOpacity={0.85} />
      {mosque ? <Path d={mosquePath(312, g - 6, 0.62)} fill={D.sil} /> : null}
      <Rect x="0" y={g - 8} width={W} height={H - g + 8} fill={D.sil} />
    </Svg>
  );
}

/** ঝিকিমিকি তারা (কয়েকটি, আকাশের ওপর আলাদা পরতে) */
export function Twinkles({ height, count = 6, seed = 3 }: { height: number; count?: number; seed?: number }) {
  const items = useMemo(() => {
    const r = rng(seed);
    return Array.from({ length: count }, () => ({ l: 4 + r() * 88, t: 6 + r() * height * 0.45, d: 1400 + r() * 1800, s: 2.5 + r() * 2 }));
  }, [height, count, seed]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {items.map((it, i) => (
        <Twinkle key={i} {...it} />
      ))}
    </View>
  );
}
function Twinkle({ l, t, d, s }: { l: number; t: number; d: number; s: number }) {
  const a = useRef(new Animated.Value(0.2)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 1, duration: d, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(a, { toValue: 0.15, duration: d, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [a, d]);
  return <Animated.View style={{ position: 'absolute', left: `${l}%`, top: t, width: s, height: s, borderRadius: s, backgroundColor: D.ink, opacity: a }} />;
}

/** পঞ্চভুজ অগ্রগতি (অ্যাপের প্রতীকের আকার): ভেতরে বড় সংখ্যা */
export function PentRing({ pct, size = 150, stroke = 9, children, color = D.gold }: { pct: number; size?: number; stroke?: number; children?: React.ReactNode; color?: string }) {
  const c = size / 2;
  const r = c - stroke;
  const side = 2 * r * Math.sin(Math.PI / 5);
  const len = side * 5;
  const p = Math.max(0, Math.min(1, pct));
  const a = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = React.useState(0);
  useEffect(() => {
    const id = a.addListener(({ value }) => setShown(value));
    Animated.timing(a, { toValue: p, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => a.removeListener(id);
  }, [a, p]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Polygon points={pentPoints(c, c + 3, r)} fill={D.night} fillOpacity={0.35} stroke={D.ink} strokeOpacity={0.14} strokeWidth={stroke} strokeLinejoin="round" />
        <Polygon
          points={pentPoints(c, c + 3, r)}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={`${Math.max(0.01, len * shown)} ${len}`}
        />
        <Polygon points={pentPoints(c, c + 3, r - stroke - 6)} fill="none" stroke={D.ink} strokeOpacity={0.07} strokeWidth={1} />
      </Svg>
      {children}
    </View>
  );
}

/** স্বচ্ছ কাচের কার্ড */
export function Glass({ children, style, glow }: { children: React.ReactNode; style?: ViewStyle | ViewStyle[]; glow?: boolean }) {
  return <View style={[hs.glass, glow && hs.glassGlow, style]}>{children}</View>;
}

/** ট্যাব-সারি: আইকন থাকলে আইকনের নিচে লেখা (চারটি ট্যাবও সরু ফোনে আঁটে) */
export function Seg<T extends string>({ items, value, onChange, small }: { items: { id: T; label: string; icon?: IconName }[]; value: T; onChange: (v: T) => void; small?: boolean }) {
  return (
    <View style={[hs.seg, small && { padding: 3 }]} accessibilityRole="tablist">
      {items.map((it) => {
        const on = it.id === value;
        const stack = !!it.icon && !small;
        return (
          <Pressable
            key={it.id}
            onPress={() => onChange(it.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={it.label}
            style={[hs.segItem, small && { height: 34 }, stack && { height: 54, flexDirection: 'column', gap: 2 }, on && hs.segOn]}
          >
            {stack ? <Icon name={it.icon!} size={18} width={2.2} color={on ? D.night : D.sub} /> : null}
            <Text style={[hs.segText, small && { fontSize: 12.5 }, stack && { fontSize: 12.5, lineHeight: 17 }, on && { color: D.night }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {it.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** সরু অগ্রগতি-রেখা */
export function Bar({ pct, color = D.gold, height = 6, track = D.line }: { pct: number; color?: string; height?: number; track?: string }) {
  return (
    <View style={{ height, borderRadius: height, backgroundColor: track, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(1, pct)) * 100}%`, height, borderRadius: height, backgroundColor: color }} />
    </View>
  );
}

/** ছোট গোল আইকন */
export function Orb({ icon, color = D.gold, bg = D.goldSoft, size = 40 }: { icon: IconName; color?: string; bg?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2.6, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={size * 0.5} width={2} color={color} />
    </View>
  );
}

/** পয়েন্টের ছোট চিহ্ন: +১৫ */
export function PtsTag({ n, on, max }: { n: number; on: boolean; max?: number }) {
  return (
    <View style={[hs.tag, on ? { backgroundColor: D.goldSoft, borderColor: 'rgba(244,201,93,0.4)' } : null]}>
      <Text style={[hs.tagText, on && { color: D.gold }]}>
        {on || !max ? '+' + bn(n) : '০/' + bn(max)}
      </Text>
    </View>
  );
}

/** ঢেউয়ের মতো স্পন্দিত বিন্দু (লাইভ) */
export function Pulse({ color = D.green, size = 9 }: { color?: string; size?: number }) {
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
          opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
          transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
        }}
      />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}

/** আলতো ভেসে ওঠা (ট্যাব বদলালে) */
export function FadeUp({ children, k }: { children: React.ReactNode; k: string }) {
  const a = useRef(new Animated.Value(0)).current;
  React.useLayoutEffect(() => {
    a.setValue(0);
    Animated.timing(a, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [a, k]);
  return <Animated.View style={{ gap: 12, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }}>{children}</Animated.View>;
}

export const hs = StyleSheet.create({
  glass: { backgroundColor: D.card, borderRadius: 22, borderWidth: 1, borderColor: D.line, padding: 16, gap: 12 },
  glassGlow: { borderColor: 'rgba(244,201,93,0.35)', backgroundColor: 'rgba(244,201,93,0.08)' },
  seg: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 18, padding: 4, gap: 4, borderWidth: 1, borderColor: D.line },
  segItem: { flex: 1, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5, paddingHorizontal: 4 },
  segOn: { backgroundColor: D.gold },
  segText: { fontFamily: F.b6, fontSize: 13.5, color: D.sub },
  tag: { minWidth: 46, paddingHorizontal: 9, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: D.line, backgroundColor: 'rgba(255,255,255,0.05)' },
  tagText: { fontFamily: F.h6, fontSize: 13.5, color: D.mute },
  h1: { fontFamily: F.h7, fontSize: 24, color: D.ink, lineHeight: 32 },
  h2: { fontFamily: F.h6, fontSize: 17.5, color: D.ink, lineHeight: 25 },
  h3: { fontFamily: F.h6, fontSize: 15, color: D.ink, lineHeight: 22 },
  p: { fontFamily: F.b4, fontSize: 14, color: D.sub, lineHeight: 21 },
  small: { fontFamily: F.b4, fontSize: 12.5, color: D.mute, lineHeight: 18 },
  label: { fontFamily: F.b6, fontSize: 12, color: D.gold, letterSpacing: 0.3 },
  big: { fontFamily: F.h7, fontSize: 40, color: D.ink, lineHeight: 48 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  btn: { height: 48, borderRadius: 16, backgroundColor: D.gold, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  btnText: { fontFamily: F.h6, fontSize: 15.5, color: D.night },
  btnGhost: { height: 46, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: D.line, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 14 },
  btnGhostText: { fontFamily: F.b6, fontSize: 14.5, color: D.ink },
  chip: { height: 34, paddingHorizontal: 13, borderRadius: 17, borderWidth: 1, borderColor: D.line, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.05)' },
  chipOn: { backgroundColor: D.gold, borderColor: D.gold },
  chipText: { fontFamily: F.b6, fontSize: 13, color: D.sub },
  input: { height: 48, borderRadius: 14, borderWidth: 1, borderColor: D.line, backgroundColor: 'rgba(255,255,255,0.06)', paddingHorizontal: 14, fontFamily: F.b5, fontSize: 15.5, color: D.ink },
});

/** সোনালি বোতাম */
export function GoldBtn({ title, icon, onPress, disabled, style, loading }: { title: string; icon?: IconName; onPress: () => void; disabled?: boolean; style?: ViewStyle; loading?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      style={({ pressed }) => [hs.btn, (disabled || loading) && { opacity: 0.5 }, pressed && { transform: [{ scale: 0.98 }], opacity: 0.9 }, style]}
    >
      {icon ? <Icon name={icon} size={18} width={2.3} color={D.night} /> : null}
      <Text style={hs.btnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {loading ? 'একটু অপেক্ষা…' : title}
      </Text>
    </Pressable>
  );
}

export function GhostBtn({ title, icon, onPress, style, disabled }: { title: string; icon?: IconName; onPress: () => void; style?: ViewStyle; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [hs.btnGhost, disabled && { opacity: 0.45 }, pressed && { opacity: 0.8 }, style]}
    >
      {icon ? <Icon name={icon} size={17} width={2.2} color={D.gold} /> : null}
      <Text style={hs.btnGhostText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} style={({ pressed }) => [hs.chip, on && hs.chipOn, pressed && { opacity: 0.8 }]}>
      <Text style={[hs.chipText, on && { color: D.night }]}>{label}</Text>
    </Pressable>
  );
}

/** ছোট গোল বৃত্তের অগ্রগতি (ব্যাজের জন্য) */
export function MiniRing({ pct, size = 54, color = D.gold, children }: { pct: number; size?: number; color?: string; children?: React.ReactNode }) {
  const r = size / 2 - 3;
  const len = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={D.ink} strokeOpacity={0.12} strokeWidth={3} fill="none" />
        <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={3} fill="none" strokeLinecap="round" strokeDasharray={`${Math.max(0.01, len * Math.max(0, Math.min(1, pct)))} ${len}`} />
        </G>
      </Svg>
      {children}
    </View>
  );
}
