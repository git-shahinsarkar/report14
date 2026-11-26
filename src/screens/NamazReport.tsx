import React, { useMemo, useState } from 'react';
import { LayoutAnimation, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { bn, dateKey, daysInMonth, monthTitle, parseDate, WEEK_SHORT, weekCol } from '../bn';
import { WAQT_NAMES } from '../forms';
import { Icon } from '../icons';
import { ALONE, FORCED, forcedList, KAZA, REASON_LOOK, reasonItems } from '../namaz';
import { Remote, useNav } from '../nav';
import { Day, useMonth } from '../store';
import { C, F } from '../theme';
import { Header, Rise, s } from '../ui';

/**
 * এক মাসের নামাজের পুরো হিসাব: ওপরে সারাংশ ও ক্যালেন্ডার, মাঝে ওয়াক্তভিত্তিক ছক, নিচে প্রতিদিনের ছক।
 * সব ছকের শিরোনাম আর ঘর একই <Cell> দিয়ে বানানো, তাই প্রতিটি কলাম ফোনভেদে একদম সোজা থাকে।
 */

const MONTHS = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
const bnDay = (d: string) => bn(Number(d.slice(8))) + ' ' + MONTHS[Number(d.slice(5, 7)) - 1];
const round1 = (x: number) => Math.round(x * 10) / 10;
const JAM = '#16A34A';

const CELL = {
  1: { t: 'জ', bg: '#DCFCE7', fg: '#166534' },
  2: { t: 'এ', bg: '#E0E7FF', fg: '#4338CA' },
  3: { t: 'কা', bg: '#FFE4E6', fg: '#BE123C' },
} as const;

/** দিনে কয়টি জামায়াত → ক্যালেন্ডারের রং (০ থেকে ৫) */
const HEAT = ['#F1F5F9', '#FDE2E2', '#FDECC8', '#FEF3C7', '#D1FAE5', '#10B981'];
const HEAT_INK = ['#94A3B8', '#B91C1C', '#B45309', '#92400E', '#047857', '#FFFFFF'];

function missLook(avg: number | null) {
  if (avg == null) return { color: '#64748B', label: 'এখনো হিসাব নেই' };
  if (avg < 0.5) return { color: '#047857', label: 'চমৎকার' };
  if (avg < 1.5) return { color: '#A16207', label: 'ভালো, আরও চেষ্টা' };
  if (avg < 3) return { color: '#C2410C', label: 'মনোযোগ দরকার' };
  return { color: '#B91C1C', label: 'অনেক মিস' };
}

/** ছকের একটি ঘর: View-এর ভেতরে মাঝখানে লেখা/চিহ্ন। শিরোনাম ও সারি একই মাপে */
function Cell({ flex, children, left }: { flex: number; children: React.ReactNode; left?: boolean }) {
  return <View style={[st.cell, { flex }, left && { alignItems: 'flex-start', paddingLeft: 10 }]}>{children}</View>;
}

function Flag({ v }: { v: 0 | 1 | undefined }) {
  if (v === undefined) return <Text style={st.unknown}>—</Text>;
  return v ? (
    <View style={[st.flag, { backgroundColor: '#DCFCE7' }]}><Icon name="check" size={13} width={3} color="#16A34A" /></View>
  ) : (
    <View style={[st.flag, { backgroundColor: '#FEE2E2' }]}><Icon name="close" size={12} width={3} color="#DC2626" /></View>
  );
}

function Mark({ w, forced, size = 30 }: { w: number; forced: boolean; size?: number }) {
  const c = w ? CELL[w as 1 | 2 | 3] : null;
  if (!c) return <View style={[st.empty, { width: size * 0.5, height: size * 0.5, borderRadius: size }]} />;
  return (
    <View style={[st.dot, { width: size, height: size, borderRadius: size / 2, backgroundColor: forced ? '#FEF3C7' : c.bg }, forced && { borderWidth: 2, borderColor: FORCED }]}>
      <Text style={[st.dotText, { color: forced ? '#92400E' : c.fg }]}>{c.t}</Text>
    </View>
  );
}

/** জামায়াতের হার: গোল রিং */
function Ring({ pct, size = 112 }: { pct: number | null; size?: number }) {
  const r = (size - 14) / 2;
  const len = 2 * Math.PI * r;
  const p = pct ?? 0;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.14)" strokeWidth={10} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="#34D399" strokeWidth={10} fill="none" strokeLinecap="round" strokeDasharray={`${(len * p) / 100} ${len}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      <View style={st.ringIn}>
        <Text style={st.ringPct}>{pct == null ? '—' : bn(Math.round(p)) + '%'}</Text>
        <Text style={st.ringLbl}>জামায়াতে</Text>
      </View>
    </View>
  );
}

type Filter = 'all' | 'miss' | 'reason' | 'late';
const FILTERS: { id: Filter; name: string }[] = [
  { id: 'all', name: 'সব দিন' },
  { id: 'miss', name: 'জামায়াত ছুটেছে' },
  { id: 'reason', name: 'কারণসহ' },
  { id: 'late', name: 'দেরিতে পূরণ' },
];

export default function NamazReport({ ym, remote }: { ym: string; remote?: Remote }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const local = useMonth(ym) ?? {};
  const days = remote ? remote.days : local;
  const today = dateKey(new Date());
  const count = daysInMonth(ym);
  const allDates = Array.from({ length: count }, (_, i) => ym + '-' + (i < 9 ? '0' + (i + 1) : i + 1));
  // চলতি মাসে আগামী দিনগুলো ছকে আসে না (ফাঁকা সারি শুধু ভিড় বাড়ায়)
  const dates = allDates.filter((d) => d <= today);
  const has = (d: string) => !!days[d]?.namaz.some((w) => w > 0);
  const filled = dates.filter(has);
  const [filter, setFilter] = useState<Filter>('all');
  const [focus, setFocus] = useState<string | null>(null);

  const per = WAQT_NAMES.map((_, i) => {
    let j = 0, a = 0, k = 0, f = 0;
    for (const d of filled) {
      const day: Day = days[d];
      if (day.namaz[i] === 1) j++;
      if (day.namaz[i] === 2) a++;
      if (day.namaz[i] === 3) k++;
      if (forcedList(day).includes(i)) f++;
    }
    return { j, a, k, f, n: j + a + k };
  });
  const sum = per.reduce((t, r) => ({ j: t.j + r.j, a: t.a + r.a, k: t.k + r.k, f: t.f + r.f, n: t.n + r.n }), { j: 0, a: 0, k: 0, f: 0, n: 0 });
  const pct = sum.n ? (sum.j / sum.n) * 100 : null;
  const avgMiss = filled.length ? round1(filled.reduce((t, d) => t + (5 - days[d].namaz.filter((w) => w === 1).length), 0) / filled.length) : null;
  const look = missLook(avgMiss);
  const fullDays = filled.filter((d) => days[d].namaz.every((w) => w === 1)).length;
  // টানা পাঁচ ওয়াক্ত জামায়াতের সবচেয়ে লম্বা ধারা
  let best = 0, run = 0;
  for (const d of dates) {
    run = has(d) && days[d].namaz.every((w) => w === 1) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const ranked = per.map((r, i) => ({ ...r, i, rate: r.n ? r.j / r.n : 1 })).filter((r) => r.n > 0).sort((a, b) => a.rate - b.rate);
  const weak = ranked[0] && ranked[0].rate < 1 ? ranked[0] : null;
  const strong = ranked.length > 1 ? ranked[ranked.length - 1] : null;

  const rows = useMemo(
    () =>
      dates.filter((d) => {
        const day = days[d];
        if (filter === 'all') return true;
        if (!day) return false;
        if (filter === 'miss') return day.namaz.some((w) => w === 2 || w === 3);
        if (filter === 'late') return !!day.fd && day.fd > d;
        return !remote && reasonItems(day).some((x) => x.text);
      }),
    [dates.join(), days, filter, remote]
  );

  // ক্যালেন্ডারের ঘর (শনিবার থেকে সপ্তাহ)
  const blanks = weekCol(parseDate(ym + '-01'));
  const cal: (string | null)[] = [...Array(blanks).fill(null), ...allDates];
  const fday = focus ? days[focus] : undefined;
  const pick = (d: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.create(200, 'easeInEaseOut', 'opacity'));
    setFocus(focus === d ? null : d);
  };

  return (
    <View style={s.screen}>
      <Header title="নামাজের রিপোর্ট" subtitle={(remote ? (remote.name || 'নাম নেই') + ' · ' : '') + monthTitle(ym)} onBack={nav.back} />
      <Rise>
        <ScrollView stickyHeaderIndices={[1]} contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 16 }}>
          <View style={{ padding: 12, gap: 12 }}>
            {/* সারাংশ */}
            <View style={st.hero}>
              <View pointerEvents="none" style={st.heroGlow} />
              <Ring pct={pct} />
              <View style={{ flex: 1, gap: 8 }}>
                <View>
                  <Text style={st.heroBig}>{avgMiss != null ? bn(avgMiss) : '—'}<Text style={st.heroUnit}> ওয়াক্ত</Text></Text>
                  <Text style={st.heroSmall}>দৈনিক গড়ে জামায়াত মিস</Text>
                  <View style={[st.verdict, { backgroundColor: look.color }]}><Text style={st.verdictText}>{look.label}</Text></View>
                </View>
                <View style={st.heroStats}>
                  <View style={st.heroStat}><Text style={st.heroNum}>{bn(fullDays)}</Text><Text style={st.heroLbl}>পূর্ণ দিন</Text></View>
                  <View style={st.heroStat}><Text style={st.heroNum}>{bn(best)}</Text><Text style={st.heroLbl}>টানা সেরা</Text></View>
                  <View style={st.heroStat}><Text style={st.heroNum}>{bn(filled.length)}</Text><Text style={st.heroLbl}>দিনের হিসাব</Text></View>
                </View>
              </View>
            </View>

            {/* ক্যালেন্ডার: দিনে কয়টি জামায়াত */}
            <View style={st.card}>
              <View style={st.cardHead}>
                <Icon name="calendar" size={20} width={2} />
                <Text style={st.cardTitle}>প্রতিদিন কয় ওয়াক্ত জামায়াতে</Text>
              </View>
              <View style={{ flexDirection: 'row' }}>
                {WEEK_SHORT.map((w) => <View key={w} style={st.calCell}><Text style={st.calWeek}>{w}</Text></View>)}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {cal.map((d, i) => {
                  if (!d) return <View key={'b' + i} style={st.calCell} />;
                  const day = days[d];
                  const n = has(d) ? day.namaz.filter((w) => w === 1).length : -1;
                  const future = d > today;
                  const late = !!day?.fd && day.fd > d;
                  return (
                    <View key={d} style={st.calCell}>
                      <Pressable
                        disabled={future}
                        onPress={() => pick(d)}
                        accessibilityRole="button"
                        accessibilityLabel={bnDay(d) + (n >= 0 ? ': ' + bn(n) + ' ওয়াক্ত জামায়াত' : ': লেখা হয়নি')}
                        style={[st.calDay, { backgroundColor: n >= 0 ? HEAT[n] : C.white, borderColor: n >= 0 ? 'transparent' : C.lineSoft }, d === today && st.calToday, d === focus && st.calFocus, future && { opacity: 0.35 }]}
                      >
                        <Text style={[st.calNum, { color: n >= 0 ? HEAT_INK[n] : C.muted }]}>{bn(Number(d.slice(8)))}</Text>
                        {late ? <View style={st.calLate} /> : null}
                      </Pressable>
                    </View>
                  );
                })}
              </View>
              <View style={st.heatLegend}>
                <Text style={st.legendText}>কম</Text>
                {HEAT.map((c, i) => <View key={i} style={[st.heatSwatch, { backgroundColor: c }]} />)}
                <Text style={st.legendText}>৫/৫</Text>
                <View style={{ flex: 1 }} />
                <View style={[st.calLate, { position: 'relative', top: 0, right: 0 }]} />
                <Text style={st.legendText}>দেরিতে পূরণ</Text>
              </View>
              {focus ? (
                <View style={st.focus}>
                  <Text style={st.focusTitle}>{bnDay(focus)}{fday?.fd && fday.fd > focus ? ' · ' + bnDay(fday.fd) + ' তারিখে পূরণ' : ''}</Text>
                  {fday && has(focus) ? (
                    <>
                      <View style={{ flexDirection: 'row' }}>
                        {WAQT_NAMES.map((name, i) => (
                          <View key={name} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                            <Mark w={fday.namaz[i]} forced={forcedList(fday).includes(i)} size={34} />
                            <Text style={st.focusWaqt}>{name}</Text>
                          </View>
                        ))}
                      </View>
                      {!remote ? reasonItems(fday).filter((x) => x.text).map((x) => (
                        <Text key={x.kind + x.i} style={st.note}>
                          <Text style={{ color: REASON_LOOK[x.kind].ink, fontFamily: F.b6 }}>{WAQT_NAMES[x.i]} · {REASON_LOOK[x.kind].name}: </Text>
                          {x.text}
                        </Text>
                      )) : null}
                    </>
                  ) : (
                    <Text style={s.muted}>এই দিনের নামাজ লেখা হয়নি।</Text>
                  )}
                </View>
              ) : (
                <Text style={st.tip}>যেকোনো দিনে চাপ দিলে সেদিনের পাঁচ ওয়াক্ত দেখা যাবে</Text>
              )}
            </View>

            {/* ওয়াক্তভিত্তিক ছক */}
            <View style={st.card}>
              <View style={st.cardHead}>
                <Icon name="namaz" size={20} width={2} />
                <Text style={st.cardTitle}>ওয়াক্তভিত্তিক হিসাব</Text>
              </View>
              <View style={st.table}>
                <View style={[st.tRow, st.tHead]}>
                  <Cell flex={1.25} left><Text style={st.th}>ওয়াক্ত</Text></Cell>
                  <Cell flex={1}><Text style={st.th}>জামায়াত</Text></Cell>
                  <Cell flex={1}><Text style={st.th}>একাকী</Text></Cell>
                  <Cell flex={1}><Text style={st.th}>কাযা</Text></Cell>
                  {remote ? null : <Cell flex={1.2}><Text style={st.th} numberOfLines={2}>জোরপূর্বক জামায়াত</Text></Cell>}
                </View>
                {[...per.map((r, i) => ({ ...r, name: WAQT_NAMES[i], total: false })), { ...sum, name: 'মোট', total: true }].map((r, i) => (
                  <View key={r.name} style={[st.tRow, r.total ? st.tTotal : i % 2 ? { backgroundColor: '#F8FAFC' } : null]}>
                    <Cell flex={1.25} left>
                      <Text style={[st.td, { fontFamily: F.b6 }, r.total && { fontFamily: F.h7 }]}>{r.name}</Text>
                      {r.n > 0 && !r.total ? (
                        <View style={st.stack}>
                          <View style={{ flex: r.j, backgroundColor: JAM }} />
                          <View style={{ flex: r.a, backgroundColor: ALONE }} />
                          <View style={{ flex: r.k, backgroundColor: KAZA }} />
                        </View>
                      ) : null}
                    </Cell>
                    <Cell flex={1}><Text style={[st.td, { color: '#166534', fontFamily: F.b6 }, r.total && st.tdBold]}>{bn(r.j)}</Text></Cell>
                    <Cell flex={1}><Text style={[st.td, r.a > 0 && { color: ALONE, fontFamily: F.b6 }, r.total && st.tdBold]}>{bn(r.a)}</Text></Cell>
                    <Cell flex={1}><Text style={[st.td, r.k > 0 && { color: KAZA, fontFamily: F.b6 }, r.total && st.tdBold]}>{bn(r.k)}</Text></Cell>
                    {remote ? null : <Cell flex={1.2}><Text style={[st.td, r.f > 0 && { color: '#B45309', fontFamily: F.b6 }, r.total && st.tdBold]}>{bn(r.f)}</Text></Cell>}
                  </View>
                ))}
              </View>
              {weak || strong ? (
                <View style={{ gap: 6 }}>
                  {strong && strong.rate > 0 ? (
                    <View style={[st.insight, { backgroundColor: '#ECFDF5' }]}>
                      <Icon name="star" size={16} width={2.2} color="#047857" />
                      <Text style={[st.insightText, { color: '#065F46' }]}>সবচেয়ে ভালো: {WAQT_NAMES[strong.i]} — {bn(Math.round(strong.rate * 100))}% জামায়াতে</Text>
                    </View>
                  ) : null}
                  {weak ? (
                    <View style={[st.insight, { backgroundColor: '#FEF2F2' }]}>
                      <Icon name="target" size={16} width={2.2} color="#B91C1C" />
                      <Text style={[st.insightText, { color: '#991B1B' }]}>
                        মনোযোগ দিন: {WAQT_NAMES[weak.i]} — {[weak.a ? bn(weak.a) + ' বার একাকী' : '', weak.k ? bn(weak.k) + ' বার কাযা' : ''].filter(Boolean).join(', ')}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>

            {/* প্রতিদিনের ছকের ছাঁকনি */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {FILTERS.filter((x) => !(remote && x.id === 'reason')).map((x) => {
                const on = filter === x.id;
                return (
                  <Pressable key={x.id} onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.create(180, 'easeInEaseOut', 'opacity')); setFilter(x.id); }} accessibilityRole="button" accessibilityState={{ selected: on }} style={[st.chip, on && st.chipOn]}>
                    <Text style={[st.chipText, on && { color: C.white }]}>{x.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* আটকে থাকা শিরোনাম — Android স্টিকি হেডারের নিজের স্টাইল বাইরের মোড়কে চলে যায়, তাই সারিটি ভেতরের View-তে */}
          <View collapsable={false}>
          <View style={st.dHead}>
            <Cell flex={0.85}><Text style={st.dth}>তারিখ</Text></Cell>
            {WAQT_NAMES.map((n) => <Cell key={n} flex={1}><Text style={st.dth} numberOfLines={1}>{n}</Text></Cell>)}
            <Cell flex={1.25}><Text style={st.dth} numberOfLines={2}>{'মসজিদের\nসময়'}</Text></Cell>
            <Cell flex={1.25}><Text style={st.dth} numberOfLines={2}>{'যেকোনো\nসময়'}</Text></Cell>
          </View>
          </View>

          {rows.length === 0 ? <Text style={[s.muted, { padding: 20, textAlign: 'center' }]}>এই ছাঁকনিতে কোনো দিন নেই।</Text> : null}
          {rows.map((d) => {
            const day = days[d];
            const forced = forcedList(day);
            const reasons = remote ? [] : reasonItems(day).filter((x) => x.text);
            const late = day?.fd && day.fd > d ? day.fd : null;
            const wd = WEEK_SHORT[weekCol(parseDate(d))];
            return (
              <View key={d} style={[st.dRow, late ? { backgroundColor: '#FAF6FF' } : null, d === today && { backgroundColor: '#F0F9FF' }]}>
                <View style={st.dLine}>
                  <Cell flex={0.85}>
                    <Text style={st.date}>{bn(Number(d.slice(8)))}</Text>
                    <Text style={[st.wd, wd === 'শুক্র' && { color: C.blue, fontFamily: F.b6 }]}>{wd}</Text>
                    {late ? <View style={st.lateDot} /> : null}
                  </Cell>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <Cell key={i} flex={1}><Mark w={day?.namaz[i] ?? 0} forced={forced.includes(i)} /></Cell>
                  ))}
                  <Cell flex={1.25}>{day ? <Flag v={day.ns?.on} /> : null}</Cell>
                  <Cell flex={1.25}>{day ? <Flag v={day.ns?.free} /> : null}</Cell>
                </View>
                {reasons.length || late ? (
                  <View style={st.notes}>
                    {reasons.map((x) => (
                      <View key={x.kind + x.i} style={[st.noteChip, { borderLeftColor: REASON_LOOK[x.kind].color }]}>
                        <Text style={st.note}>
                          <Text style={{ color: REASON_LOOK[x.kind].ink, fontFamily: F.b6 }}>{WAQT_NAMES[x.i]} · {REASON_LOOK[x.kind].name}: </Text>
                          {x.text}
                        </Text>
                      </View>
                    ))}
                    {late ? (
                      <View style={[st.noteChip, { borderLeftColor: '#8B5CF6' }]}>
                        <Text style={[st.note, { color: '#6D28D9' }]}>এই দিনের রিপোর্ট {bnDay(late)} তারিখে পূরণ করা হয়েছে</Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}

          <View style={st.legendBox}>
            <View style={st.legend}>
              {[1, 2, 3].map((w) => (
                <View key={w} style={st.legendItem}>
                  <Mark w={w} forced={false} size={22} />
                  <Text style={st.legendText}>{w === 1 ? 'জামায়াত' : w === 2 ? 'একাকী' : 'কাযা'}</Text>
                </View>
              ))}
              {remote ? null : (
                <View style={st.legendItem}>
                  <Mark w={1} forced size={22} />
                  <Text style={st.legendText}>জোরপূর্বক জামায়াত</Text>
                </View>
              )}
            </View>
            <Text style={st.legendText}>
              {remote ? 'কারণগুলো ব্যক্তিগত, তাই পাঠানো রিপোর্টে যায় না। ' : ''}"মসজিদের সময়" = সেদিন মসজিদের জামায়াতের সময়ের হিসাব চালু ছিল; "যেকোনো সময়" = সময়ের হিসাব ছাড়াই জামায়াত চালু ছিল। — = তখন এই হিসাব রাখা হতো না।
            </Text>
          </View>
        </ScrollView>
      </Rise>
    </View>
  );
}

const st = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: C.navy, borderRadius: 24, padding: 16, overflow: 'hidden' },
  heroGlow: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: '#10B981', opacity: 0.18, top: -80, left: -60 },
  ringIn: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  ringPct: { fontFamily: F.h7, fontSize: 26, color: C.white, lineHeight: 32 },
  ringLbl: { fontFamily: F.b4, fontSize: 12, color: C.onNavy, lineHeight: 16 },
  heroBig: { fontFamily: F.h7, fontSize: 28, color: C.white, lineHeight: 34 },
  heroUnit: { fontFamily: F.b5, fontSize: 14, color: C.onNavy },
  heroSmall: { fontFamily: F.b4, fontSize: 13, color: C.onNavy, lineHeight: 18 },
  verdict: { alignSelf: 'flex-start', marginTop: 6, height: 24, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center' },
  verdictText: { fontFamily: F.b6, fontSize: 12, color: C.white, lineHeight: 16 },
  heroStats: { flexDirection: 'row', gap: 6 },
  heroStat: { flex: 1, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 12, paddingVertical: 6, alignItems: 'center' },
  heroNum: { fontFamily: F.h7, fontSize: 17, color: C.white, lineHeight: 22 },
  heroLbl: { fontFamily: F.b4, fontSize: 10.5, color: C.onNavy, lineHeight: 14 },
  card: { backgroundColor: C.white, borderRadius: 20, padding: 14, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontFamily: F.h6, fontSize: 16, color: C.navy, lineHeight: 22 },
  calCell: { width: `${100 / 7}%`, padding: 2.5, alignItems: 'center' },
  calWeek: { fontFamily: F.b5, fontSize: 11, color: C.muted, lineHeight: 16 },
  calDay: { width: '100%', aspectRatio: 1, maxHeight: 46, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  calToday: { borderWidth: 2, borderColor: C.navy },
  calFocus: { borderWidth: 2.5, borderColor: C.blue },
  calNum: { fontFamily: F.b6, fontSize: 14, lineHeight: 18 },
  calLate: { position: 'absolute', top: 4, right: 4, width: 6, height: 6, borderRadius: 3, backgroundColor: '#8B5CF6' },
  heatLegend: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heatSwatch: { width: 14, height: 14, borderRadius: 4 },
  focus: { backgroundColor: C.ground, borderRadius: 14, padding: 12, gap: 10 },
  focusTitle: { fontFamily: F.b6, fontSize: 14, color: C.navy, lineHeight: 20 },
  focusWaqt: { fontFamily: F.b4, fontSize: 11, color: C.muted, lineHeight: 15 },
  tip: { fontFamily: F.b4, fontSize: 12, color: C.muted, lineHeight: 18, textAlign: 'center' },
  table: { borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: C.lineSoft },
  tRow: { flexDirection: 'row', alignItems: 'stretch', minHeight: 44 },
  tHead: { backgroundColor: C.navy, minHeight: 46 },
  tTotal: { backgroundColor: C.sky100, borderTopWidth: 1, borderTopColor: C.line },
  cell: { alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  th: { fontFamily: F.b6, fontSize: 12, color: C.white, lineHeight: 16, textAlign: 'center' },
  td: { fontFamily: F.b5, fontSize: 15, color: C.navy, lineHeight: 20, textAlign: 'center' },
  tdBold: { fontFamily: F.h7, fontSize: 16 },
  stack: { flexDirection: 'row', height: 4, width: '82%', borderRadius: 2, overflow: 'hidden', marginTop: 4, backgroundColor: C.lineSoft },
  insight: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10 },
  insightText: { flex: 1, fontFamily: F.b5, fontSize: 13, lineHeight: 19 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, justifyContent: 'center' },
  chipOn: { backgroundColor: C.navy, borderColor: C.navy },
  chipText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  dHead: { flexDirection: 'row', alignItems: 'stretch', backgroundColor: C.navy, minHeight: 46, paddingHorizontal: 4, elevation: 3, shadowColor: C.navy, shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
  dth: { fontFamily: F.b6, fontSize: 11.5, color: C.white, lineHeight: 15, textAlign: 'center' },
  dRow: { backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.lineSoft, paddingHorizontal: 4 },
  dLine: { flexDirection: 'row', alignItems: 'stretch', minHeight: 50 },
  date: { fontFamily: F.h7, fontSize: 15, color: C.navy, lineHeight: 19 },
  wd: { fontFamily: F.b4, fontSize: 10.5, color: C.muted, lineHeight: 13 },
  lateDot: { position: 'absolute', top: 6, right: 4, width: 6, height: 6, borderRadius: 3, backgroundColor: '#8B5CF6' },
  dot: { alignItems: 'center', justifyContent: 'center' },
  dotText: { fontFamily: F.b6, fontSize: 12, lineHeight: 16 },
  empty: { backgroundColor: C.lineSoft },
  flag: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  unknown: { fontFamily: F.b5, fontSize: 15, color: '#A9BCC8' },
  notes: { paddingLeft: 8, paddingRight: 8, paddingBottom: 10, gap: 5 },
  noteChip: { backgroundColor: C.ground, borderRadius: 8, borderLeftWidth: 3, paddingVertical: 5, paddingHorizontal: 9 },
  note: { fontFamily: F.b4, fontSize: 13, color: C.navy, lineHeight: 19 },
  legendBox: { padding: 14, gap: 10 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { fontFamily: F.b4, fontSize: 12, color: C.muted, lineHeight: 18 },
});
