import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bn } from '../bn';
import { YEAR_SECTIONS } from '../forms';
import { useNav } from '../nav';
import { Doc, useDoc, useStore, yearKey } from '../store';
import { C, F } from '../theme';
import { Accordion, Btn, FieldGrid, Header, HeaderBtn, Rise, s, Switcher, useSaved } from '../ui';
import { Icon } from '../icons';

/** বার্ষিক পরিকল্পনা: সাল বদলে আগের বা পরের বছরের পরিকল্পনাও লেখা যায় */
export default function YearPlan() {
  const nav = useNav();
  const [year, setYear] = useState(new Date().getFullYear());
  return (
    <View style={s.screen}>
      <Header title="বার্ষিক পরিকল্পনা" onBack={nav.back} right={<StatsBtn year={year} />}>
        <Switcher label={'সাল ' + bn(year)} onPrev={() => setYear(year - 1)} onNext={() => setYear(year + 1)} />
      </Header>
      <YearForm key={year} year={year} />
    </View>
  );
}

/** পরিকল্পনা সংরক্ষিত থাকলে ওপরে বিশ্লেষণের আইকন */
function StatsBtn({ year }: { year: number }) {
  const nav = useNav();
  const stored = useDoc(yearKey(year));
  const saved = !!stored && Object.values(stored).some((v) => (v ?? '').trim() !== '');
  return saved ? <HeaderBtn icon="trend" label="পরিকল্পনা বনাম অর্জন বিশ্লেষণ" onPress={() => nav.go({ name: 'yearStats', year })} /> : null;
}

function YearForm({ year }: { year: number }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { saveDoc } = useStore();
  const flash = useSaved();
  const stored = useDoc(yearKey(year));
  const [plan, setPlan] = useState<Doc | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({ [YEAR_SECTIONS[0]?.id ?? '']: true });
  useEffect(() => {
    if (stored && plan === null) setPlan(stored);
  }, [stored, plan]);
  const y = plan ?? {};
  const filled = YEAR_SECTIONS.reduce((a, sec) => a + sec.fields.filter((f) => (y[f.k] ?? '').trim() !== '').length, 0);
  const total = YEAR_SECTIONS.reduce((a, sec) => a + sec.fields.length, 0);

  return (
    <Rise>
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]} keyboardShouldPersistTaps="handled">
        <View style={st.meter}>
          <View style={{ flex: 1 }}>
            <Text style={st.meterTitle}>{bn(filled)}/{bn(total)} ঘর লেখা হয়েছে</Text>
            <View style={st.track}>
              <View style={[st.fill, { width: `${total ? (filled / total) * 100 : 0}%` }]} />
            </View>
          </View>
        </View>
        {YEAR_SECTIONS.map((sec) => {
          const n = sec.fields.filter((f) => (y[f.k] ?? '').trim() !== '').length;
          return (
            <Accordion
              key={sec.id}
              icon={sec.icon}
              title={sec.title}
              sub={n ? bn(n) + '/' + bn(sec.fields.length) + ' ঘর লেখা' : sec.fields.map((f) => f.label).slice(0, 3).join(', ')}
              open={!!open[sec.id]}
              onToggle={() => setOpen((o) => ({ ...o, [sec.id]: !o[sec.id] }))}
            >
              <FieldGrid fields={sec.fields} values={y} onChange={(k, t) => setPlan({ ...y, [k]: t })} />
            </Accordion>
          );
        })}
        <Btn
          title="বার্ষিক পরিকল্পনা সংরক্ষণ করুন"
          onPress={async () => {
            await saveDoc(yearKey(year), y);
            flash();
            nav.back();
          }}
        />
        <Pressable onPress={() => nav.go({ name: 'yearStats', year })} accessibilityRole="button" style={({ pressed }) => [st.statsBtn, pressed && { opacity: 0.9 }]}>
          <View style={st.statsIcon}><Icon name="trend" size={22} width={2.2} color="#FFFFFF" /></View>
          <View style={{ flex: 1 }}>
            <Text style={st.statsTitle}>বার্ষিক পরিকল্পনা বনাম অর্জন</Text>
            <Text style={st.statsSub}>প্রতিটি লক্ষ্যের বিশ্লেষণ, পরিসংখ্যান ও শেয়ার</Text>
          </View>
          <Icon name="right" size={18} width={2.2} color="#B9DDEE" />
        </Pressable>
      </ScrollView>
    </Rise>
  );
}

const st = StyleSheet.create({
  statsBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 20, backgroundColor: '#0C2536' },
  statsIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#00B5F1', alignItems: 'center', justifyContent: 'center' },
  statsTitle: { fontFamily: F.h6, fontSize: 16, color: '#FEFEFE' },
  statsSub: { fontFamily: F.b4, fontSize: 13, color: '#B9DDEE' },
  meter: { backgroundColor: C.white, borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  meterTitle: { fontFamily: F.b6, fontSize: 14, color: C.navy, lineHeight: 20, marginBottom: 8 },
  track: { height: 8, borderRadius: 4, backgroundColor: C.sky100, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: C.blue },
});
