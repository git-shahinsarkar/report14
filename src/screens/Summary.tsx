import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { bn, daysInMonth, longDate, monthTitle } from '../bn';
import { summarize, summarySections } from '../calc';
import { Icon } from '../icons';
import { useNav } from '../nav';
import { Sign, useSigns } from '../sign';
import { Doc, extraKey, useDoc, useMonth, useStore } from '../store';
import { C, F } from '../theme';
import { Accordion, BottomBar, Btn, Card, FieldGrid, Header, Rise, s, SignText, StatGrid } from '../ui';

/** "দায়িত্বশীলের পরামর্শ ও স্বাক্ষর" ঘর: পাওয়া সিগনেচার ও পাশে QR বোতাম */
export function AdviceBox({ ym }: { ym: string }) {
  const nav = useNav();
  const { signs, signers } = useSigns();
  const list: Sign[] = signs.filter((x) => x.k === 'summary' && x.ym === ym);
  return (
    <View style={st.advice}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={[st.h3, { flex: 1 }]}>দায়িত্বশীলের পরামর্শ ও স্বাক্ষর</Text>
        <Pressable onPress={() => nav.go({ name: 'send', k: 'summary', ym })} accessibilityRole="button" accessibilityLabel="দায়িত্বশীলকে পাঠান" style={st.qrBtn}>
          <Icon name="send" size={20} width={2} />
        </Pressable>
        <Pressable onPress={() => nav.go({ name: 'qr', k: 'summary', ym })} accessibilityRole="button" accessibilityLabel="সিগনেচারের QR দেখান" style={st.qrBtn}>
          <Icon name="qr" size={22} width={2} />
        </Pressable>
      </View>
      {list.length === 0 ? <Text style={s.muted}>সামনে থাকলে QR বোতাম চেপে দায়িত্বশীলকে স্ক্যান করতে দিন; দূরে থাকলে পাঠানোর বোতাম চেপে রিপোর্ট পাঠান। তাঁর সিগনেচার ও পরামর্শ এখানে আসবে।</Text> : null}
      {list.map((x) => (
        <Pressable key={x.id} onPress={() => nav.go({ name: 'signer', code: x.signer })} accessibilityRole="button" accessibilityLabel={'সিগনেচার: ' + (signers[x.signer]?.name ?? '')} style={st.signRow}>
          {x.advice ? <Text style={st.adviceText}>{x.advice}</Text> : null}
          <SignText text={x.text} font={x.font} size={28} color={C.blue} />
          <Text style={s.muted}>{signers[x.signer]?.name ?? ''} · {longDate(x.date)} · {x.via === 'server' ? 'সার্ভারে যাচাই করা' : 'QR দিয়ে নেওয়া'}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function Summary({ ym }: { ym: string }) {
  const nav = useNav();
  const { saveDoc } = useStore();
  const days = useMonth(ym);
  const stored = useDoc(extraKey(ym));
  const [extra, setExtra] = useState<Doc | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({ quran: true, namaz: true });

  useEffect(() => {
    if (stored && extra === null) setExtra(stored);
  }, [stored, extra]);

  const sum = summarize(days ?? {});
  const sections = summarySections(sum);
  const values = extra ?? {};
  const total = daysInMonth(ym);

  const change = (k: string, v: string) => {
    const next = { ...values, [k]: v };
    setExtra(next);
    saveDoc(extraKey(ym), next);
  };

  return (
    <View style={s.screen}>
      <Header title="একনজরে মাসিক রিপোর্ট" subtitle={monthTitle(ym) + ' · দৈনিক রিপোর্ট থেকে নিজে হিসাব হয়'} onBack={nav.back} />
      <Rise>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text style={st.h2}>{bn(sum.reported)} দিন রিপোর্ট লেখা হয়েছে</Text>
            <Text style={s.muted}>মাসে {bn(total)} দিন</Text>
          </View>
          <View style={st.track}>
            <View style={{ width: `${(sum.full / total) * 100}%`, backgroundColor: C.blue }} />
            <View style={{ width: `${(sum.partial / total) * 100}%`, backgroundColor: C.sky }} />
          </View>
          <Text style={s.muted}>পূর্ণ {bn(sum.full)} দিন · আংশিক {bn(sum.partial)} দিন</Text>
        </Card>

        {sections.map((sec) => (
          <Accordion
            key={sec.id}
            icon={sec.icon}
            title={sec.title}
            sub={sec.headline}
            open={!!open[sec.id]}
            onToggle={() => setOpen((o) => ({ ...o, [sec.id]: !o[sec.id] }))}
          >
            {sec.stats.length > 0 ? <StatGrid stats={sec.stats} /> : null}
            {sec.fields.length > 0 ? (
              <>
                <Text style={s.muted}>নিচের ঘরগুলো মাস শেষে হাতে লিখুন</Text>
                <FieldGrid fields={sec.fields} values={values} onChange={change} />
              </>
            ) : null}
          </Accordion>
        ))}

        <AdviceBox ym={ym} />
      </ScrollView>
      </Rise>
      <BottomBar>
        <Btn title="বইয়ের ছকে একনজরে রিপোর্ট দেখুন" onPress={() => nav.go({ name: 'sheet', ym })} />
      </BottomBar>
    </View>
  );
}

const st = StyleSheet.create({
  h2: { fontFamily: F.h6, fontSize: 17, color: C.navy, lineHeight: 24 },
  h3: { fontFamily: F.h6, fontSize: 16, color: C.navy, lineHeight: 23 },
  track: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: C.sky100 },
  advice: { backgroundColor: C.white, borderRadius: 20, borderWidth: 1.5, borderColor: '#9DBDCD', borderStyle: 'dashed', padding: 16, gap: 8 },
  qrBtn: { width: 46, height: 46, borderRadius: 16, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  signRow: { gap: 2, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.lineSoft },
  adviceText: { fontFamily: F.b4, fontSize: 15, lineHeight: 24, color: C.navy },
});
