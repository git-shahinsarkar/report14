import React, { useEffect, useRef, useState } from 'react';
import { Animated, LayoutAnimation, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { WAQT_NAMES } from '../forms';
import { Icon } from '../icons';
import { FORCED, KAZA, NAMAZ_KEY, timeText, waqtRange, writeTime } from '../namaz';
import { useNav } from '../nav';
import { Doc, useDoc, useStore } from '../store';
import { C, F } from '../theme';
import { TimeWheel } from '../timewheel';
import { BottomBar, Btn, Card, CardTitle, Dialog, Header, Rise, s, useSaved } from '../ui';
import { syncNamazWidget, widgetSupported, widgetText } from '../namazWidget';

type Times = [number, number][];

/** নামাজের সেটিং: মসজিদের জামায়াতের সময় (চাকা ঘুরিয়ে বা লিখে), আর সময়ের হিসাব চালু/বন্ধ */
export default function NamazSettings() {
  const nav = useNav();
  const { saveDoc } = useStore();
  const flash = useSaved();
  const doc = useDoc(NAMAZ_KEY);
  const [on, setOn] = useState(false);
  const [widget, setWidget] = useState(false);
  const [ask, setAsk] = useState<'on' | 'off' | null>(null);
  const [times, setTimes] = useState<Times | null>(null);
  const [edit, setEdit] = useState<{ i: number; end: boolean } | null>(null);

  useEffect(() => {
    if (!doc || times) return;
    setOn(doc.on === '1');
    setWidget(doc.widget === '1');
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
    const next: Doc = { on: on ? '1' : '', free: '', fmt: '24', widget: widget ? '1' : '' };
    times.forEach(([a, b], i) => {
      next['s' + i] = writeTime(a);
      next['e' + i] = writeTime(b);
    });
    await saveDoc(NAMAZ_KEY, next);
    // উইজেট চালু থাকলে নতুন সময়সহ নোটিফিকেশন প্যানেলে বসে, বন্ধ হলে সরে যায়
    syncNamazWidget(next).catch(() => {});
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
              <Switch
                value={on}
                onValueChange={(x) => {
                  LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                  setOn(x);
                  // চালু করলে উইজেট যোগ করবেন কি না, বন্ধ করলে উইজেটও বন্ধ করবেন কি না — জিজ্ঞেস করে
                  if (widgetSupported && x && !widget) setAsk('on');
                  if (widgetSupported && !x && widget) setAsk('off');
                }}
                accessibilityLabel="মসজিদের জামায়াতের সময় চালু"
              />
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

          {widgetSupported ? (
            <Card>
              <View style={st.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={st.switchText}>নোটিফিকেশন প্যানেলে নামাজের উইজেট</Text>
                  <Text style={s.muted}>ফজর থেকে এশা — অ্যাপ না খুলেই সময় দেখুন</Text>
                </View>
                <Switch value={widget} onValueChange={(x) => (x ? setAsk('on') : setWidget(false))} accessibilityLabel="নামাজের উইজেট" />
              </View>
            </Card>
          ) : null}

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

      <Dialog visible={ask === 'on'} onClose={() => setAsk(null)} title="নামাজের উইজেট যোগ করবেন?">
        <WidgetPreview doc={{ ...(doc ?? {}), ...Object.fromEntries(times.flatMap(([a, b], i) => [['s' + i, writeTime(a)], ['e' + i, writeTime(b)]])) }} />
        <Text style={st.switchText}>ফোনের নোটিফিকেশন প্যানেলে (ওপর থেকে টেনে নামালে) সবসময় জামায়াতের সময় দেখা যাবে — বারবার অ্যাপে ঢুকতে হবে না। চাপ দিলে আজকের রিপোর্ট খুলবে।</Text>
        <Btn title="হ্যাঁ, উইজেট যোগ করুন" icon="bell" onPress={() => { setWidget(true); setAsk(null); }} />
        <Btn kind="outline" title="না, থাক" onPress={() => setAsk(null)} />
        <Text style={[s.muted, { textAlign: 'center' }]}>নিচের "সেটিং সংরক্ষণ করুন" চাপলে কার্যকর হবে</Text>
      </Dialog>

      <Dialog visible={ask === 'off'} onClose={() => setAsk(null)} title="উইজেটও বন্ধ করবেন?">
        <Text style={st.switchText}>মসজিদের জামায়াতের সময় বন্ধ করছেন। নোটিফিকেশন প্যানেলের নামাজের উইজেটটিও সরিয়ে দেবেন?</Text>
        <Btn title="হ্যাঁ, উইজেট বন্ধ করুন" onPress={() => { setWidget(false); setAsk(null); }} />
        <Btn kind="outline" title="না, উইজেট থাকুক" onPress={() => setAsk(null)} />
      </Dialog>
    </View>
  );
}

/** নোটিফিকেশন প্যানেলে উইজেট দেখতে কেমন হবে — ছোট নমুনা, পরের জামায়াত আলোকিত */
function WidgetPreview({ doc }: { doc: Doc }) {
  const t = widgetText(doc);
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 900, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View style={st.panel} accessible accessibilityLabel={'উদাহরণ: ' + t.title + '। ' + t.body}>
      <View style={st.panelTop}>
        <Text style={st.panelClock}>{timeText(new Date().getHours() * 60 + new Date().getMinutes())}</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <View style={st.panelPill} /><View style={st.panelPill} /><View style={[st.panelPill, { width: 18 }]} />
        </View>
      </View>
      <Animated.View style={[st.noti, { transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.015] }) }] }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={st.notiIcon}><Icon name="namaz" size={14} width={2} color="#FFFFFF" /></View>
          <Text style={st.notiApp}>ব্যক্তিগত রিপোর্ট · এখন</Text>
        </View>
        <Text style={st.notiTitle} numberOfLines={1}>{t.title}</Text>
        <Text style={st.notiBody} numberOfLines={2}>{t.body}</Text>
      </Animated.View>
      <View style={[st.noti, { opacity: 0.35, paddingVertical: 10 }]}>
        <View style={{ height: 8, width: '55%', borderRadius: 4, backgroundColor: '#C9D6DE' }} />
      </View>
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
  panel: { borderRadius: 22, backgroundColor: '#1D2A33', padding: 12, gap: 8 },
  panelTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4, paddingBottom: 2 },
  panelClock: { fontFamily: F.h6, fontSize: 15, color: '#FEFEFE' },
  panelPill: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#8FA3B0' },
  noti: { borderRadius: 16, backgroundColor: '#F4F8FB', padding: 12, gap: 3 },
  notiIcon: { width: 22, height: 22, borderRadius: 7, backgroundColor: '#0A6A94', alignItems: 'center', justifyContent: 'center' },
  notiApp: { fontFamily: F.b5, fontSize: 11.5, color: '#4A6273' },
  notiTitle: { fontFamily: F.h6, fontSize: 14.5, color: '#0B2435', marginTop: 4 },
  notiBody: { fontFamily: F.b4, fontSize: 12.5, lineHeight: 19, color: '#16384E' },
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
