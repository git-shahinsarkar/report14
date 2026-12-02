import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bn, dateKey, MONTHS_SHORT } from '../bn';
import { filledCount, socialMinutes, summarize } from '../calc';
import { CONTACT_FIELDS, DIST_FIELDS, YEAR_SECTIONS } from '../forms';
import { Icon, IconName } from '../icons';
import { useNav } from '../nav';
import { BRAND, PentagonBackdrop } from '../pentagon';
import { cleanDays } from '../safe';
import { DayMap, PROFILE_KEY, useDoc, yearKey } from '../store';
import { C, F } from '../theme';
import { Btn, Card, Dialog, Header, HeaderBtn, Rise, s } from '../ui';

/**
 * বার্ষিক পরিকল্পনা বনাম অর্জন: বছরের সব দৈনিক রিপোর্ট একসাথে ধরে পরিকল্পনার প্রতিটি লক্ষ্যের সাথে মেলানো।
 *  • গড়ের লক্ষ্য (প্রতিদিন কত আয়াত, পৃষ্ঠা, ঘণ্টা) — রিপোর্টের দিনের গড়ের সাথে
 *  • মোটের লক্ষ্য (মোট হাদিস, মোট যোগাযোগ, বিতরণ) — বছরের যতটা গেছে সেই অনুপাতে "এ পর্যন্ত কত হওয়ার কথা"
 *  • সীমার লক্ষ্য (সোশ্যাল মিডিয়া) — কম হলেই ভালো
 * ওপরের শেয়ার বোতামে পুরো বিশ্লেষণ লেখা আকারে যে কাউকে (WhatsApp, Messenger…) বা সাংগঠনিক কাঠামোয় পাঠানো যায়।
 */
type Kind = 'avg' | 'total' | 'limit' | 'rate';
type Row = { id: string; group: string; icon: IconName; label: string; unit: string; kind: Kind; goal: number; got: number; expect: number; pct: number };

const num = (v: string | undefined) => {
  const n = Number(String(v ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const r1 = (x: number) => Math.round(x * 10) / 10;
const fmt = (x: number) => bn(r1(x));
const colorOf = (pct: number) => (pct >= 100 ? '#16A34A' : pct >= 70 ? '#0A6A94' : pct >= 40 ? '#D97706' : '#DC2626');

function useYearDays(year: number): { days: DayMap; byMonth: { m: number; days: DayMap }[] } | null {
  const [out, setOut] = useState<{ days: DayMap; byMonth: { m: number; days: DayMap }[] } | null>(null);
  useEffect(() => {
    let alive = true;
    const keys = Array.from({ length: 12 }, (_, i) => 'd:' + year + '-' + (i < 9 ? '0' : '') + (i + 1));
    AsyncStorage.multiGet(keys)
      .then((pairs) => {
        const all: DayMap = {};
        const byMonth = pairs.map(([k, raw], i) => {
          let dm: DayMap = {};
          try {
            dm = raw ? cleanDays(JSON.parse(raw), k.slice(2)) : {};
          } catch {
            dm = {};
          }
          Object.assign(all, dm);
          return { m: i, days: dm };
        });
        if (alive) setOut({ days: all, byMonth });
      })
      .catch(() => alive && setOut({ days: {}, byMonth: [] }));
    return () => {
      alive = false;
    };
  }, [year]);
  return out;
}

export default function YearStats({ year }: { year: number }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const plan = useDoc(yearKey(year)) ?? {};
  const profile = useDoc(PROFILE_KEY) ?? {};
  const data = useYearDays(year);
  const [share, setShare] = useState(false);
  const [filter, setFilter] = useState<'all' | 'behind' | 'ahead'>('all');

  const today = dateKey(new Date());
  const yNow = Number(today.slice(0, 4));
  const daysInYear = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
  const elapsedDays = year < yNow ? daysInYear : year > yNow ? 0 : Math.round((new Date(today).getTime() - new Date(year + '-01-01').getTime()) / 864e5) + 1;
  const frac = Math.min(1, Math.max(0, elapsedDays / daysInYear));
  const monthsGone = Math.max(1, year < yNow ? 12 : Number(today.slice(5, 7)));

  const rows = useMemo<Row[]>(() => {
    if (!data) return [];
    const sum = summarize(data.days);
    const list = Object.values(data.days).filter((d) => filledCount(d) > 0);
    const rep = Math.max(1, sum.reported);
    const tot = (k: string) => list.reduce((a, d) => a + (d.v[k] || 0), 0);
    const out: Row[] = [];
    const add = (id: string, group: string, icon: IconName, label: string, unit: string, kind: Kind, goal: number, got: number) => {
      if (!(goal > 0)) return;
      const expect = kind === 'total' ? goal * frac : goal;
      const pct = kind === 'limit' ? (got <= goal ? 100 : Math.max(0, Math.round((goal / Math.max(got, 0.01)) * 100))) : expect > 0 ? Math.round((got / expect) * 100) : 0;
      out.push({ id, group, icon, label, unit, kind, goal, got: r1(got), expect: r1(expect), pct });
    };
    add('til', 'কুরআন', 'quran', 'প্রতিদিন গড়ে আয়াত তিলাওয়াত', 'আয়াত', 'avg', num(plan.y_q_avg), sum.tilAvg);
    add('taf', 'কুরআন', 'quran', 'তাফসির (মোট আয়াত)', 'আয়াত', 'total', num(plan.y_q_taf), tot('taf'));
    add('had', 'হাদিস', 'hadis', 'মোট হাদিস', 'টি', 'total', num(plan.y_h_total), tot('had'));
    add('hadAvg', 'হাদিস', 'hadis', 'প্রতিদিন গড়ে হাদিস', 'টি', 'avg', num(plan.y_h_avg), sum.hAvg);
    add('lit', 'সাহিত্য', 'pen', 'প্রতিদিন গড়ে পৃষ্ঠা', 'পৃষ্ঠা', 'avg', num(plan.y_l_avg), sum.litTotal / rep);
    add('txt', 'পাঠ্যপুস্তক', 'cap', 'পাঠ্যপুস্তক: প্রতিদিন গড়ে ঘণ্টা', 'ঘণ্টা', 'avg', num(plan.y_t_avg), sum.tAvg);
    add('cls', 'পাঠ্যপুস্তক', 'cap', 'ক্লাসে উপস্থিতি: প্রতিদিন', 'টি', 'avg', num(plan.y_t_cls), sum.attTotal / rep);
    add('ctot', 'যোগাযোগ', 'users', 'মোট যোগাযোগ', 'জন', 'total', num(plan.y_c_total), sum.contactTotal);
    add('cmon', 'যোগাযোগ', 'users', 'প্রতি মাসে গড়ে যোগাযোগ', 'জন', 'avg', num(plan.y_c_month), sum.contactTotal / monthsGone);
    const cMap: Record<string, string> = { সদস্য: 'y_c_member', সাথী: 'y_c_sathi', কর্মী: 'y_c_kormi', সমর্থক: 'y_c_som', বন্ধু: 'y_c_bondhu', 'মেধাবী ছাত্র': 'y_c_medhabi', শুভাকাঙ্ক্ষী: 'y_c_shuvo' };
    for (const f of CONTACT_FIELDS) if (cMap[f.label]) add('c_' + f.k, 'যোগাযোগ', 'users', f.label + ' যোগাযোগ', 'জন', 'total', num(plan[cMap[f.label]]), sum.contacts[f.k] ?? 0);
    const dMap: Record<string, string> = { সাহিত্য: 'y_d_lit', 'স্টিকার/কার্ড': 'y_d_sticker', উপহার: 'y_d_gift' };
    for (const f of DIST_FIELDS) if (dMap[f.label]) add('d_' + f.k, 'বিতরণ', 'send', f.label + ' বিতরণ', 'টি', 'total', num(plan[dMap[f.label]]), sum.dist[f.k] ?? 0);
    const socAvgH = list.length ? list.reduce((a, d) => a + socialMinutes(d), 0) / list.length / 60 : 0;
    add('soc', 'সময়', 'clock', 'সোশ্যাল মিডিয়া: গড় ঘণ্টা (এর কম রাখা)', 'ঘণ্টা', 'limit', num(plan.y_s_avg), socAvgH);
    add('slp', 'সময়', 'clock', 'ঘুম ও বিশ্রাম: গড় ঘণ্টা', 'ঘণ্টা', 'avg', num(plan.y_sl_avg), sum.slAvg);
    if (plan.y_n_jam === '1') {
      const nDays = list.filter((d) => d.namaz.some((w) => w > 0)).length;
      add('jam', 'নামাজ', 'namaz', 'প্রতি ওয়াক্ত জামায়াতে', '%', 'rate', 100, nDays ? (sum.jamaat / (nDays * 5)) * 100 : 0);
    }
    return out;
  }, [data, plan, frac, monthsGone]);

  const sum = data ? summarize(data.days) : null;
  const score = rows.length ? Math.round(rows.reduce((a, r) => a + Math.min(100, r.pct), 0) / rows.length) : 0;
  const ahead = rows.filter((r) => r.pct >= 100).length;
  const behind = rows.filter((r) => r.pct < 100);
  const shown = filter === 'behind' ? behind : filter === 'ahead' ? rows.filter((r) => r.pct >= 100) : rows;
  const groups = Array.from(new Set(shown.map((r) => r.group)));
  const monthBars = (data?.byMonth ?? []).map((x) => ({ m: x.m, n: Object.values(x.days).filter((d) => filledCount(d) > 0).length }));
  const maxBar = Math.max(1, ...monthBars.map((b) => b.n));
  const planEmpty = !YEAR_SECTIONS.some((sec) => sec.fields.some((f) => (plan[f.k] ?? '').trim() !== ''));

  const text = useMemo(() => {
    const lines = [
      `📊 বার্ষিক পরিকল্পনা বনাম অর্জন — ${bn(year)}`,
      profile.name ? `👤 ${profile.name}${profile.duty ? ' · ' + profile.duty : ''}${profile.branch ? ' · ' + profile.branch : ''}` : '',
      `সামগ্রিক অর্জন: ${bn(score)}% · ${bn(rows.length)}টি লক্ষ্যের ${bn(ahead)}টি ঠিক পথে`,
      sum ? `রিপোর্টের দিন: ${bn(sum.reported)} · বছরের ${bn(Math.round(frac * 100))}% পেরিয়েছে` : '',
      '',
      ...rows.map((r) => `${r.pct >= 100 ? '✅' : r.pct >= 70 ? '🟦' : r.pct >= 40 ? '🟧' : '🔴'} ${r.label}: ${fmt(r.got)} / ${r.kind === 'total' ? fmt(r.expect) + ' (বছরে ' + fmt(r.goal) + ')' : fmt(r.goal)} ${r.unit} — ${bn(r.pct)}%`),
      '',
      '— ব্যক্তিগত রিপোর্ট অ্যাপ',
    ];
    return lines.filter((l, i) => l !== '' || lines[i - 1] !== '').join('\n');
  }, [rows, score, ahead, sum, frac, year, profile]);

  return (
    <View style={s.screen}>
      <Header
        title="বার্ষিক বিশ্লেষণ"
        subtitle={'পরিকল্পনা বনাম অর্জন · ' + bn(year)}
        onBack={nav.back}
        right={rows.length ? <HeaderBtn icon="share" label="রিপোর্ট পাঠান" onPress={() => setShare(true)} /> : undefined}
      />
      <Rise>
        <ScrollView contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: insets.bottom + 28 }}>
          {!data ? (
            <ActivityIndicator color={C.blue} style={{ marginTop: 40 }} />
          ) : planEmpty ? (
            <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 28 }}>
              <Icon name="year" size={36} width={2} color={C.blue} />
              <Text style={st.h2}>এই বছরের বার্ষিক পরিকল্পনা নেই</Text>
              <Text style={[s.muted, { textAlign: 'center' }]}>পরিকল্পনায় লক্ষ্য লিখলে এখানে প্রতিটি লক্ষ্যের সাথে আপনার অর্জন মিলিয়ে দেখাবে।</Text>
              <Btn title="বার্ষিক পরিকল্পনা লিখুন" onPress={nav.back} />
            </Card>
          ) : (
            <>
              <View style={st.hero}>
                <PentagonBackdrop strength={0.8} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                  <ScoreRing pct={score} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={st.heroTitle}>{bn(year)} সালের অর্জন</Text>
                    <Text style={st.heroLine}>{bn(rows.length)}টি লক্ষ্যের {bn(ahead)}টি ঠিক পথে</Text>
                    <View style={st.yearTrack}>
                      <View style={[st.yearFill, { width: `${Math.round(frac * 100)}%` }]} />
                    </View>
                    <Text style={st.heroSmall}>বছরের {bn(Math.round(frac * 100))}% পেরিয়েছে · {bn(sum?.reported ?? 0)} দিনের রিপোর্ট</Text>
                  </View>
                </View>
              </View>

              <View style={st.kpis}>
                <Kpi label="জামায়াত" value={bn(sum?.jamaat ?? 0)} sub="ওয়াক্ত" tint="#0F766E" />
                <Kpi label="গড় তিলাওয়াত" value={fmt(sum?.tilAvg ?? 0)} sub="আয়াত/দিন" tint="#0A6A94" />
                <Kpi label="যোগাযোগ" value={bn(sum?.contactTotal ?? 0)} sub="জন" tint="#7C3AED" />
                <Kpi label="সাহিত্য" value={bn(Math.round(sum?.litTotal ?? 0))} sub="পৃষ্ঠা" tint="#B45309" />
              </View>

              <Card style={{ gap: 12 }}>
                <Text style={st.h3}>মাসে মাসে রিপোর্টের দিন</Text>
                <View style={st.bars}>
                  {monthBars.map((b) => (
                    <Bar key={b.m} h={b.n / maxBar} label={MONTHS_SHORT[b.m].slice(0, 3)} n={b.n} now={year === yNow && b.m === Number(today.slice(5, 7)) - 1} />
                  ))}
                </View>
              </Card>

              <View style={st.seg}>
                {([['all', 'সব ' + bn(rows.length)], ['behind', 'পিছিয়ে ' + bn(behind.length)], ['ahead', 'ঠিক পথে ' + bn(ahead)]] as const).map(([k, l]) => (
                  <Pressable key={k} onPress={() => setFilter(k)} accessibilityRole="tab" accessibilityState={{ selected: filter === k }} style={[st.segBtn, filter === k && st.segOn]}>
                    <Text style={[st.segText, filter === k && { color: C.white }]}>{l}</Text>
                  </Pressable>
                ))}
              </View>

              {rows.length === 0 ? <Text style={[s.muted, { textAlign: 'center' }]}>পরিকল্পনায় সংখ্যার লক্ষ্য দিলে (যেমন প্রতিদিন গড়ে আয়াত) এখানে মিলিয়ে দেখাবে।</Text> : null}
              {groups.map((g) => (
                <Card key={g} style={{ gap: 14 }}>
                  <Text style={st.h3}>{g}</Text>
                  {shown.filter((r) => r.group === g).map((r) => <MetricRow key={r.id} r={r} />)}
                </Card>
              ))}

              {behind.length ? (
                <Card style={{ gap: 8, backgroundColor: C.amberBg, borderColor: '#F7D9A6' }}>
                  <Text style={[st.h3, { color: C.amberText }]}>যেখানে বেশি মনোযোগ দরকার</Text>
                  {[...behind].sort((a, b) => a.pct - b.pct).slice(0, 3).map((r) => (
                    <Text key={r.id} style={[st.tip, { color: C.amberText }]}>• {r.label}: {r.kind === 'limit' ? 'লক্ষ্যের চেয়ে বেশি সময় যাচ্ছে' : r.kind === 'total' ? 'আরও ' + fmt(Math.max(0, r.expect - r.got)) + ' ' + r.unit + ' হলে সময়ের সাথে মিলবে' : 'প্রতিদিন আরও ' + fmt(Math.max(0, r.goal - r.got)) + ' ' + r.unit}</Text>
                  ))}
                </Card>
              ) : null}
            </>
          )}
        </ScrollView>
      </Rise>

      <Dialog visible={share} onClose={() => setShare(false)} title="বিশ্লেষণ পাঠান">
        <Text style={st.preview} numberOfLines={12}>{text}</Text>
        <Btn title="যে কাউকে পাঠান (WhatsApp, Messenger…)" icon="share" onPress={() => { setShare(false); Share.share({ message: text, title: 'বার্ষিক বিশ্লেষণ ' + bn(year) }).catch(() => {}); }} />
        <Btn kind="outline" title="সাংগঠনিক কাঠামোয় পাঠান" icon="tree" onPress={() => { setShare(false); nav.go({ name: 'orgSend', prefill: { title: 'বার্ষিক পরিকল্পনা বনাম অর্জন ' + bn(year), body: text.slice(0, 1900), link: '' } }); }} />
      </Dialog>
    </View>
  );
}

function ScoreRing({ pct }: { pct: number }) {
  const a = useRef(new Animated.Value(0)).current;
  const [v, setV] = useState(0);
  useEffect(() => {
    const id = a.addListener(({ value }) => setV(value));
    Animated.timing(a, { toValue: pct, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => a.removeListener(id);
  }, [pct, a]);
  const R = 46;
  const L = 2 * Math.PI * R;
  return (
    <View style={{ width: 112, height: 112, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={112} height={112} style={StyleSheet.absoluteFill}>
        <Circle cx={56} cy={56} r={R} stroke="rgba(255,255,255,0.14)" strokeWidth={10} fill="none" />
        <Circle cx={56} cy={56} r={R} stroke={v >= 100 ? '#22C55E' : BRAND.sky} strokeWidth={10} fill="none" strokeLinecap="round" strokeDasharray={`${(L * Math.min(100, v)) / 100} ${L}`} transform="rotate(-90 56 56)" />
      </Svg>
      <Text style={st.ringNum}>{bn(Math.round(v))}%</Text>
      <Text style={st.ringSub}>অর্জন</Text>
    </View>
  );
}

function Kpi({ label, value, sub, tint }: { label: string; value: string; sub: string; tint: string }) {
  return (
    <View style={st.kpi}>
      <View style={[st.kpiDot, { backgroundColor: tint }]} />
      <Text style={st.kpiValue}>{value}</Text>
      <Text style={st.kpiLabel} numberOfLines={1}>{label}</Text>
      <Text style={s.muted}>{sub}</Text>
    </View>
  );
}

function Bar({ h, label, n, now }: { h: number; label: string; n: number; now: boolean }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: h, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [h, a]);
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
      <Text style={st.barN}>{n ? bn(n) : ''}</Text>
      <View style={st.barBox}>
        <Animated.View style={{ height: a.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }), width: '100%' }}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id="yb" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={now ? '#7C3AED' : '#00B5F1'} />
                <Stop offset="1" stopColor={now ? '#A78BFA' : '#0A6A94'} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" rx="5" fill="url(#yb)" />
          </Svg>
        </Animated.View>
      </View>
      <Text style={[st.barL, now && { color: '#7C3AED', fontFamily: F.b6 }]}>{label}</Text>
    </View>
  );
}

function MetricRow({ r }: { r: Row }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: Math.min(100, r.pct), duration: 800, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [r.pct, a]);
  const col = colorOf(r.pct);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <Text style={st.mLabel}>{r.label}</Text>
        <View style={[st.pctChip, { backgroundColor: col + '1A' }]}>
          <Text style={[st.pctText, { color: col }]}>{bn(r.pct)}%</Text>
        </View>
      </View>
      <View style={st.track}>
        <Animated.View style={[st.fill, { backgroundColor: col, width: a.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }]} />
      </View>
      <Text style={s.muted}>
        অর্জন {fmt(r.got)} {r.unit} · {r.kind === 'total' ? 'এ পর্যন্ত লক্ষ্য ' + fmt(r.expect) + ' (বছরে ' + fmt(r.goal) + ')' : r.kind === 'limit' ? 'সীমা ' + fmt(r.goal) : 'লক্ষ্য ' + fmt(r.goal)} {r.unit}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  hero: { backgroundColor: BRAND.navy, borderRadius: 26, padding: 18, overflow: 'hidden' },
  heroTitle: { fontFamily: F.h7, fontSize: 19, color: '#FEFEFE' },
  heroLine: { fontFamily: F.b5, fontSize: 14, color: BRAND.sub },
  heroSmall: { fontFamily: F.b4, fontSize: 12.5, color: BRAND.soft },
  yearTrack: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden', marginTop: 2 },
  yearFill: { height: 6, borderRadius: 3, backgroundColor: BRAND.sky },
  ringNum: { fontFamily: F.h7, fontSize: 24, color: '#FEFEFE', lineHeight: 30 },
  ringSub: { fontFamily: F.b5, fontSize: 11.5, color: BRAND.soft },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpi: { width: '48%', flexGrow: 1, backgroundColor: C.white, borderRadius: 18, padding: 14, gap: 2, borderWidth: 1, borderColor: C.lineSoft },
  kpiDot: { width: 8, height: 8, borderRadius: 4, marginBottom: 4 },
  kpiValue: { fontFamily: F.h7, fontSize: 22, color: C.navy },
  kpiLabel: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  h2: { fontFamily: F.h6, fontSize: 18, color: C.navy, textAlign: 'center' },
  h3: { fontFamily: F.h6, fontSize: 16, color: C.navy },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 150 },
  barBox: { width: '78%', height: 100, justifyContent: 'flex-end', borderRadius: 5, backgroundColor: C.ground, overflow: 'hidden' },
  barN: { fontFamily: F.b6, fontSize: 10.5, color: C.muted, height: 15 },
  barL: { fontFamily: F.b5, fontSize: 10.5, color: C.muted },
  seg: { flexDirection: 'row', backgroundColor: C.white, borderRadius: 16, padding: 4, gap: 4, borderWidth: 1, borderColor: C.lineSoft },
  segBtn: { flex: 1, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.navy },
  segText: { fontFamily: F.b6, fontSize: 13.5, color: C.navy },
  mLabel: { flex: 1, fontFamily: F.b5, fontSize: 14.5, lineHeight: 21, color: C.navy },
  pctChip: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  pctText: { fontFamily: F.h6, fontSize: 13 },
  track: { height: 8, borderRadius: 4, backgroundColor: C.lineSoft, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  tip: { fontFamily: F.b5, fontSize: 14, lineHeight: 21 },
  preview: { fontFamily: F.b4, fontSize: 13, lineHeight: 20, color: C.navy, backgroundColor: C.ground, borderRadius: 14, padding: 12 },
});
