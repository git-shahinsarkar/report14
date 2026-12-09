import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, LayoutAnimation, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bn, dateKey, MONTHS_SHORT, num } from './bn';
import { filledCount, SLOT_COUNT, type Stat } from './calc';
import type { Field } from './forms';
import { DeenIcon, Icon, IconName } from './icons';
import { useT } from './i18n';
import { useLock } from './lock';
import { useNav } from './nav';
import { useRemote } from './remote';
import { Doc, useDoc, useMonth, useStore } from './store';
import { C, F, R, SH } from './theme';
import { applyPalette, trackColors } from './palette';

/**
 * থিম। 'glass' = লিকুইড গ্লাস (স্বচ্ছ কাচের মতো স্তর, রঙিন নরম পটভূমি, ভাসমান মেনু); 'classic' = আগের নেভি-সাদা চেহারা।
 * সেটিং → থিম থেকে বদলানো যায়। এই ফাইলের যৌথ অংশগুলো (হেডার, কার্ড, বোতাম, মেনু) থিম দেখে নিজেরাই চেহারা বদলায়।
 */
export const THEMES: { id: string; name: string; sub: string }[] = [
  { id: 'classic', name: 'ক্লাসিক', sub: 'নেভি হেডার, সাদা কার্ড' },
  { id: 'glass', name: 'লিকুইড গ্লাস', sub: 'স্বচ্ছ কাচের স্তর, ভাসমান মেনু' },
  { id: 'dark', name: 'ডার্ক মোড', sub: 'গাঢ় পটভূমি, রাতে চোখের আরাম' },
];
const THEME_KEY = 'theme';
export function useThemeId(): string {
  // শুরুতে ক্লাসিক; সেটিং থেকে লিকুইড গ্লাস বেছে নিলে তবেই বদলায়
  const id = useDoc(THEME_KEY)?.id;
  return id === 'glass' ? 'glass' : id === 'dark' ? 'dark' : 'classic';
}
export const useGlass = () => useThemeId() === 'glass';
/** ডার্ক মোড চালু কি না (রং বদল palette.ts করে; এখানে শুধু হেডারের মতো কয়েকটা বিশেষ জায়গা) */
export const useDark = () => useThemeId() === 'dark';
export function useSetTheme(): (id: string) => Promise<void> {
  const { saveDoc } = useStore();
  return async (id) => {
    await saveDoc(THEME_KEY, { id });
    // রং বদলালে পুরো অ্যাপ নতুন রঙে আবার আঁকা হয় (যে পাতায় ছিলেন সেখানেই থাকে)
    applyPalette(id === 'dark');
  };
}
/** ডার্ক মোডে হেডারের নিজস্ব রং (এগুলো উল্টানো হয় না) */
const DH = { bg: '#0F1D27', bar: '#1B2D39', ink: '#EEF4F8', sub: '#A9BFCC', edge: '#22343F' };

/** কাচের স্তরের রং: আধা-স্বচ্ছ সাদা, ওপরে উজ্জ্বল কিনারা */
const G = {
  fill: 'rgba(255,255,255,0.58)',
  fillStrong: 'rgba(255,255,255,0.78)',
  edge: 'rgba(255,255,255,0.95)',
  shade: Platform.OS === 'ios' ? { shadowColor: '#0B2434', shadowOpacity: 0.1, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } } : {},
};

/** লিকুইড গ্লাস থিমের পটভূমি: হালকা নীলের ওপর আকাশি, নীল ও সোনালি নরম আলো */
export function Backdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 200">
        <Defs>
          <RadialGradient id="a" cx="8" cy="18" r="70" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#00B5F1" stopOpacity="0.5" />
            <Stop offset="1" stopColor="#00B5F1" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="b" cx="100" cy="70" r="75" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#5B8DEF" stopOpacity="0.38" />
            <Stop offset="1" stopColor="#5B8DEF" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="c" cx="15" cy="150" r="80" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#F2C96B" stopOpacity="0.36" />
            <Stop offset="1" stopColor="#F2C96B" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="d" cx="95" cy="195" r="70" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#38C6C0" stopOpacity="0.3" />
            <Stop offset="1" stopColor="#38C6C0" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width="100" height="200" fill="#EAF3F9" />
        <Rect width="100" height="200" fill="url(#a)" />
        <Rect width="100" height="200" fill="url(#b)" />
        <Rect width="100" height="200" fill="url(#c)" />
        <Rect width="100" height="200" fill="url(#d)" />
      </Svg>
    </View>
  );
}

/** হেডার; onBack দিলে পেছনের তীর দেখায়। ক্লাসিকে নেভি, লিকুইড গ্লাসে স্বচ্ছ কাচ */
export function Header({ title, subtitle, onBack, left, right, children }: { title: string; subtitle?: string; onBack?: () => void; left?: React.ReactNode; right?: React.ReactNode; children?: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const glass = useGlass();
  const dark = useDark();
  return (
    <View style={[s.header, { paddingTop: insets.top + 12 }, glass && s.gHeader, dark && { backgroundColor: DH.bg, borderBottomWidth: 1, borderColor: DH.edge }]}>
      <View style={s.headerRow}>
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="পেছনে যান" style={[s.iconBtn, glass && s.gRound]}>
            <Icon name="left" color={dark ? DH.ink : glass ? C.navy : C.white} size={24} width={2} />
          </Pressable>
        ) : null}
        {left}
        <View style={{ flex: 1, paddingLeft: 8 }}>
          <Text style={[s.headerTitle, glass && { color: C.navy }, dark && { color: DH.ink }]} numberOfLines={2}>{title}</Text>
          {subtitle ? <Text style={[s.headerSub, glass && { color: C.muted }, dark && { color: DH.sub }]} numberOfLines={2}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

/** স্ক্রিনের মাঝখানে ভেসে ওঠা ছোট জানালা; লম্বা হলে ভেতরে স্ক্রল হয়, খোলার সময় আলতো ফুটে ওঠে */
export function Dialog({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const glass = useGlass();
  // অ্যাপ লক হলে খোলা জানালাও লুকায়, যাতে লক পর্দার ওপরে কিছু দেখা না যায়
  const { locked } = useLock();
  const pop = useRef(new Animated.Value(0)).current;
  const [boxH, setBoxH] = useState(0);
  const [innerH, setInnerH] = useState(0);
  const open = visible && !locked;
  useEffect(() => {
    if (!open) return;
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, damping: 18, stiffness: 260, mass: 0.8 }).start();
  }, [open, pop]);
  // ভেতরের লেখা জানালার চেয়ে লম্বা হলে তবেই স্ক্রল চালু (না হলে ভেতরের চাকা-বাছাই ঠিকমতো ঘোরে)
  const scroll = boxH > 0 && innerH > boxH + 1;
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[s.dialogBack, glass && { backgroundColor: 'rgba(11,36,52,0.28)' }]}>
        {glass ? <BlurView intensity={30} tint="light" style={StyleSheet.absoluteFill} /> : null}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="বন্ধ করুন" accessibilityRole="button" importantForAccessibility="no" />
        <Animated.View
          style={[s.dialog, glass && s.gDialog, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }, { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}
          accessibilityViewIsModal
        >
          <View style={s.cardTitleRow}>
            <Text style={s.cardTitle}>{title}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="বন্ধ করুন" hitSlop={6} style={s.dialogClose}>
              <Icon name="close" color={C.muted} size={20} width={2.2} />
            </Pressable>
          </View>
          <ScrollView
            style={{ flexGrow: 0, flexShrink: 1 }}
            scrollEnabled={scroll}
            showsVerticalScrollIndicator={scroll}
            keyboardShouldPersistTaps="handled"
            onLayout={(e) => setBoxH(e.nativeEvent.layout.height)}
            onContentSizeChange={(_, h) => setInnerH(h)}
            contentContainerStyle={{ gap: 14 }}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

/** মাস ও সাল সরাসরি বেছে নেওয়ার জানালা; maxYm দিলে তার পরের মাস বাছা যায় না */
function MonthPicker({ visible, ym, maxYm, onClose, onPick }: { visible: boolean; ym: string; maxYm?: string; onClose: () => void; onPick: (ym: string) => void }) {
  const [year, setYear] = useState(Number(ym.slice(0, 4)));
  useEffect(() => {
    if (visible) setYear(Number(ym.slice(0, 4)));
  }, [visible, ym]);
  const maxYear = maxYm ? Number(maxYm.slice(0, 4)) : 9999;
  return (
    <Dialog visible={visible} onClose={onClose} title="মাস ও সাল বেছে নিন">
      <View style={[s.switcher, { backgroundColor: C.ground }]}>
        <Pressable onPress={() => setYear(year - 1)} accessibilityRole="button" accessibilityLabel="আগের সাল" style={s.iconBtn}>
          <Icon name="left" size={20} width={2} />
        </Pressable>
        <Text style={[s.switcherText, { color: C.navy, fontSize: 17 }]}>{bn(year)}</Text>
        <Pressable onPress={() => setYear(year + 1)} disabled={year >= maxYear} accessibilityRole="button" accessibilityLabel="পরের সাল" style={[s.iconBtn, year >= maxYear && { opacity: 0.35 }]}>
          <Icon name="right" size={20} width={2} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>
        {MONTHS_SHORT.map((m, i) => {
          const key = year + '-' + (i < 9 ? '0' + (i + 1) : i + 1);
          const on = key === ym;
          const off = maxYm != null && key > maxYm;
          return (
            <View key={m} style={{ width: '33.333%', padding: 4 }}>
              <Pressable
                disabled={off}
                onPress={() => { onPick(key); onClose(); }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[s.monthBtn, on && { backgroundColor: C.blue, borderColor: C.blue }, off && { opacity: 0.4 }]}
              >
                <Text style={[s.chipText, on && { color: C.white }]}>{m}</Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </Dialog>
  );
}

/** ‹ লেখা › — দিন বা মাস বদলানোর সারি। pick দিলে মাঝের লেখায় চাপলে মাস-সাল বাছাই খোলে */
export function Switcher({ label, onPrev, onNext, nextDisabled, pick }: { label: string; onPrev: () => void; onNext: () => void; nextDisabled?: boolean; pick?: { ym: string; maxYm?: string; onPick: (ym: string) => void } }) {
  const [open, setOpen] = useState(false);
  const glass = useGlass();
  const dark = useDark();
  const ink = dark ? DH.ink : glass ? C.navy : C.white;
  return (
    <View style={[s.switcher, glass && s.gSwitcher, dark && { backgroundColor: DH.bar }]}>
      <Pressable onPress={onPrev} accessibilityRole="button" accessibilityLabel="আগেরটি" style={s.iconBtn}>
        <Icon name="left" color={ink} size={20} width={2} />
      </Pressable>
      {pick ? (
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={label + ', মাস ও সাল বদলান'} style={s.switcherPick}>
          <Text style={[s.switcherText, { color: ink }]}>{label}</Text>
          <Icon name="down" color={dark ? DH.sub : glass ? C.muted : C.onNavy} size={16} width={2} />
        </Pressable>
      ) : (
        <Text style={[s.switcherText, { color: ink }]}>{label}</Text>
      )}
      <Pressable onPress={onNext} disabled={nextDisabled} accessibilityRole="button" accessibilityLabel="পরেরটি" style={[s.iconBtn, nextDisabled && { opacity: 0.35 }]}>
        <Icon name="right" color={ink} size={20} width={2} />
      </Pressable>
      {pick ? <MonthPicker visible={open} ym={pick.ym} maxYm={pick.maxYm} onClose={() => setOpen(false)} onPick={pick.onPick} /> : null}
    </View>
  );
}

/** হেডারের ডান পাশের গোল-কোণ আইকন বোতাম */
export function HeaderBtn({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const glass = useGlass();
  const dark = useDark();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[s.headerBtn, glass && s.gHeaderBtn, dark && { backgroundColor: DH.bar }]}>
      <Icon name={icon} color={dark ? DH.ink : glass ? C.navy : C.white} size={glass ? 22 : 24} width={2} />
    </Pressable>
  );
}

/** স্ক্রিনের ভেতরের অংশ (হেডার বাদে) নিচ থেকে হালকা ভেসে ওঠে */
export function Rise({ children }: { children: React.ReactNode }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [a]);
  return (
    <Animated.View style={{ flex: 1, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

/** হাতের লেখার ফন্টে সিগনেচার */
export function SignText({ text, font, size = 26, color = C.navy }: { text: string; font: string; size?: number; color?: string }) {
  return <Text numberOfLines={1} style={{ fontFamily: font, fontSize: size, lineHeight: size * 1.5, color }}>{text}</Text>;
}

export function Card({ children, style, flat }: { children: React.ReactNode; style?: ViewStyle | ViewStyle[]; flat?: boolean }) {
  const glass = useGlass();
  return <View style={[s.card, !flat && !glass && s.cardRaise, glass && s.gCard, style]}>{children}</View>;
}

export function CardTitle({ icon, title, right, sub }: { icon?: IconName; title: string; right?: React.ReactNode; sub?: string }) {
  return (
    <View style={s.cardTitleRow}>
      {icon ? (
        <View style={s.cardTitleIcon}>
          <Icon name={icon} size={18} width={2} color={C.blue} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={[s.cardTitle, { flex: 0 }]}>{title}</Text>
        {sub ? <Text style={s.muted}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

type BtnKind = 'primary' | 'outline' | 'ghost' | 'danger' | 'soft';
/**
 * বোতাম। kind: primary (ভরা), outline (রেখা), soft (হালকা আকাশি), ghost (শুধু লেখা), danger (লাল)।
 * icon দিলে লেখার আগে আইকন, loading দিলে ঘূর্ণি দেখায় ও চাপ নেয় না, size="sm" ছোট বোতাম।
 */
export function Btn({
  title,
  onPress,
  kind = 'primary',
  disabled,
  loading,
  icon,
  size = 'md',
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: BtnKind;
  disabled?: boolean;
  loading?: boolean;
  icon?: IconName;
  size?: 'md' | 'sm';
  style?: ViewStyle;
}) {
  const glass = useGlass();
  const primary = kind === 'primary';
  const ink = primary || kind === 'danger' ? C.white : C.blue;
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={({ pressed }) => [
        s.btn,
        size === 'sm' && s.btnSm,
        primary ? s.btnPrimary : kind === 'danger' ? s.btnDanger : kind === 'soft' ? s.btnSoft : kind === 'ghost' ? s.btnGhost : s.btnOutline,
        glass && (primary ? s.gBtnPrimary : kind === 'outline' ? s.gBtnOutline : null),
        pressed && { opacity: 0.88, transform: [{ scale: 0.98 }] },
        disabled && !loading && { opacity: 0.45 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={ink} /> : icon ? <Icon name={icon} size={size === 'sm' ? 16 : 18} width={2.2} color={ink} /> : null}
      <Text style={[s.btnText, size === 'sm' && { fontSize: 14 }, { color: ink, flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {title}
      </Text>
    </Pressable>
  );
}

/** − মান + ; মাঝের সংখ্যায় চাপ দিয়ে কিবোর্ডেও লেখা যায় */
export function Stepper({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (v: number) => void }) {
  const [typing, setTyping] = useState<string | null>(null);
  const set = (delta: number) => {
    setTyping(null);
    onChange(Math.max(0, Math.round((value + delta) * 10) / 10));
  };
  return (
    <View style={s.stepCell}>
      <Text style={s.label} numberOfLines={1}>{label}</Text>
      <View style={s.stepBox}>
        <Pressable onPress={() => set(-step)} accessibilityRole="button" accessibilityLabel={label + ' কমান'} style={s.iconBtn}>
          <Icon name="minus" size={18} width={2.4} />
        </Pressable>
        <TextInput
          value={typing ?? bn(value)}
          onFocus={() => setTyping(value === 0 ? '' : bn(value))}
          onChangeText={(t) => {
            setTyping(t);
            onChange(Math.max(0, Math.round(num(t) * 10) / 10));
          }}
          onBlur={() => setTyping(null)}
          keyboardType="decimal-pad"
          selectTextOnFocus
          accessibilityLabel={label}
          style={s.stepInput}
        />
        <Pressable onPress={() => set(step)} accessibilityRole="button" accessibilityLabel={label + ' বাড়ান'} style={s.iconBtn}>
          <Icon name="plus" size={18} width={2.4} />
        </Pressable>
      </View>
    </View>
  );
}

/** লেবেল, ডানে লেখা, নিচে অগ্রগতির দাগ */
export function Bar({ label, right, pct }: { label: string; right: string; pct: number }) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <View style={{ gap: 8 }}>
      <View style={s.barRow}>
        <Text style={s.barLabel}>{label}</Text>
        <Text style={s.barRight}>{right}</Text>
      </View>
      <View style={s.track}>
        <View style={[s.fill, { width: `${w}%` }]} />
      </View>
    </View>
  );
}

export function StatTile({ stat }: { stat: Stat }) {
  return (
    <View style={[s.tile, stat.warn && { backgroundColor: C.amberBg }]}>
      <Text style={[s.tileValue, stat.warn && { color: C.amberText }]}>{stat.value}</Text>
      <Text style={[s.tileLabel, stat.warn && { color: C.amberText }]}>{stat.label}</Text>
    </View>
  );
}

export function StatGrid({ stats }: { stats: Stat[] }) {
  return (
    <View style={s.grid}>
      {stats.map((x) => (
        <View key={x.label} style={s.third}>
          <StatTile stat={x} />
        </View>
      ))}
    </View>
  );
}

/** forms.ts-এর ঘরের তালিকা থেকে ইনপুট ফর্ম */
export function FieldGrid({ fields, values, onChange }: { fields: Field[]; values: Doc; onChange: (k: string, v: string) => void }) {
  return (
    <View style={s.grid}>
      {fields.map((f) => {
        if (f.check) {
          const on = values[f.k] === '1';
          return (
            <Pressable
              key={f.k}
              onPress={() => onChange(f.k, on ? '' : '1')}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={s.checkRow}
            >
              <View style={[s.checkBox, on && { backgroundColor: C.blue, borderColor: C.blue }]}>
                {on ? <Icon name="check" color={C.white} size={18} width={2.6} /> : null}
              </View>
              <Text style={s.checkText}>{f.label}</Text>
            </Pressable>
          );
        }
        if (f.options) {
          return (
            <View key={f.k} style={s.full} accessibilityRole="radiogroup">
              <Text style={s.label}>{f.label}</Text>
              <View style={s.chips}>
                {f.options.map((o) => {
                  const on = values[f.k] === o;
                  return (
                    <Pressable
                      key={o}
                      onPress={() => onChange(f.k, on ? '' : o)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      style={[s.chip, on && { backgroundColor: C.blue, borderColor: C.blue }]}
                    >
                      <Text style={[s.chipText, on && { color: C.white }]}>{o}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        }
        return (
          <View key={f.k} style={f.wide ? s.full : s.half}>
            <Text style={s.label}>{f.label}</Text>
            <TextInput
              value={values[f.k] ?? ''}
              onChangeText={(t) => onChange(f.k, t)}
              keyboardType={f.text ? 'default' : 'numeric'}
              accessibilityLabel={f.label}
              style={s.input}
            />
          </View>
        );
      })}
    </View>
  );
}

/** খোলা-বন্ধ করা যায় এমন অংশ; খোলার সময় উচ্চতা ও লেখা নরমভাবে আসে */
export function Accordion({ icon, title, sub, open, onToggle, children }: { icon: IconName; title: string; sub?: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  const turn = useRef(new Animated.Value(open ? 1 : 0)).current;
  const show = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    if (open) {
      show.setValue(0);
      Animated.timing(show, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }
  }, [open, turn, show]);
  const toggle = () => {
    LayoutAnimation.configureNext({
      duration: 260,
      create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
      update: { type: LayoutAnimation.Types.easeInEaseOut },
      delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity, duration: 120 },
    });
    onToggle();
  };
  return (
    <Card style={{ gap: 0, paddingVertical: 4, overflow: 'hidden' }}>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.accHead}>
        <Icon name={icon} />
        <View style={{ flex: 1 }}>
          <Text style={s.accTitle}>{title}</Text>
          {sub && !open ? <Text style={s.accSub} numberOfLines={1}>{sub}</Text> : null}
        </View>
        <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
          <Icon name="down" color={C.muted} size={18} width={2} />
        </Animated.View>
      </Pressable>
      {open ? (
        <Animated.View
          style={{ gap: 14, paddingBottom: 14, opacity: show, transform: [{ translateY: show.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] }}
        >
          {children}
        </Animated.View>
      ) : null}
    </Card>
  );
}

type TabName = 'home' | 'month' | 'plan' | 'shop' | 'profile' | 'quran' | 'hadith' | 'seerah';
type Tab = { name: TabName; bn: string; en: string; icon: IconName | 'quranD' | 'hadithD' };
const HOME_TAB: Tab = { name: 'home', bn: 'হোম', en: 'Home', icon: 'home' };
const MONTH_TAB: Tab = { name: 'month', bn: 'মাস', en: 'Month', icon: 'calendar' };
const PLAN_TAB: Tab = { name: 'plan', bn: 'পরিকল্পনা', en: 'Plan', icon: 'target' };
/** "আরো" চাপলে যে ঘরগুলো আসে; রুটের নাম 'profile' = সেটিং পাতা (প্রোফাইল ওপরে) */
const MORE_TABS: Tab[] = [
  { name: 'quran', bn: 'কুরআন', en: 'Quran', icon: 'quranD' },
  { name: 'hadith', bn: 'হাদীস', en: 'Hadith', icon: 'hadithD' },
  { name: 'seerah', bn: 'সীরাহ', en: 'Seerah', icon: 'headphones' },
  { name: 'profile', bn: 'সেটিং', en: 'Settings', icon: 'gear' },
];
const MORE_NAMES: string[] = MORE_TABS.map((x) => x.name);

const RING = 56;
const RING_W = 3.5;
const RING_R = (RING - RING_W) / 2;
const RING_LEN = 2 * Math.PI * RING_R;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * মাঝের + বোতাম: চারপাশের গোল রেখা দেখায় আজকের রিপোর্টের কয়টি ঘর পূরণ হয়েছে (হোমের রিংয়ের মতো)।
 * পূরণ বাড়লে রেখা মসৃণভাবে এগোয়; সব ঘর হলে সবুজ হয়ে একবার আলতো ঝলক দেয়।
 */
function TodayFab({ onPress }: { onPress: () => void }) {
  const today = dateKey(new Date());
  const days = useMonth(today.slice(0, 7));
  const filled = Math.min(filledCount(days?.[today]), SLOT_COUNT);
  const done = filled >= SLOT_COUNT;
  const p = useRef(new Animated.Value(filled / SLOT_COUNT)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(p, { toValue: filled / SLOT_COUNT, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    if (done) {
      glow.setValue(0);
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 260, useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 700, useNativeDriver: true }),
      ]).start();
    }
  }, [filled, done, p, glow]);
  const color = done ? '#10B981' : C.sky;
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => Animated.spring(press, { toValue: 0.9, useNativeDriver: true, speed: 40 }).start()}
      onPressOut={() => Animated.spring(press, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 10 }).start()}
      accessibilityRole="button"
      accessibilityLabel={'আজকের রিপোর্ট লিখুন, ' + bn(SLOT_COUNT) + 'টির মধ্যে ' + bn(filled) + 'টি ঘর পূরণ'}
      style={s.fabWrap}
    >
      <Animated.View pointerEvents="none" style={[s.fabGlow, { backgroundColor: color, opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.35] }), transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.25] }) }] }]} />
      <Svg width={RING} height={RING} style={s.fabRing}>
        <Circle cx={RING / 2} cy={RING / 2} r={RING_R} stroke={done ? '#D1FAE5' : C.sky100} strokeWidth={RING_W} fill="none" />
        <AnimatedCircle
          cx={RING / 2}
          cy={RING / 2}
          r={RING_R}
          stroke={color}
          strokeWidth={RING_W}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${RING_LEN} ${RING_LEN}`}
          strokeDashoffset={p.interpolate({ inputRange: [0, 1], outputRange: [RING_LEN, 0] })}
          transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
        />
      </Svg>
      <Animated.View style={[s.fab, done && { backgroundColor: '#0E9F6E' }, { transform: [{ scale: press }] }]}>
        <Icon name={done ? 'check' : 'plus'} size={22} color={C.white} width={2.4} />
      </Animated.View>
    </Pressable>
  );
}

function TabIcon({ tab, on }: { tab: Tab; on: boolean }) {
  const color = on ? C.blue : C.muted;
  if (tab.icon === 'quranD') return <DeenIcon kind="quran" size={21} color={color} />;
  if (tab.icon === 'hadithD') return <DeenIcon kind="hadith" size={21} color={color} gap={on ? C.sky100 : C.white} />;
  return <Icon name={tab.icon} size={20} color={color} />;
}

function TabItem({ tab, on, label, anim }: { tab: Tab; on: boolean; label: string; anim: Animated.Value }) {
  const nav = useNav();
  const lift = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(lift, { toValue: on ? 1 : 0, useNativeDriver: true, damping: 12, stiffness: 200, mass: 0.8 }).start();
  }, [on, lift]);
  return (
    <Animated.View
      style={[
        s.tabCell,
        {
          opacity: anim,
          transform: [
            { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
            { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) },
          ],
        },
      ]}
    >
      <Pressable onPress={() => nav.go({ name: tab.name })} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label} style={s.tab}>
        <Animated.View style={{ transform: [{ scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] }}>
          <TabIcon tab={tab} on={on} />
        </Animated.View>
        <Text style={[s.tabText, on && { color: C.blue, fontFamily: F.b6 }]} numberOfLines={1}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

const springTo = (v: Animated.Value, to: number, delay: number) =>
  Animated.sequence([Animated.delay(delay), Animated.spring(v, { toValue: to, useNativeDriver: true, damping: 14, stiffness: 190, mass: 0.8 })]);

/**
 * নিচের মেনু। App.tsx-এ একবারই বসানো হয়, তাই ট্যাব বদলালে পেছনের হালকা আকাশি ঘরটি স্প্রিংয়ের মতো গড়িয়ে নতুন ট্যাবে যায়।
 * ডানের "আরো" চাপলে হোম–মাস–প্লাস–পরিকল্পনা একে একে নেমে মিলিয়ে যায়, আর কুরআন–হাদীস–সীরাহ–সেটিং ঢেউয়ের মতো
 * উঠে আসে; বোতামটি ঘুরে ✕ হয়। ✕ চাপলে উল্টোভাবে আগের মেনু ফেরে।
 */
export function TabBar({ active, blurTarget }: { active: string; blurTarget?: React.RefObject<React.ComponentRef<typeof View> | null> }) {
  const nav = useNav();
  const t = useT();
  const insets = useSafeAreaInsets();
  const glass = useGlass();
  const remote = useRemote();
  // দূর থেকে শপ চালু হলে তৃতীয় ঘরে "পরিকল্পনা"-র বদলে শপ
  const third: Tab = remote.shopTab ? { name: 'shop', bn: remote.shopTitle, en: remote.shopTitle, icon: 'shopBag' } : PLAN_TAB;
  const main = [HOME_TAB, MONTH_TAB, third];

  const [more, setMore] = useState(MORE_NAMES.includes(active));
  useEffect(() => {
    setMore(MORE_NAMES.includes(active));
  }, [active]);

  // প্রতিটি ঘরের নিজের অ্যানিমেশন: ০ = লুকানো, ১ = দেখা যাচ্ছে (মূল মেনুর ৩য়টি = প্লাস বোতাম)
  const mainA = useRef([0, 1, 2, 3].map(() => new Animated.Value(more ? 0 : 1))).current;
  const moreA = useRef([0, 1, 2, 3].map(() => new Animated.Value(more ? 1 : 0))).current;
  const rot = useRef(new Animated.Value(more ? 1 : 0)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    Animated.parallel([
      ...mainA.map((v, i) => springTo(v, more ? 0 : 1, more ? i * 30 : 150 + (3 - i) * 40)),
      ...moreA.map((v, i) => springTo(v, more ? 1 : 0, more ? 110 + i * 50 : (3 - i) * 25)),
      Animated.spring(rot, { toValue: more ? 1 : 0, useNativeDriver: true, damping: 13, stiffness: 180 }),
    ]).start();
  }, [more, mainA, moreA, rot]);

  const slot = more
    ? MORE_TABS.findIndex((x) => x.name === active)
    : active === 'home' ? 0 : active === 'month' ? 1 : active === third.name ? 3 : -1;
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(Math.max(slot, 0))).current;
  const pillO = useRef(new Animated.Value(slot >= 0 ? 1 : 0)).current;
  const stretch = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const anims: Animated.CompositeAnimation[] = [Animated.timing(pillO, { toValue: slot >= 0 ? 1 : 0, duration: 180, useNativeDriver: true })];
    if (slot >= 0) {
      anims.push(
        Animated.spring(x, { toValue: slot, useNativeDriver: true, damping: 15, stiffness: 170, mass: 0.9 }),
        Animated.sequence([
          Animated.timing(stretch, { toValue: 1.18, duration: 110, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.spring(stretch, { toValue: 1, useNativeDriver: true, damping: 9, stiffness: 200 }),
        ])
      );
    }
    Animated.parallel(anims).start();
  }, [slot, x, stretch, pillO]);
  const w = width / 5;
  const moreLabel = t('আরো', 'More');
  return (
    <View style={[s.tabWrap, { paddingBottom: insets.bottom + 12 }, glass && s.gTabWrap]} pointerEvents="box-none">
      <View style={[s.tabBar, glass && s.gTabBar]}>
        {/* পেছনের লেখা ঝাপসা হয়ে কাচের ভেতর দিয়ে দেখা যায় (অ্যান্ড্রয়েড ১২+ ও আইফোনে) */}
        {glass ? <BlurView intensity={45} tint="light" blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget} style={[StyleSheet.absoluteFill, s.gTabBlur]} /> : null}
        <View style={s.tabRow} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {w > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[s.tabPill, glass && s.gTabPill, { width: w, opacity: pillO, transform: [{ translateX: x.interpolate({ inputRange: [0, 4], outputRange: [0, w * 4] }) }, { scaleX: stretch }] }]}
            />
          ) : null}
          {/* মূল মেনু */}
          <View style={s.tabLayer} pointerEvents={more ? 'none' : 'box-none'}>
            <TabItem tab={main[0]} on={active === 'home'} label={t(main[0].bn, main[0].en)} anim={mainA[0]} />
            <TabItem tab={main[1]} on={active === 'month'} label={t(main[1].bn, main[1].en)} anim={mainA[1]} />
            <Animated.View style={[s.tabSlot, { opacity: mainA[2], transform: [{ scale: mainA[2].interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]}>
              <TodayFab onPress={() => nav.go({ name: 'daily', date: dateKey(new Date()) })} />
            </Animated.View>
            <TabItem tab={main[2]} on={active === main[2].name} label={t(main[2].bn, main[2].en)} anim={mainA[3]} />
            <View style={s.tabCell} />
          </View>
          {/* "আরো" মেনু */}
          <View style={[StyleSheet.absoluteFill, s.tabLayer]} pointerEvents={more ? 'box-none' : 'none'}>
            {MORE_TABS.map((tab, i) => (
              <TabItem key={tab.name} tab={tab} on={more && active === tab.name} label={t(tab.bn, tab.en)} anim={moreA[i]} />
            ))}
            <View style={s.tabCell} />
          </View>
          {/* আরো ⇄ ✕ */}
          <View style={[s.tabToggle, { width: w || undefined }]} pointerEvents="box-none">
            <Pressable
              onPress={() => setMore((m) => !m)}
              accessibilityRole="button"
              accessibilityState={{ expanded: more }}
              accessibilityLabel={more ? t('আগের মেনুতে ফিরুন', 'Back to main menu') : t('আরো: কুরআন, হাদীস, সীরাহ ও সেটিং', 'More: Quran, Hadith, Seerah and Settings')}
              style={s.tab}
            >
              {/* ✕ হলে নিচের লেখা মিলিয়ে যায়, তাই আইকন লেখার অর্ধেক উচ্চতা নেমে ঘরের ঠিক মাঝখানে বসে */}
              <Animated.View style={[s.tabToggleIcon, { transform: [{ translateY: rot.interpolate({ inputRange: [0, 1], outputRange: [0, 8.5] }) }, { rotate: rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }] }]}>
                <Animated.View style={[s.tabToggleBg, { opacity: rot, transform: [{ scale: rot.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]} />
                <Animated.View style={{ position: 'absolute', opacity: rot.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0, 0] }) }}>
                  <Icon name="more" size={21} color={C.muted} />
                </Animated.View>
                <Animated.View style={{ position: 'absolute', opacity: rot.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0, 1] }) }}>
                  <Icon name="close" size={19} color={C.navy} width={2.4} />
                </Animated.View>
              </Animated.View>
              <Animated.Text style={[s.tabText, { opacity: rot.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]} numberOfLines={1}>{moreLabel}</Animated.Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const ToastCtx = createContext<(text: string) => void>(() => {});
/** নিচে ছোট ভেসে ওঠা বার্তা (যেমন "কার্টে যোগ হয়েছে"); কাজ আটকায় না */
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [msg, setMsg] = useState<string | null>(null);
  const a = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback(
    (t: string) => {
      setMsg(t);
      if (timer.current) clearTimeout(timer.current);
      Animated.spring(a, { toValue: 1, useNativeDriver: true, damping: 14, stiffness: 200 }).start();
      timer.current = setTimeout(() => {
        Animated.timing(a, { toValue: 0, duration: 200, useNativeDriver: true }).start(({ finished }) => finished && setMsg(null));
      }, 1800);
    },
    [a]
  );
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg ? (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[s.toast, { bottom: insets.bottom + 100, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }, { scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}
        >
          <View style={s.toastDot}><Icon name="check" size={14} width={3} color={C.navy} /></View>
          <Text style={s.toastText}>{msg}</Text>
        </Animated.View>
      ) : null}
    </ToastCtx.Provider>
  );
}

const SavedCtx = createContext<(text?: string) => void>(() => {});
/** সংরক্ষণের পর স্ক্রিনের মাঝখানে অ্যানিমেটেড চিহ্ন দেখায়: useSaved()('সেভ হয়েছে') */
export const useSaved = () => useContext(SavedCtx);

const APath = Animated.createAnimatedComponent(Path);
const TICK = 18;
const DOT = 34;

/**
 * সংরক্ষণের চিহ্ন: ওপরে মাঝখানে ছোট কালো দানা ফুটে ওঠে, পাশে প্রসারিত হয়ে সবুজ বৃত্তে টিক আঁকে,
 * লেখা ভেসে ওঠে, তারপর আবার গুটিয়ে মিলিয়ে যায়। কাজ আটকায় না, পর্দা ঢাকে না।
 */
export function SavedProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState<string | null>(null);
  const [textW, setTextW] = useState(0);
  const show = useRef(new Animated.Value(0)).current; // দানা দেখা দেওয়া (নেটিভ)
  const grow = useRef(new Animated.Value(0)).current; // প্রস্থ (JS)
  const tick = useRef(new Animated.Value(0)).current; // টিক আঁকা (JS)
  const label = useRef(new Animated.Value(0)).current; // লেখা (নেটিভ)
  const run = useRef<Animated.CompositeAnimation | null>(null);
  const pending = useRef(false);

  const flash = useCallback(
    (t?: string) => {
      run.current?.stop();
      [show, grow, tick, label].forEach((v) => v.setValue(0));
      setTextW(0);
      pending.current = true;
      setText(t ?? 'সেভ হয়েছে');
    },
    [show, grow, tick, label]
  );

  // লেখার মাপ জানা হলে তবেই শুরু, যাতে দানা ঠিক লেখার মাপে প্রসারিত হয়
  useEffect(() => {
    if (!text || !textW || !pending.current) return;
    pending.current = false;
    run.current = Animated.sequence([
      Animated.spring(show, { toValue: 1, useNativeDriver: true, damping: 14, stiffness: 260, mass: 0.6 }),
      Animated.parallel([
        Animated.spring(grow, { toValue: 1, useNativeDriver: false, damping: 18, stiffness: 220, mass: 0.7 }),
        Animated.sequence([Animated.delay(90), Animated.timing(tick, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: false })]),
        Animated.sequence([Animated.delay(140), Animated.timing(label, { toValue: 1, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true })]),
      ]),
      Animated.delay(950),
      Animated.parallel([
        Animated.timing(label, { toValue: 0, duration: 140, useNativeDriver: true }),
        Animated.timing(grow, { toValue: 0, duration: 260, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }),
      ]),
      Animated.timing(show, { toValue: 0, duration: 180, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]);
    run.current.start(({ finished }) => finished && setText(null));
  }, [text, textW, show, grow, tick, label]);

  const full = DOT + 10 + textW + 18;
  return (
    <SavedCtx.Provider value={flash}>
      {children}
      {text ? (
        <View pointerEvents="none" style={[s.islandWrap, { top: insets.top + 8 }]} accessibilityLiveRegion="polite" accessibilityLabel={text}>
          {/* লেখার মাপ নেওয়ার জন্য অদৃশ্য লেখা */}
          <Text style={[s.islandText, { position: 'absolute', opacity: 0 }]} onLayout={(e) => setTextW(Math.ceil(e.nativeEvent.layout.width))}>
            {text}
          </Text>
          <Animated.View style={{ opacity: show, transform: [{ scale: show.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
            <Animated.View style={[s.island, { width: grow.interpolate({ inputRange: [0, 1], outputRange: [DOT + 8, full] }) }]}>
              <View style={s.islandDot}>
                <Svg width={DOT - 10} height={DOT - 10} viewBox="0 0 24 24">
                  <APath
                    d="M6.5 12.5l3.6 3.6L17.5 8.5"
                    stroke="#FFFFFF"
                    strokeWidth={2.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                    strokeDasharray={TICK + ' ' + TICK}
                    strokeDashoffset={tick.interpolate({ inputRange: [0, 1], outputRange: [TICK, 0] })}
                  />
                </Svg>
              </View>
              <Animated.Text numberOfLines={1} style={[s.islandText, { opacity: label, transform: [{ translateX: label.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }) }] }]}>
                {text}
              </Animated.Text>
            </Animated.View>
          </Animated.View>
        </View>
      ) : null}
    </SavedCtx.Provider>
  );
}

/** নিচে আটকে থাকা বোতামের সারি */
/** সেটিং-ধরনের তালিকার এক সারি: রঙিন আইকন, শিরোনাম, ছোট লেখা, ডানে তীর বা অন্য কিছু */
export function Row({ icon, title, sub, onPress, right, last, danger, tint, badge, dot }: { icon: IconName; title: string; sub?: string; onPress?: () => void; right?: React.ReactNode; last?: boolean; danger?: boolean; tint?: string; badge?: number; dot?: boolean }) {
  const color = danger ? C.amberLine : tint ?? C.blue;
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={({ pressed }) => [s.row, !last && s.rowLine, pressed && { backgroundColor: C.ground }]}>
      <View style={[s.rowIcon, { backgroundColor: danger ? C.amberBg : tint ? tint + '1A' : C.sky100 }]}>
        <Icon name={icon} size={20} width={2} color={color} />
        {dot ? <View style={s.rowDot} accessibilityLabel="নতুন" /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.accTitle, danger && { color: C.amberText }]} numberOfLines={2}>{title}</Text>
        {sub ? <Text style={s.accSub} numberOfLines={2}>{sub}</Text> : null}
      </View>
      {badge ? (
        <View style={s.rowBadge}>
          <Text style={s.rowBadgeText}>{bn(badge)}</Text>
        </View>
      ) : null}
      {right ?? (onPress && !danger ? <Icon name="right" size={18} color={C.muted} width={2} /> : null)}
    </Pressable>
  );
}

/** সারিগুলোর দল: ওপরে ছোট শিরোনাম, নিচে সাদা কার্ড */
export function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  const glass = useGlass();
  return (
    <View style={{ gap: 6 }}>
      {title ? <Text style={s.groupTitle}>{title}</Text> : null}
      <View style={[s.group, !glass && s.groupRaise, glass && s.gCard, glass && { padding: 0, gap: 0, overflow: 'hidden' }]}>{children}</View>
    </View>
  );
}

/** বার্তা-বাক্স। tone না দিলে আগের মতো হলুদাভ (সতর্কতা); info / success / error-ও আছে */
type Tone = 'warn' | 'info' | 'success' | 'error';
const TONE: Record<Tone, { bg: string; line: string; ink: string; icon: IconName }> = trackColors({
  warn: { bg: C.amberBg, line: '#F7D9A6', ink: C.amberText, icon: 'info' },
  info: { bg: C.infoBg, line: C.infoLine, ink: C.navy2, icon: 'info' },
  success: { bg: C.greenBg, line: C.greenLine, ink: C.green, icon: 'check' },
  error: { bg: C.redBg, line: C.redLine, ink: C.red, icon: 'close' },
});
export function Notice({ text, tone = 'warn', icon }: { text: string; tone?: Tone; icon?: IconName }) {
  const t = TONE[tone];
  return (
    <View accessibilityLiveRegion="polite" style={[s.noticeBox, { backgroundColor: t.bg, borderColor: t.line }]}>
      <Icon name={icon ?? t.icon} size={18} width={2.2} color={t.ink} />
      <Text style={[s.noticeText, { color: t.ink }]}>{text}</Text>
    </View>
  );
}

/** খালি অবস্থা: বড় আইকন, শিরোনাম, ছোট ব্যাখ্যা, চাইলে একটি বোতাম */
export function Empty({ icon, title, sub, action }: { icon: IconName; title: string; sub?: string; action?: { title: string; onPress: () => void } }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <Icon name={icon} size={28} width={2} color={C.blue} />
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      {sub ? <Text style={[s.muted, { textAlign: 'center' }]}>{sub}</Text> : null}
      {action ? <Btn kind="soft" size="sm" title={action.title} onPress={action.onPress} style={{ alignSelf: 'center', marginTop: 4 }} /> : null}
    </View>
  );
}

/** লোড হওয়ার সময় মাঝখানে ঘূর্ণি ও ছোট লেখা */
export function Loading({ text }: { text?: string }) {
  return (
    <View style={s.loading} accessibilityLiveRegion="polite">
      <ActivityIndicator color={C.blue} />
      {text ? <Text style={s.muted}>{text}</Text> : null}
    </View>
  );
}

/** ছোট গোল বাছাই-বোতাম (ফিল্টার, ট্যাব ইত্যাদি) */
export function Pill({ label, on, onPress, icon }: { label: string; on?: boolean; onPress: () => void; icon?: IconName }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} style={({ pressed }) => [s.pill, on && s.pillOn, pressed && { opacity: 0.8 }]}>
      {icon ? <Icon name={icon} size={14} width={2.2} color={on ? C.white : C.blue} /> : null}
      <Text style={[s.pillText, on && { color: C.white }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** অংশের শিরোনাম: বাঁয়ে লেখা, ডানে চাইলে "সব দেখুন" ধরনের লিংক */
export function SectionHead({ title, sub, action }: { title: string; sub?: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={s.sectionHead}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.sectionTitle} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={s.muted} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {action ? (
        <Pressable onPress={action.onPress} accessibilityRole="button" hitSlop={8} style={s.sectionAction}>
          <Text style={s.link}>{action.label}</Text>
          <Icon name="right" size={14} width={2.4} color={C.blue} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function BottomBar({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const glass = useGlass();
  return <View style={[s.bottomBar, !glass && s.bottomRaise, { paddingBottom: Math.max(insets.bottom + 14, 22) }, glass && { backgroundColor: G.fillStrong, borderTopColor: G.edge }]}>{children}</View>;
}

export const s = StyleSheet.create({
  // পটভূমি App.tsx-এ একবারই বসে (ক্লাসিকে সমান রং, লিকুইড গ্লাসে Backdrop), তাই স্ক্রিন স্বচ্ছ
  screen: { flex: 1 },
  gHeader: { backgroundColor: G.fill, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, borderWidth: 1, borderTopWidth: 0, borderColor: G.edge, paddingHorizontal: 14 },
  gRound: { borderRadius: 22, backgroundColor: G.fillStrong, borderWidth: 1, borderColor: G.edge, marginRight: 4 },
  gHeaderBtn: { borderRadius: 23, backgroundColor: G.fillStrong, borderColor: G.edge },
  gSwitcher: { backgroundColor: G.fillStrong, borderRadius: 22, borderWidth: 1, borderColor: G.edge },
  gCard: { backgroundColor: G.fill, borderRadius: 26, borderWidth: 1, borderColor: G.edge, ...G.shade },
  gDialog: { backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: 30, borderWidth: 1, borderColor: G.edge },
  gBtnPrimary: { borderRadius: 26, borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)', ...G.shade },
  gBtnOutline: { borderRadius: 26, backgroundColor: G.fillStrong, borderWidth: 1, borderColor: G.edge },
  gTabWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'transparent' },
  gTabBar: { backgroundColor: Platform.OS === 'ios' ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.72)', borderRadius: 34, borderColor: G.edge, overflow: 'hidden', elevation: 0, shadowOpacity: 0.14 },
  gTabBlur: { borderRadius: 34 },
  gTabPill: { backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: G.edge, borderRadius: 26 },
  body: { padding: 16, gap: 12 },
  header: { backgroundColor: C.navy, paddingHorizontal: 12, paddingBottom: 16, gap: 10, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerTitle: { fontFamily: F.h6, fontSize: 20, color: C.white, lineHeight: 28 },
  headerSub: { fontFamily: F.b4, fontSize: 14, color: C.onNavy, lineHeight: 20 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  switcher: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.navy2, borderRadius: 14 },
  switcherText: { fontFamily: F.b6, fontSize: 15, color: C.white },
  rowDot: { position: 'absolute', top: -3, right: -3, width: 12, height: 12, borderRadius: 6, backgroundColor: '#E11D2E', borderWidth: 2, borderColor: C.white },
  card: { backgroundColor: C.white, borderRadius: R.lg, padding: 16, gap: 14, borderWidth: 1, borderColor: 'rgba(11,36,52,0.06)' },
  cardRaise: { ...SH.card },
  cardTitleIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontFamily: F.h6, fontSize: 17, color: C.navy, lineHeight: 24 },
  btn: { minHeight: 50, borderRadius: R.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, flexDirection: 'row', gap: 8 },
  btnSm: { minHeight: 40, borderRadius: 12, paddingHorizontal: 14 },
  btnPrimary: { backgroundColor: C.blue, ...Platform.select({ ios: { shadowColor: C.blue, shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } }, default: {} }) },
  btnOutline: { backgroundColor: C.white, borderWidth: 1.5, borderColor: C.blue },
  btnSoft: { backgroundColor: C.sky100 },
  btnGhost: { backgroundColor: 'transparent' },
  btnDanger: { backgroundColor: C.red },
  btnText: { fontFamily: F.b6, fontSize: 16 },
  label: { fontFamily: F.b4, fontSize: 13, color: C.muted, lineHeight: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6, rowGap: 12 },
  half: { width: '50%', paddingHorizontal: 6, gap: 6 },
  third: { width: '33.333%', paddingHorizontal: 4 },
  full: { width: '100%', paddingHorizontal: 6, gap: 6 },
  stepCell: { width: '50%', paddingHorizontal: 6, gap: 6 },
  stepBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.ground, borderRadius: 12 },
  stepInput: { flex: 1, minWidth: 0, height: 44, padding: 0, textAlign: 'center', fontFamily: F.h6, fontSize: 19, color: C.navy },
  switcherPick: { flex: 1, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  headerBtn: { width: 46, height: 46, borderRadius: 16, backgroundColor: C.navy2, borderWidth: 1, borderColor: '#2C5D7A', alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  dialogBack: { flex: 1, backgroundColor: 'rgba(11,36,52,0.5)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '88%', backgroundColor: C.white, borderRadius: R.xl, padding: 18, gap: 14, ...SH.raised },
  dialogClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  monthBtn: { height: 46, borderRadius: 12, borderWidth: 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  barRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  barLabel: { fontFamily: F.b5, fontSize: 14, color: C.navy },
  barRight: { fontFamily: F.b4, fontSize: 14, color: C.muted },
  track: { height: 8, borderRadius: 4, backgroundColor: C.sky100, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: C.blue },
  tile: { backgroundColor: C.ground, borderRadius: R.md, padding: 10, gap: 2, minHeight: 64 },
  tileValue: { fontFamily: F.h6, fontSize: 19, color: C.navy, lineHeight: 26 },
  tileLabel: { fontFamily: F.b4, fontSize: 12, color: C.muted, lineHeight: 17 },
  input: { height: 48, borderWidth: 1.2, borderColor: '#B7CFDB', borderRadius: 12, paddingHorizontal: 14, fontFamily: F.b4, fontSize: 16, color: C.navy, backgroundColor: C.white },
  checkRow: { width: '100%', paddingHorizontal: 6, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  checkBox: { width: 26, height: 26, borderRadius: 8, borderWidth: 1.5, borderColor: '#9DBDCD', alignItems: 'center', justifyContent: 'center' },
  checkText: { flex: 1, fontFamily: F.b4, fontSize: 15, color: C.navy, lineHeight: 22 },
  accHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  accTitle: { fontFamily: F.b6, fontSize: 15, color: C.navy, lineHeight: 22 },
  accSub: { fontFamily: F.b4, fontSize: 13, color: C.muted, lineHeight: 19 },
  tabWrap: { backgroundColor: C.ground, paddingHorizontal: 16, paddingTop: 8 },
  tabBar: {
    backgroundColor: C.white, borderRadius: 30, paddingVertical: 3, paddingHorizontal: 6,
    borderWidth: 1, borderColor: C.lineSoft,
    shadowColor: C.navy, shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  tabRow: { flexDirection: 'row', alignItems: 'center' },
  tabLayer: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  tabCell: { flex: 1, alignSelf: 'stretch', justifyContent: 'center' },
  tabToggle: { position: 'absolute', right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  tabToggleIcon: { width: 40, height: 22, alignItems: 'center', justifyContent: 'center' },
  tabToggleBg: { position: 'absolute', width: 40, height: 40, borderRadius: 20, backgroundColor: C.sky100 },
  tabPill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 22, backgroundColor: C.sky100 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 1 },
  tabText: { fontFamily: F.b4, fontSize: 12, color: C.muted, lineHeight: 16 },
  tabSlot: { flex: 1, alignItems: 'center' },
  fab: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  fabWrap: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  fabRing: { position: 'absolute', left: 0, top: 0 },
  fabGlow: { position: 'absolute', width: RING, height: RING, borderRadius: RING / 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5, borderColor: '#9DBDCD', backgroundColor: C.white, justifyContent: 'center' },
  chipText: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  toast: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.navy, borderRadius: 24, paddingVertical: 11, paddingLeft: 12, paddingRight: 18, elevation: 10, shadowColor: C.navy, shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  toastDot: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#5EE7FF', alignItems: 'center', justifyContent: 'center' },
  toastText: { fontFamily: F.b6, fontSize: 14, color: C.white },
  islandWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  island: { height: DOT + 8, borderRadius: (DOT + 8) / 2, backgroundColor: '#0B0F14', flexDirection: 'row', alignItems: 'center', paddingLeft: 4, gap: 10, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', elevation: 12, shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  islandDot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: '#22C55E', alignItems: 'center', justifyContent: 'center' },
  islandText: { fontFamily: F.b6, fontSize: 15, color: '#FFFFFF' },
  bottomBar: { backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.lineSoft, paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  bottomRaise: Platform.select({ ios: { shadowColor: '#0B2434', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: -4 } }, android: { elevation: 10 }, default: {} }) as ViewStyle,
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10, paddingHorizontal: 14 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  rowIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  rowBadge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center' },
  rowBadgeText: { fontFamily: F.b6, fontSize: 11.5, color: C.white },
  group: { backgroundColor: C.white, borderRadius: R.lg, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(11,36,52,0.06)' },
  groupRaise: Platform.select({ ios: { shadowColor: '#0B2434', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }, default: {} }) as ViewStyle,
  groupTitle: { fontFamily: F.b6, fontSize: 13, color: C.muted, paddingHorizontal: 6, lineHeight: 20, letterSpacing: 0.2 },
  notice: { fontFamily: F.b5, fontSize: 14, lineHeight: 22, color: C.amberText, backgroundColor: C.amberBg, borderRadius: 12, padding: 12 },
  noticeBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: R.md, padding: 12, borderWidth: 1 },
  noticeText: { flex: 1, fontFamily: F.b5, fontSize: 14, lineHeight: 22 },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 36, paddingHorizontal: 20 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: F.h6, fontSize: 17, color: C.navy, textAlign: 'center' },
  loading: { alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 40 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: C.white, borderWidth: 1, borderColor: C.line },
  pillOn: { backgroundColor: C.navy, borderColor: C.navy },
  pillText: { fontFamily: F.b6, fontSize: 13.5, color: C.navy },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 2, marginTop: 4 },
  sectionTitle: { fontFamily: F.h6, fontSize: 17, color: C.navy, lineHeight: 24 },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  link: { fontFamily: F.b6, fontSize: 14, color: C.blue },
  muted: { fontFamily: F.b4, fontSize: 13, color: C.muted, lineHeight: 20 },
});

/** মেনু এখন স্ক্রিনের নিচে আলাদা জায়গা নেয়, তাই স্ক্রলের শেষে সামান্য ফাঁকই যথেষ্ট */
export const TAB_SPACE = 20;

/** নিচের মেনুর জন্য স্ক্রলের শেষে কতটা ফাঁক লাগবে: লিকুইড গ্লাসে মেনু লেখার ওপর ভাসে, তাই বেশি */
export function useTabSpace(): number {
  const insets = useSafeAreaInsets();
  return useGlass() ? 96 + insets.bottom : TAB_SPACE;
}
