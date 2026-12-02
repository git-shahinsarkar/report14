import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { addMonths, bn, dateKey, daysInMonth, longDate, minutesText, monthTitle, parseDate, WEEK_SHORT, weekCol } from '../bn';
import { dayStatus, socialMinutes } from '../calc';
import { CONTACT_FIELDS } from '../forms';
import { useNav } from '../nav';
import { useMonth } from '../store';
import { C, F } from '../theme';
import { Btn, Card, Group, Header, Rise, Row, s, StatGrid, Switcher, useTabSpace } from '../ui';

export default function Month({ ym: first }: { ym?: string }) {
  const nav = useNav();
  const tabSpace = useTabSpace();
  const today = dateKey(new Date());
  const [ym, setYm] = useState(first ?? today.slice(0, 7));
  const [picked, setPicked] = useState(today);
  const days = useMonth(ym) ?? {};

  const count = daysInMonth(ym);
  const blanks = weekCol(parseDate(ym + '-01'));
  const cells: (string | null)[] = [];
  for (let i = 0; i < blanks; i++) cells.push(null);
  for (let d = 1; d <= count; d++) cells.push(ym + '-' + (d < 10 ? '0' + d : d));

  const sel = picked.slice(0, 7) === ym ? picked : null;
  // এ মাসে আজ পর্যন্ত কত দিন পূর্ণ, আংশিক, বাকি
  const past = cells.filter((d): d is string => !!d && d <= today);
  const tally = past.reduce(
    (a, d) => {
      const st8 = dayStatus(days[d]);
      a[st8 === 'full' ? 'full' : st8 === 'partial' ? 'partial' : 'none']++;
      return a;
    },
    { full: 0, partial: 0, none: 0 }
  );
  const pct = past.length ? Math.round(((tally.full + tally.partial * 0.5) / past.length) * 100) : 0;
  const day = sel ? days[sel] : undefined;
  const g = (k: string) => day?.v[k] || 0;

  return (
    <View style={s.screen}>
      <Header title="মাসিক রিপোর্ট">
        <Switcher label={monthTitle(ym)} onPrev={() => setYm(addMonths(ym, -1))} onNext={() => setYm(addMonths(ym, 1))} nextDisabled={ym >= today.slice(0, 7)} pick={{ ym, maxYm: today.slice(0, 7), onPick: setYm }} />
      </Header>
      <Rise key={ym}>
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: tabSpace }]}>
        <Card style={{ padding: 12, gap: 8 }}>
          {past.length ? (
            <View style={st.tally}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={st.tallyTitle}>
                  {bn(past.length)} দিনের মধ্যে {bn(tally.full)} দিন পূর্ণ
                </Text>
                <View style={st.track}>
                  <View style={[st.trackFull, { flex: tally.full }]} />
                  <View style={[st.trackPart, { flex: tally.partial }]} />
                  <View style={{ flex: tally.none }} />
                </View>
                <Text style={st.legendText}>
                  আংশিক {bn(tally.partial)} · লেখা হয়নি {bn(tally.none)}
                </Text>
              </View>
              <View style={st.pctBox}>
                <Text style={st.pct}>{bn(pct)}%</Text>
                <Text style={st.pctSub}>নিয়মিত</Text>
              </View>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row' }}>
            {WEEK_SHORT.map((w) => (
              <Text key={w} style={st.weekName}>{w}</Text>
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {cells.map((d, i) => {
              if (!d) return <View key={'b' + i} style={st.cellWrap} />;
              const status = dayStatus(days[d]);
              const isToday = d === today;
              const future = d > today;
              const look = status === 'full' ? st.full : status === 'partial' ? st.partial : st.none;
              return (
                <View key={d} style={st.cellWrap}>
                  <Pressable
                    disabled={future}
                    onPress={() => setPicked(d)}
                    accessibilityRole="button"
                    accessibilityLabel={longDate(d)}
                    accessibilityState={{ selected: d === sel }}
                    style={[st.cell, look, isToday && st.today, d === sel && !isToday && st.selected, future && { opacity: 0.5 }]}
                  >
                    <Text style={[st.cellText, status === 'full' && { color: C.white }, status === 'none' && { color: C.muted }]}>
                      {bn(parseDate(d).getDate())}
                    </Text>
                    {/* পরে পূরণ করা দিন: নামাজের রিপোর্টের মতো বেগুনি বিন্দু */}
                    {days[d]?.fd && (days[d].fd as string) > d ? <View style={st.lateDot} accessibilityLabel="পরে পূরণ করা" /> : null}
                  </Pressable>
                </View>
              );
            })}
          </View>
          <View style={st.legend}>
            <Legend style={st.full} text="পূর্ণ" />
            <Legend style={st.partial} text="আংশিক" />
            <Legend style={[st.none, st.today]} text="আজ" />
            <Legend style={st.none} text="বাকি" />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={[st.lateDot, { position: 'relative', top: 0, right: 0 }]} />
              <Text style={st.legendText}>পরে পূরণ</Text>
            </View>
          </View>
        </Card>

        {sel ? (
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={[st.h2, { flex: 1 }]} numberOfLines={1}>{longDate(sel)}</Text>
              <View style={[st.badge, day ? (dayStatus(day) === 'full' ? st.badgeFull : st.badgePart) : st.badgeNone]}>
                <Text style={[st.badgeText, day && dayStatus(day) === 'full' && { color: C.white }]}>{day ? (dayStatus(day) === 'full' ? 'পূর্ণ' : 'আংশিক') : 'লেখা হয়নি'}</Text>
              </View>
            </View>
            {day ? (
              <StatGrid
                stats={[
                  { label: 'আয়াত তিলাওয়াত', value: bn(g('til')) },
                  { label: 'হাদিস', value: bn(g('had')) },
                  { label: 'জামায়াত', value: bn(day.namaz.filter((w) => w === 1).length) + '/৫' },
                  { label: 'পৃষ্ঠা সাহিত্য', value: bn(g('syl') + g('oth')) },
                  { label: 'জন যোগাযোগ', value: bn(CONTACT_FIELDS.reduce((a, f) => a + g(f.k), 0)) },
                  { label: 'ঘণ্টা ঘুম', value: bn(g('slp')) },
                ]}
              />
            ) : (
              <Text style={s.muted}>এই দিনের রিপোর্ট লেখা হয়নি।</Text>
            )}
            {day ? <Text style={s.muted}>সোশ্যাল মিডিয়া: {minutesText(socialMinutes(day))}</Text> : null}
            {day?.fd && sel && day.fd > sel ? (
              <View style={st.lateNote}>
                <View style={[st.lateDot, { position: 'relative', top: 0, right: 0 }]} />
                <Text style={st.lateNoteText}>এই দিনের রিপোর্ট {longDate(day.fd)} তারিখে পূরণ করা হয়েছে</Text>
              </View>
            ) : null}
            <Btn kind="outline" title={day ? 'সম্পাদনা' : 'রিপোর্ট লিখুন'} onPress={() => nav.go({ name: 'daily', date: sel })} />
          </Card>
        ) : null}

        <Group title={monthTitle(ym) + '-এর রিপোর্ট'}>
          <Row icon="book" title="বইয়ের ছকে মাসিক রিপোর্ট" sub="রিপোর্ট বইয়ের মতো পুরো ছক, পাঠানো ও সিগনেচার" onPress={() => nav.go({ name: 'table', ym })} />
          <Row icon="trend" tint="#7C3AED" title="একনজরে মাসিক রিপোর্ট" sub="মোট, গড় ও লক্ষ্যের সাথে তুলনা" onPress={() => nav.go({ name: 'summary', ym })} />
          <Row icon="target" tint="#0F766E" title="পরিকল্পনা বনাম অর্জন" sub="কোথায় পিছিয়ে, কতটা বাকি" onPress={() => nav.go({ name: 'progress', ym })} last />
        </Group>
      </ScrollView>
      </Rise>
    </View>
  );
}

function Legend({ style, text }: { style: object; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={[{ width: 12, height: 12, borderRadius: 4, borderWidth: 1 }, style, { borderRadius: 4 }]} />
      <Text style={st.legendText}>{text}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  lateDot: { position: 'absolute', top: 4, right: 5, width: 7, height: 7, borderRadius: 4, backgroundColor: '#8B5CF6', borderWidth: 1, borderColor: '#FFFFFF' },
  lateNote: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, backgroundColor: '#F5F0FF' },
  lateNoteText: { flex: 1, fontFamily: F.b5, fontSize: 13, color: '#5B21B6' },
  weekName: { width: `${100 / 7}%`, textAlign: 'center', fontFamily: F.b4, fontSize: 12, color: C.muted },
  cellWrap: { width: `${100 / 7}%`, padding: 2 },
  cell: { height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  cellText: { fontFamily: F.b6, fontSize: 15, color: C.navy },
  full: { backgroundColor: C.blue, borderColor: C.blue },
  partial: { backgroundColor: C.sky100, borderColor: C.sky, borderWidth: 1.5 },
  none: { backgroundColor: C.white, borderColor: C.line },
  today: { borderColor: C.navy, borderWidth: 2.5 },
  selected: { borderColor: C.amberLine, borderWidth: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6, paddingHorizontal: 4, paddingTop: 4 },
  legendText: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  h2: { fontFamily: F.h6, fontSize: 17, color: C.navy, lineHeight: 24 },
  tally: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.ground, borderRadius: 14, padding: 12, marginBottom: 4 },
  tallyTitle: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  track: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: C.lineSoft },
  trackFull: { backgroundColor: C.blue },
  trackPart: { backgroundColor: C.sky },
  pctBox: { alignItems: 'center', minWidth: 64 },
  pct: { fontFamily: F.h7, fontSize: 22, color: C.blue, lineHeight: 28 },
  pctSub: { fontFamily: F.b4, fontSize: 11.5, color: C.muted },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  badgeFull: { backgroundColor: C.blue },
  badgePart: { backgroundColor: C.sky100 },
  badgeNone: { backgroundColor: C.amberBg },
  badgeText: { fontFamily: F.b6, fontSize: 12, color: C.navy },
});
