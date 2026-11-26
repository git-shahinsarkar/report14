import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bn } from '../bn';
import { YEAR_SECTIONS } from '../forms';
import { useNav } from '../nav';
import { Doc, useDoc, useStore, yearKey } from '../store';
import { C, F } from '../theme';
import { Accordion, Btn, FieldGrid, Header, Rise, s, Switcher, useSaved } from '../ui';

/** বার্ষিক পরিকল্পনা: সাল বদলে আগের বা পরের বছরের পরিকল্পনাও লেখা যায় */
export default function YearPlan() {
  const nav = useNav();
  const [year, setYear] = useState(new Date().getFullYear());
  return (
    <View style={s.screen}>
      <Header title="বার্ষিক পরিকল্পনা" onBack={nav.back}>
        <Switcher label={'সাল ' + bn(year)} onPrev={() => setYear(year - 1)} onNext={() => setYear(year + 1)} />
      </Header>
      <YearForm key={year} year={year} />
    </View>
  );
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
      </ScrollView>
    </Rise>
  );
}

const st = StyleSheet.create({
  meter: { backgroundColor: C.white, borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  meterTitle: { fontFamily: F.b6, fontSize: 14, color: C.navy, lineHeight: 20, marginBottom: 8 },
  track: { height: 8, borderRadius: 4, backgroundColor: C.sky100, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: C.blue },
});
