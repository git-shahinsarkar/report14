import React, { useEffect, useRef, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from './icons';
import { C, F } from './theme';

/**
 * অ্যালার্মের মতো সময় বাছাই: ঘণ্টা, মিনিট ও AM/PM-এর তিনটি চাকা।
 * চাকা আঙুলে ঘোরানো যায়, ওপরে-নিচের তীর চাপলে এক ঘর সরে (চেপে ধরে রাখলে দ্রুত চলে),
 * আর ওপরের বড় সংখ্যায় চাপ দিয়ে সরাসরি লেখাও যায়। মান সবসময় দিনের মিনিট (০–১৪৩৯)।
 */

const ITEM = 46;
const DIGITS = '০১২৩৪৫৬৭৮৯';
const bn = (t: string | number) => String(t).replace(/[0-9]/g, (d) => DIGITS[Number(d)]);
const ascii = (t: string) => t.replace(/[০-৯]/g, (d) => String(DIGITS.indexOf(d)));
const p2 = (n: number) => (n < 10 ? '0' + n : '' + n);

const HOURS = Array.from({ length: 12 }, (_, i) => bn(i + 1));
const MINUTES = Array.from({ length: 60 }, (_, i) => bn(p2(i)));
const HALVES = ['AM', 'PM'];

/** চেপে ধরে রাখলে বারবার চলে এমন তীর-বোতাম */
function Repeat({ icon, label, onStep }: { icon: 'up' | 'down'; label: string; onStep: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const step = useRef(onStep);
  step.current = onStep;
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const run = (delay: number) => {
    timer.current = setTimeout(() => {
      step.current();
      run(Math.max(60, delay * 0.8));
    }, delay);
  };
  return (
    <Pressable
      onPressIn={() => {
        step.current();
        run(380);
      }}
      onPressOut={stop}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [st.arrow, pressed && { backgroundColor: C.sky100 }]}
    >
      <Icon name={icon} size={22} width={2.4} color={C.blue} />
    </Pressable>
  );
}

/** একটি চাকা: মাঝের ঘরটিই বাছাই করা মান */
function Wheel({ items, index, onIndex, label, wrap }: { items: string[]; index: number; onIndex: (i: number) => void; label: string; wrap?: boolean }) {
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const mine = useRef(index);

  // বাইরে থেকে (তীর বা লেখা) মান বদলালে চাকা সেখানে ঘুরে যায়
  useEffect(() => {
    if (mine.current === index) return;
    mine.current = index;
    ref.current?.scrollTo({ y: index * ITEM, animated: true });
  }, [index]);

  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.max(0, Math.min(items.length - 1, Math.round(e.nativeEvent.contentOffset.y / ITEM)));
    if (i === mine.current) return;
    mine.current = i;
    onIndex(i);
  };

  const move = (d: number) => {
    let i = index + d;
    if (wrap) i = (i + items.length) % items.length;
    else i = Math.max(0, Math.min(items.length - 1, i));
    onIndex(i);
  };

  return (
    <View style={st.col}>
      <Repeat icon="up" label={label + ' বাড়ান'} onStep={() => move(-1)} />
      <View style={st.wheel} accessibilityRole="adjustable" accessibilityLabel={label + ': ' + items[index]}>
        <View pointerEvents="none" style={st.band} />
        <ScrollView
          ref={ref}
          showsVerticalScrollIndicator={false}
          snapToInterval={ITEM}
          decelerationRate="fast"
          nestedScrollEnabled
          contentOffset={{ x: 0, y: index * ITEM }}
          onLayout={() => ref.current?.scrollTo({ y: mine.current * ITEM, animated: false })}
          onMomentumScrollEnd={settle}
          onScrollEndDrag={(e) => {
            // ধীরে ছেড়ে দিলে momentum আসে না; তখন এখানেই মান ধরা হয়
            if (Math.abs(e.nativeEvent.velocity?.y ?? 0) < 0.05) settle(e);
          }}
          contentContainerStyle={{ paddingVertical: ITEM }}
        >
          {items.map((t, i) => (
            <Pressable key={t + i} onPress={() => onIndex(i)} style={st.item}>
              <Text style={[st.itemText, i === index ? st.itemOn : Math.abs(i - index) === 1 ? st.itemNear : st.itemFar]}>{t}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <Repeat icon="down" label={label + ' কমান'} onStep={() => move(1)} />
    </View>
  );
}

export function TimeWheel({ value, onChange }: { value: number; onChange: (min: number) => void }) {
  const h24 = Math.floor(value / 60) % 24;
  const minute = value % 60;
  const pm = h24 >= 12;
  const h12 = h24 % 12 || 12;
  const [hText, setHText] = useState<string | null>(null);
  const [mText, setMText] = useState<string | null>(null);

  const set = (h: number, m: number, isPm: boolean) => onChange(((h % 12) + (isPm ? 12 : 0)) * 60 + m);

  return (
    <View style={st.box}>
      {/* সরাসরি লেখার ঘর */}
      <View style={st.display}>
        <TextInput
          value={hText ?? bn(h12)}
          onFocus={() => setHText('')}
          onChangeText={(t) => {
            setHText(t);
            const n = Number(ascii(t));
            if (t !== '' && n >= 1 && n <= 12) set(n, minute, pm);
          }}
          onBlur={() => setHText(null)}
          keyboardType="number-pad"
          maxLength={2}
          selectTextOnFocus
          accessibilityLabel="ঘণ্টা লিখুন"
          style={st.big}
        />
        <Text style={st.colon}>:</Text>
        <TextInput
          value={mText ?? bn(p2(minute))}
          onFocus={() => setMText('')}
          onChangeText={(t) => {
            setMText(t);
            const n = Number(ascii(t));
            if (t !== '' && n >= 0 && n <= 59) set(h12, n, pm);
          }}
          onBlur={() => setMText(null)}
          keyboardType="number-pad"
          maxLength={2}
          selectTextOnFocus
          accessibilityLabel="মিনিট লিখুন"
          style={st.big}
        />
        <View style={st.halves}>
          {HALVES.map((x, i) => {
            const on = (i === 1) === pm;
            return (
              <Pressable key={x} onPress={() => set(h12, minute, i === 1)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[st.half, on && st.halfOn]}>
                <Text style={[st.halfText, on && { color: C.white }]}>{x}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={st.wheels}>
        <Wheel items={HOURS} index={h12 - 1} onIndex={(i) => set(i + 1, minute, pm)} label="ঘণ্টা" wrap />
        <Text style={[st.colon, { alignSelf: 'center' }]}>:</Text>
        <Wheel items={MINUTES} index={minute} onIndex={(i) => set(h12, i, pm)} label="মিনিট" wrap />
        <Wheel items={HALVES} index={pm ? 1 : 0} onIndex={(i) => set(h12, minute, i === 1)} label="AM বা PM" />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  box: { backgroundColor: C.ground, borderRadius: 18, padding: 12, gap: 10 },
  display: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  big: { minWidth: 64, height: 58, borderRadius: 14, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, textAlign: 'center', fontFamily: F.h7, fontSize: 30, color: C.navy, padding: 0 },
  colon: { fontFamily: F.h7, fontSize: 28, color: C.navy, marginHorizontal: 2 },
  halves: { marginLeft: 8, gap: 4 },
  half: { height: 27, paddingHorizontal: 12, borderRadius: 9, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  halfOn: { backgroundColor: C.blue, borderColor: C.blue },
  halfText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  wheels: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  col: { alignItems: 'center', gap: 2 },
  arrow: { width: 64, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  wheel: { width: 64, height: ITEM * 3, overflow: 'hidden' },
  band: { position: 'absolute', left: 0, right: 0, top: ITEM, height: ITEM, borderRadius: 12, backgroundColor: C.white, borderWidth: 1.5, borderColor: C.sky },
  item: { height: ITEM, alignItems: 'center', justifyContent: 'center' },
  itemText: { fontFamily: F.h6, fontSize: 20 },
  itemOn: { color: C.navy, fontFamily: F.h7, fontSize: 24 },
  itemNear: { color: C.muted, opacity: 0.7 },
  itemFar: { color: C.muted, opacity: 0.35 },
});
