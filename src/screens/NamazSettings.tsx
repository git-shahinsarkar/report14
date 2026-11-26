import React, { useEffect, useState } from 'react';
import { LayoutAnimation, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { WAQT_NAMES } from '../forms';
import { Icon } from '../icons';
import { FORCED, KAZA, NAMAZ_KEY, timeText, waqtRange, writeTime } from '../namaz';
import { useNav } from '../nav';
import { Doc, useDoc, useStore } from '../store';
import { C, F } from '../theme';
import { TimeWheel } from '../timewheel';
import { BottomBar, Btn, Card, CardTitle, Header, Rise, s, useSaved } from '../ui';

type Times = [number, number][];

/** নামাজের সেটিং: মসজিদের জামায়াতের সময় (চাকা ঘুরিয়ে বা লিখে), আর সময়ের হিসাব চালু/বন্ধ */
export default function NamazSettings() {
  const nav = useNav();
  const { saveDoc } = useStore();
  const flash = useSaved();
  const doc = useDoc(NAMAZ_KEY);
  const [on, setOn] = useState(false);
  const [free, setFree] = useState(false);
  const [times, setTimes] = useState<Times | null>(null);
  const [edit, setEdit] = useState<{ i: number; end: boolean } | null>(null);

  useEffect(() => {
    if (!doc || times) return;
    setOn(doc.on === '1');
    setFree(doc.free === '1');
    setTimes([0, 1, 2, 3, 4].map((i) => waqtRange(doc, i)) as Times);
  }, [doc, times]);

  if (!times) return <View style={s.screen}><Header title="নামাজের সেটিং" onBack={nav.back} /></View>;

  const open = (i: number, end: boolean) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setEdit(edit && edit.i === i && edit.end === end ? null : { i, end });
  };
  const setTime = (i: number, end: boolean, min: number) =>
    setTimes((t) => t!.map((r, j) => (j === i ? (end ? [r[0], min] : [min, r[1]]) : r)) as Times);

  const save = async () => {
    const next: Doc = { on: on ? '1' : '', free: free ? '1' : '', fmt: '24' };
    times.forEach(([a, b], i) => {
      next['s' + i] = writeTime(a);
      next['e' + i] = writeTime(b);
    });
    await saveDoc(NAMAZ_KEY, next);
    flash('সেটিং সংরক্ষিত');
    nav.back();
  };

  return (
    <View style={s.screen}>
      <Header title="নামাজের সেটিং" subtitle="মসজিদের জামায়াতের সময়" onBack={nav.back} />
      <Rise>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          <Card>
            <View style={st.switchRow}>
              <Text style={st.switchText}>মসজিদের জামায়াতের সময় চালু</Text>
              <Switch value={on} onValueChange={(x) => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setOn(x); }} accessibilityLabel="মসজিদের জামায়াতের সময় চালু" />
            </View>
            <Text style={s.muted}>
              চালু থাকলে নির্ধারিত সময়ের ভেতরে টিক দিলে জামায়াত। সময়ের বাইরে জামায়াত দিলে সেটি "জোরপূর্বক জামায়াত" হিসেবে নামাজের আইকনে গোনা হয়।
            </Text>
          </Card>

          {on ? (
            <Card style={{ gap: 4 }}>
              <CardTitle icon="clock" title="জামায়াতের সময়" />
              <Text style={[s.muted, { marginBottom: 6 }]}>সময়ে চাপ দিন, তারপর চাকা ঘুরিয়ে, তীর চেপে বা সংখ্যা লিখে বদলান।</Text>
              {WAQT_NAMES.map((name, i) => (
                <View key={name} style={i < 4 && st.line}>
                  <View style={st.row}>
                    <Text style={st.waqt}>{name}</Text>
                    <TimeChip text={timeText(times[i][0])} on={edit?.i === i && !edit.end} label={name + ' শুরু'} onPress={() => open(i, false)} />
                    <Text style={s.muted}>থেকে</Text>
                    <TimeChip text={timeText(times[i][1])} on={edit?.i === i && edit.end} label={name + ' শেষ'} onPress={() => open(i, true)} />
                  </View>
                  {edit?.i === i ? (
                    <View style={{ gap: 8, paddingBottom: 12 }}>
                      <Text style={st.editTitle}>{name} · {edit.end ? 'শেষ' : 'শুরু'}</Text>
                      <TimeWheel value={times[i][edit.end ? 1 : 0]} onChange={(m) => setTime(i, edit.end, m)} />
                      {times[i][0] === times[i][1] ? <Text style={st.warn}>শুরু ও শেষ একই সময়। শেষের সময় একটু পরে দিন।</Text> : null}
                      <Btn kind="outline" title="ঠিক আছে" onPress={() => open(i, edit.end)} />
                    </View>
                  ) : null}
                </View>
              ))}
            </Card>
          ) : null}

          <Card>
            <View style={st.switchRow}>
              <Text style={st.switchText}>সময়ের হিসাব ছাড়াই যেকোনো সময় জামায়াত (জোরপূর্বক চিহ্ন দেখাবে না)</Text>
              <Switch value={free} onValueChange={setFree} accessibilityLabel="সময়ের হিসাব ছাড়াই জামায়াত" />
            </View>
          </Card>

          <Card style={{ gap: 10 }}>
            <CardTitle icon="namaz" title="চিহ্নগুলোর মানে" />
            <Legend color={FORCED} text="জোরপূর্বক জামায়াত কয়টি (সময়ের বাইরে জামায়াত)" />
            <Legend color={KAZA} text="কাজা কয়টি" />
            <Text style={s.muted}>দৈনিক রিপোর্টে নামাজের আইকন বা "নামাজ" লেখায় চাপ দিলে প্রতিটির কারণ লেখা যায়। কারণ না লিখলেও রিপোর্ট জমা দেওয়া যায়।</Text>
          </Card>
        </ScrollView>
      </Rise>
      <BottomBar>
        <Btn title="সেটিং সংরক্ষণ করুন" onPress={save} />
      </BottomBar>
    </View>
  );
}

function Legend({ color, text }: { color: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={[st.dot, { backgroundColor: color }]}><Text style={st.dotText}>১</Text></View>
      <Text style={[s.muted, { flex: 1, color: C.navy }]}>{text}</Text>
    </View>
  );
}

function TimeChip({ text, on, label, onPress }: { text: string; on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label + ': ' + text} style={[st.chip, on && st.chipOn]}>
      <Icon name="clock" size={15} width={2} color={on ? C.white : C.blue} />
      <Text style={[st.chipText, on && { color: C.white }]}>{text}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  switchText: { flex: 1, fontFamily: F.b5, fontSize: 15, color: C.navy, lineHeight: 22 },
  line: { borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 60 },
  waqt: { width: 58, fontFamily: F.b6, fontSize: 15, color: C.navy },
  chip: { flex: 1, height: 44, borderRadius: 14, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.ground, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  chipOn: { backgroundColor: C.blue, borderColor: C.blue },
  chipText: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  editTitle: { fontFamily: F.b6, fontSize: 14, color: C.blue },
  warn: { fontFamily: F.b5, fontSize: 13, color: C.amberText },
  dot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dotText: { fontFamily: F.b6, fontSize: 12, color: C.white, lineHeight: 16 },
});
