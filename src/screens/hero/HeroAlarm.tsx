import React, { useEffect, useState } from 'react';
import { LayoutAnimation, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { bn } from '../../bn';
import { Icon } from '../../icons';
import { timeText, waqtRange } from '../../namaz';
import { useNav } from '../../nav';
import { useDoc } from '../../store';
import { C, F } from '../../theme';
import { TimeWheel } from '../../timewheel';
import { Btn, Card, Header, Notice, s, useToast } from '../../ui';
import { canExact, cleanupTones, DEFAULT_TONE, FajrAlarm, nextAlarmText, newAlarmId, openExactSettings, realAlarms, useAlarms, daysText } from '../../alarm';
import { DayPicker, ToneRow } from '../../alarmUi';
import { Chip, H, HeroIcon, hs } from './parts';

/**
 * ফজর অ্যালার্ম: একাধিক অ্যালার্ম, চাকা ঘুরিয়ে সময় (নামাজের সেটিংয়ের মতো), সপ্তাহের দিন, নাম, রিংটোন
 * (ফোনের টোন / ফোনের রিংটোন / নিজের অডিও), কাঁপুনি ও স্নুজ।
 */
export default function HeroAlarm() {
  const nav = useNav();
  const toast = useToast();
  const namaz = useDoc('namaz');
  const state = useAlarms();
  const [edit, setEdit] = useState<FajrAlarm | null>(null);
  const [exact, setExact] = useState(true);
  useEffect(() => {
    setExact(canExact());
  }, []);

  const fajrStart = waqtRange(namaz ?? {}, 0)[0];
  const add = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setEdit({ id: newAlarmId(), at: Math.max(0, fajrStart - 20), on: true, days: [], label: '', tone: DEFAULT_TONE, vibrate: true, snooze: 5 });
  };
  const persist = async (list: FajrAlarm[]) => {
    const next = { fajr: list, jamaat: state.jamaat };
    cleanupTones({ fajr: state.fajr, jamaat: state.jamaat }, next);
    await state.save(next);
  };
  const saveEdit = async () => {
    if (!edit) return;
    const others = state.fajr.filter((a) => a.id !== edit.id);
    if (others.length >= 12) return toast('সর্বোচ্চ ১২টি অ্যালার্ম রাখা যায়');
    await persist([...others, { ...edit, on: true }].sort((a, b) => a.at - b.at));
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setEdit(null);
    toast('অ্যালার্ম বসানো হয়েছে · ' + nextAlarmText([{ ...edit, on: true }]));
  };
  const remove = async (id: string) => {
    await persist(state.fajr.filter((a) => a.id !== id));
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setEdit(null);
  };
  const toggle = (a: FajrAlarm, on: boolean) => persist(state.fajr.map((x) => (x.id === a.id ? { ...x, on } : x)));

  const onList = state.fajr.filter((a) => a.on);
  const isNew = edit != null && !state.fajr.some((a) => a.id === edit.id);
  return (
    <View style={{ flex: 1 }}>
      <Header title="ফজর অ্যালার্ম" subtitle={onList.length ? 'পরের অ্যালার্ম: ' + nextAlarmText(onList) : 'রিজালুল ফজর'} onBack={nav.back} />
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: 40 }]} keyboardShouldPersistTaps="handled">
        {!realAlarms ? <Notice tone="info" text="এই ফোনে সাধারণ নোটিফিকেশন আসবে। একটানা বাজা অ্যালার্ম ও নিজের রিংটোন অ্যান্ড্রয়েড অ্যাপে।" /> : null}
        {realAlarms && !exact ? (
          <Card style={{ gap: 10 }}>
            <Notice text="ঠিক সময়ে অ্যালার্ম বাজাতে ফোনের সেটিংয়ে “অ্যালার্ম ও রিমাইন্ডার” অনুমতি চালু করুন।" />
            <Btn kind="outline" title="অনুমতি চালু করুন" icon="settings" onPress={() => openExactSettings()} />
          </Card>
        ) : null}

        {edit && isNew ? <Editor value={edit} onChange={setEdit} onSave={saveEdit} onCancel={() => setEdit(null)} fajrStart={fajrStart} /> : null}

        {state.fajr.map((a) =>
          edit?.id === a.id ? (
            <Editor key={a.id} value={edit} onChange={setEdit} onSave={saveEdit} onCancel={() => setEdit(null)} onDelete={() => remove(a.id)} fajrStart={fajrStart} />
          ) : (
            <Pressable
              key={a.id}
              onPress={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setEdit(a);
              }}
              accessibilityRole="button"
              accessibilityLabel={'অ্যালার্ম ' + timeText(a.at) + ', ' + daysText(a.days) + ', সম্পাদনা'}
            >
              <Card style={{ ...st.item, opacity: a.on ? 1 : 0.6 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={st.time}>{timeText(a.at)}</Text>
                  <Text style={hs.small} numberOfLines={1}>
                    {(a.label ? a.label + ' · ' : '') + daysText(a.days) + ' · ' + a.tone.name}
                  </Text>
                </View>
                <Switch value={a.on} onValueChange={(v) => toggle(a, v)} accessibilityLabel={'অ্যালার্ম ' + timeText(a.at) + ' চালু'} />
              </Card>
            </Pressable>
          )
        )}

        {!edit ? (
          state.fajr.length ? (
            <Btn kind="soft" title="আরেকটি অ্যালার্ম" icon="plus" onPress={add} />
          ) : (
            <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 26 }}>
              <View style={st.empty}>
                <HeroIcon name="alarm" size={34} />
              </View>
              <Text style={hs.h2}>ফজরের অ্যালার্ম বসান</Text>
              <Text style={[hs.p, { textAlign: 'center' }]}>একাধিক অ্যালার্ম দিতে পারেন — যেমন জামাতের ২০ মিনিট আগে একটি, ৫ মিনিট পরে আরেকটি।</Text>
              <Btn title="প্রথম অ্যালার্ম" icon="plus" onPress={add} style={{ alignSelf: 'stretch' }} />
            </Card>
          )
        ) : null}

        <Text style={[hs.small, { textAlign: 'center', paddingHorizontal: 12 }]}>
          ফজরের জামাত: {timeText(fajrStart)} (নামাজের সেটিং থেকে)। অ্যালার্ম বাজলে নোটিফিকেশন থেকে "বন্ধ করুন" বা স্নুজ। প্রতিটি অ্যালার্ম সর্বোচ্চ ৫ মিনিট বাজে।
        </Text>
      </ScrollView>
    </View>
  );
}

function Editor({ value, onChange, onSave, onCancel, onDelete, fajrStart }: { value: FajrAlarm; onChange: (a: FajrAlarm) => void; onSave: () => void; onCancel: () => void; onDelete?: () => void; fajrStart: number }) {
  const set = (p: Partial<FajrAlarm>) => onChange({ ...value, ...p });
  const diff = value.at - fajrStart;
  return (
    <Card style={st.editor}>
      <View style={[hs.row, { justifyContent: 'space-between' }]}>
        <Text style={hs.h2}>{onDelete ? 'অ্যালার্ম বদলান' : 'নতুন অ্যালার্ম'}</Text>
        <Text style={hs.label}>{diff === 0 ? 'জামাতের সময়' : bn(Math.abs(diff)) + ' মিনিট ' + (diff < 0 ? 'আগে' : 'পরে')}</Text>
      </View>
      <TimeWheel value={value.at} onChange={(m) => set({ at: m })} />
      <View style={{ gap: 8 }}>
        <Text style={st.label}>কোন দিন</Text>
        <DayPicker days={value.days} onChange={(d) => set({ days: d })} />
        <Text style={hs.small}>{daysText(value.days)}</Text>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={st.label}>নাম (ঐচ্ছিক)</Text>
        <TextInput value={value.label} onChangeText={(t) => set({ label: t.slice(0, 60) })} placeholder="যেমন: তাহাজ্জুদ, ফজরের আগে" placeholderTextColor={C.faint} style={st.input} accessibilityLabel="অ্যালার্মের নাম" />
      </View>
      <ToneRow tone={value.tone} onChange={(t) => set({ tone: t })} />
      <View style={hs.row}>
        <Icon name="phone" size={18} width={2} color={C.blue} />
        <Text style={[st.label, { flex: 1 }]}>কাঁপুনি</Text>
        <Switch value={value.vibrate} onValueChange={(v) => set({ vibrate: v })} accessibilityLabel="কাঁপুনি" />
      </View>
      <View style={{ gap: 8 }}>
        <Text style={st.label}>স্নুজ</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {[0, 3, 5, 10].map((m) => (
            <Chip key={m} label={m ? bn(m) + ' মিনিট' : 'নেই'} on={value.snooze === m} onPress={() => set({ snooze: m })} />
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn kind="outline" title="বাতিল" onPress={onCancel} style={{ flex: 1 }} />
        <Btn title="সংরক্ষণ" icon="check" onPress={onSave} style={{ flex: 1.4 }} />
      </View>
      {onDelete ? <Btn kind="ghost" title="অ্যালার্মটি মুছুন" icon="trash" onPress={onDelete} /> : null}
    </Card>
  );
}

const st = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  time: { fontFamily: F.h7, fontSize: 30, color: C.navy, lineHeight: 38 },
  editor: { borderColor: H.goldLine, borderWidth: 1.5 },
  label: { fontFamily: F.b6, fontSize: 14, color: C.navy, lineHeight: 20 },
  input: { height: 46, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 12, fontFamily: F.b5, fontSize: 15, color: C.navy },
  empty: { width: 72, height: 72, borderRadius: 24, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
});
