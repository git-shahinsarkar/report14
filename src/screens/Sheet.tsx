import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { addMonths, bn, dateKey, daysInMonth, monthTitle, num } from '../bn';
import { summarize, summarySections, SummarySection } from '../calc';
import { CONTACT_FIELDS, PLAN_SECTIONS } from '../forms';
import { Icon } from '../icons';
import { Remote, useNav } from '../nav';
import { Doc, extraKey, planKey, PROFILE_KEY, useDoc, useMonth } from '../store';
import { C, F } from '../theme';
import { Header, HeaderBtn, Rise, s, Switcher } from '../ui';
import { AdviceBox } from './Summary';

/**
 * একনজরে মাসিক রিপোর্ট (বইয়ের ছকে) — বইয়ের পাতার সব ঘর, তবে স্মার্টভাবে:
 * ওপরে মাসের মূল সংখ্যা ও পরিকল্পনা পূরণের হার, প্রতিটি অংশে লক্ষ্যের সঙ্গে তুলনার দাগ,
 * তিলাওয়াতের দৈনিক ছোট চার্ট, নামাজের ভাগ, যোগাযোগের শ্রেণিভিত্তিক দাগ, আর হাতে লেখা ঘরগুলো।
 * remote দিলে অন্যের পাঠানো রিপোর্ট দেখায় (শুধু দেখার জন্য, পরিকল্পনা ছাড়া)।
 */

const DIGITS = '০১২৩৪৫৬৭৮৯';
/** bn() দিয়ে লেখা সংখ্যা আবার সংখ্যায় */
const toNum = (v: string) => {
  const n = parseFloat(v.replace(/[০-৯]/g, (d) => String(DIGITS.indexOf(d))));
  return Number.isFinite(n) ? n : 0;
};
const pctText = (x: number) => bn(Math.round(x * 100)) + '%';

/** প্রতিটি অংশের হিসাবের ঘর (ক্রমে) ↔ মাসিক পরিকল্পনার কোন ঘর; '-' দিয়ে শুরু = কম হলেই ভালো */
const CONTACT_PLAN = Object.fromEntries(
  CONTACT_FIELDS.map((f) => [f.label, (PLAN_SECTIONS.find((x) => x.id === 'contact')?.fields ?? []).find((p) => p.label === f.label)?.k ?? null])
);
const TARGETS: Record<string, (string | null)[]> = {
  quran: ['q_days', 'q_til', 'q_taf'],
  hadis: ['h_days', 'h_avg'],
  lit: ['l_pages', 'l_syl', 'l_oth'],
  text: ['t_days', 't_avg', 't_cls', 't_att'],
  contact: CONTACT_FIELDS.map((f) => CONTACT_PLAN[f.label]),
  org: ['o_days', 'o_avg', 'o_ddays', 'o_davg', 'o_odays', 'o_oavg'],
  time: ['s_days', '-s_avg', 'sl_days', 'sl_avg'],
  misc: ['m_self', 'm_body', 'm_paper'],
};

const LOOK: Record<string, { color: string; bg: string }> = {
  quran: { color: '#0F766E', bg: '#CCFBF1' },
  hadis: { color: '#7C3AED', bg: '#EDE9FE' },
  namaz: { color: '#15803D', bg: '#DCFCE7' },
  lit: { color: '#B45309', bg: '#FEF3C7' },
  text: { color: '#1D4ED8', bg: '#DBEAFE' },
  contact: { color: '#BE185D', bg: '#FCE7F3' },
  org: { color: '#0A6A94', bg: '#E1F4FC' },
  time: { color: '#475569', bg: '#E2E8F0' },
  dist: { color: '#C2410C', bg: '#FFEDD5' },
  growth: { color: '#047857', bg: '#D1FAE5' },
  bait: { color: '#A16207', bg: '#FEF9C3' },
  misc: { color: '#334155', bg: '#F1F5F9' },
};

type Metric = { label: string; value: string; got: number; target: number; ratio: number | null; inverse: boolean; warn?: boolean };

function metrics(sec: SummarySection, plan: Doc | null): Metric[] {
  const keys = TARGETS[sec.id] ?? [];
  return sec.stats.map((x, i) => {
    const raw = keys[i] ?? null;
    const inverse = !!raw && raw.startsWith('-');
    const key = raw ? raw.replace(/^-/, '') : null;
    const target = plan && key ? num(plan[key]) : 0;
    const got = toNum(x.value);
    const ratio = target > 0 ? (inverse ? (got <= target ? 1 : target / Math.max(got, 0.01)) : Math.min(1, got / target)) : null;
    return { label: x.label, value: x.value, got, target, ratio, inverse, warn: x.warn };
  });
}

function Ring({ value, size = 84, color }: { value: number; size?: number; color: string }) {
  const r = (size - 10) / 2;
  const len = 2 * Math.PI * r;
  return (
    <Svg width={size} height={size}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.16)" strokeWidth={8} fill="none" />
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={8} fill="none" strokeLinecap="round" strokeDasharray={`${len * Math.min(1, value)} ${len}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </Svg>
  );
}

function Bar({ ratio, color }: { ratio: number; color: string }) {
  return (
    <View style={st.bar}>
      <View style={[st.barFill, { width: `${Math.max(3, ratio * 100)}%`, backgroundColor: color }]} />
    </View>
  );
}

export default function Sheet({ ym: first, remote }: { ym: string; remote?: Remote }) {
  const thisYm = dateKey(new Date()).slice(0, 7);
  const [ym, setYm] = useState(first);
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const localDays = useMonth(ym);
  const localExtra = useDoc(extraKey(ym)) ?? {};
  const localPlan = useDoc(planKey(ym));
  const localProfile = useDoc(PROFILE_KEY) ?? {};
  const days = (remote ? remote.days : localDays) ?? {};
  const extra = remote ? remote.extra : localExtra;
  const plan = remote ? null : localPlan && Object.keys(localPlan).length ? localPlan : null;
  const profile = remote ? { name: remote.name } : localProfile;
  const sum = summarize(days);
  const sections = summarySections(sum);

  const today = dateKey(new Date());
  const total = daysInMonth(ym);
  const elapsed = ym === today.slice(0, 7) ? Number(today.slice(8)) : ym < today.slice(0, 7) ? total : 0;
  const waqt = sum.jamaat + sum.alone + sum.kaza;
  const jamPct = waqt ? sum.jamaat / waqt : 0;

  const all = sections.map((sec) => ({ sec, m: metrics(sec, plan) }));
  const rated = all.flatMap((x) => x.m).filter((m) => m.ratio != null) as (Metric & { ratio: number })[];
  // নামাজ: "প্রতি ওয়াক্ত জামায়াতে" লক্ষ্য থাকলে জামায়াতের হারও পরিকল্পনা পূরণে গোনা হয়
  if (plan?.n_jam === '1' && waqt) rated.push({ label: 'জামায়াত', value: '', got: sum.jamaat, target: waqt, ratio: jamPct, inverse: false });
  const score = rated.length ? rated.reduce((a, m) => a + m.ratio, 0) / rated.length : null;
  const behind = rated.filter((m) => m.ratio < 0.6 && m.label !== 'জামায়াত').sort((a, b) => a.ratio - b.ratio).slice(0, 2);

  const dates = Array.from({ length: total }, (_, i) => ym + '-' + (i < 9 ? '0' + (i + 1) : i + 1));
  const til = dates.map((d) => days[d]?.v.til || 0);
  const tilMax = Math.max(1, ...til);
  const contacts = CONTACT_FIELDS.map((f) => ({ label: f.label, n: sum.contacts[f.k] ?? 0 })).filter((c) => c.n > 0).sort((a, b) => b.n - a.n);
  const cMax = Math.max(1, ...contacts.map((c) => c.n));

  return (
    <View style={s.screen}>
      <Header
        title="একনজরে মাসিক রিপোর্ট"
        subtitle={(remote ? monthTitle(ym) + ' · ' : '') + 'বইয়ের ছকে'}
        onBack={nav.back}
        right={
          remote ? undefined : (
            <View style={{ flexDirection: 'row' }}>
              <HeaderBtn icon="send" label="দায়িত্বশীলকে পাঠান" onPress={() => nav.go({ name: 'send', k: 'summary', ym })} />
              <HeaderBtn icon="qr" label="সিগনেচারের QR দেখান" onPress={() => nav.go({ name: 'qr', k: 'summary', ym })} />
            </View>
          )
        }
      >
        {remote ? null : (
          <Switcher label={monthTitle(ym)} onPrev={() => setYm(addMonths(ym, -1))} onNext={() => setYm(addMonths(ym, 1))} nextDisabled={ym >= thisYm} pick={{ ym, maxYm: thisYm, onPick: setYm }} />
        )}
      </Header>
      <Rise>
        <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: Math.max(insets.bottom, 16) + 16 }}>
          {/* প্রচ্ছদ */}
          <View style={st.cover}>
            <View pointerEvents="none" style={st.coverGlow} />
            <Text style={st.bismillah}>বিসমিল্লাহির রাহমানির রাহিম</Text>
            <Text style={st.title}>একনজরে মাসিক রিপোর্ট</Text>
            <View style={st.metaRow}>
              <View style={st.metaChip}><Icon name="calendar" size={14} width={2} color={C.sky} /><Text style={st.metaText}>{monthTitle(ym)}</Text></View>
              {profile.name ? <View style={st.metaChip}><Icon name="user" size={14} width={2} color={C.sky} /><Text style={st.metaText} numberOfLines={1}>{profile.name}</Text></View> : null}
            </View>
            <View style={st.coverRow}>
              <View style={{ width: 84, height: 84 }}>
                <Ring value={score ?? (elapsed ? sum.reported / elapsed : 0)} color={score != null ? '#34D399' : C.sky} />
                <View style={st.ringIn}>
                  <Text style={st.ringNum}>{score != null ? pctText(score) : bn(sum.reported)}</Text>
                  <Text style={st.ringLbl}>{score != null ? 'লক্ষ্য পূরণ' : 'দিন লেখা'}</Text>
                </View>
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={st.coverLine}>{bn(sum.reported)}/{bn(elapsed || total)} দিন রিপোর্ট · পূর্ণ {bn(sum.full)} দিন</Text>
                {score != null ? (
                  <Text style={st.coverSub}>{bn(rated.length)}টি লক্ষ্যের গড় অর্জন{behind.length ? ' · পিছিয়ে: ' + behind.map((b) => b.label).join(', ') : ''}</Text>
                ) : (
                  <Text style={st.coverSub}>{remote ? 'পাঠানো রিপোর্ট' : 'মাসিক পরিকল্পনা লিখলে এখানে লক্ষ্য পূরণের হার দেখাবে'}</Text>
                )}
              </View>
            </View>
            <View style={st.kpis}>
              {[
                { n: waqt ? pctText(jamPct) : '—', l: 'জামায়াতে নামাজ' },
                { n: bn(sum.tilAvg), l: 'গড় আয়াত' },
                { n: bn(sum.litTotal), l: 'পৃষ্ঠা পড়া' },
                { n: bn(sum.contactTotal), l: 'জন যোগাযোগ' },
              ].map((k) => (
                <View key={k.l} style={st.kpi}>
                  <Text style={st.kpiNum}>{k.n}</Text>
                  <Text style={st.kpiLbl}>{k.l}</Text>
                </View>
              ))}
            </View>
          </View>

          {all.map(({ sec, m }) => {
            const look = LOOK[sec.id] ?? LOOK.misc;
            const written = sec.fields.filter((f) => (extra[f.k] ?? '').trim() !== '');
            return (
              <View key={sec.id} style={st.block}>
                <View style={st.blockHead}>
                  <View style={[st.blockIcon, { backgroundColor: look.bg }]}>
                    <Icon name={sec.icon} size={18} width={2} color={look.color} />
                  </View>
                  <Text style={st.blockTitle}>{sec.title}</Text>
                  <Text style={[st.blockHeadline, { color: look.color }]} numberOfLines={1}>{sec.headline}</Text>
                </View>

                {m.length ? (
                  <View style={st.grid}>
                    {m.map((x, i) => (
                      <View key={x.label + i} style={st.cellWrap}>
                        <View style={[st.cell, x.warn && x.got > 0 && { backgroundColor: '#FFF1F2' }]}>
                          <Text style={[st.cellValue, x.warn && x.got > 0 && { color: '#BE123C' }]}>{x.value || '০'}</Text>
                          <Text style={st.cellLabel} numberOfLines={2}>{x.label}</Text>
                          {x.ratio != null ? (
                            <View style={{ gap: 3, marginTop: 4 }}>
                              <Bar ratio={x.ratio} color={x.ratio >= 1 ? '#16A34A' : x.ratio >= 0.6 ? look.color : '#DC2626'} />
                              <Text style={st.target}>{x.inverse ? 'সীমা ' : 'লক্ষ্য '}{bn(x.target)} · {pctText(x.ratio)}</Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}

                {sec.id === 'quran' && sum.qDays > 0 ? (
                  <View style={st.chart}>
                    <Text style={st.chartTitle}>প্রতিদিনের তিলাওয়াত (আয়াত)</Text>
                    <View style={st.bars}>
                      {til.map((v, i) => (
                        <View key={i} style={st.barCol}>
                          <View style={[st.barStick, { height: `${(v / tilMax) * 100}%`, backgroundColor: v ? look.color : 'transparent' }]} />
                        </View>
                      ))}
                    </View>
                    <View style={st.axis}>
                      <Text style={st.axisText}>১</Text>
                      <Text style={st.axisText}>সর্বোচ্চ {bn(tilMax)}</Text>
                      <Text style={st.axisText}>{bn(total)}</Text>
                    </View>
                  </View>
                ) : null}

                {sec.id === 'namaz' && waqt ? (
                  <View style={st.chart}>
                    <View style={st.stack}>
                      <View style={{ flex: sum.jamaat, backgroundColor: '#16A34A' }} />
                      <View style={{ flex: sum.alone, backgroundColor: '#6366F1' }} />
                      <View style={{ flex: sum.kaza, backgroundColor: '#E11D48' }} />
                    </View>
                    <View style={st.legend}>
                      {[
                        ['জামায়াত', sum.jamaat, '#16A34A'],
                        ['একাকী', sum.alone, '#6366F1'],
                        ['কাযা', sum.kaza, '#E11D48'],
                      ].map(([l, n, c]) => (
                        <View key={l as string} style={st.legendItem}>
                          <View style={[st.legendDot, { backgroundColor: c as string }]} />
                          <Text style={st.legendText}>{l} {bn(n as number)}</Text>
                        </View>
                      ))}
                    </View>
                    {plan?.n_jam === '1' ? <Text style={st.target}>লক্ষ্য: প্রতি ওয়াক্ত জামায়াতে · অর্জন {pctText(jamPct)}</Text> : null}
                  </View>
                ) : null}

                {sec.id === 'contact' && contacts.length ? (
                  <View style={[st.chart, { gap: 6 }]}>
                    {contacts.map((c) => (
                      <View key={c.label} style={st.hRow}>
                        <Text style={st.hLabel} numberOfLines={1}>{c.label}</Text>
                        <View style={{ flex: 1 }}><Bar ratio={c.n / cMax} color={look.color} /></View>
                        <Text style={st.hNum}>{bn(c.n)}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {sec.fields.length ? (
                  <View style={st.manual}>
                    <Text style={st.manualHead}>হাতে লেখা ঘর · {bn(written.length)}/{bn(sec.fields.length)}</Text>
                    {sec.fields.map((f) => {
                      const v = extra[f.k] === '1' && f.check ? 'হ্যাঁ' : (extra[f.k] ?? '').trim();
                      return (
                        <View key={f.k} style={st.manualRow}>
                          <Text style={st.manualLabel}>{f.label}</Text>
                          <Text style={[st.manualValue, !v && { color: '#A9BCC8' }]}>{v ? bn(v) : '—'}</Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          })}
          {remote ? null : <AdviceBox ym={ym} />}
        </ScrollView>
      </Rise>
    </View>
  );
}

const st = StyleSheet.create({
  cover: { backgroundColor: C.navy, borderRadius: 24, padding: 16, gap: 12, overflow: 'hidden' },
  coverGlow: { position: 'absolute', width: 240, height: 240, borderRadius: 120, backgroundColor: C.blue, opacity: 0.35, top: -110, right: -80 },
  bismillah: { fontFamily: F.b4, fontSize: 12, color: C.onNavy, textAlign: 'center' },
  title: { fontFamily: F.h7, fontSize: 21, color: C.white, textAlign: 'center', lineHeight: 28, marginTop: -6 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 12, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.1)', maxWidth: '70%' },
  metaText: { fontFamily: F.b5, fontSize: 13, color: C.white },
  coverRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  ringIn: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  ringNum: { fontFamily: F.h7, fontSize: 19, color: C.white, lineHeight: 24 },
  ringLbl: { fontFamily: F.b4, fontSize: 10.5, color: C.onNavy, lineHeight: 14 },
  coverLine: { fontFamily: F.b6, fontSize: 14, color: C.white, lineHeight: 20 },
  coverSub: { fontFamily: F.b4, fontSize: 12.5, color: C.onNavy, lineHeight: 19 },
  kpis: { flexDirection: 'row', gap: 6 },
  kpi: { flex: 1, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 14, paddingVertical: 8, alignItems: 'center' },
  kpiNum: { fontFamily: F.h7, fontSize: 17, color: C.white, lineHeight: 22 },
  kpiLbl: { fontFamily: F.b4, fontSize: 10.5, color: C.onNavy, lineHeight: 14, textAlign: 'center' },
  block: { backgroundColor: C.white, borderRadius: 20, padding: 12, gap: 10, borderWidth: 1, borderColor: C.lineSoft },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  blockIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  blockTitle: { fontFamily: F.h6, fontSize: 16, color: C.navy, lineHeight: 22 },
  blockHeadline: { flex: 1, textAlign: 'right', fontFamily: F.b6, fontSize: 12.5, lineHeight: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -3 },
  cellWrap: { width: '50%', padding: 3 },
  cell: { backgroundColor: C.ground, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, minHeight: 68 },
  cellValue: { fontFamily: F.h7, fontSize: 20, color: C.navy, lineHeight: 26 },
  cellLabel: { fontFamily: F.b4, fontSize: 12, color: C.muted, lineHeight: 17 },
  bar: { height: 5, borderRadius: 3, backgroundColor: C.lineSoft, overflow: 'hidden' },
  barFill: { height: 5, borderRadius: 3 },
  target: { fontFamily: F.b5, fontSize: 11, color: C.muted, lineHeight: 15 },
  chart: { backgroundColor: C.ground, borderRadius: 14, padding: 10, gap: 8 },
  chartTitle: { fontFamily: F.b6, fontSize: 12, color: C.navy, lineHeight: 17 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: 54, gap: 2 },
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end', backgroundColor: 'rgba(11,36,52,0.04)', borderRadius: 2 },
  barStick: { width: '100%', borderRadius: 2, minHeight: 0 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  axisText: { fontFamily: F.b4, fontSize: 10.5, color: C.muted },
  stack: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { fontFamily: F.b5, fontSize: 12.5, color: C.navy },
  hRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hLabel: { width: 86, fontFamily: F.b5, fontSize: 12.5, color: C.navy },
  hNum: { width: 26, textAlign: 'right', fontFamily: F.b6, fontSize: 13, color: C.navy },
  manual: { borderTopWidth: 1, borderTopColor: C.lineSoft, paddingTop: 8, gap: 2 },
  manualHead: { fontFamily: F.b6, fontSize: 12, color: C.muted, lineHeight: 18, marginBottom: 2 },
  manualRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.lineSoft },
  manualLabel: { flex: 1, fontFamily: F.b4, fontSize: 13, color: C.muted, lineHeight: 19 },
  manualValue: { maxWidth: '55%', textAlign: 'right', fontFamily: F.b6, fontSize: 13.5, color: C.navy, lineHeight: 19 },
});
