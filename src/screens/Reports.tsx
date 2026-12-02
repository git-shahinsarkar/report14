import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authConfigured, currentUser, googleLogin } from '../auth';
import { unitType, useOrg } from '../org';
import { bn, dateKey, longDate, monthTitle } from '../bn';
import { bump, deleteReport, findByCode, getReport, levelName, Linked, listReports, loggedIn, myPeople, Person, pushProfile, ReportPayload, ReportRow, sendReport, signReport, useVersion } from '../cloud';
import { Icon, IconName } from '../icons';
import { hostOf, InboxMsg, refreshInbox, useInboxMsgs } from '../orgmsg';
import { ago } from './OrgMessages';
import { useNav } from '../nav';
import { SignKind, useMySign } from '../sign';
import { extraKey, PROFILE_KEY, useDoc, useMonth, useStore } from '../store';
import { C, F } from '../theme';
import { UpdateCard } from '../update';
import { Btn, Card, Dialog, Group, Header, HeaderBtn, Notice, Rise, Row, s, SignText, useSaved } from '../ui';

const kindName = (k: SignKind) => (k === 'table' ? 'মাসিক রিপোর্টের ছক' : 'একনজরে মাসিক রিপোর্ট');
const about = (p: { rank?: string; duty?: string; branch?: string }) => [p.rank, p.duty, p.branch].filter(Boolean).join(' · ');

/** লগইন আছে কি না; না থাকলে পাতায় লগইনের অনুরোধ দেখানোর জন্য */
export function useLoggedIn(): { ok: boolean | null; recheck: () => void } {
  const [ok, setOk] = useState<boolean | null>(null);
  const recheck = () => {
    loggedIn().then(setOk);
  };
  useEffect(recheck, []);
  return { ok, recheck };
}

export function NeedLogin({ onDone }: { onDone: () => void }) {
  const [note, setNote] = useState('');
  return (
    <Card>
      <Text style={st.text}>
        {authConfigured ? 'এই সুবিধা ইন্টারনেটের মাধ্যমে চলে, তাই আগে Google দিয়ে লগইন করতে হবে।' : 'সার্ভার এখনো যুক্ত করা হয়নি, তাই এই সুবিধা এখন বন্ধ। সামনাসামনি সিগনেচারের জন্য QR ব্যবহার করুন।'}
      </Text>
      {note ? <Notice text={note} /> : null}
      {authConfigured ? (
        <Btn
          title="Google দিয়ে লগইন করুন"
          onPress={async () => {
            const error = await googleLogin();
            if (error) setNote(error);
            else onDone();
          }}
        />
      ) : null}
    </Card>
  );
}

function Loading() {
  return (
    <View style={{ paddingVertical: 28, alignItems: 'center' }}>
      <ActivityIndicator color={C.blue} />
    </View>
  );
}

/**
 * সাংগঠনিক কাঠামো থেকে প্রাপক বাছাই: কাঠামোর যাঁরা অ্যাপে যুক্ত (কোড দিয়ে অ্যাকাউন্ট মিলিয়েছেন) তাঁদের ইউনিট ধরে দেখায়,
 * খোঁজা যায়; বাছলে সরাসরি তাঁকে রিপোর্ট যায়।
 */
function OrgPicker({ visible, onClose, onPick, onOpenOrg }: { visible: boolean; onClose: () => void; onPick: (p: Person) => void; onOpenOrg: () => void }) {
  const { org } = useOrg();
  const [q, setQ] = useState('');
  const [me, setMe] = useState('');
  useEffect(() => {
    if (visible) currentUser().then((u) => setMe(u?.id ?? '')).catch(() => {});
  }, [visible]);
  const t = q.trim().toLowerCase();
  const people = org.people.filter((p) => p.userId && p.userId !== me && (!t || (p.name + ' ' + p.post + ' ' + p.code).toLowerCase().includes(t)));
  const units = org.units.filter((u) => people.some((p) => p.unitId === u.id));
  const total = org.people.filter((p) => p.userId && p.userId !== me).length;
  return (
    <Dialog visible={visible} onClose={onClose} title="কাঠামো থেকে বেছে নিন">
      {total === 0 ? (
        <View style={{ gap: 12 }}>
          <Text style={st.text}>আপনার কাঠামোয় এখনো কেউ অ্যাপে যুক্ত হননি। কাঠামো খুলে দায়িত্বশীল বা জনশক্তিকে অস্থায়ী কোড দিন — তিনি কোড দিয়ে যুক্ত হলে এখান থেকেই রিপোর্ট পাঠানো যাবে।</Text>
          <Btn title="সাংগঠনিক কাঠামো খুলুন" icon="tree" onPress={onOpenOrg} />
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <TextInput value={q} onChangeText={setQ} placeholder="নাম, পদ বা কোড দিয়ে খুঁজুন" placeholderTextColor={C.faint} accessibilityLabel="খুঁজুন" style={s.input} />
          {units.length === 0 ? <Text style={s.muted}>কাউকে পাওয়া যায়নি।</Text> : null}
          {units.map((u) => (
            <View key={u.id} style={{ gap: 6 }}>
              <Text style={st.unitHead}>{u.name} · {unitType(u)}</Text>
              {people.filter((p) => p.unitId === u.id).map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => onPick({ id: p.userId, code: p.code, name: p.name, duty: p.post, branch: u.name, rank: p.rank })}
                  accessibilityRole="button"
                  style={({ pressed }) => [st.pickRow, pressed && { backgroundColor: C.sky100 }]}
                >
                  <View style={st.pickAvatar}><Text style={st.pickInit}>{initialsOf(p.name || '?')}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={st.name} numberOfLines={1}>{p.name || 'নাম নেই'}</Text>
                    <Text style={s.muted} numberOfLines={1}>{[p.post || (p.kind === 'member' ? 'জনশক্তি' : ''), p.rank].filter(Boolean).join(' · ')}</Text>
                  </View>
                  <Icon name="send" size={16} width={2} color={C.blue} />
                </Pressable>
              ))}
            </View>
          ))}
          <Btn kind="outline" title="পুরো কাঠামো দেখুন" icon="tree" onPress={onOpenOrg} />
        </View>
      )}
    </Dialog>
  );
}

/** নিজের রিপোর্ট দায়িত্বশীল বা অন্য কাউকে পাঠানো */
export function Send({ k, ym }: { k: SignKind; ym: string }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const flash = useSaved();
  const { saveDoc } = useStore();
  const login = useLoggedIn();
  const days = useMonth(ym);
  const extra = useDoc(extraKey(ym));
  const profile = useDoc(PROFILE_KEY);
  const mine = useMySign();
  const contactsDoc = useDoc('contacts');
  const recent: Person[] = (() => {
    try {
      return contactsDoc?.json ? (JSON.parse(contactsDoc.json) as Person[]) : [];
    } catch {
      return [];
    }
  })();

  const [leaders, setLeaders] = useState<Linked[] | null>(null);
  const [picked, setPicked] = useState<Person | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [orgPick, setOrgPick] = useState(false);
  const [orgChosen, setOrgChosen] = useState(false);

  useEffect(() => {
    if (login.ok) myPeople().then((list) => setLeaders(list.filter((x) => x.role === 'leader'))).catch((e) => { setLeaders([]); setNote(e.message); });
  }, [login.ok]);

  const search = async () => {
    setNote('');
    setBusy(true);
    try {
      const found = await findByCode(code);
      if (found) { setPicked(found); setOrgChosen(false); }
      else setNote('এই কোডে কাউকে পাওয়া যায়নি। কোডটি মিলিয়ে দেখুন।');
    } catch (e) {
      setNote(e instanceof Error ? e.message : '');
    }
    setBusy(false);
  };

  const send = async () => {
    if (!picked || !days || !extra) return;
    setNote('');
    setBusy(true);
    try {
      // প্রাপক যেন হালনাগাদ নাম দেখেন
      if (profile) await pushProfile(profile, mine);
      const payload: ReportPayload = { days, extra };
      await sendReport(picked.id, k, ym, payload);
      await saveDoc('contacts', { json: JSON.stringify([picked, ...recent.filter((x) => x.id !== picked.id)].slice(0, 8)) });
      bump();
      flash();
      nav.back();
    } catch (e) {
      setNote(e instanceof Error ? e.message : '');
    }
    setBusy(false);
  };

  const option = (p: Person, sub: string, key: string, last: boolean) => (
    <Row
      key={key}
      icon="user"
      title={p.name || 'নাম নেই'}
      sub={sub || p.code}
      onPress={() => { setPicked(p); setOrgChosen(false); }}
      last={last}
      right={<View style={[st.radio, picked?.id === p.id && st.radioOn]}>{picked?.id === p.id ? <Icon name="check" size={15} color={C.white} width={3} /> : null}</View>}
    />
  );
  const leaderIds = new Set((leaders ?? []).map((l) => l.id));
  const others = recent.filter((r) => !leaderIds.has(r.id));

  return (
    <View style={s.screen}>
      <Header title="রিপোর্ট পাঠান" subtitle={kindName(k) + ' · ' + monthTitle(ym)} onBack={nav.back} />
      <Rise>
        <ScrollView contentContainerStyle={[s.body, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]} keyboardShouldPersistTaps="handled">
          <UpdateCard />
          {login.ok === null ? <Loading /> : !login.ok ? <NeedLogin onDone={login.recheck} /> : (
            <>
              {leaders === null ? <Loading /> : leaders.length > 0 ? (
                <Group title="আমার দায়িত্বশীল">
                  {leaders.map((l, i) => option({ id: l.id, code: l.code, name: l.name, ...l.info }, [levelName(l.level), l.unit, l.info.duty].filter(Boolean).join(' · '), l.id, i === leaders.length - 1))}
                </Group>
              ) : (
                <Card>
                  <Text style={st.text}>এখনো কোনো দায়িত্বশীল যুক্ত নেই। সাংগঠনিক কাঠামো থেকে যে কাউকে বেছে নিন, অথবা নিচে তাঁর পরিচয় কোড লিখুন।</Text>
                </Card>
              )}

              <Pressable onPress={() => setOrgPick(true)} accessibilityRole="button" style={({ pressed }) => [st.orgPickBtn, pressed && { opacity: 0.9 }]}>
                <View style={st.orgPickIcon}><Icon name="tree" size={20} width={2} color="#FFFFFF" /></View>
                <View style={{ flex: 1 }}>
                  <Text style={st.orgPickTitle}>সাংগঠনিক কাঠামো খুলুন</Text>
                  <Text style={st.orgPickSub}>কাঠামোর যে কাউকে বেছে পাঠান</Text>
                </View>
                <Icon name="right" size={18} width={2.2} color={C.blue} />
              </Pressable>
              {picked && orgChosen ? (
                <View style={st.found}>
                  <Icon name="check" size={18} width={2.6} />
                  <View style={{ flex: 1 }}>
                    <Text style={st.name}>{picked.name || 'নাম নেই'}</Text>
                    <Text style={s.muted}>{about(picked) || picked.code}</Text>
                  </View>
                </View>
              ) : null}
              <OrgPicker visible={orgPick} onClose={() => setOrgPick(false)} onPick={(p) => { setPicked(p); setOrgChosen(true); setOrgPick(false); }} onOpenOrg={() => { setOrgPick(false); nav.go({ name: 'org' }); }} />

              {others.length > 0 ? (
                <Group title="আগে যাঁদের পাঠিয়েছেন">
                  {others.map((p, i) => option(p, about(p), p.id, i === others.length - 1))}
                </Group>
              ) : null}

              <Card>
                <Text style={s.label}>অন্য কাউকে পাঠাতে তাঁর স্থায়ী পরিচয় কোড লিখুন</Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TextInput value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="ABCDE-FGHJK" accessibilityLabel="পরিচয় কোড" style={[s.input, { flex: 1, letterSpacing: 1 }]} />
                  <Pressable onPress={search} disabled={busy || code.trim().length < 10} accessibilityRole="button" style={[st.find, (busy || code.trim().length < 10) && { opacity: 0.5 }]}>
                    <Text style={st.findText}>খুঁজুন</Text>
                  </Pressable>
                </View>
                {picked && !orgChosen && !leaderIds.has(picked.id) && !others.some((o) => o.id === picked.id) ? (
                  <View style={st.found}>
                    <Icon name="check" size={18} width={2.6} />
                    <View style={{ flex: 1 }}>
                      <Text style={st.name}>{picked.name || 'নাম নেই'}</Text>
                      <Text style={s.muted}>{about(picked) || picked.code}</Text>
                    </View>
                  </View>
                ) : null}
              </Card>

              {note ? <Notice text={note} /> : null}
              <Btn title={busy ? 'অপেক্ষা করুন…' : picked ? (picked.name || 'তাঁকে') + ' — পাঠান' : 'কাকে পাঠাবেন বেছে নিন'} disabled={busy || !picked || !days || !extra} onPress={send} />
              <Text style={s.muted}>প্রাপক আপনার এই মাসের দৈনিক রিপোর্ট দেখতে পাবেন। সিগনেচার দিলে সেটি নিজে থেকেই আপনার রিপোর্টে বসে যাবে।</Text>
            </>
          )}
        </ScrollView>
      </Rise>
    </View>
  );
}

type InboxTab = 'all' | 'reports' | 'msgs';
type FeedItem = { type: 'report'; at: string; r: ReportRow } | { type: 'msg'; at: string; m: InboxMsg };
function initialsOf(n: string): string {
  return n.trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('') || '?';
}

/**
 * এক ইনবক্স: আমাকে পাঠানো রিপোর্ট (সিগনেচারের জন্য) আর সাংগঠনিক কাঠামো থেকে আসা বার্তা।
 * "সব"-এ দুটো সময় অনুযায়ী একসাথে; "রিপোর্ট"-এ পাওয়া/পাঠানো আলাদা; "বার্তা"-য় শুধু বার্তা।
 */
export function Inbox() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const login = useLoggedIn();
  const version = useVersion();
  const msgs = useInboxMsgs();
  const [tab, setTab] = useState<InboxTab>('all');
  const [side, setSide] = useState<'received' | 'sent'>('received');
  const [data, setData] = useState<{ received: ReportRow[]; sent: ReportRow[] } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<ReportRow | null>(null);

  const load = () => {
    setNote('');
    setBusy(true);
    Promise.all([
      listReports().then(setData).catch((e) => {
        setData((d) => d ?? { received: [], sent: [] });
        setNote(e instanceof Error ? e.message : '');
      }),
      refreshInbox().catch(() => {}),
    ]).finally(() => setBusy(false));
  };
  useEffect(() => {
    if (login.ok) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [login.ok, version]);

  const pendingN = data ? data.received.filter((r) => !r.signed_at).length : 0;
  const unread = msgs.unread;
  const feed = useMemo<FeedItem[]>(() => {
    const reports: FeedItem[] = (data?.received ?? []).map((r) => ({ type: 'report', at: r.sent_at, r }));
    const messages: FeedItem[] = msgs.list.map((m) => ({ type: 'msg', at: m.at, m }));
    return [...reports, ...messages].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  }, [data, msgs.list]);
  const reportRows = data ? data[side] : [];

  const openReport = (r: ReportRow, mine: boolean) => {
    if (!mine && !r.signed_at) nav.go({ name: 'review', id: r.id });
    else setRemoving(r);
  };
  const TABS: { id: InboxTab; label: string; n: number }[] = [
    { id: 'all', label: 'সব', n: pendingN + unread },
    { id: 'reports', label: 'রিপোর্ট', n: pendingN },
    { id: 'msgs', label: 'বার্তা', n: unread },
  ];

  return (
    <View style={s.screen}>
      <Header title="ইনবক্স" subtitle="রিপোর্ট ও সাংগঠনিক বার্তা" onBack={nav.back} right={login.ok ? <HeaderBtn icon="refresh" label="আবার আনুন" onPress={load} /> : undefined} />
      <Rise>
        <ScrollView
          contentContainerStyle={[s.body, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
          refreshControl={login.ok ? <RefreshControl refreshing={busy && data !== null} onRefresh={load} colors={[C.blue]} /> : undefined}
        >
          {login.ok === null ? <Loading /> : !login.ok ? <NeedLogin onDone={login.recheck} /> : (
            <>
              <View style={st.tabs} accessibilityRole="tablist">
                {TABS.map((t) => {
                  const on = tab === t.id;
                  return (
                    <Pressable key={t.id} onPress={() => setTab(t.id)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[st.tab, on && st.tabOn]}>
                      <Text style={[st.tabText, on && { color: C.navy }]}>{t.label}</Text>
                      {t.n > 0 ? (
                        <View style={[st.count, on && { backgroundColor: C.blue }]}>
                          <Text style={st.countText}>{t.n > 99 ? '৯৯+' : bn(t.n)}</Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
              {note ? <Notice text={note} /> : null}

              {tab === 'reports' ? (
                <View style={st.seg}>
                  {(['received', 'sent'] as const).map((x) => (
                    <Pressable key={x} onPress={() => setSide(x)} accessibilityRole="button" accessibilityState={{ selected: side === x }} style={[st.segBtn, side === x && st.segOn]}>
                      <Icon name={x === 'received' ? 'inbox' : 'send'} size={15} width={2} color={side === x ? C.white : C.blue} />
                      <Text style={[st.segText, side === x && { color: C.white }]}>{x === 'received' ? 'পাওয়া' : 'পাঠানো'}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {data === null ? <Loading /> : tab === 'all' ? (
                feed.length ? (
                  <View style={{ gap: 10 }}>
                    {feed.map((f) =>
                      f.type === 'report' ? (
                        <ReportItem key={'r' + f.r.id} r={f.r} mine={false} onPress={() => openReport(f.r, false)} />
                      ) : (
                        <MsgItem key={'m' + f.m.id} m={f.m} onPress={() => nav.go({ name: 'orgMsg', id: f.m.id })} />
                      )
                    )}
                  </View>
                ) : (
                  <Empty icon="inbox" title="ইনবক্স খালি" text="কেউ আপনাকে রিপোর্ট পাঠালে বা সাংগঠনিক কাঠামো থেকে বার্তা এলে এখানে জমা হবে, সঙ্গে নোটিফিকেশন।" />
                )
              ) : tab === 'reports' ? (
                reportRows.length ? (
                  <View style={{ gap: 10 }}>
                    {reportRows.map((r) => (
                      <ReportItem key={r.id} r={r} mine={side === 'sent'} onPress={() => openReport(r, side === 'sent')} />
                    ))}
                  </View>
                ) : (
                  <Empty
                    icon={side === 'received' ? 'pen' : 'send'}
                    title={side === 'received' ? 'কোনো রিপোর্ট আসেনি' : 'কিছু পাঠানো হয়নি'}
                    text={side === 'received' ? 'এখনো কেউ আপনাকে রিপোর্ট পাঠাননি।' : 'মাসিক ছক বা একনজরে রিপোর্টের ওপরের "পাঠান" বোতাম থেকে দায়িত্বশীলকে রিপোর্ট পাঠানো যায়।'}
                  />
                )
              ) : msgs.list.length ? (
                <View style={{ gap: 10 }}>
                  {msgs.list.map((m) => (
                    <MsgItem key={m.id} m={m} onPress={() => nav.go({ name: 'orgMsg', id: m.id })} />
                  ))}
                </View>
              ) : (
                <Empty icon="megaphone" title="কোনো বার্তা নেই" text="আপনার দায়িত্বশীল সাংগঠনিক কাঠামো থেকে নোটিশ, ছবি বা লিংক পাঠালে এখানে আসবে।" />
              )}
            </>
          )}
        </ScrollView>
      </Rise>

      <Dialog visible={removing != null} onClose={() => setRemoving(null)} title="তালিকা থেকে মুছবেন?">
        {removing ? (
          <>
            <Text style={st.text}>
              {(data?.sent.some((x) => x.id === removing.id) ? removing.recipient_info.name : removing.sender_info.name) || 'নাম নেই'} · {monthTitle(removing.ym)} · {kindName(removing.kind)}
            </Text>
            {removing.signed_at ? <SignText text={removing.sign_text ?? ''} font={removing.sign_font ?? ''} size={28} color={C.blue} /> : null}
            {removing.advice ? <Text style={st.text}>পরামর্শ: {removing.advice}</Text> : null}
            <Text style={s.muted}>মুছলে এটি দুজনের ইনবক্স থেকেই সরে যাবে। রিপোর্টে বসে যাওয়া সিগনেচার থেকে যাবে।</Text>
            <Btn
              title="মুছে ফেলুন"
              onPress={async () => {
                const id = removing.id;
                setRemoving(null);
                try {
                  await deleteReport(id);
                } catch (e) {
                  setNote(e instanceof Error ? e.message : '');
                }
                load();
              }}
            />
            <Btn kind="outline" title="থাক" onPress={() => setRemoving(null)} />
          </>
        ) : null}
      </Dialog>
    </View>
  );
}

function Empty({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <View style={st.empty}>
      <View style={st.emptyIcon}>
        <Icon name={icon} size={28} width={2} color={C.blue} />
      </View>
      <Text style={st.emptyTitle}>{title}</Text>
      <Text style={[s.muted, { textAlign: 'center' }]}>{text}</Text>
    </View>
  );
}

/** রিপোর্টের সারি: কার, কোন মাস, কোন রিপোর্ট, সিগনেচার বাকি/হয়েছে */
function ReportItem({ r, mine, onPress }: { r: ReportRow; mine: boolean; onPress: () => void }) {
  const other = mine ? r.recipient_info : r.sender_info;
  const signed = r.signed_at != null;
  const wait = !signed && !mine;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.item, wait && st.itemWait, pressed && { opacity: 0.85 }]}>
      <View style={[st.itemIcon, { backgroundColor: signed ? '#DCFCE7' : wait ? '#FEF3C7' : C.sky100 }]}>
        <Icon name={signed ? 'check' : mine ? 'clock' : 'pen'} size={20} width={2.2} color={signed ? '#15803D' : wait ? '#B45309' : C.blue} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={st.itemTop}>
          <Text style={[st.itemName, wait && { fontFamily: F.h7 }]} numberOfLines={1}>{(mine ? 'প্রাপক: ' : '') + (other.name || 'নাম নেই')}</Text>
          <Text style={st.itemTime}>{ago(r.sent_at)}</Text>
        </View>
        <Text style={st.itemSub} numberOfLines={1}>{monthTitle(r.ym)} · {kindName(r.kind)}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <View style={[st.chip, { backgroundColor: signed ? '#DCFCE7' : '#FEF3C7' }]}>
            <Text style={[st.chipText, { color: signed ? '#166534' : '#92400E' }]}>
              {signed ? 'সিগনেচার হয়েছে' + (r.sign_date ? ' · ' + longDate(r.sign_date) : '') : mine ? 'সিগনেচারের অপেক্ষায়' : 'সিগনেচার দিন'}
            </Text>
          </View>
          <View style={[st.chip, { backgroundColor: C.sky100 }]}>
            <Text style={[st.chipText, { color: C.blue }]}>রিপোর্ট</Text>
          </View>
        </View>
      </View>
      {wait ? <Icon name="right" size={18} width={2} color={C.muted} /> : null}
    </Pressable>
  );
}

/** সাংগঠনিক বার্তার সারি */
function MsgItem({ m, onPress }: { m: InboxMsg; onPress: () => void }) {
  const fresh = !m.readAt;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.item, fresh && st.itemFresh, pressed && { opacity: 0.85 }]}>
      <View style={[st.itemIcon, { backgroundColor: C.navy, borderRadius: 22 }]}>
        <Text style={st.initials} numberOfLines={1}>{[...initialsOf(m.senderName || 'দা')][0]}</Text>
        <View style={st.megaDot}>
          <Icon name="megaphone" size={10} width={2.4} color={C.white} />
        </View>
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={st.itemTop}>
          <Text style={[st.itemName, fresh && { fontFamily: F.h7 }]} numberOfLines={1}>{m.senderName || 'দায়িত্বশীল'}</Text>
          <Text style={st.itemTime}>{ago(m.at)}</Text>
        </View>
        {m.unitName ? <Text style={st.itemUnit} numberOfLines={1}>{m.unitName}</Text> : null}
        <Text style={[st.itemBody, fresh && { color: C.navy }]} numberOfLines={2}>
          {m.title ? m.title + ' — ' : ''}
          {m.body || (m.hasPhoto ? 'একটি ছবি' : m.link ? 'একটি লিংক' : '')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <View style={[st.chip, { backgroundColor: '#EDE9FE' }]}>
            <Text style={[st.chipText, { color: '#5B21B6' }]}>বার্তা</Text>
          </View>
          {m.hasPhoto ? (
            <View style={[st.chip, st.chipRow, { backgroundColor: C.sky100 }]}>
              <Icon name="image" size={12} width={2.2} color={C.blue} />
              <Text style={[st.chipText, { color: C.blue }]}>ছবি</Text>
            </View>
          ) : null}
          {m.link ? (
            <View style={[st.chip, st.chipRow, { backgroundColor: C.sky100, maxWidth: 190 }]}>
              <Icon name="link" size={12} width={2.2} color={C.blue} />
              <Text style={[st.chipText, { color: C.blue }]} numberOfLines={1}>{hostOf(m.link)}</Text>
            </View>
          ) : null}
        </View>
      </View>
      {fresh ? <View style={st.dotNew} /> : null}
    </Pressable>
  );
}

/** দায়িত্বশীলের ফোনে: পাওয়া রিপোর্ট দেখে দূর থেকে সিগনেচার */
export function Review({ id }: { id: string }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const flash = useSaved();
  const mine = useMySign();
  const profile = useDoc(PROFILE_KEY);
  const [row, setRow] = useState<(ReportRow & { payload: ReportPayload | null }) | null | undefined>(undefined);
  const [advice, setAdvice] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const today = dateKey(new Date());

  useEffect(() => {
    getReport(id).then(setRow).catch((e) => { setRow(null); setNote(e.message); });
  }, [id]);

  const sign = async () => {
    if (!row) return;
    setBusy(true);
    setNote('');
    try {
      // সার্ভার নিজের কাছে থাকা সিগনেচারই বসায়, তাই আগে হালনাগাদ করে নিই
      if (profile) await pushProfile(profile, mine);
      await signReport(row.id, today, advice.trim());
      bump();
      flash();
      nav.back();
    } catch (e) {
      setNote(e instanceof Error ? e.message : '');
    }
    setBusy(false);
  };

  const who = row?.sender_info ?? {};
  return (
    <View style={s.screen}>
      <Header title="রিপোর্ট দেখে সিগনেচার দিন" subtitle={row ? kindName(row.kind) + ' · ' + monthTitle(row.ym) : ''} onBack={nav.back} />
      <Rise>
        <ScrollView contentContainerStyle={[s.body, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]} keyboardShouldPersistTaps="handled">
          {row === undefined ? <Loading /> : row === null ? <Notice text={note || 'রিপোর্টটি পাওয়া যায়নি। প্রেরক হয়তো মুছে ফেলেছেন।'} /> : (
            <>
              <Card style={{ gap: 6 }}>
                <Text style={s.muted}>যাঁর রিপোর্ট</Text>
                <Text style={st.big}>{who.name || 'নাম লেখা নেই'}</Text>
                <Text style={s.muted}>{[about(who), 'কোড ' + (who.code ?? '')].filter(Boolean).join(' · ')}</Text>
                {row.payload ? (
                  <Btn
                    kind="outline"
                    title="রিপোর্টটি খুলে দেখুন"
                    onPress={() => nav.go({ name: row.kind === 'table' ? 'table' : 'sheet', ym: row.ym, remote: { days: row.payload!.days ?? {}, extra: row.payload!.extra ?? {}, name: who.name ?? '' } })}
                  />
                ) : null}
              </Card>

              {row.signed_at ? (
                <Notice text="এই রিপোর্টে আগেই সিগনেচার দেওয়া হয়েছে।" />
              ) : mine.text === '' ? (
                <Card>
                  <Text style={st.text}>আপনার সিগনেচার এখনো ঠিক করা হয়নি। আগে সেটি বেছে নিন।</Text>
                  <Btn title="সিগনেচার ঠিক করুন" onPress={() => nav.go({ name: 'settings', section: 'sign' })} />
                </Card>
              ) : (
                <>
                  <Card>
                    <Text style={s.muted}>আপনার সিগনেচার · {longDate(today)}</Text>
                    <View style={st.signBox}>
                      <SignText text={mine.text} font={mine.font} size={34} color={C.blue} />
                    </View>
                    {row.kind === 'summary' ? (
                      <View style={{ gap: 6 }}>
                        <Text style={s.label}>পরামর্শ (ঐচ্ছিক, সর্বোচ্চ ২০০ অক্ষর)</Text>
                        <TextInput value={advice} onChangeText={setAdvice} maxLength={200} multiline accessibilityLabel="পরামর্শ" style={[s.input, { height: 96, textAlignVertical: 'top', paddingTop: 10 }]} />
                      </View>
                    ) : null}
                  </Card>
                  {note ? <Notice text={note} /> : null}
                  <Btn title={busy ? 'অপেক্ষা করুন…' : 'সিগনেচার দিন'} disabled={busy} onPress={sign} />
                  <Text style={s.muted}>সিগনেচার দেওয়ার পর রিপোর্টের বিস্তারিত অংশ সার্ভার থেকে মুছে যায়; শুধু সিগনেচারের তথ্য থাকে।</Text>
                </>
              )}
            </>
          )}
        </ScrollView>
      </Rise>
    </View>
  );
}

const st = StyleSheet.create({
  orgPickBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: C.white, borderWidth: 1.5, borderColor: C.infoLine },
  orgPickIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#7C3AED', alignItems: 'center', justifyContent: 'center' },
  orgPickTitle: { fontFamily: F.h6, fontSize: 15.5, color: C.navy },
  orgPickSub: { fontFamily: F.b4, fontSize: 13, color: C.muted },
  unitHead: { fontFamily: F.b6, fontSize: 13, color: C.blue, marginTop: 4 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, backgroundColor: C.ground },
  pickAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  pickInit: { fontFamily: F.h6, fontSize: 14, color: C.blue },
  text: { fontFamily: F.b4, fontSize: 15, lineHeight: 24, color: C.navy },
  name: { fontFamily: F.b6, fontSize: 15, color: C.navy, lineHeight: 22 },
  big: { fontFamily: F.h6, fontSize: 20, color: C.navy, lineHeight: 28 },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: '#9DBDCD', alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: C.blue, borderColor: C.blue },
  find: { height: 46, paddingHorizontal: 18, borderRadius: 10, backgroundColor: C.blue, justifyContent: 'center' },
  findText: { fontFamily: F.b6, fontSize: 15, color: C.white },
  found: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.sky100, borderRadius: 12, padding: 12 },
  tabs: { flexDirection: 'row', backgroundColor: C.sky100, borderRadius: 14, padding: 4, gap: 4 },
  tab: { flex: 1, height: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  tabOn: { backgroundColor: C.white },
  tabText: { fontFamily: F.b6, fontSize: 15, color: C.muted },
  count: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#94A3B8', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  countText: { fontFamily: F.b6, fontSize: 11, color: C.white },
  seg: { flexDirection: 'row', gap: 8 },
  segBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: C.white, borderWidth: 1, borderColor: C.line },
  segOn: { backgroundColor: C.navy, borderColor: C.navy },
  segText: { fontFamily: F.b6, fontSize: 13.5, color: C.blue },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: C.white, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.lineSoft },
  itemWait: { borderColor: '#FDE68A', backgroundColor: '#FFFDF5' },
  itemFresh: { borderColor: '#BFE3F3', backgroundColor: '#F5FBFE' },
  itemIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemName: { flex: 1, fontFamily: F.h6, fontSize: 15, color: C.navy },
  itemTime: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  itemSub: { fontFamily: F.b5, fontSize: 13, color: C.muted },
  itemUnit: { fontFamily: F.b6, fontSize: 12.5, color: C.blue },
  itemBody: { fontFamily: F.b4, fontSize: 14, lineHeight: 21, color: C.muted },
  chip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  chipText: { fontFamily: F.b6, fontSize: 11.5 },
  initials: { fontFamily: F.h6, fontSize: 17, color: C.white },
  megaDot: { position: 'absolute', right: -3, bottom: -3, width: 20, height: 20, borderRadius: 10, backgroundColor: '#7C3AED', borderWidth: 2, borderColor: C.white, alignItems: 'center', justifyContent: 'center' },
  dotNew: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.sky, marginTop: 6 },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 44, paddingHorizontal: 20 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: F.h6, fontSize: 17, color: C.navy },
  signBox: { backgroundColor: C.ground, borderRadius: 14, paddingVertical: 10, alignItems: 'center' },
});
