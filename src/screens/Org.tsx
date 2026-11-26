import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { currentUser } from '../auth';
import { bn, dateKey, longDate } from '../bn';
import { bump, createInvite, joinInvite, levelName, LEVELS, Linked, myPeople, removeLink, useVersion } from '../cloud';
import { PROFILE_FIELDS } from '../forms';
import { Icon } from '../icons';
import { useNav } from '../nav';
import { Doc } from '../store';
import { C, F } from '../theme';
import { Btn, Card, Dialog, Group, Header, Notice, Rise, Row, s, useSaved } from '../ui';
import { NeedLogin, useLoggedIn } from './Reports';

/** সাংগঠনিক কাঠামো: আমার দায়িত্বশীল, আমার জনশক্তি, আর যুক্ত করার অস্থায়ী কোড */
export function People() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const flash = useSaved();
  const login = useLoggedIn();
  const version = useVersion();
  const [list, setList] = useState<Linked[] | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState('sub');
  const [unit, setUnit] = useState('');
  const [invite, setInvite] = useState<{ code: string; expires_at: string } | null>(null);
  const [join, setJoin] = useState('');
  const [removing, setRemoving] = useState<Linked | null>(null);

  useEffect(() => {
    if (login.ok) myPeople().then(setList).catch((e) => { setList([]); setNote(e.message); });
  }, [login.ok, version]);

  const act = async (job: () => Promise<void>) => {
    setBusy(true);
    setNote('');
    try {
      await job();
    } catch (e) {
      setNote(e instanceof Error ? e.message : '');
    }
    setBusy(false);
  };

  const leaders = (list ?? []).filter((x) => x.role === 'leader');
  const members = (list ?? []).filter((x) => x.role === 'member');
  const place = (x: Linked) => [levelName(x.level), x.unit].filter(Boolean).join(' · ');
  const expiry = invite ? new Date(invite.expires_at) : null;
  const two = (n: number) => (n < 10 ? '0' + n : '' + n);

  return (
    <View style={s.screen}>
      <Header title="সাংগঠনিক কাঠামো" subtitle="দায়িত্বশীল ও জনশক্তি" onBack={nav.back} />
      <Rise>
        <ScrollView contentContainerStyle={[s.body, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]} keyboardShouldPersistTaps="handled">
          {login.ok === null || (login.ok && list === null) ? (
            <View style={{ paddingVertical: 28, alignItems: 'center' }}><ActivityIndicator color={C.blue} /></View>
          ) : !login.ok ? <NeedLogin onDone={login.recheck} /> : (
            <>
              {note ? <Notice text={note} /> : null}

              <Group title={'আমার দায়িত্বশীল · ' + bn(leaders.length) + ' জন'}>
                {leaders.length === 0 ? <Text style={st.empty}>এখনো কেউ যুক্ত নেই। নিচে দায়িত্বশীলের দেওয়া অস্থায়ী কোড লিখে যুক্ত হোন।</Text> : null}
                {leaders.map((x, i) => (
                  <Row key={x.id} icon="user" title={x.name || 'নাম নেই'} sub={[place(x), x.info.duty].filter(Boolean).join(' · ') || x.code} onPress={() => setRemoving(x)} last={i === leaders.length - 1} />
                ))}
              </Group>

              <Card>
                <Text style={st.h}>দায়িত্বশীলের সঙ্গে যুক্ত হোন</Text>
                <Text style={s.label}>দায়িত্বশীলের দেওয়া ৮ সংখ্যার অস্থায়ী কোড</Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TextInput value={join} onChangeText={setJoin} keyboardType="number-pad" maxLength={9} placeholder="1234 5678" accessibilityLabel="অস্থায়ী কোড" style={[s.input, { flex: 1, letterSpacing: 2 }]} />
                  <Pressable
                    disabled={busy || join.replace(/\D/g, '').length !== 8}
                    onPress={() => act(async () => {
                      const name = await joinInvite(join);
                      setJoin('');
                      bump();
                      flash();
                      setNote((name || 'দায়িত্বশীল') + '-এর সঙ্গে যুক্ত হয়েছেন।');
                    })}
                    accessibilityRole="button"
                    style={[st.go, (busy || join.replace(/\D/g, '').length !== 8) && { opacity: 0.5 }]}
                  >
                    <Text style={st.goText}>যুক্ত হোন</Text>
                  </Pressable>
                </View>
              </Card>

              <Group title={'আমার জনশক্তি · ' + bn(members.length) + ' জন'}>
                {members.length === 0 ? <Text style={st.empty}>এখনো কেউ যুক্ত হননি। নিচ থেকে একটি অস্থায়ী কোড তৈরি করে তাঁদের দিন।</Text> : null}
                {members.map((x, i) => (
                  <Row
                    key={x.id}
                    icon="user"
                    title={x.name || 'নাম নেই'}
                    sub={[x.info.rank, place(x)].filter(Boolean).join(' · ') || x.code}
                    onPress={() => nav.go({ name: 'person', title: x.name || 'জনশক্তি', info: { ...x.info, name: x.name, code: x.code, _place: place(x), _since: x.since, _id: x.id } })}
                    last={i === members.length - 1}
                  />
                ))}
              </Group>

              <Card>
                <Text style={st.h}>জনশক্তি যুক্ত করার অস্থায়ী কোড</Text>
                <Text style={s.label}>আপনি কোন স্তরের দায়িত্বশীল</Text>
                <View style={s.chips} accessibilityRole="radiogroup">
                  {LEVELS.map((l) => {
                    const on = l.id === level;
                    return (
                      <Pressable key={l.id} onPress={() => setLevel(l.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[s.chip, on && { backgroundColor: C.blue, borderColor: C.blue }]}>
                        <Text style={[s.chipText, on && { color: C.white }]}>{l.name}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={{ gap: 6 }}>
                  <Text style={s.label}>{levelName(level)}-র নাম (ঐচ্ছিক)</Text>
                  <TextInput value={unit} onChangeText={setUnit} maxLength={80} placeholder="যেমন: ৫ নং ওয়ার্ড" accessibilityLabel="ইউনিটের নাম" style={s.input} />
                </View>
                {invite && expiry ? (
                  <View style={st.invite}>
                    <Text style={st.inviteLabel}>এই কোডটি জনশক্তিকে দিন</Text>
                    <Text selectable style={st.inviteCode}>{invite.code.slice(0, 4) + ' ' + invite.code.slice(4)}</Text>
                    <Text style={st.inviteLabel}>মেয়াদ: {longDate(dateKey(expiry))}, {bn(two(expiry.getHours()) + ':' + two(expiry.getMinutes()))} পর্যন্ত · যতজন খুশি ব্যবহার করতে পারবেন</Text>
                  </View>
                ) : null}
                <Btn title={busy ? 'অপেক্ষা করুন…' : invite ? 'নতুন কোড তৈরি করুন' : 'অস্থায়ী কোড তৈরি করুন'} disabled={busy} onPress={() => act(async () => setInvite(await createInvite(level, unit.trim())))} />
                <Text style={s.muted}>কোড ২৪ ঘণ্টা চলে। নতুন কোড তৈরি করলে আগেরটি বাতিল হয়ে যায়।</Text>
              </Card>
            </>
          )}
        </ScrollView>
      </Rise>

      <Dialog visible={removing != null} onClose={() => setRemoving(null)} title={removing?.name || 'দায়িত্বশীল'}>
        {removing ? (
          <>
            <Text style={st.text}>{[place(removing), removing.info.duty, removing.info.branch].filter(Boolean).join(' · ') || removing.code}</Text>
            <Text style={s.muted}>পরিচয় কোড: {removing.code} · যুক্ত: {longDate(removing.since.slice(0, 10))}</Text>
            <Btn
              kind="outline"
              title="এই দায়িত্বশীলের সঙ্গে সংযোগ ছিন্ন করুন"
              onPress={() => {
                const x = removing;
                setRemoving(null);
                act(async () => {
                  await removeLink(x.id, await myId());
                  bump();
                });
              }}
            />
          </>
        ) : null}
      </Dialog>
    </View>
  );
}

async function myId(): Promise<string> {
  const u = await currentUser();
  if (!u) throw new Error('আগে লগইন করুন।');
  return u.id;
}

/** একজন জনশক্তির প্রোফাইল (দায়িত্বশীল দেখেন) */
export function PersonScreen({ title, info }: { title: string; info: Doc }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const fields = PROFILE_FIELDS.filter((f) => f.k !== 'name' && (info[f.k] ?? '').trim() !== '');

  return (
    <View style={s.screen}>
      <Header title={title} subtitle={info._place || 'জনশক্তি'} onBack={nav.back} />
      <Rise>
        <ScrollView contentContainerStyle={[s.body, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={st.avatar}><Icon name="user" size={28} /></View>
              <View style={{ flex: 1 }}>
                <Text style={st.h}>{info.name || 'নাম লেখা নেই'}</Text>
                <Text style={s.muted}>পরিচয় কোড: {info.code}</Text>
                {info._since ? <Text style={s.muted}>যুক্ত: {longDate(info._since.slice(0, 10))}</Text> : null}
              </View>
            </View>
            {fields.length > 0 ? (
              <View style={s.grid}>
                {fields.map((f) => (
                  <View key={f.k} style={f.wide ? s.full : s.half}>
                    <View style={st.info}>
                      <Text style={st.infoLabel}>{f.label}</Text>
                      <Text style={st.infoValue}>{info[f.k]}</Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : <Text style={s.muted}>তিনি এখনো প্রোফাইলের তথ্য লেখেননি।</Text>}
          </Card>
          {note ? <Notice text={note} /> : null}
          <Btn kind="outline" title="তাঁর পাঠানো রিপোর্ট দেখুন" onPress={() => nav.go({ name: 'inbox' })} />
          {info._id ? <Btn kind="outline" title="জনশক্তির তালিকা থেকে সরান" onPress={() => setAsking(true)} /> : null}
        </ScrollView>
      </Rise>
      <Dialog visible={asking} onClose={() => setAsking(false)} title="তালিকা থেকে সরাবেন?">
        <Text style={st.text}>{info.name || 'তিনি'} আর আপনার জনশক্তির তালিকায় থাকবেন না। পরে নতুন অস্থায়ী কোড দিয়ে আবার যুক্ত করা যাবে।</Text>
        <Btn
          title="সরিয়ে দিন"
          onPress={async () => {
            setAsking(false);
            try {
              await removeLink(await myId(), info._id);
              bump();
              nav.back();
            } catch (e) {
              setNote(e instanceof Error ? e.message : '');
            }
          }}
        />
        <Btn kind="outline" title="থাক" onPress={() => setAsking(false)} />
      </Dialog>
    </View>
  );
}

const st = StyleSheet.create({
  text: { fontFamily: F.b4, fontSize: 15, lineHeight: 24, color: C.navy },
  h: { fontFamily: F.h6, fontSize: 17, color: C.navy, lineHeight: 24 },
  empty: { fontFamily: F.b4, fontSize: 14, lineHeight: 22, color: C.muted, padding: 14 },
  go: { height: 46, paddingHorizontal: 16, borderRadius: 10, backgroundColor: C.blue, justifyContent: 'center' },
  goText: { fontFamily: F.b6, fontSize: 15, color: C.white },
  invite: { backgroundColor: C.navy, borderRadius: 18, padding: 16, alignItems: 'center', gap: 4 },
  inviteLabel: { fontFamily: F.b4, fontSize: 13, color: C.onNavy, lineHeight: 20, textAlign: 'center' },
  inviteCode: { fontFamily: F.h7, fontSize: 34, letterSpacing: 4, color: C.white, lineHeight: 46 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  info: { backgroundColor: C.ground, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  infoLabel: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  infoValue: { fontFamily: F.b5, fontSize: 15, color: C.navy },
});
