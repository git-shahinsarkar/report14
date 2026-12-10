import React, { useEffect, useRef, useState } from 'react';
import { Animated, LayoutAnimation, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { WAQT_NAMES, WAQT_STATUS } from '../forms';
import { Icon } from '../icons';
import { FORCED, KAZA, NAMAZ_KEY, timeText, waqtRange, writeTime } from '../namaz';
import { useNav } from '../nav';
import { Doc, useDoc, useStore } from '../store';
import { C, F } from '../theme';
import { TimeWheel } from '../timewheel';
import { BottomBar, Btn, Card, CardTitle, Dialog, Header, Rise, s, useSaved } from '../ui';
import { syncNamazWidget, widgetInteractive, widgetSupported, widgetText } from '../namazWidget';
import { keep } from '../palette';
import { cleanupTones, JamaatCfg, realAlarms, useAlarms, WAQT_OF } from '../alarm';
import { ToneRow } from '../alarmUi';
import { bn } from '../bn';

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
                  <Text style={s.muted}>{widgetInteractive ? 'ফজর থেকে এশা — অ্যাপ না খুলেই চাপ দিয়ে নামাজের অবস্থা দিন' : 'ফজর থেকে এশা — অ্যাপ না খুলেই সময় দেখুন'}</Text>
                </View>
                <Switch value={widget} onValueChange={(x) => (x ? setAsk('on') : setWidget(false))} accessibilityLabel="নামাজের উইজেট" />
              </View>
            </Card>
          ) : null}

          <JamaatReminder times={times} />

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
        {widgetInteractive ? (
          <>
            <CirclePreview />
            <Text style={st.switchText}>ফোনের নোটিফিকেশন প্যানেলে (ওপর থেকে টেনে নামালে) পাঁচ ওয়াক্তের পাঁচটি ঘর থাকবে। ঘরে চাপ দিলেই অবস্থা বদলাবে — অ্যাপ খুলতে হবে না।</Text>
            <View style={st.steps}>
              {WAQT_STATUS.map((name, v) => (
                <View key={name} style={st.stepItem}>
                  <View style={[st.stepDot, LOOK[v].circle]} />
                  <Text style={st.stepText}>{name}</Text>
                  {v < 3 ? <Icon name="right" size={12} width={2.2} color={C.muted} /> : null}
                </View>
              ))}
            </View>
            <Text style={s.muted}>মসজিদের সময়ের বাইরে চাপ দিলে অ্যাপের মতোই আগে একাকী, তারপর কাজা, শেষে জোরপূর্বক জামায়াত। অ্যাপ খুললে সব দৈনিক রিপোর্টে নিজে থেকে বসে যায়।</Text>
          </>
        ) : (
          <>
            <WidgetPreview doc={{ ...(doc ?? {}), ...Object.fromEntries(times.flatMap(([a, b], i) => [['s' + i, writeTime(a)], ['e' + i, writeTime(b)]])) }} />
            <Text style={st.switchText}>ফোনের নোটিফিকেশন প্যানেলে (ওপর থেকে টেনে নামালে) সবসময় জামায়াতের সময় দেখা যাবে — বারবার অ্যাপে ঢুকতে হবে না। চাপ দিলে আজকের রিপোর্ট খুলবে।</Text>
          </>
        )}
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

/** উইজেটের ঘরের রং (ফোনের নোটিফিকেশনের মতোই — অ্যাপের ডার্ক মোডে বদলায় না) */
const LOOK = [
  { circle: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: keep('#9FB4C2') }, ink: keep('#0B2434'), label: keep('#4A6272') },
  { circle: { backgroundColor: keep('#0A6A94'), borderWidth: 1.5, borderColor: keep('#0A6A94') }, ink: keep('#FFFFFF'), label: keep('#0A6A94') },
  { circle: { backgroundColor: keep('#E1F4FC'), borderWidth: 1.5, borderColor: keep('#00B5F1') }, ink: keep('#0B2434'), label: keep('#0284C7') },
  { circle: { backgroundColor: keep('#FDEFD6'), borderWidth: 1.5, borderColor: keep('#B45309') }, ink: keep('#6B3D00'), label: keep('#B45309') },
];

/** নতুন উইজেটের নমুনা: পাঁচটি গোল ঘর; আসরের ঘরে যেন কেউ চাপ দিচ্ছে — অবস্থা একে একে বদলায় */
function CirclePreview() {
  const [step, setStep] = useState(0);
  const tap = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const id = setInterval(() => {
      tap.setValue(0);
      Animated.timing(tap, { toValue: 1, duration: 650, useNativeDriver: true }).start();
      setStep((n) => (n + 1) % 4);
    }, 1500);
    return () => clearInterval(id);
  }, [tap]);
  const states = [1, 1, step, 0, 0];
  const done = states.filter((v) => v === 1).length;
  const bn = '০১২৩৪৫';
  return (
    <View style={st.panel} accessible accessibilityLabel="উদাহরণ: নোটিফিকেশন প্যানেলে পাঁচ ওয়াক্তের ঘর, চাপ দিলে অবস্থা বদলায়">
      <View style={st.panelTop}>
        <Text style={st.panelClock}>{timeText(new Date().getHours() * 60 + new Date().getMinutes())}</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <View style={st.panelPill} /><View style={st.panelPill} /><View style={[st.panelPill, { width: 18 }]} />
        </View>
      </View>
      <View style={[st.noti, { gap: 10 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={st.notiIcon}><Icon name="namaz" size={13} width={2} color={keep('#FFFFFF')} /></View>
          <Text style={st.notiApp} numberOfLines={1}>ব্যক্তিগত রিপোর্ট · আজকের নামাজ · জামায়াত {bn[done]}/৫</Text>
        </View>
        <View style={st.circles}>
          {WAQT_NAMES.map((name, i) => {
            const v = states[i];
            return (
              <View key={name} style={st.cell}>
                <View style={[st.circle, LOOK[v].circle]}>
                  <Text style={[st.circleText, { color: LOOK[v].ink }]} numberOfLines={1}>{name}</Text>
                  {i === 2 ? (
                    <Animated.View
                      pointerEvents="none"
                      style={[st.tap, { opacity: tap.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.9, 0] }), transform: [{ scale: tap.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.35] }) }] }]}
                    />
                  ) : null}
                </View>
                <Text style={[st.cellLabel, { color: LOOK[v].label }]} numberOfLines={1}>{WAQT_STATUS[v]}</Text>
              </View>
            );
          })}
        </View>
      </View>
      <View style={[st.noti, { opacity: 0.35, paddingVertical: 10 }]}>
        <View style={{ height: 8, width: '55%', borderRadius: 4, backgroundColor: keep('#C9D6DE') }} />
      </View>
    </View>
  );
}

/** পুরনো ধরনের (শুধু লেখা) উইজেটের নমুনা — iOS ও নেটিভ অংশ ছাড়া বিল্ডে, পরের জামায়াত আলোকিত */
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
  panel: { borderRadius: 22, backgroundColor: keep('#1D2A33'), padding: 12, gap: 8 },
  panelTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4, paddingBottom: 2 },
  panelClock: { fontFamily: F.h6, fontSize: 15, color: keep('#FEFEFE') },
  panelPill: { width: 10, height: 10, borderRadius: 5, backgroundColor: keep('#8FA3B0') },
  noti: { borderRadius: 16, backgroundColor: keep('#F4F8FB'), padding: 12, gap: 3 },
  notiIcon: { width: 22, height: 22, borderRadius: 7, backgroundColor: keep('#0A6A94'), alignItems: 'center', justifyContent: 'center' },
  notiApp: { flex: 1, fontFamily: F.b5, fontSize: 11.5, color: keep('#4A6273') },
  notiTitle: { fontFamily: F.h6, fontSize: 14.5, color: keep('#0B2435'), marginTop: 4 },
  notiBody: { fontFamily: F.b4, fontSize: 12.5, lineHeight: 19, color: keep('#16384E') },
  circles: { flexDirection: 'row', justifyContent: 'space-between' },
  cell: { flex: 1, alignItems: 'center', gap: 5 },
  circle: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  circleText: { fontFamily: F.b6, fontSize: 11.5, lineHeight: 16 },
  cellLabel: { fontFamily: F.b5, fontSize: 11, lineHeight: 15 },
  tap: { position: 'absolute', width: 46, height: 46, borderRadius: 23, backgroundColor: keep('#0B2434'), opacity: 0 },
  steps: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  stepItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  stepDot: { width: 14, height: 14, borderRadius: 7 },
  stepText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  switchText: { flex: 1, fontFamily: F.b5, fontSize: 15, color: C.navy, lineHeight: 22 },
  line: { borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 60 },
  waqt: { width: 58, fontFamily: F.b6, fontSize: 15, color: C.navy },
  chip: { flex: 1, height: 44, borderRadius: 14, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.ground, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  chipOn: { backgroundColor: C.blue, borderColor: C.blue },
  pick: { height: 38, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  editTitle: { fontFamily: F.b6, fontSize: 14, color: C.blue },
  warn: { fontFamily: F.b5, fontSize: 13, color: C.amberText },
  dot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dotText: { fontFamily: F.b6, fontSize: 12, color: C.white, lineHeight: 16 },
});

/**
 * জামাতের রিমাইন্ডার: চালু থাকলে প্রতি ওয়াক্তে জামাতের কয়েক মিনিট আগে অ্যালার্ম বাজে, সাথে নোটিফিকেশন।
 * রিংটোন বদলানো যায় (ফোনের টোন / ফোনের রিংটোন / নিজের অডিও ফাইল)। সেটিং সঙ্গে সঙ্গে সংরক্ষিত হয়।
 */
function JamaatReminder({ times }: { times: [number, number][] }) {
  const al = useAlarms();
  const j = al.jamaat;
  const set = (p: Partial<JamaatCfg>) => {
    const next = { fajr: al.fajr, jamaat: { ...j, ...p } };
    cleanupTones({ fajr: al.fajr, jamaat: j }, next);
    al.save(next);
  };
  return (
    <Card style={{ gap: 12 }}>
      <View style={st.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={st.switchText}>জামাতের রিমাইন্ডার</Text>
          <Text style={s.muted}>{realAlarms ? 'জামাতের আগে অ্যালার্ম বাজবে, সাথে নোটিফিকেশন' : 'জামাতের আগে নোটিফিকেশন আসবে'}</Text>
        </View>
        <Switch
          value={j.on}
          onValueChange={(v) => {
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            set({ on: v });
          }}
          accessibilityLabel="জামাতের রিমাইন্ডার"
        />
      </View>
      {j.on ? (
        <>
          <View style={{ gap: 8 }}>
            <Text style={st.editTitle}>জামাতের কত আগে</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[0, 5, 10, 15, 20].map((m) => (
                <Pressable key={m} onPress={() => set({ before: m })} accessibilityRole="button" accessibilityState={{ selected: j.before === m }} style={[st.pick, j.before === m && st.chipOn]}>
                  <Text style={[st.chipText, j.before === m && { color: C.white }]}>{m ? bn(m) + ' মিনিট' : 'ঠিক সময়ে'}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <Text style={st.editTitle}>কোন ওয়াক্তে</Text>
            {WAQT_NAMES.map((name, i) => {
              const at = (times[i][0] - j.before + 1440) % 1440;
              return (
                <View key={name} style={[st.switchRow, { paddingVertical: 2 }]}>
                  <Text style={[st.waqt, { flex: 1 }]}>{name}</Text>
                  <Text style={s.muted}>{j.waqt[i] ? timeText(at) + '-এ বাজবে' : 'বন্ধ'}</Text>
                  <Switch value={j.waqt[i]} onValueChange={(v) => set({ waqt: j.waqt.map((x, k) => (k === i ? v : x)) })} accessibilityLabel={WAQT_OF[i] + ' জামাতের রিমাইন্ডার'} />
                </View>
              );
            })}
          </View>
          <ToneRow tone={j.tone} onChange={(t) => set({ tone: t })} />
          <View style={st.switchRow}>
            <Text style={[st.switchText, { flex: 1, fontSize: 14.5 }]}>কাঁপুনি</Text>
            <Switch value={j.vibrate} onValueChange={(v) => set({ vibrate: v })} accessibilityLabel="কাঁপুনি" />
          </View>
          <Text style={s.muted}>সময় ওপরের জামায়াতের সময় থেকে নেওয়া হয় (সংরক্ষণের পর)। রিমাইন্ডার প্রায় এক মিনিট বাজে; নোটিফিকেশন থেকে বন্ধ করা যায়।</Text>
        </>
      ) : null}
    </Card>
  );
}
