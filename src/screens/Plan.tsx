import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addMonths, dateKey, monthTitle } from '../bn';
import { PLAN_SECTIONS } from '../forms';
import { Doc, planKey, useDoc, useStore } from '../store';
import { Accordion, Btn, FieldGrid, Header, Rise, s, Switcher, useTabSpace, useSaved } from '../ui';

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
    </ScrollView>
    </Rise>
  );
}
