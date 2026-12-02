import React, { useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addMonths, bn, dateKey, daysInMonth, longDate, monthTitle, parseDate, round1 } from '../bn';
import { socialMinutes } from '../calc';
import { CONTACT_FIELDS, DIST_FIELDS } from '../forms';
import { Icon } from '../icons';
import { Remote, useNav } from '../nav';
import { Day, useMonth } from '../store';
import { C, F } from '../theme';
import { useSigns } from '../sign';
import { Dialog, Header, HeaderBtn, Rise, s, SignText, Switcher } from '../ui';

type Col = { label: string; get: (d: Day) => number; tick?: boolean };
type Group = { title: string; cols: Col[] };

const v = (k: string) => (d: Day) => d.v[k] || 0;
const waqt = (n: number) => (d: Day) => d.namaz.filter((w) => w === n).length;

/** ছাপা বইয়ের মাসিক ছকের কলামগুলো, একই ক্রমে */
const GROUPS: Group[] = [
  { title: 'কুরআন অধ্যয়ন · আয়াত', cols: [{ label: 'তিলাওয়াত', get: v('til') }, { label: 'তাফসির', get: v('taf') }] },
  { title: 'হাদিস অধ্যয়ন', cols: [{ label: 'সংখ্যা', get: v('had') }] },
  { title: 'নামাজ', cols: [{ label: 'জামায়াত', get: waqt(1) }, { label: 'কাজা', get: waqt(3) }] },
  { title: 'সাহিত্য অধ্যয়ন · পৃষ্ঠা', cols: [{ label: 'সিলেবাস', get: v('syl') }, { label: 'অন্যান্য', get: v('oth') }] },
  { title: 'পাঠ্যপুস্তক', cols: [{ label: 'ঘণ্টা', get: v('txt') }] },
  { title: 'ক্লাস', cols: [{ label: 'সংখ্যা', get: v('cls') }, { label: 'উপস্থিতি', get: v('att') }] },
  { title: 'যোগাযোগ', cols: CONTACT_FIELDS.map((f) => ({ label: f.label, get: v(f.k) })) },
  { title: 'বিতরণ', cols: DIST_FIELDS.map((f) => ({ label: f.label, get: v(f.k) })) },
  { title: 'সাংগঠনিক দায়িত্ব পালন · ঘণ্টা', cols: [{ label: 'দাওয়াতি কাজ', get: v('daw') }, { label: 'অন্যান্য কাজ', get: v('org') }] },
  { title: 'সোশ্যাল মিডিয়া', cols: [{ label: 'ঘণ্টা', get: (d) => round1(socialMinutes(d) / 60) }] },
  { title: 'পত্রিকা পাঠ', cols: [{ label: 'টিক', get: (d) => (d.paper ? 1 : 0), tick: true }] },
  { title: 'শরীরচর্চা', cols: [{ label: 'টিক', get: (d) => (d.body ? 1 : 0), tick: true }] },
  { title: 'আত্মসমালোচনা', cols: [{ label: 'টিক', get: (d) => (d.self ? 1 : 0), tick: true }] },
  { title: 'ঘুম', cols: [{ label: 'ঘণ্টা', get: v('slp') }] },
];
const COLS = GROUPS.flatMap((g) => g.cols);
/** নামাজের কলামগুলোর ক্রম (রং ও চাপ দেওয়ার জন্য) */
const NAMAZ_COLS = (() => {
  let i = 0;
  for (const g of GROUPS) {
    if (g.title === 'নামাজ') return g.cols.map((_, j) => i + j);
    i += g.cols.length;
  }
  return [];
})();
const W = 74;   // এক কলামের প্রস্থ
const H = 38;   // এক সারির উচ্চতা
const DATE_W = 84; // তারিখের কলাম; সিগনেচার ধরার মতো চওড়া

/** মাসের নামাজের গড় মিস (জামায়াত ছাড়া ওয়াক্ত/দিন) অনুযায়ী রং: সবুজ ভালো, লাল খারাপ */
function missLook(avg: number | null): { bg: string; soft: string; label: string } {
  if (avg == null) return { bg: C.navy, soft: C.sky100, label: 'তথ্য নেই' };
  if (avg < 0.5) return { bg: '#0F7B4D', soft: '#E3F5EC', label: 'চমৎকার' };
  if (avg < 1.5) return { bg: '#A16207', soft: '#FEF3C7', label: 'ভালো, আরও চেষ্টা' };
  if (avg < 3) return { bg: '#C2410C', soft: '#FFEDD5', label: 'মনোযোগ দরকার' };
  return { bg: '#B91C1C', soft: '#FDE2E2', label: 'অনেক মিস' };
}
/** এক দিনের জামায়াত মিস অনুযায়ী ঘরের হালকা রং */
function dayTint(miss: number): string {
  return miss === 0 ? '#E3F5EC' : miss <= 2 ? '#FEF3C7' : '#FDE2E2';
}
const hasNamaz = (d: Day | undefined) => !!d && d.namaz.some((w) => w > 0);

/** দিনের রিপোর্ট পরের কোনো তারিখে পূরণ হলে সেই তারিখ, নইলে null */
function lateOf(day: Day | undefined, date: string): string | null {
  return day?.fd && day.fd > date ? day.fd : null;
}
const MONTHS = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
const bnDay = (d: string) => bn(Number(d.slice(8))) + ' ' + MONTHS[Number(d.slice(5, 7)) - 1];

/** remote দিলে অন্যের পাঠানো রিপোর্ট দেখায় (শুধু দেখার জন্য) */
export default function Table({ ym: first, remote }: { ym: string; remote?: Remote }) {
  // নিজের ছকে মাস বদলানো যায় (মাস মেনুর মতো); অন্যের পাঠানো রিপোর্ট শুধু সেই মাসের
  const thisYm = dateKey(new Date()).slice(0, 7);
  const [ym, setYm] = useState(first);
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { signs } = useSigns();
  const [lateOpen, setLateOpen] = useState<string | null>(null);
  const openNamaz = () => nav.go({ name: 'namazReport', ym, remote });
  // ডানে-বাঁয়ে সরালে ওপরের আটকে থাকা শিরোনামও একই সঙ্গে সরে (নেটিভ ড্রাইভারে, তাই মসৃণ)
  const scrollX = useRef(new Animated.Value(0)).current;
  const shiftX = useRef(Animated.multiply(scrollX, -1)).current;
  // এই মাসের ছকে পাওয়া সিগনেচার: তারিখ → সিগনেচার
  const signed = remote ? {} : Object.fromEntries(signs.filter((x) => x.k === 'table' && x.ym === ym).map((x) => [x.date, x]));
  const local = useMonth(ym) ?? {};
  const days = remote ? remote.days : local;
  const count = daysInMonth(ym);
  const dates = Array.from({ length: count }, (_, i) => ym + '-' + (i < 9 ? '0' + (i + 1) : i + 1));
  const totals = COLS.map((c) => round1(dates.reduce((a, d) => a + (days[d] ? c.get(days[d]) : 0), 0)));
  // গড়: যে দিনগুলোর রিপোর্ট লেখা হয়েছে শুধু সেগুলো ধরে
  const filled = dates.filter((d) => days[d]).length;
  const avgText = (i: number) => {
    if (!filled) return '—';
    if (COLS[i].tick) return bn(Math.round((totals[i] / filled) * 100)) + '%';
    return bn(round1(totals[i] / filled));
  };
  const namazDays = dates.filter((d) => hasNamaz(days[d]));
  const avgMiss = namazDays.length ? round1(namazDays.reduce((a, d) => a + (5 - days[d].namaz.filter((w) => w === 1).length), 0) / namazDays.length) : null;
  const look = missLook(avgMiss);
  const tableW = COLS.length * W;

  return (
    <View style={s.screen}>
      <Header
        title="মাসিক রিপোর্টের ছক"
        subtitle={(remote ? (remote.name || 'নাম নেই') + ' · ' + monthTitle(ym) + ' · ' : '') + 'ডানে-বাঁয়ে সরিয়ে দেখুন'}
        onBack={nav.back}
        right={
          remote ? undefined : (
            <View style={{ flexDirection: 'row' }}>
              <HeaderBtn icon="send" label="দায়িত্বশীলকে পাঠান" onPress={() => nav.go({ name: 'send', k: 'table', ym })} />
              <HeaderBtn icon="qr" label="সিগনেচারের QR দেখান" onPress={() => nav.go({ name: 'qr', k: 'table', ym })} />
            </View>
          )
        }
      >
        {remote ? null : (
          <Switcher label={monthTitle(ym)} onPrev={() => setYm(addMonths(ym, -1))} onNext={() => setYm(addMonths(ym, 1))} nextDisabled={ym >= thisYm} pick={{ ym, maxYm: thisYm, onPick: setYm }} />
        )}
      </Header>
      <Rise>
        <View style={{ flex: 1, padding: 12, paddingBottom: Math.max(insets.bottom, 12) + 4 }}>
          <View style={st.sheet}>
            {/* ওপরের শিরোনাম (তারিখ থেকে ঘুম · ঘণ্টা পর্যন্ত) নিচে স্ক্রল করলেও আটকে থাকে */}
            <View style={st.topBar}>
              <View style={[st.cell, st.head, { width: DATE_W, height: H * 2 }]}>
                <Text style={st.headText}>তারিখ</Text>
              </View>
              <View style={{ flex: 1, overflow: 'hidden' }}>
                <Animated.View style={{ width: tableW, transform: [{ translateX: shiftX }] }}>
                  <View style={{ flexDirection: 'row' }}>
                    {GROUPS.map((g) => {
                      const isNamaz = g.title === 'নামাজ';
                      if (isNamaz) {
                        return (
                          <Pressable
                            key={g.title}
                            onPress={openNamaz}
                            accessibilityRole="button"
                            accessibilityLabel={'নামাজের বিস্তারিত হিসাব' + (avgMiss != null ? ', দৈনিক গড় মিস ' + bn(avgMiss) : '')}
                            style={({ pressed }) => [st.cell, st.head, { width: W * g.cols.length, backgroundColor: look.bg, flexDirection: 'row', gap: 4 }, pressed && { opacity: 0.8 }]}
                          >
                            <Text style={st.headText} numberOfLines={1}>নামাজ{avgMiss != null ? ' · মিস ' + bn(avgMiss) : ''}</Text>
                            <Icon name="down" size={14} width={2.4} color={C.white} />
                          </Pressable>
                        );
                      }
                      return (
                        <View key={g.title} style={[st.cell, st.head, { width: W * g.cols.length }]}>
                          <Text style={st.headText} numberOfLines={1}>{g.title}</Text>
                        </View>
                      );
                    })}
                  </View>
                  <View style={{ flexDirection: 'row' }}>
                    {COLS.map((c, i) => {
                      const isNamaz = NAMAZ_COLS.includes(i);
                      const cell = (
                        <View key={i} style={[st.cell, st.sub, isNamaz && { backgroundColor: look.soft }]}>
                          <Text style={st.subText} numberOfLines={1}>{c.label}</Text>
                        </View>
                      );
                      return isNamaz ? (
                        <Pressable key={i} onPress={openNamaz} accessibilityRole="button" accessibilityLabel={'নামাজ · ' + c.label + ', বিস্তারিত'}>
                          {cell}
                        </Pressable>
                      ) : (
                        cell
                      );
                    })}
                  </View>
                </Animated.View>
              </View>
            </View>

            <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator>
              <View style={{ flexDirection: 'row' }}>
                {/* তারিখের কলাম স্থির থাকে */}
                <View style={{ zIndex: 3 }}>
                  {dates.map((d, i) => {
                    const sign = signed[d];
                    const late = lateOf(days[d], d);
                    if (!sign) {
                      // দেরিতে পূরণ: তারিখে চাপলে পাশে দেখায় কবে পূরণ হয়েছে
                      return (
                        <Pressable
                          key={d}
                          disabled={!late}
                          onPress={() => setLateOpen(d)}
                          accessibilityRole={late ? 'button' : undefined}
                          accessibilityLabel={late ? bn(i + 1) + ' তারিখের রিপোর্ট পরে পূরণ হয়েছে, দেখতে চাপুন' : undefined}
                          style={[st.cell, st.dateCell, { width: DATE_W }, late && st.lateCell]}
                        >
                          <Text style={st.dateText}>{bn(i + 1)}</Text>
                          {late ? <View style={st.lateDot} /> : null}
                        </Pressable>
                      );
                    }
                    // সিগনেচার থাকলে তারিখটি ঝাপসা হয়, ওপরে সিগনেচার; চাপলে দায়িত্বশীলের প্রোফাইল
                    return (
                      <Pressable
                        key={d}
                        onPress={() => nav.go({ name: 'signer', code: sign.signer })}
                        accessibilityRole="button"
                        accessibilityLabel={bn(i + 1) + ' তারিখে সিগনেচার আছে'}
                        style={[st.cell, st.dateCell, { width: DATE_W }, late && st.lateCell]}
                      >
                        <Text style={[st.dateText, { opacity: 0.22 }]}>{bn(i + 1)}</Text>
                        {late ? <View style={st.lateDot} /> : null}
                        <View style={st.signOver}>
                          <SignText text={sign.text} font={sign.font} size={17} color={C.blue} />
                        </View>
                      </Pressable>
                    );
                  })}
                  <View style={[st.cell, st.total, { width: DATE_W }]}>
                    <Text style={st.totalText}>মোট</Text>
                  </View>
                  <View style={[st.cell, st.avg, { width: DATE_W }]}>
                    <Text style={st.avgText}>গড়</Text>
                    <Text style={st.avgSub}>{bn(filled)} দিনের</Text>
                  </View>
                </View>
                <Animated.ScrollView
                  horizontal
                  showsHorizontalScrollIndicator
                  scrollEventThrottle={16}
                  onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true })}
                >
                  <View>
                    {dates.map((d) => {
                      const day = days[d];
                      const tint = hasNamaz(day) ? dayTint(5 - day.namaz.filter((w) => w === 1).length) : undefined;
                      const late = !!lateOf(day, d);
                      return (
                        <View key={d} style={{ flexDirection: 'row' }}>
                          {COLS.map((c, i) => {
                            const x = day ? c.get(day) : 0;
                            return (
                              <View key={i} style={[st.cell, late && st.lateRow, tint && NAMAZ_COLS.includes(i) && { backgroundColor: tint }, late && tint && NAMAZ_COLS.includes(i) && { opacity: 0.8 }]}>
                                {x > 0 ? c.tick ? <Icon name="check" size={16} width={2.6} /> : <Text style={st.num}>{bn(x)}</Text> : null}
                              </View>
                            );
                          })}
                        </View>
                      );
                    })}
                    <View style={{ flexDirection: 'row' }}>
                      {totals.map((x, i) => (
                        <View key={i} style={[st.cell, st.total]}>
                          <Text style={st.totalText}>{bn(x)}</Text>
                        </View>
                      ))}
                    </View>
                    <View style={{ flexDirection: 'row' }}>
                      {totals.map((_, i) => (
                        <View key={i} style={[st.cell, st.avg, NAMAZ_COLS.includes(i) && { backgroundColor: look.soft }]}>
                          <Text style={st.avgText}>{avgText(i)}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                </Animated.ScrollView>
              </View>
            </ScrollView>
          </View>
        </View>
      </Rise>
      <LateDialog date={lateOpen} filled={lateOpen ? lateOf(days[lateOpen], lateOpen) : null} onClose={() => setLateOpen(null)} />
    </View>
  );
}

/** দেরিতে পূরণ হওয়া দিনের বিস্তারিত: কোন তারিখের রিপোর্ট, কবে পূরণ, কত দিন পরে */
function LateDialog({ date, filled, onClose }: { date: string | null; filled: string | null; onClose: () => void }) {
  const gap = date && filled ? Math.round((parseDate(filled).getTime() - parseDate(date).getTime()) / 864e5) : 0;
  return (
    <Dialog visible={!!date && !!filled} onClose={onClose} title="পরে পূরণ করা রিপোর্ট">
      {date && filled ? (
        <View style={{ gap: 12 }}>
          <View style={st.lateFlow}>
            <View style={st.lateBox}>
              <Text style={st.lateLabel}>রিপোর্টের তারিখ</Text>
              <Text style={st.lateDate}>{longDate(date)}</Text>
            </View>
            <Icon name="right" size={20} width={2.4} color="#7C3AED" />
            <View style={[st.lateBox, { backgroundColor: '#F1EAFE', borderColor: '#D9C8FB' }]}>
              <Text style={st.lateLabel}>পূরণ করা হয়েছে</Text>
              <Text style={[st.lateDate, { color: '#5B21B6' }]}>{longDate(filled)}</Text>
            </View>
          </View>
          <Text style={[s.muted, { textAlign: 'center' }]}>{bn(gap)} দিন পরে পূরণ করা হয়েছে</Text>
        </View>
      ) : null}
    </Dialog>
  );
}

const st = StyleSheet.create({
  lateFlow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lateBox: { flex: 1, gap: 4, padding: 12, borderRadius: 14, backgroundColor: C.ground, borderWidth: 1, borderColor: C.line },
  lateLabel: { fontFamily: F.b5, fontSize: 12, color: C.muted },
  lateDate: { fontFamily: F.h6, fontSize: 15, lineHeight: 22, color: C.navy },
  lateCell: { backgroundColor: '#F1EAFE' },
  lateRow: { backgroundColor: '#FAF6FF' },
  lateDot: { position: 'absolute', top: 5, right: 6, width: 6, height: 6, borderRadius: 3, backgroundColor: '#8B5CF6' },
  sheet: { flex: 1, backgroundColor: C.white, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: C.line },
  topBar: { flexDirection: 'row', zIndex: 2, elevation: 3, backgroundColor: C.white, shadowColor: C.navy, shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
  cell: { width: W, height: H, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderBottomWidth: 1, borderColor: C.lineSoft, paddingHorizontal: 4 },
  head: { backgroundColor: C.navy, borderColor: C.navy2 },
  headText: { fontFamily: F.b6, fontSize: 12, color: C.white },
  sub: { backgroundColor: C.sky100 },
  subText: { fontFamily: F.b5, fontSize: 12, color: C.navy },
  dateCell: { backgroundColor: C.ground },
  dateText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  signOver: { position: 'absolute', left: 2, right: 2, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  num: { fontFamily: F.b5, fontSize: 14, color: C.navy },
  total: { backgroundColor: C.sky100 },
  totalText: { fontFamily: F.h6, fontSize: 14, color: C.navy },
  avg: { backgroundColor: '#FFF8E6', height: H + 4 },
  avgText: { fontFamily: F.h6, fontSize: 13, color: '#6B3D00' },
  avgSub: { fontFamily: F.b4, fontSize: 10, color: C.muted, lineHeight: 13 },
  missBox: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 16, borderWidth: 1.5, padding: 12 },
  missValue: { fontFamily: F.h7, fontSize: 32, lineHeight: 40, minWidth: 48, textAlign: 'center' },
  missLabel: { fontFamily: F.b5, fontSize: 14, color: C.navy, lineHeight: 20 },
  mini: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: C.line },
  miniRow: { flexDirection: 'row', minHeight: 38, alignItems: 'center' },
  miniCell: { flex: 1, textAlign: 'center', fontFamily: F.b5, fontSize: 14, color: C.navy },
  miniFirst: { flex: 1.1, textAlign: 'left', paddingLeft: 10, fontFamily: F.b6 },
  miniHead: { color: C.white, fontFamily: F.b6, fontSize: 12 },
  notesTitle: { fontFamily: F.h6, fontSize: 15, color: C.navy },
  note: { borderLeftWidth: 4, backgroundColor: C.ground, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, gap: 2 },
  noteHead: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  noteWhy: { fontFamily: F.b4, fontSize: 14, color: C.navy, lineHeight: 21 },
});
