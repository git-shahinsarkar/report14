import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Defs, LinearGradient, Polygon, Stop } from 'react-native-svg';
import { addDays, dateKey } from '../../bn';
import { stop, useAudio, toggle } from '../../audio';
import { DeenIcon, Icon, IconName } from '../../icons';
import { useT } from '../../i18n';
import { useNav } from '../../nav';
import { addMini, openPlayer, playerDrag, playerDragEnd, playerDragStart, playerP, Rect } from '../../playerCtl';

/** পূর্ণ প্লেয়ার খোলা শুরু হলেই ছোট বার লুকায় (তার হুবহু ছবিটাই তখন ফুলে ওঠে) */
const hideOnOpen = playerP.interpolate({ inputRange: [0, 0.03], outputRange: [1, 0], extrapolate: 'clamp' });
import { Day, DayMap, emptyDay, useStore } from '../../store';
import { C, F, R } from '../../theme';
import { Dialog, useGlass, useTabSpace } from '../../ui';

/** পাঁচ কোনার বিন্দু (জ্যামিতিক কেন্দ্রে লেখা বসে) */
export function pentPoints(cx: number, cy: number, r: number): string {
  const p: string[] = [];
  for (let k = 0; k < 5; k++) {
    const a = ((-90 + 72 * k) * Math.PI) / 180;
    p.push((cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1));
  }
  return p.join(' ');
}

/** পাঁচ কোনার নম্বর-ব্যাজ (সূরা, আয়াত, কিতাব) */
export function PentaNum({ n, size = 40, fill = C.sky100, stroke = C.blue, ink = C.navy }: { n: string; size?: number; fill?: string; stroke?: string; ink?: string }) {
  const r = size * 0.46;
  const cy = size / 2 + (r * (1 - Math.cos(Math.PI / 5))) / 2;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Polygon points={pentPoints(size / 2, cy, r)} fill={fill} stroke={stroke} strokeWidth={1.3} strokeLinejoin="round" />
      </Svg>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', paddingTop: (cy - size / 2) * 2 }]}>
        <Text style={{ fontFamily: F.b6, fontSize: size * 0.32, color: ink, lineHeight: size * 0.42 }} numberOfLines={1} adjustsFontSizeToFit>{n}</Text>
      </View>
    </View>
  );
}

/** পাঁচ কোনা প্রতীক, ভেতরের আইকন ঠিক মাঝখানে */
export function PentaMark({ size, children, bg = C.navy2, radius = 18 }: { size: number; children: React.ReactNode; bg?: string; radius?: number }) {
  const r = size * 0.44;
  const cy = size / 2 + (r * (1 - Math.cos(Math.PI / 5))) / 2;
  return (
    <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: bg, overflow: 'hidden' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Polygon points={pentPoints(size / 2, cy, r)} fill="none" stroke={C.blue} strokeWidth={size * 0.065} strokeLinejoin="round" />
        <Polygon points={pentPoints(size / 2, cy, r * 0.62)} fill="none" stroke={C.sky} strokeWidth={Math.max(1.5, size * 0.02)} strokeLinejoin="round" />
      </Svg>
      <View style={{ position: 'absolute', left: 0, right: 0, top: cy - size / 2, bottom: -(cy - size / 2), alignItems: 'center', justifyContent: 'center' }}>{children}</View>
    </View>
  );
}

/** পাতার শিরোনাম সারি: বাঁয়ে আইকন-ঘর, তারপর শিরোনাম, ডানে বোতাম */
export function DeenTitle({ kind, icon, title, sub, right }: { kind?: 'quran' | 'hadith'; icon?: IconName; title: string; sub: string; right?: React.ReactNode }) {
  return (
    <View style={st.titleRow}>
      <View style={st.tile}>{kind ? <DeenIcon kind={kind} size={24} color={C.blue} gap={C.sky100} /> : <Icon name={icon ?? 'book'} size={24} color={C.blue} />}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={st.title} accessibilityRole="header">{title}</Text>
        <Text style={st.sub} numberOfLines={1}>{sub}</Text>
      </View>
      {right}
    </View>
  );
}

export function RoundBtn({ icon, label, onPress, tint = C.navy, bg = C.white, children }: { icon?: IconName; label: string; onPress: () => void; tint?: string; bg?: string; children?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} style={({ pressed }) => [st.round, { backgroundColor: bg }, pressed && { opacity: 0.8 }]}>
      {children ?? (icon ? <Icon name={icon} size={20} color={tint} /> : null)}
    </Pressable>
  );
}

export function MiniStat({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <View style={st.stat} accessible accessibilityLabel={value + ', ' + label}>
      {icon}
      <Text style={st.statVal} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={st.statLab} numberOfLines={2}>{label}</Text>
    </View>
  );
}

/** OCR করে তোলা অনুবাদের সতর্কতা: হলুদ ব্যাজ, চাপ দিলে ব্যাখ্যা */
export function OcrBadge({ compact }: { compact?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={t('OCR অনুবাদ · ভুল থাকতে পারে', 'Warning: this translation was OCRed and may contain mistakes. See details')} hitSlop={6} style={[st.ocr, compact && { paddingHorizontal: 8 }]}>
        <Icon name="alert" size={14} color={C.amberLine} width={2.2} />
        <Text style={st.ocrText}>{compact ? 'OCR' : t('OCR · ভুল থাকতে পারে', 'OCR · may have errors')}</Text>
      </Pressable>
      <Dialog visible={open} onClose={() => setOpen(false)} title={t('OCR করা অনুবাদ', 'OCRed translation')}>
        <View style={st.ocrBox}>
          <Icon name="alert" size={22} color={C.amberLine} width={2} />
          <Text style={st.ocrBoxText}>{t('এই অনুবাদ ছাপা বই থেকে OCR-এ রূপান্তরিত।', 'This translation was converted from images of a printed book into text using software (OCR).')}</Text>
        </View>
        <Text style={st.ocrP}>{t('বানান ভুল থাকতে পারে। সন্দেহ হলে মূল অনুবাদ দেখুন।', 'So in places there may be spelling mistakes, missing letters or broken words. If anything is unclear, compare with the printed original or another reliable translation.')}</Text>
        <Text style={st.ocrP}>{t('আরবি পাঠে এর প্রভাব নেই।', 'The Arabic Quran text is not affected — this applies only to this translation.')}</Text>
        <Text style={[st.ocrP, { color: C.muted }]}>{t('উৎস: fawazahmed0/quran-api', 'Source: fawazahmed0/quran-api')}</Text>
      </Dialog>
    </>
  );
}

/** "রিপোর্টে যোগ": আজকের দৈনিক রিপোর্টের একটি সংখ্যার ঘরে যোগ (til, taf, had) */
export function useReportAdd() {
  const { saveDay } = useStore();
  return useCallback(
    async (field: 'til' | 'taf' | 'had', n: number) => {
      if (!(n > 0)) return;
      const date = dateKey(new Date());
      let base: Day | undefined;
      try {
        const raw = await AsyncStorage.getItem('d:' + date.slice(0, 7));
        base = raw ? (JSON.parse(raw) as DayMap)[date] : undefined;
      } catch {
        base = undefined;
      }
      const day = base ?? emptyDay();
      const v = { ...day.v, [field]: (Number(day.v?.[field]) || 0) + n };
      await saveDay(date, { ...day, v, fd: day.fd ?? date });
    },
    [saveDay]
  );
}

/** টানা কত দিন একটি ঘরে (til/had) কিছু আছে — আজ বা গতকাল থেকে পেছনে */
export function useStreak(field: 'til' | 'had'): number {
  const { months } = useStore();
  const today = dateKey(new Date());
  let d = today;
  let n = 0;
  const val = (k: string) => Number(months[k.slice(0, 7)]?.[k]?.v?.[field]) || 0;
  if (!val(d)) d = addDays(d, -1);
  for (let i = 0; i < 400 && val(d) > 0; i++) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** নিচের ছোট প্লেয়ারের অবস্থান: মেনুর ঠিক ওপরে, অল্প ফাঁক রেখে */
export function useMiniBottom(): number {
  const tabSpace = useTabSpace();
  // লিকুইড গ্লাসে মেনু লেখার ওপর ভাসে, তাই মেনুর উচ্চতা বাদ দিয়ে বসে; ক্লাসিকে মেনু আলাদা জায়গা নেয়
  return useGlass() ? tabSpace - 14 : 8;
}

/** নিচের ছোট প্লেয়ার (কুরআন বা সীরাহ বাজলে); বাঁয়ের ✕ চাপলে বন্ধ হয়ে সরে যায় */
export function MiniPlayer({ kind, bottom }: { kind: 'quran' | 'seerah'; bottom: number }) {
  const a = useAudio();
  const nav = useNav();
  const show = !!a.current && a.current.kind === kind;
  const rise = useRef(new Animated.Value(0)).current;
  const fade = useMemo(() => Animated.multiply(rise, hideOnOpen), [rise]);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const rect = useRef<Rect | null>(null);
  const dragging = useRef(false);
  useEffect(() => {
    if (show) Animated.spring(rise, { toValue: 1, useNativeDriver: true, damping: 16, stiffness: 200 }).start();
    else rise.setValue(0);
  }, [show, rise]);
  // সীরাহ: বারটিই ফুলে পূর্ণ প্লেয়ার হয় (চাপলে বা ধরে ওপরে টানলে)
  const measure = (then: (r: Rect) => void) => box.current?.measureInWindow((x, y, w, h) => then({ x, y, w, h }));
  // বন্ধ করার সময় প্লেয়ার এই বারে ফিরে আসবে
  useEffect(() => {
    if (kind !== 'seerah' || !show) return;
    return addMini((cb) => (box.current ? box.current.measureInWindow((x, y, w, h) => cb({ x, y, w, h })) : cb(null)));
  }, [kind, show]);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => kind === 'seerah' && g.dy < -8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
        onPanResponderGrant: () => {
          dragging.current = false;
          measure((r) => {
            rect.current = r;
            dragging.current = true;
            playerDragStart(r);
          });
        },
        onPanResponderMove: (_, g) => {
          if (dragging.current && rect.current) playerDrag(-g.dy / Math.max(1, rect.current.y));
        },
        onPanResponderRelease: (_, g) => {
          if (dragging.current) playerDragEnd(-g.dy > 80 || g.vy < -0.6);
          dragging.current = false;
        },
        onPanResponderTerminate: () => {
          if (dragging.current) playerDragEnd(false);
          dragging.current = false;
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind]
  );
  if (!show || !a.current) return null;
  const pct = a.duration > 0 ? Math.min(1, a.time / a.duration) : 0;
  const open = () => {
    if (kind === 'seerah') measure((r) => openPlayer(r));
    else {
      const [s, ay] = (a.current?.ref ?? '1:1').split(':').map(Number);
      if (s >= 1 && s <= 114) nav.go({ name: 'quranRead', surah: s, ayah: ay });
    }
  };
  return (
    <Animated.View ref={box} collapsable={false} {...pan.panHandlers} style={[st.mini, { bottom, opacity: fade, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }] }]}>
      <Pressable style={st.miniMain} onPress={open} accessibilityRole="button" accessibilityLabel={a.current.title} accessibilityHint={kind === 'seerah' ? 'পূর্ণ প্লেয়ার খুলবে' : undefined}>
        <PentaMark size={44} radius={12}><Icon name={kind === 'seerah' ? 'headphones' : 'play'} size={18} color={C.white} width={2} /></PentaMark>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.miniTitle} numberOfLines={1}>{a.current.title}</Text>
          <Text style={st.miniSub} numberOfLines={1}>{a.current.artist}</Text>
        </View>
      </Pressable>
      <Pressable onPress={stop} accessibilityRole="button" accessibilityLabel="প্লেয়ার বন্ধ করুন" hitSlop={6} style={st.miniClose}>
        <Icon name="close" size={18} color={C.muted} width={2.2} />
      </Pressable>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={a.playing ? 'থামান' : 'চালান'} style={st.miniBtn}>
        <Icon name={a.playing ? 'pause' : 'play'} size={18} color={C.white} />
      </Pressable>
      <View style={[st.miniBar, { width: (pct * 100 + '%') as `${number}%` }]} />
    </Animated.View>
  );
}

/** পাতা খোলার সময় ডান দিক থেকে আলতো ঢুকে আসা (কুরআন, হাদীস ও সীরাহর ভেতরের পাতাগুলো) */
export function SlideIn({ children }: { children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v]);
  return <Animated.View style={{ flex: 1, opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) }] }}>{children}</Animated.View>;
}

const APolygon = Animated.createAnimatedComponent(Polygon);
let loaderSeq = 0;

/**
 * কুরআন/হাদীস খোলার সময়ের লোডার: হালকা পঞ্চভুজের চারপাশে নীল-আকাশি আলোর রেখা ঘুরে চলে,
 * মাঝে কুরআন/হাদীসের চিহ্ন আলতো শ্বাস নেয়, নিচে লেখার আভাস (ঝিকিমিকি সারি)।
 */
export function DeenLoader({ kind = 'quran', text, lines = 3 }: { kind?: 'quran' | 'hadith'; text?: string; lines?: number }) {
  const size = 96;
  const r = 40;
  const c = size / 2;
  const cy = c + (r * (1 - Math.cos(Math.PI / 5))) / 2;
  const len = 10 * r * Math.sin(Math.PI / 5);
  const id = useRef('dl' + ++loaderSeq).current;
  const run = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.timing(run, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: false }));
    const b = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 750, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    a.start();
    b.start();
    // খুব দ্রুত লোড হলে ঝলক না দিয়ে একটু পরে আলতো ফুটে ওঠে
    Animated.timing(fade, { toValue: 1, duration: 260, delay: 120, useNativeDriver: true }).start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [run, pulse, fade]);
  return (
    <Animated.View style={[ls.wrap, { opacity: fade }]} accessibilityRole="progressbar" accessibilityLabel={text ?? 'লোড হচ্ছে'} accessibilityLiveRegion="polite">
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={C.sky} />
              <Stop offset="1" stopColor={C.blue} />
            </LinearGradient>
          </Defs>
          <Polygon points={pentPoints(c, cy, r)} fill={C.sky100} stroke={C.lineSoft} strokeWidth={5} strokeLinejoin="round" />
          <APolygon
            points={pentPoints(c, cy, r)}
            fill="none"
            stroke={`url(#${id})`}
            strokeWidth={5}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={`${len * 0.3} ${len * 0.7}`}
            strokeDashoffset={run.interpolate({ inputRange: [0, 1], outputRange: [0, -len] })}
          />
        </Svg>
        <Animated.View style={{ marginTop: 6, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.06] }) }] }}>
          <DeenIcon kind={kind} size={30} color={C.blue} gap={C.sky100} />
        </Animated.View>
      </View>
      {text ? <Text style={ls.text}>{text}</Text> : null}
      {lines > 0 ? (
        <View style={ls.lines}>
          {Array.from({ length: lines }, (_, i) => (
            <Animated.View
              key={i}
              style={[ls.line, { width: (['92%', '78%', '62%', '85%'] as const)[i % 4], opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: i % 2 ? [0.9, 0.45] : [0.45, 0.9] }) }]}
            />
          ))}
        </View>
      ) : null}
    </Animated.View>
  );
}

const ls = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 14, paddingVertical: 36, paddingHorizontal: 24 },
  text: { fontFamily: F.b5, fontSize: 14, color: C.muted, textAlign: 'center' },
  lines: { alignSelf: 'stretch', alignItems: 'center', gap: 10, marginTop: 6 },
  line: { height: 10, borderRadius: 5, backgroundColor: C.lineSoft },
});

/** k বদলালে ভেতরের অংশ আলতো করে ভেসে ওঠে (ট্যাব/ফিল্টার বদলের সময়) */
export function FadeSwap({ k, children }: { k: string; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [k, v]);
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>{children}</Animated.View>;
}

export const st = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tile: { width: 48, height: 48, borderRadius: 16, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.h7, fontSize: 24, color: C.navy, lineHeight: 32 },
  sub: { fontFamily: F.b4, fontSize: 13, color: C.muted, lineHeight: 18 },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  stat: { flex: 1, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 18, padding: 12, gap: 6 },
  statVal: { fontFamily: F.h7, fontSize: 17, color: C.navy, lineHeight: 22 },
  statLab: { fontFamily: F.b4, fontSize: 12, color: C.muted, lineHeight: 16 },
  ocr: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.amberBg, borderWidth: 1, borderColor: '#F3C98B', borderRadius: R.pill, paddingHorizontal: 10, minHeight: 28 },
  ocrText: { fontFamily: F.b6, fontSize: 12, color: C.amberText },
  ocrBox: { flexDirection: 'row', gap: 10, backgroundColor: C.amberBg, borderRadius: 14, padding: 12, alignItems: 'flex-start' },
  ocrBoxText: { flex: 1, fontFamily: F.b6, fontSize: 14.5, lineHeight: 22, color: C.amberText },
  ocrP: { fontFamily: F.b4, fontSize: 14.5, lineHeight: 23, color: C.navy },
  mini: { position: 'absolute', left: 14, right: 14, height: 64, borderRadius: 20, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, overflow: 'hidden', shadowColor: C.navy, shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  miniMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  miniTitle: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  miniSub: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  miniBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  miniClose: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  miniBar: { position: 'absolute', left: 0, bottom: 0, height: 3, backgroundColor: C.sky },
});
