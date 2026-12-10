import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, { Circle, Defs, G, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bn } from '../../bn';
import { Icon, IconName } from '../../icons';
import { pentPoints } from '../../pentagon';
import { C, F } from '../../theme';
import { s as us, useGlass } from '../../ui';

/**
 * ফজরের হিরোর অংশগুলো — অ্যাপের থিম মেনে (ক্লাসিক / লিকুইড গ্লাস / ডার্ক)।
 * রং অ্যাপেরই (নেভি, নীল, আকাশি); ফজরের ছাপ হিসেবে শুধু একটি নরম সোনালি-ভোরের আভা।
 */
export const H = {
  gold: '#B7790A',
  goldSoft: '#FFF4DB',
  goldLine: '#F5D894',
  dawn1: '#F6A93B',
  dawn2: '#00B5F1',
  greenSoft: '#E8F8EF',
};

let ids = 0;
const useId = (p: string) => useRef(p + ++ids).current;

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
          <Path d="m12 2.8 1.15 2.33 2.57.37-1.86 1.81.44 2.56L12 8.66l-2.3 1.21.44-2.56L8.28 5.5l2.57-.37z" {...line} stroke={on ? H.gold : C.muted} fill={on ? H.dawn1 : 'none'} />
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

export function PentRing({ pct, size = 120, stroke = 9, children }: { pct: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const track = useTrack();
  const id = useId('pr');
  const c = size / 2;
  const r = c - stroke;
  const len = 2 * r * Math.sin(Math.PI / 5) * 5;
  const p = Math.max(0, Math.min(1, pct));
  const a = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const l = a.addListener(({ value }) => setShown(value));
    Animated.timing(a, { toValue: p, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => a.removeListener(l);
  }, [a, p]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={H.dawn1} />
            <Stop offset="1" stopColor={H.dawn2} />
          </LinearGradient>
        </Defs>
        <Polygon points={pentPoints(c, c + 3, r)} fill="none" stroke={track} strokeWidth={stroke} strokeLinejoin="round" />
        <Polygon
          points={pentPoints(c, c + 3, r)}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={`${Math.max(0.01, len * shown)} ${len}`}
        />
      </Svg>
      {children}
    </View>
  );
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

/** গোল আইকন-ঘর */
export function Orb({ icon, hero, color = C.blue, bg = C.sky100, size = 42 }: { icon?: IconName; hero?: HeroIconName; color?: string; bg?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      {hero ? <HeroIcon name={hero} size={size * 0.58} color={color} /> : icon ? <Icon name={icon} size={size * 0.48} width={2} color={color} /> : null}
    </View>
  );
}

/** পয়েন্টের ছোট চিহ্ন */
export function PtsTag({ n, on, max }: { n: number; on: boolean; max?: number }) {
  return (
    <View style={[hs.tag, on && hs.tagOn]}>
      <Text style={[hs.tagText, on && { color: H.gold }]}>{on || !max ? '+' + bn(n) : '০/' + bn(max)}</Text>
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

/** ট্যাব বদলালে আলতো ভেসে ওঠা */
export function FadeUp({ children, k }: { children: React.ReactNode; k: string }) {
  const a = useRef(new Animated.Value(0)).current;
  React.useLayoutEffect(() => {
    a.setValue(0);
    Animated.timing(a, { toValue: 1, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [a, k]);
  return <Animated.View style={{ gap: 12, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>{children}</Animated.View>;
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
export function Tint({ children, tone = 'sky', style }: { children: React.ReactNode; tone?: 'sky' | 'gold' | 'green'; style?: ViewStyle | ViewStyle[] }) {
  const bg = tone === 'gold' ? H.goldSoft : tone === 'green' ? H.greenSoft : C.infoBg;
  const line = tone === 'gold' ? H.goldLine : tone === 'green' ? C.greenLine : C.infoLine;
  return <View style={[{ backgroundColor: bg, borderColor: line, borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 }, style]}>{children}</View>;
}

export const hs = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  h1: { fontFamily: F.h7, fontSize: 22, color: C.navy, lineHeight: 30 },
  h2: { fontFamily: F.h6, fontSize: 17, color: C.navy, lineHeight: 24 },
  h3: { fontFamily: F.h6, fontSize: 15.5, color: C.navy, lineHeight: 22 },
  p: { fontFamily: F.b4, fontSize: 14, color: C.muted, lineHeight: 21 },
  small: { fontFamily: F.b4, fontSize: 12.5, color: C.muted, lineHeight: 18 },
  label: { fontFamily: F.b6, fontSize: 12, color: H.gold, letterSpacing: 0.2, lineHeight: 17 },
  big: { fontFamily: F.h7, fontSize: 34, color: C.navy, lineHeight: 42 },
  tag: { minWidth: 46, paddingHorizontal: 9, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.lineSoft, backgroundColor: C.ground },
  tagOn: { backgroundColor: H.goldSoft, borderColor: H.goldLine },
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
});
