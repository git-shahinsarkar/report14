import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addMonths, dateKey, monthTitle } from '../bn';
import { PLAN_SECTIONS } from '../forms';
import { Icon } from '../icons';
import { useNav } from '../nav';
import { Doc, planKey, useDoc, useStore } from '../store';
import { C, F } from '../theme';
import { Accordion, Btn, FieldGrid, Header, Rise, s, Switcher, useGlass, useTabSpace, useSaved } from '../ui';

export default function Plan({ onBack }: { onBack?: () => void }) {
  const [ym, setYm] = useState(dateKey(new Date()).slice(0, 7));
  return (
    <View style={s.screen}>
      <Header title="মাসিক পরিকল্পনা" onBack={onBack}>
        <Switcher label={monthTitle(ym)} onPrev={() => setYm(addMonths(ym, -1))} onNext={() => setYm(addMonths(ym, 1))} pick={{ ym, onPick: setYm }} />
      </Header>
      <PlanForm key={ym} ym={ym} />
    </View>
  );
}

function PlanForm({ ym }: { ym: string }) {
  const tabSpace = useTabSpace();
  const insets = useSafeAreaInsets();
  const { saveDoc } = useStore();
  const flash = useSaved();
  const stored = useDoc(planKey(ym));
  const previous = useDoc(planKey(addMonths(ym, -1)));
  const [values, setValues] = useState<Doc | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({ quran: true });

  useEffect(() => {
    if (stored && values === null) setValues(stored);
  }, [stored, values]);

  const v = values ?? {};
  const change = (k: string, t: string) => {
    setValues({ ...v, [k]: t });
  };
  const hasPrevious = previous != null && Object.keys(previous).length > 0;

  return (
    <Rise>
    <ScrollView contentContainerStyle={[s.body, { paddingBottom: Math.max(tabSpace, insets.bottom + 28) }]} keyboardShouldPersistTaps="handled">
      {hasPrevious ? (
        <Btn
          kind="outline"
          title="গত মাসের পরিকল্পনা থেকে শুরু করুন"
          onPress={() => {
            setValues({ ...previous });
                  }}
        />
      ) : null}
      {PLAN_SECTIONS.map((sec) => (
        <Accordion
          key={sec.id}
          icon={sec.icon}
          title={sec.title}
          sub={sec.fields.map((f) => f.label).slice(0, 4).join(', ')}
          open={!!open[sec.id]}
          onToggle={() => setOpen((o) => ({ ...o, [sec.id]: !o[sec.id] }))}
        >
          <FieldGrid fields={sec.fields} values={v} onChange={change} />
        </Accordion>
      ))}
      <Btn
        title="পরিকল্পনা সংরক্ষণ করুন"
        onPress={async () => {
          await saveDoc(planKey(ym), v);
          flash();
        }}
      />
      <YearPlanLink />
    </ScrollView>
    </Rise>
  );
}

/** সবার নিচে বার্ষিক পরিকল্পনায় যাওয়ার আলাদা ধাঁচের কার্ড-বোতাম (সাধারণ বোতামের মতো নয়) */
function YearPlanLink() {
  const nav = useNav();
  const glass = useGlass();
  return (
    <Pressable
      onPress={() => nav.go({ name: 'yearPlan' })}
      accessibilityRole="button"
      accessibilityLabel="বার্ষিক পরিকল্পনা খুলুন"
      style={({ pressed }) => [st.year, glass && st.yearGlass, pressed && { transform: [{ scale: 0.98 }], opacity: 0.92 }]}
    >
      <View style={st.yearIcon}>
        <Icon name="year" size={22} width={2.1} color="#B7790A" />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.yearKicker}>পুরো বছর এক নজরে</Text>
        <Text style={st.yearTitle}>বার্ষিক পরিকল্পনা</Text>
        <Text style={st.yearSub}>বছরের লক্ষ্য ঠিক করুন, মাসে মাসে কতটা এগোল দেখুন</Text>
      </View>
      <View style={st.yearGo}>
        <Icon name="right" size={16} width={2.6} color={C.white} />
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  year: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 6, padding: 16, borderRadius: 22, backgroundColor: '#FFF7E6', borderWidth: 1.5, borderColor: '#F5D894', borderStyle: 'dashed' },
  yearGlass: { backgroundColor: 'rgba(255,244,219,0.72)' },
  yearIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#F5D894', alignItems: 'center', justifyContent: 'center' },
  yearKicker: { fontFamily: F.b6, fontSize: 12, color: '#B7790A' },
  yearTitle: { fontFamily: F.h7, fontSize: 17.5, color: C.navy, lineHeight: 25 },
  yearSub: { fontFamily: F.b4, fontSize: 12.5, color: C.muted, lineHeight: 18 },
  yearGo: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#D99A0B', alignItems: 'center', justifyContent: 'center' },
});
