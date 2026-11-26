import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, LayoutAnimation, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addMonths, bn, dateKey, MONTHS_SHORT, monthTitle } from '../bn';
import { Icon } from '../icons';
import { useNav } from '../nav';
import { gaps, Metric, MonthInfo, planHasData, Progress as P, progressOf, reportedDays } from '../progress';
import { planKey, useDoc, useMonth, useStore } from '../store';
import { C, F } from '../theme';
import { Btn, Card, Header, Rise, s } from '../ui';

const fmt = (x: number) => bn(Math.round(x * 10) / 10);
const colorOf = (pct: number) => (pct >= 100 ? '#16A34A' : pct >= 70 ? '#0A6A94' : pct >= 40 ? '#D97706' : '#DC2626');

/** একটি মাসের পরিকল্পনা ও রিপোর্ট থেকে অগ্রগতি (হুকের সংখ্যা সবসময় একই) */
function useProgress(ym: string, today: string): P {
  const days = useMonth(ym);
  const plan = useDoc(planKey(ym));
  return useMemo(() => progressOf(ym, days ?? {}, plan ?? {}, today), [ym, days, plan, today]);
}

export function Ring({ pct, size = 120, stroke = 12, label, sub, light }: { pct: number; size?: number; stroke?: number; label: string; sub?: string; light?: boolean }) {
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, pct));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={light ? 'rgba(255,255,255,0.18)' : C.sky100} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={light ? C.sky : colorOf(pct)} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${(len * v) / 100} ${len}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      <Text style={{ fontFamily: F.h7, fontSize: size * 0.24, color: light ? C.white : C.navy }}>{label}</Text>
      {sub ? <Text style={{ fontFamily: F.b5, fontSize: size * 0.1, color: light ? C.onNavy : C.muted, marginTop: -2 }}>{sub}</Text> : null}
    </View>
  );
}

/** পরিকল্পনা (হালকা দাগ) বনাম অর্জন (রঙিন), সময়ের প্রত্যাশা (কালো দাগ), আর তুলনার মাস (ফাঁপা বিন্দু) */
export function DualBar({ m, compare }: { m: Metric; compare?: Metric }) {
  const pct = m.pct ?? 0;
  const fill = Math.min(100, pct);
  const expect = m.kind === 'avg' || m.lower ? null : Math.round(m.pace * 100);
  if (!(m.goal > 0)) {
    // লক্ষ্য ছাড়া কাজ: শুধু অর্জন দেখাই, খালি দাগ নয়
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 }}>
        <Text style={[st.mLabel, { fontFamily: F.b5 }]} numberOfLines={1}>{m.label}</Text>
        <Text style={st.mVal}>
          <Text style={{ fontFamily: F.h6, color: C.navy }}>{fmt(m.got)}</Text> {m.unit}
          {compare && compare.got > 0 ? <Text style={st.small}>{'  (' + fmt(compare.got) + ')'}</Text> : null}
        </Text>
      </View>
    );
  }
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Text style={st.mLabel} numberOfLines={1}>{m.label}</Text>
        <Text style={st.mVal}>
          <Text style={{ fontFamily: F.h6, color: C.navy }}>{fmt(m.got)}</Text>
          {m.goal > 0 ? ' / ' + fmt(m.goal) : ''} {m.unit}
        </Text>
      </View>
      <View style={st.track}>
        <View style={[st.fill, { width: `${fill}%`, backgroundColor: m.goal > 0 ? colorOf(pct) : C.line }]} />
        {expect != null && expect > 0 && expect < 100 ? <View style={[st.expect, { left: `${expect}%` }]} /> : null}
        {compare && compare.pct != null ? <View style={[st.cmpDot, { left: `${Math.min(100, compare.pct)}%` }]} /> : null}
      </View>
      {m.goal > 0 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={[st.small, { color: colorOf(pct), fontFamily: F.b6 }]}>{bn(pct)}%{m.lower ? (m.got <= m.goal ? ' · সীমার মধ্যে' : ' · সীমা ছাড়িয়েছে') : ''}</Text>
          {m.needPerDay != null && m.needPerDay > 0 ? <Text style={st.small}>বাকি দিনে প্রতিদিন {fmt(m.needPerDay)} {m.unit}</Text> : null}
        </View>
      ) : (
        <Text style={st.small}>পরিকল্পনায় লক্ষ্য দেওয়া নেই</Text>
      )}
    </View>
  );
}

/** ফোনে জমা সব মাস দেখে কোন মাসে রিপোর্ট বা পরিকল্পনা আছে (খোলা মাসগুলো স্টোর থেকে সঙ্গে সঙ্গে মেলে) */
function useDataMonths(cur: string): MonthInfo[] | null {
  const { months, docs } = useStore();
  const [scan, setScan] = useState<Record<string, MonthInfo> | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const keys = (await AsyncStorage.getAllKeys()).filter((k) => /^(d|plan):\d{4}-\d{2}$/.test(k));
      const out: Record<string, MonthInfo> = {};
      for (let i = 0; i < keys.length; i += 24) {
        const pairs = await AsyncStorage.multiGet(keys.slice(i, i + 24));
        for (const [k, raw] of pairs) {
          let v: unknown = null;
          try {
            v = raw ? JSON.parse(raw) : null;
          } catch {
            v = null;
          }
          const ym = k.slice(k.indexOf(':') + 1);
          const m = out[ym] ?? { ym, days: 0, plan: false };
          if (k.startsWith('d:')) m.days = reportedDays(v);
          else m.plan = planHasData(v);
          out[ym] = m;
        }
      }
      if (alive) setScan(out);
    })().catch(() => {
      if (alive) setScan({});
    });
    return () => {
      alive = false;
    };
  }, []);
  return useMemo(() => {
    if (!scan) return null;
    const all: Record<string, MonthInfo> = { ...scan };
    for (const [ym, dm] of Object.entries(months)) all[ym] = { ym, plan: all[ym]?.plan ?? false, days: reportedDays(dm) };
    for (const [k, doc] of Object.entries(docs)) {
      if (!/^plan:\d{4}-\d{2}$/.test(k)) continue;
      const ym = k.slice(5);
      all[ym] = { ym, days: all[ym]?.days ?? 0, plan: planHasData(doc) };
    }
    return Object.values(all)
      .filter((m) => m.ym <= cur && (m.days > 0 || m.plan))
      .sort((a, b) => a.ym.localeCompare(b.ym));
  }, [scan, months, docs, cur]);
}

const shortOf = (ym: string) => MONTHS_SHORT[Number(ym.slice(5)) - 1];

/** উন্নত বিশ্লেষণ: শুধু তথ্য থাকা বছর/মাস বাছাই, যেকোনো মাসের সাথে তুলনা, ঘাটতি ও প্রবণতা */
export default function ProgressScreen({ ym: start }: { ym?: string }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const today = dateKey(new Date());
  const cur = today.slice(0, 7);
  const list = useDataMonths(cur);
  const [ym, setYm] = useState(start && start <= cur ? start : cur);
  // undefined = নিজে থেকে (চলতি মাস, না হলে আগের তথ্যের মাস); null = তুলনা নেই
  const [cmpPick, setCmpPick] = useState<string | null | undefined>(undefined);
  const [group, setGroup] = useState('সব');
  const has = useMemo(() => new Set((list ?? []).map((m) => m.ym)), [list]);
  const ready = list !== null && list.length > 0;

  // তালিকা এলে: বাছাই করা মাসে তথ্য না থাকলে চলতি মাস, তাতেও না থাকলে সর্বশেষ তথ্যের মাস
  useEffect(() => {
    if (!list || !list.length || has.has(ym)) return;
    setYm(has.has(cur) ? cur : list[list.length - 1].ym);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);

  const autoCmp = useMemo(() => {
    if (!list) return null;
    if (ym !== cur && has.has(cur)) return cur;
    const before = list.filter((m) => m.ym < ym);
    return before.length ? before[before.length - 1].ym : null;
  }, [list, ym, cur, has]);
  const cmpYm = cmpPick === undefined ? autoCmp : cmpPick && cmpPick !== ym && has.has(cmpPick) ? cmpPick : null;

  const p = useProgress(ym, today);
  const cp = useProgress(cmpYm ?? ym, today);
  // গত ৬ মাস (বাছাই করা মাস পর্যন্ত) — হুকের সংখ্যা স্থির
  const m5 = useProgress(addMonths(ym, -5), today);
  const m4 = useProgress(addMonths(ym, -4), today);
  const m3 = useProgress(addMonths(ym, -3), today);
  const m2 = useProgress(addMonths(ym, -2), today);
  const m1 = useProgress(addMonths(ym, -1), today);
  const trend = [m5, m4, m3, m2, m1, p];
  const cmp = cmpYm ? cp : null;
  const cmpName = cmpYm ? (cmpYm === cur ? 'চলতি মাস' : monthTitle(cmpYm)) : '';
  const groups = ['সব', ...Array.from(new Set(p.metrics.map((m) => m.group)))];
  const shown = p.metrics
    .filter((m) => (group === 'সব' ? m.goal > 0 || m.got > 0 : m.group === group))
    .sort((a, b) => Number(b.goal > 0) - Number(a.goal > 0));
  const firstFree = shown.findIndex((m) => !(m.goal > 0));
  const weak = gaps(p);
  const all = list ?? [];
  const idx = all.findIndex((m) => m.ym === ym);
  const prev = idx > 0 ? all[idx - 1].ym : null;
  const next = idx >= 0 && idx < all.length - 1 ? all[idx + 1].ym : null;
  const info = all.find((m) => m.ym === ym);
  const year = ym.slice(0, 4);
  const years = Array.from(new Set(all.map((m) => m.ym.slice(0, 4))));
  const yearMonths = all.filter((m) => m.ym.startsWith(year));
  const cmpChoices = [...all].reverse().filter((m) => m.ym !== ym);
  const pick = (to: string) => {
    if (to === ym) return;
    LayoutAnimation.configureNext(LayoutAnimation.create(180, 'easeInEaseOut', 'opacity'));
    setYm(to);
  };
  const status = ym === cur ? (p.ahead >= 0 ? 'সময়ের তুলনায় এগিয়ে আছেন' : 'সময়ের তুলনায় ' + bn(Math.abs(p.ahead)) + '% পিছিয়ে') : ym < cur ? 'মাস শেষ' : '';

  if (list && !list.length) {
    return (
      <View style={s.screen}>
        <Header title="পরিকল্পনা বনাম অর্জন" subtitle="বিশ্লেষণ" onBack={nav.back} />
        <Rise>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 28 }}>
            <View style={st.empty}>
              <View style={st.emptyIcon}>
                <Icon name="calendar" size={30} width={2} color={C.blue} />
              </View>
              <Text style={st.emptyTitle}>এখনো কোনো রিপোর্ট বা পরিকল্পনা নেই</Text>
              <Text style={[s.muted, { textAlign: 'center' }]}>দৈনিক রিপোর্ট লিখলে বা মাসিক পরিকল্পনা ঠিক করলে এখানে লক্ষ্য, অর্জন, ঘাটতি আর মাসে মাসে তুলনা দেখাবে।</Text>
              <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 6 }}>
                <Btn title="আজকের রিপোর্ট লিখুন" onPress={() => nav.go({ name: 'daily', date: today })} />
                <Btn kind="outline" title="মাসিক পরিকল্পনা ঠিক করুন" onPress={() => nav.go({ name: 'plan' })} />
              </View>
            </View>
          </ScrollView>
        </Rise>
      </View>
    );
  }

  return (
    <View style={s.screen}>
      <Header title="পরিকল্পনা বনাম অর্জন" subtitle={'বিশ্লেষণ · ' + monthTitle(ym)} onBack={nav.back} />
      <Rise>
        <ScrollView contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: insets.bottom + 28 }}>
          {/* সময় বাছাই: শুধু যে মাসে রিপোর্ট বা পরিকল্পনা আছে */}
          <Card style={{ gap: 14 }}>
            <View style={st.switcher}>
              <Pressable disabled={!prev} onPress={() => prev && pick(prev)} hitSlop={6} accessibilityRole="button" accessibilityLabel="আগের মাস" style={[st.arrow, !prev && st.arrowOff]}>
                <Icon name="left" size={20} width={2.4} color={prev ? C.navy : C.muted} />
              </Pressable>
              <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                <Text style={st.swTitle} numberOfLines={1}>{monthTitle(ym)}</Text>
                <Text style={st.swSub} numberOfLines={1}>
                  {list === null ? 'মাসগুলো খোঁজা হচ্ছে…' : info ? [info.days ? bn(info.days) + ' দিনের রিপোর্ট' : 'রিপোর্ট নেই', info.plan ? 'পরিকল্পনা আছে' : 'পরিকল্পনা নেই'].join(' · ') : ''}
                </Text>
              </View>
              <Pressable disabled={!next} onPress={() => next && pick(next)} hitSlop={6} accessibilityRole="button" accessibilityLabel="পরের মাস" style={[st.arrow, !next && st.arrowOff]}>
                <Icon name="right" size={20} width={2.4} color={next ? C.navy : C.muted} />
              </Pressable>
            </View>
            {list === null ? <ActivityIndicator color={C.blue} /> : null}
            {ready && years.length > 1 ? (
              <View style={st.years} accessibilityRole="tablist">
                {years.map((y) => {
                  const on = y === year;
                  const last = all.filter((m) => m.ym.startsWith(y)).pop();
                  return (
                    <Pressable key={y} onPress={() => last && pick(last.ym)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[st.yearSeg, on && st.yearSegOn]}>
                      <Text style={[st.yearText, on && { color: C.white }]}>{bn(Number(y))}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            {ready ? (
              <View style={st.monthGrid}>
                {yearMonths.map((m) => {
                  const on = m.ym === ym;
                  return (
                    <Pressable
                      key={m.ym}
                      onPress={() => pick(m.ym)}
                      accessibilityRole="button"
                      accessibilityLabel={monthTitle(m.ym) + (m.days ? ', ' + bn(m.days) + ' দিনের রিপোর্ট' : '')}
                      accessibilityState={{ selected: on }}
                      style={({ pressed }) => [st.mCell, on && st.mCellOn, m.ym === cur && !on && st.mCellCur, pressed && !on && { backgroundColor: C.sky100 }]}
                    >
                      <Text style={[st.mName, on && { color: C.white }]}>{shortOf(m.ym)}</Text>
                      <View style={st.mMeta}>
                        {m.plan ? <View style={[st.planDot, on && { backgroundColor: C.sky }]} /> : null}
                        <Text style={[st.mDays, on && { color: C.onNavy }]}>{m.days ? bn(m.days) + ' দিন' : 'পরিকল্পনা'}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            {ready ? (
              <View style={{ gap: 8 }}>
                <View style={st.rowBetween}>
                  <Text style={st.h3}>তুলনা করুন</Text>
                  {cmpYm ? <Text style={st.small} numberOfLines={1}>{monthTitle(ym)} বনাম {monthTitle(cmpYm)}</Text> : null}
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  <Pressable onPress={() => setCmpPick(null)} accessibilityRole="button" accessibilityState={{ selected: !cmpYm }} style={[st.chip, !cmpYm && st.chipOn]}>
                    <Text style={[st.chipText, !cmpYm && { color: C.white }]}>তুলনা নেই</Text>
                  </Pressable>
                  {cmpChoices.map((m) => {
                    const on = m.ym === cmpYm;
                    const label = m.ym === cur ? 'চলতি মাস' : shortOf(m.ym) + (m.ym.slice(0, 4) !== year ? ' ' + bn(Number(m.ym.slice(0, 4))) : '');
                    return (
                      <Pressable key={m.ym} onPress={() => setCmpPick(m.ym)} accessibilityRole="button" accessibilityLabel={'তুলনা: ' + monthTitle(m.ym)} accessibilityState={{ selected: on }} style={[st.chip, on && st.cmpChipOn]}>
                        <Text style={[st.chipText, on && { color: C.white }]}>{label}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}
          </Card>

          {/* সারাংশ */}
          <View style={st.hero}>
            <View pointerEvents="none" style={st.heroGlow} />
            <Ring pct={p.score} label={bn(p.score) + '%'} sub="অর্জন" size={118} light />
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={st.heroTitle}>{monthTitle(ym)}</Text>
              <Text style={st.heroLine}>{p.withGoal ? bn(p.withGoal) + 'টি লক্ষ্যের ' + bn(p.met) + 'টি পূরণ' : 'এই মাসে পরিকল্পনা নেই'}</Text>
              {status ? (
                <View style={[st.pill, { backgroundColor: ym === cur ? (p.ahead >= 0 ? '#16A34A' : '#DC2626') : 'rgba(255,255,255,0.15)' }]}>
                  <Text style={st.pillText}>{status}</Text>
                </View>
              ) : null}
              <Text style={st.heroSmall}>
                {bn(p.sum.reported)} দিন রিপোর্ট{ym === cur ? ' · বাকি ' + bn(p.daysLeft) + ' দিন' : ''}
                {cmp && cmp.hasPlan ? ' · ' + cmpName + ': ' + bn(cmp.score) + '%' : ''}
              </Text>
            </View>
          </View>

          {!p.hasPlan ? (
            <Card style={{ gap: 10 }}>
              <Text style={st.h3}>এই মাসের পরিকল্পনা নেই</Text>
              <Text style={s.muted}>পরিকল্পনা ঠিক করলে প্রতিটি কাজের লক্ষ্য, ঘাটতি আর প্রতিদিন কত লাগবে তা এখানে দেখাবে।</Text>
              {ym >= cur ? <Btn title="মাসিক পরিকল্পনা ঠিক করুন" onPress={() => nav.go({ name: 'plan' })} /> : null}
            </Card>
          ) : null}

          {/* ঘাটতি */}
          {weak.length ? (
            <Card style={{ gap: 10 }}>
              <View style={st.rowBetween}>
                <Text style={st.h3}>ঘাটতি বিশ্লেষণ</Text>
                <Text style={[st.small, { color: '#DC2626', fontFamily: F.b6 }]}>{bn(weak.length)}টি পিছিয়ে</Text>
              </View>
              {weak.slice(0, 6).map((m) => {
                const behind = m.lower ? m.got - m.goal : Math.round(m.pace * 100) - (m.pct ?? 0);
                return (
                  <View key={m.id} style={st.gap}>
                    <View style={[st.gapIcon, { backgroundColor: '#FEF2F2' }]}>
                      <Icon name={m.icon} size={18} width={2} color="#B91C1C" />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={st.gapTitle}>{m.label}</Text>
                      <Text style={st.small}>
                        {m.lower
                          ? 'সীমার চেয়ে ' + fmt(behind) + ' ' + m.unit + ' বেশি'
                          : m.kind === 'avg'
                            ? 'লক্ষ্যের চেয়ে গড়ে ' + fmt(m.goal - m.got) + ' ' + m.unit + ' কম'
                            : 'এখন পর্যন্ত ' + fmt(m.deficit) + ' ' + m.unit + ' কম (প্রত্যাশার ' + bn(behind) + '% পিছনে)'}
                      </Text>
                      {m.needPerDay != null && m.needPerDay > 0 ? <Text style={[st.small, { color: C.blue, fontFamily: F.b6 }]}>পূরণ করতে বাকি দিনগুলোতে প্রতিদিন {fmt(m.needPerDay)} {m.unit}</Text> : null}
                    </View>
                    <Text style={[st.gapPct, { color: colorOf(m.pct ?? 0) }]}>{bn(m.pct ?? 0)}%</Text>
                  </View>
                );
              })}
            </Card>
          ) : p.hasPlan ? (
            <View style={st.good}>
              <Icon name="star" size={20} width={2} color="#047857" />
              <Text style={st.goodText}>সব লক্ষ্য সময়মতো এগোচ্ছে। চমৎকার!</Text>
            </View>
          ) : null}

          {/* প্রবণতা */}
          <Card style={{ gap: 10 }}>
            <Text style={st.h3}>৬ মাসের প্রবণতা</Text>
            <View style={st.trend}>
              {trend.map((t) => (
                <Pressable key={t.ym} disabled={!has.has(t.ym)} onPress={() => pick(t.ym)} accessibilityRole="button" accessibilityLabel={monthTitle(t.ym)} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                  <Text style={st.trendN}>{t.hasPlan ? bn(t.score) + '%' : '—'}</Text>
                  <View style={[st.trendBar, { height: 10 + (t.score / 100) * 90, backgroundColor: t.ym === ym ? C.navy : t.hasPlan ? colorOf(t.score) : C.lineSoft, opacity: t.ym === ym ? 1 : 0.75 }]} />
                  <Text style={[st.trendL, t.ym === ym && { color: C.navy, fontFamily: F.b6 }, !has.has(t.ym) && { opacity: 0.45 }]}>{MONTHS_SHORT[Number(t.ym.slice(5)) - 1]}</Text>
                </Pressable>
              ))}
            </View>
          </Card>

          {/* বিভাগ অনুযায়ী */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {groups.map((g) => (
              <Pressable key={g} onPress={() => setGroup(g)} accessibilityRole="button" accessibilityState={{ selected: group === g }} style={[st.chip, group === g && st.chipOn]}>
                <Text style={[st.chipText, group === g && { color: C.white }]}>{g}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Card style={{ gap: 16 }}>
            {shown.map((m, i) => (
              <View key={m.id} style={{ gap: 12 }}>
                {i === firstFree && i > 0 ? (
                  <View style={{ borderTopWidth: 1, borderColor: C.lineSoft, paddingTop: 12 }}>
                    <Text style={[st.small, { fontFamily: F.b6 }]}>লক্ষ্য ছাড়া কাজ{cmp ? ' · বন্ধনীতে ' + cmpName : ''}</Text>
                  </View>
                ) : null}
                <DualBar m={m} compare={cmp?.metrics.find((x) => x.id === m.id)} />
              </View>
            ))}
            {!shown.length ? <Text style={s.muted}>এই বিভাগে কিছু নেই।</Text> : null}
            <View style={st.legend}>
              <View style={[st.legendSw, { backgroundColor: '#16A34A' }]} />
              <Text style={st.small}>অর্জন</Text>
              {ym === cur ? (
                <>
                  <View style={[st.legendLine]} />
                  <Text style={st.small}>আজ পর্যন্ত যতটা হওয়ার কথা</Text>
                </>
              ) : null}
              {cmp ? (
                <>
                  <View style={st.legendDot} />
                  <Text style={st.small}>{cmpName}</Text>
                </>
              ) : null}
            </View>
          </Card>

          {/* মাস বনাম মাস */}
          {cmp ? (
            <Card style={{ gap: 4 }}>
              <Text style={[st.h3, { marginBottom: 6 }]}>{monthTitle(ym)} বনাম {monthTitle(cmp.ym)}</Text>
              <View style={[st.tRow, { borderTopWidth: 0 }, (!cmp.sum.reported || !p.sum.reported) && { display: 'none' }]}>
                <Text style={[st.th, { flex: 1.8, textAlign: 'left' }]}>বিষয়</Text>
                <Text style={st.th}>{MONTHS_SHORT[Number(ym.slice(5)) - 1]}</Text>
                <Text style={st.th}>{MONTHS_SHORT[Number(cmp.ym.slice(5)) - 1]}</Text>
                <Text style={st.th}>পরিবর্তন</Text>
              </View>
              {!cmp.sum.reported || !p.sum.reported ? (
                <Text style={[s.muted, { paddingVertical: 8 }]}>{monthTitle(!p.sum.reported ? ym : cmp.ym)}-এ কোনো রিপোর্ট নেই, তাই তুলনা করার মতো তথ্য নেই।</Text>
              ) : null}
              {!cmp.sum.reported || !p.sum.reported ? null : p.metrics.filter((m) => m.got > 0 || (cmp.metrics.find((x) => x.id === m.id)?.got ?? 0) > 0).map((m) => {
                const o = cmp.metrics.find((x) => x.id === m.id)!;
                const d = Math.round((m.got - o.got) * 10) / 10;
                const good = m.lower ? d < 0 : d > 0;
                return (
                  <View key={m.id} style={st.tRow}>
                    <Text style={[st.td, { flex: 1.8, textAlign: 'left' }]} numberOfLines={1}>{m.label}</Text>
                    <Text style={[st.td, { fontFamily: F.b6 }]}>{fmt(m.got)}</Text>
                    <Text style={st.td}>{fmt(o.got)}</Text>
                    <Text style={[st.td, { color: d === 0 ? C.muted : good ? '#15803D' : '#B91C1C', fontFamily: F.b6 }]}>{d === 0 ? '—' : (d > 0 ? '▲ ' : '▼ ') + fmt(Math.abs(d))}</Text>
                  </View>
                );
              })}
            </Card>
          ) : null}

          {/* নামাজ ও নিয়মিততা */}
          <View style={st.kpis}>
            {[
              ['জামায়াত', bn(Math.round(p.jamaatRate * 100)) + '%'],
              ['রিপোর্টের দিন', bn(p.sum.reported)],
              ['পূর্ণ দিন', bn(p.sum.full)],
              ['আত্মসমালোচনা', bn(p.sum.selfDays) + ' দিন'],
            ].map(([l, v]) => (
              <View key={l} style={st.kpi}>
                <Text style={st.kpiV}>{v}</Text>
                <Text style={st.kpiL}>{l}</Text>
              </View>
            ))}
          </View>
          <Btn kind="outline" title="একনজরে মাসিক রিপোর্ট খুলুন" onPress={() => nav.go({ name: 'summary', ym })} />
        </ScrollView>
      </Rise>
    </View>
  );
}

const st = StyleSheet.create({
  h3: { fontFamily: F.h6, fontSize: 16, color: C.navy },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  small: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  switcher: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  arrow: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.ground, borderWidth: 1, borderColor: C.lineSoft, alignItems: 'center', justifyContent: 'center' },
  arrowOff: { opacity: 0.4 },
  swTitle: { fontFamily: F.h7, fontSize: 19, color: C.navy },
  swSub: { fontFamily: F.b5, fontSize: 12.5, color: C.muted },
  years: { flexDirection: 'row', backgroundColor: C.ground, borderRadius: 14, padding: 4, gap: 4 },
  yearSeg: { flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  yearSegOn: { backgroundColor: C.navy },
  yearText: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mCell: { width: '23%', flexGrow: 0, minHeight: 56, borderRadius: 14, backgroundColor: C.ground, borderWidth: 1.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 6 },
  mCellOn: { backgroundColor: C.navy, borderColor: C.navy },
  mCellCur: { borderColor: C.sky },
  mName: { fontFamily: F.h6, fontSize: 14, color: C.navy },
  mMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  planDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#16A34A' },
  mDays: { fontFamily: F.b5, fontSize: 11, color: C.muted },
  cmpChipOn: { backgroundColor: '#7C3AED', borderColor: '#7C3AED' },
  empty: { alignItems: 'center', gap: 10, backgroundColor: C.white, borderRadius: 22, padding: 24, borderWidth: 1, borderColor: C.lineSoft, marginTop: 8 },
  emptyIcon: { width: 68, height: 68, borderRadius: 34, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: F.h7, fontSize: 18, color: C.navy, textAlign: 'center' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18, borderRadius: 24, backgroundColor: C.navy, overflow: 'hidden' },
  heroGlow: { position: 'absolute', width: 240, height: 240, borderRadius: 120, right: -80, top: -120, backgroundColor: 'rgba(0,181,241,0.2)' },
  heroTitle: { fontFamily: F.h7, fontSize: 20, color: C.white },
  heroLine: { fontFamily: F.b5, fontSize: 14, color: C.onNavy },
  heroSmall: { fontFamily: F.b4, fontSize: 12, color: C.onNavy },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  pillText: { fontFamily: F.b6, fontSize: 12, color: C.white },
  gap: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, borderTopWidth: 1, borderTopColor: C.lineSoft },
  gapIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  gapTitle: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  gapPct: { fontFamily: F.h6, fontSize: 16 },
  good: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 16, backgroundColor: '#ECFDF5' },
  goodText: { flex: 1, fontFamily: F.b6, fontSize: 14, color: '#065F46' },
  trend: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 140 },
  trendBar: { width: '72%', borderRadius: 8 },
  trendN: { fontFamily: F.h6, fontSize: 11, color: C.navy },
  trendL: { fontFamily: F.b5, fontSize: 11, color: C.muted },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, justifyContent: 'center' },
  chipOn: { backgroundColor: C.navy, borderColor: C.navy },
  chipText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  mLabel: { flex: 1, fontFamily: F.b6, fontSize: 14, color: C.navy },
  mVal: { fontFamily: F.b4, fontSize: 12.5, color: C.muted },
  track: { height: 12, borderRadius: 6, backgroundColor: C.lineSoft, overflow: 'visible' },
  fill: { height: 12, borderRadius: 6 },
  expect: { position: 'absolute', top: -3, width: 2.5, height: 18, borderRadius: 2, backgroundColor: C.navy },
  cmpDot: { position: 'absolute', top: -2, marginLeft: -8, width: 16, height: 16, borderRadius: 8, borderWidth: 2.5, borderColor: '#7C3AED', backgroundColor: C.white },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingTop: 4, borderTopWidth: 1, borderTopColor: C.lineSoft },
  legendSw: { width: 14, height: 8, borderRadius: 4 },
  legendLine: { width: 2.5, height: 14, backgroundColor: C.navy, marginLeft: 6 },
  legendDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: '#7C3AED', marginLeft: 6 },
  tRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.lineSoft },
  th: { flex: 1, textAlign: 'center', fontFamily: F.b6, fontSize: 12, color: C.muted },
  td: { flex: 1, textAlign: 'center', fontFamily: F.b4, fontSize: 13, color: C.navy },
  kpis: { flexDirection: 'row', gap: 8 },
  kpi: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 16, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft, gap: 2 },
  kpiV: { fontFamily: F.h7, fontSize: 17, color: C.navy },
  kpiL: { fontFamily: F.b5, fontSize: 11, color: C.muted, textAlign: 'center' },
});
