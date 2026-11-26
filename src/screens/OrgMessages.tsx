import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, LayoutAnimation, Modal, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bn, MONTHS_SHORT } from '../bn';
import { loggedIn } from '../cloud';
import { Icon, IconName } from '../icons';
import { useNav } from '../nav';
import { CORE_POSTS, levelRank, OrgData, OrgPerson, OrgUnit, RANKS, sortPeople, unitOf, unitType, useOrg } from '../org';
import {
  channelOf, cleanLink, deleteMessage, Draft, FullMsg, hostOf, InboxMsg, MSG_BODY_MAX, MSG_TITLE_MAX, msgError, openMessage, openSms, personByUser, Reader,
  readersOf, refreshInbox, SendResult, sendMessage, SentMsg, sentMessages, smsText, splitChannels, useInboxMsgs,
} from '../orgmsg';
import { pickMessagePhoto } from '../photo';
import { PROFILE_KEY, useDoc } from '../store';
import { C, F } from '../theme';
import { BottomBar, Btn, Card, Dialog, Header, Notice, s, useToast } from '../ui';
import { Avatar } from './OrgUnits';

/**
 * সাংগঠনিক বার্তা।
 * ১. প্রাপক বাছাই: পুরো কাঠামো গাছের মতো — ইউনিট, দায়িত্বশীল, জনশক্তি আর নিচের ইউনিট একসাথে বা আলাদা করে বেছে নেওয়া/বাদ দেওয়া
 *    (তিন-অবস্থার টিক: সব / কিছু / কেউ না), মান ও "শুধু অ্যাপে আছেন" ছাঁকনি, খোঁজা, এক চাপে সবাই/সব দায়িত্বশীল/সব জনশক্তি।
 * ২. বার্তা লেখা: শিরোনাম, লেখা, ছবি, লিংক, তৈরি নমুনা, প্রাপকের চোখে কেমন দেখাবে।
 * ৩. পাঠানো: অ্যাপে যুক্তদের অ্যাপে + নোটিফিকেশনে; অ্যাপে না থাকলে ফোনের SMS অ্যাপে।
 */

const LEVEL_COLOR: Record<string, string> = { central: '#0B2434', branch: '#0A6A94', thana: '#7C3AED', ward: '#0F766E', sub: '#B45309' };
const badgeOf = (n: string) => n.trim().match(/^[০-৯0-9]{1,3}|^[\s\S][ঁ-ঃ়া-্ৗ]*/)?.[0] || '•';
const initialsOf = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('') || '?';

export function ago(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'এইমাত্র';
  if (m < 60) return bn(m) + ' মিনিট আগে';
  const h = Math.round(m / 60);
  if (h < 24) return bn(h) + ' ঘণ্টা আগে';
  const d = new Date(t);
  const days = Math.floor((Date.now() - t) / 864e5);
  if (days < 2) return 'গতকাল';
  return bn(d.getDate()) + ' ' + MONTHS_SHORT[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + bn(d.getFullYear()) : '');
}
const clock = (iso: string) => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const h = d.getHours();
  const part = h < 5 ? 'রাত' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 18 ? 'বিকেল' : h < 20 ? 'সন্ধ্যা' : 'রাত';
  return bn(d.getDate()) + ' ' + MONTHS_SHORT[d.getMonth()] + ', ' + part + ' ' + bn(h % 12 || 12) + ':' + bn(String(d.getMinutes()).padStart(2, '0'));
};

// ---------- গাছ ও বাছাইয়ের হিসাব ----------
type Filter = { ranks: string[]; appOnly: boolean };
type Tri = 'all' | 'some' | 'none';
type Tree = { kids: Map<string, OrgUnit[]>; ppl: Map<string, OrgPerson[]>; under: Map<string, string[]>; all: OrgPerson[] };

const passes = (p: OrgPerson, f: Filter) => (!f.ranks.length || f.ranks.includes(p.rank)) && (!f.appOnly || channelOf(p) === 'app');

function buildTree(org: OrgData, rootId: string | null, f: Filter): Tree {
  const byParent = new Map<string, OrgUnit[]>();
  for (const u of org.units) if (u.parentId) byParent.set(u.parentId, [...(byParent.get(u.parentId) ?? []), u]);
  const byUnit = new Map<string, OrgPerson[]>();
  for (const p of org.people) byUnit.set(p.unitId, [...(byUnit.get(p.unitId) ?? []), p]);
  const kids = new Map<string, OrgUnit[]>();
  const ppl = new Map<string, OrgPerson[]>();
  const under = new Map<string, string[]>();
  const all: OrgPerson[] = [];
  const seen = new Set<string>();
  const walk = (id: string): string[] => {
    if (seen.has(id)) return [];
    seen.add(id);
    const own = sortPeople((byUnit.get(id) ?? []).filter((p) => passes(p, f)));
    ppl.set(id, own);
    all.push(...own);
    const ch = (byParent.get(id) ?? []).sort((a, b) => levelRank(a.level) - levelRank(b.level) || a.name.localeCompare(b.name, 'bn'));
    kids.set(id, ch);
    const ids = own.map((p) => p.id);
    for (const c of ch) ids.push(...walk(c.id));
    under.set(id, ids);
    return ids;
  };
  if (rootId) walk(rootId);
  return { kids, ppl, under, all };
}
const triOf = (ids: string[], sel: Set<string>): Tri => {
  let n = 0;
  for (const id of ids) if (sel.has(id)) n++;
  return n === 0 ? 'none' : n === ids.length ? 'all' : 'some';
};
const countIn = (ids: string[], sel: Set<string>) => ids.reduce((a, id) => a + (sel.has(id) ? 1 : 0), 0);
function toggled(ids: string[], sel: Set<string>): Set<string> {
  const next = new Set(sel);
  if (triOf(ids, sel) === 'all') ids.forEach((id) => next.delete(id));
  else ids.forEach((id) => next.add(id));
  return next;
}

function TriBox({ state, disabled, size = 24 }: { state: Tri; disabled?: boolean; size?: number }) {
  const on = state !== 'none';
  return (
    <View style={[st.box, { width: size, height: size, borderRadius: size * 0.3 }, on && { backgroundColor: state === 'all' ? C.blue : '#7FB9D3', borderColor: state === 'all' ? C.blue : '#7FB9D3' }, disabled && { opacity: 0.35 }]}>
      {state === 'all' ? <Icon name="check" size={size * 0.68} width={3} color={C.white} /> : state === 'some' ? <Icon name="minus" size={size * 0.68} width={3} color={C.white} /> : null}
    </View>
  );
}

function ChannelTag({ p }: { p: OrgPerson }) {
  const c = channelOf(p);
  const [label, bg, fg] = c === 'app' ? ['অ্যাপ', '#E0F2FE', '#075985'] : c === 'sms' ? ['SMS', '#FEF3C7', '#92400E'] : ['নম্বর নেই', '#F1F5F9', '#64748B'];
  return (
    <View style={[st.tag, { backgroundColor: bg }]}>
      <Text style={[st.tagText, { color: fg }]}>{label}</Text>
    </View>
  );
}

function PickPerson({ p, on, onPress, sub }: { p: OrgPerson; on: boolean; onPress: () => void; sub?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={({ pressed }) => [st.person, pressed && { backgroundColor: C.ground }]}>
      <TriBox state={on ? 'all' : 'none'} size={22} />
      <Avatar id={p.id} has={p.hasPhoto} name={p.name} size={36} />
      <View style={{ flex: 1 }}>
        <Text style={st.pName} numberOfLines={1}>{p.name || 'নাম নেই'}</Text>
        <Text style={st.pSub} numberOfLines={1}>{[p.kind === 'resp' ? p.post : '', p.rank, sub].filter(Boolean).join(' · ') || (p.kind === 'resp' ? 'দায়িত্বশীল' : 'জনশক্তি')}</Text>
      </View>
      <ChannelTag p={p} />
    </Pressable>
  );
}

type NodeProps = { u: OrgUnit; depth: number; tree: Tree; sel: Set<string>; setSel: (s: Set<string>) => void; open: Set<string>; toggleOpen: (id: string) => void };
function UnitNode({ u, depth, tree, sel, setSel, open, toggleOpen }: NodeProps) {
  const ids = tree.under.get(u.id) ?? [];
  const own = tree.ppl.get(u.id) ?? [];
  const kids = tree.kids.get(u.id) ?? [];
  const isOpen = open.has(u.id);
  const t = triOf(ids, sel);
  const resp = own.filter((p) => p.kind === 'resp');
  const mem = own.filter((p) => p.kind === 'member');
  const flip = (id: string) => {
    const next = new Set(sel);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSel(next);
  };
  const group = (label: string, list: OrgPerson[]) => {
    const gids = list.map((p) => p.id);
    return (
      <View key={label}>
        <Pressable onPress={() => setSel(toggled(gids, sel))} accessibilityRole="checkbox" style={st.groupRow}>
          <TriBox state={triOf(gids, sel)} size={20} />
          <Text style={st.groupText}>{label}</Text>
          <Text style={st.groupN}>{bn(countIn(gids, sel))}/{bn(gids.length)}</Text>
        </Pressable>
        {list.map((p) => (
          <PickPerson key={p.id} p={p} on={sel.has(p.id)} onPress={() => flip(p.id)} />
        ))}
      </View>
    );
  };
  return (
    <View style={[st.node, depth > 0 && st.nodeChild]}>
      <View style={st.unitRow}>
        <Pressable onPress={() => setSel(toggled(ids, sel))} disabled={!ids.length} hitSlop={10} accessibilityRole="checkbox" accessibilityLabel={u.name + ' — সবাই'} accessibilityState={{ checked: t === 'all' ? true : t === 'some' ? 'mixed' : false }}>
          <TriBox state={ids.length ? t : 'none'} disabled={!ids.length} />
        </Pressable>
        <Pressable onPress={() => toggleOpen(u.id)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} style={st.unitMain}>
          <View style={[st.uBadge, { backgroundColor: LEVEL_COLOR[u.level] ?? C.blue }]}>
            <Text style={st.uBadgeText} numberOfLines={1} adjustsFontSizeToFit>{badgeOf(u.name)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.uName} numberOfLines={1}>{u.name}</Text>
            <Text style={st.uSub} numberOfLines={1}>
              {unitType(u)} · {bn(countIn(ids, sel))}/{bn(ids.length)} জন{kids.length ? ' · ' + bn(kids.length) + 'টি নিচের ইউনিট' : ''}
            </Text>
          </View>
          <Icon name={isOpen ? 'up' : 'down'} size={18} width={2.2} color={C.muted} />
        </Pressable>
      </View>
      {isOpen ? (
        <View style={st.nodeBody}>
          {resp.length ? group('দায়িত্বশীল', resp) : null}
          {mem.length ? group('জনশক্তি', mem) : null}
          {kids.map((k) => (
            <UnitNode key={k.id} u={k} depth={depth + 1} tree={tree} sel={sel} setSel={setSel} open={open} toggleOpen={toggleOpen} />
          ))}
          {!own.length && !kids.length ? <Text style={[s.muted, { paddingVertical: 8, paddingLeft: 8 }]}>এই ছাঁকনিতে এখানে কেউ নেই</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const TEMPLATES: { label: string; icon: IconName; title: string; body: string }[] = [
  { label: 'বৈঠকের নোটিশ', icon: 'users', title: 'বৈঠকের নোটিশ', body: 'আসসালামু আলাইকুম। আগামী [দিন ও তারিখ], [সময়]-এ [স্থান]-এ বৈঠক অনুষ্ঠিত হবে। যথাসময়ে উপস্থিত থাকার অনুরোধ রইল।' },
  { label: 'রিপোর্ট জমা', icon: 'list', title: 'মাসিক রিপোর্ট জমা', body: 'আসসালামু আলাইকুম। চলতি মাসের ব্যক্তিগত রিপোর্ট [তারিখ]-এর মধ্যে অ্যাপ থেকে পাঠানোর অনুরোধ রইল। জাযাকাল্লাহ খাইরান।' },
  { label: 'প্রোগ্রাম', icon: 'calendar', title: 'প্রোগ্রামের দাওয়াত', body: 'আসসালামু আলাইকুম। [প্রোগ্রামের নাম] — [তারিখ], [সময়], [স্থান]। আপনার উপস্থিতি একান্ত কাম্য।' },
  { label: 'শুভেচ্ছা', icon: 'heart', title: 'অভিনন্দন', body: 'আসসালামু আলাইকুম। [উপলক্ষ] উপলক্ষে সবাইকে আন্তরিক শুভেচ্ছা ও অভিনন্দন।' },
];

type Step = 'pick' | 'write' | 'done';
type Outcome = { res: SendResult | null; err: string; sms: 'skip' | 'sent' | 'cancelled' | 'unknown' | 'unavailable'; smsCount: number };

// ---------- বার্তা পাঠানোর পাতা ----------
export function OrgSendScreen({ unitId, preset, prefill }: { unitId?: string; preset?: string[]; prefill?: { title: string; body: string; link: string } }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { org, ready } = useOrg();
  const profile = useDoc(PROFILE_KEY);
  const rootId = unitId && unitOf(org, unitId) ? unitId : org.rootId;
  const root = unitOf(org, rootId);
  // "মনে করিয়ে দিন" থেকে এলে প্রাপক ও লেখা তৈরি থাকে, তাই সরাসরি লেখার ধাপে
  const [step, setStep] = useState<Step>(preset?.length && prefill ? 'write' : 'pick');
  const [sel, setSel] = useState<Set<string>>(() => new Set(preset ?? []));
  const [filter, setFilter] = useState<Filter>({ ranks: [], appOnly: false });
  const [open, setOpen] = useState<Set<string>>(() => new Set(rootId ? [rootId] : []));
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState<Draft>({ title: prefill?.title ?? '', body: prefill?.body ?? '', link: prefill?.link ?? '', photo: null, unitName: root?.name ?? '' });
  const [photoSize, setPhotoSize] = useState<{ width: number; height: number } | null>(null);
  const [linkOn, setLinkOn] = useState(!!prefill?.link);
  const [useSms, setUseSms] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [out, setOut] = useState<Outcome | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    loggedIn().then(setOnline);
  }, []);
  useEffect(() => {
    if (root && !draft.unitName) setDraft((d) => ({ ...d, unitName: root.name }));
  }, [root, draft.unitName]);
  // কাঠামো লোড হলে মূল ইউনিট খোলা থাকে; আগে থেকে বাছা মানুষ থাকলে তাঁদের ইউনিটগুলোও খোলে
  useEffect(() => {
    if (!ready || !rootId) return;
    const want = new Set<string>([rootId]);
    for (const pid of preset ?? []) {
      let u = unitOf(org, org.people.find((p) => p.id === pid)?.unitId);
      for (let i = 0; u && i < 8; i++, u = unitOf(org, u.parentId)) want.add(u.id);
    }
    setOpen((o) => new Set([...o, ...want]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, rootId]);

  const tree = useMemo(() => buildTree(org, rootId, filter), [org, rootId, filter]);
  const everyone = useMemo(() => buildTree(org, rootId, { ranks: [], appOnly: false }).all, [org, rootId]);
  const chosen = useMemo(() => everyone.filter((p) => sel.has(p.id)), [everyone, sel]);
  const hidden = useMemo(() => chosen.filter((p) => !passes(p, filter)).length, [chosen, filter]);
  const ch = useMemo(() => splitChannels(chosen), [chosen]);
  const toggleOpen = useCallback((id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.create(180, 'easeInEaseOut', 'opacity'));
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }, []);
  const found = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return null;
    return tree.all.filter((p) => [p.name, p.phone, p.post, p.rank, unitOf(org, p.unitId)?.name ?? ''].some((x) => x.toLowerCase().includes(t))).slice(0, 200);
  }, [q, tree, org]);

  if (!ready) return <ActivityIndicator style={{ marginTop: 60 }} color={C.blue} />;
  if (!root) {
    return (
      <View style={s.screen}>
        <Header title="বার্তা পাঠান" onBack={nav.back} />
        <View style={{ padding: 16 }}>
          <Notice text="আগে সাংগঠনিক কাঠামো তৈরি করুন; তারপর এখান থেকে কাঠামোর সবাইকে বার্তা পাঠাতে পারবেন।" />
        </View>
      </View>
    );
  }

  const quick = (ids: string[]) => {
    LayoutAnimation.configureNext(LayoutAnimation.create(160, 'easeInEaseOut', 'opacity'));
    setSel(new Set(ids));
  };
  const allIds = tree.all.map((p) => p.id);
  const QUICK: { label: string; ids: string[] }[] = [
    { label: 'সবাই', ids: allIds },
    { label: 'সব দায়িত্বশীল', ids: tree.all.filter((p) => p.kind === 'resp').map((p) => p.id) },
    { label: 'সব জনশক্তি', ids: tree.all.filter((p) => p.kind === 'member').map((p) => p.id) },
    { label: 'সভাপতি ও সেক্রেটারি', ids: tree.all.filter((p) => p.kind === 'resp' && CORE_POSTS.includes(p.post)).map((p) => p.id) },
  ];

  const pickPhoto = async (from: 'library' | 'camera') => {
    const r = await pickMessagePhoto(from).catch(() => null);
    if (r) {
      setDraft((d) => ({ ...d, photo: r.uri }));
      setPhotoSize({ width: r.width, height: r.height });
    } else toast('ছবিটি নেওয়া গেল না');
  };
  const link = linkOn ? cleanLink(draft.link) : '';
  const linkBad = linkOn && draft.link.trim() !== '' && link === null;
  const hasContent = !!draft.body.trim() || !!draft.photo || !!(linkOn && link);
  const reach = ch.app.length + (useSms ? ch.sms.length : 0);

  const doSend = async () => {
    setConfirm(false);
    setSending(true);
    const d: Draft = { ...draft, link: linkOn && link ? link : '' };
    let res: SendResult | null = null;
    let err = '';
    if (ch.app.length) {
      try {
        res = await sendMessage(
          ch.app.map((p) => p.userId),
          d
        );
      } catch (e) {
        err = msgError(e);
      }
    }
    let sms: Outcome['sms'] = 'skip';
    if (useSms && ch.numbers.length) sms = await openSms(ch.numbers, smsText(d)).catch(() => 'unavailable' as const);
    setSending(false);
    if (!res && sms === 'skip') {
      toast(err || 'পাঠানো যায়নি');
      return;
    }
    setOut({ res, err, sms, smsCount: ch.numbers.length });
    setStep('done');
  };

  // ---- ৩. ফল ----
  if (step === 'done' && out) {
    const okApp = out.res?.sent ?? 0;
    return (
      <View style={s.screen}>
        <Header title="বার্তা পাঠানো হয়েছে" onBack={nav.back} />
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }}>
          <View style={st.doneHero}>
            <View style={st.doneIcon}>
              <Icon name={okApp || out.sms === 'sent' ? 'check' : 'info'} size={34} width={2.6} color={C.white} />
            </View>
            <Text style={st.doneTitle}>{okApp ? bn(okApp) + ' জনের অ্যাপে পৌঁছেছে' : out.sms === 'sent' ? 'SMS পাঠানো হয়েছে' : 'অ্যাপে পাঠানো যায়নি'}</Text>
            {draft.title || draft.body ? <Text style={st.doneSub} numberOfLines={2}>{draft.title || draft.body}</Text> : null}
          </View>
          <View style={st.statGrid}>
            <Stat icon="inbox" label="অ্যাপে পৌঁছেছে" value={bn(okApp) + ' জন'} tone="#0A6A94" />
            <Stat icon="bell" label="নোটিফিকেশন গেছে" value={out.res?.pushed != null ? bn(out.res.pushed) + 'টি ফোনে' : out.res ? 'অপেক্ষায়' : '—'} tone="#7C3AED" />
            <Stat icon="chat" label="SMS" value={out.sms === 'skip' ? '—' : out.sms === 'sent' ? bn(out.smsCount) + ' জনকে' : out.sms === 'cancelled' ? 'বাতিল' : out.sms === 'unavailable' ? 'SMS নেই' : bn(out.smsCount) + ' জন (খোলা হয়েছে)'} tone="#B45309" />
            <Stat icon="close" label="বাদ গেছে" value={bn((out.res?.skipped ?? 0) + ch.none.length) + ' জন'} tone="#64748B" />
          </View>
          {out.err ? <Notice text={out.err} /> : null}
          {out.res?.skipped ? <Text style={s.muted}>বাদ পড়া মানুষেরা হয়তো সদস্যপদ ছেড়েছেন বা কাঠামো থেকে সরানো হয়েছে।</Text> : null}
          {ch.none.length ? <Text style={s.muted}>{bn(ch.none.length)} জনের ফোন নম্বর নেই এবং অ্যাপেও যুক্ত নন — তাঁদের কাছে বার্তা যায়নি।</Text> : null}
          {out.sms === 'unavailable' && ch.numbers.length ? (
            <>
              <Text style={s.muted}>এই ফোনে SMS পাঠানোর ব্যবস্থা নেই। নম্বর ও বার্তা কপি করে অন্য ফোন থেকে পাঠাতে পারেন।</Text>
              <Btn
                kind="outline"
                title="নম্বর ও বার্তা কপি করুন"
                onPress={() => Clipboard.setStringAsync(ch.numbers.join(', ') + '\n\n' + smsText({ ...draft, link: linkOn && link ? link : '' })).then(() => toast('কপি হয়েছে'))}
              />
            </>
          ) : null}
          {out.sms === 'cancelled' || out.sms === 'unknown' ? (
            <Btn kind="outline" title="SMS আবার খুলুন" onPress={() => openSms(ch.numbers, smsText({ ...draft, link: linkOn && link ? link : '' })).then((r) => setOut((o) => (o ? { ...o, sms: r } : o)))} />
          ) : null}
          {out.res ? <Btn title="কে কে দেখলেন" onPress={() => nav.replace({ name: 'orgMsg', id: out.res!.id })} /> : null}
          <Btn kind="outline" title="পাঠানো সব বার্তা" onPress={() => nav.replace({ name: 'orgMessages', tab: 'out' })} />
          <Btn
            kind="outline"
            title="আরেকটি বার্তা লিখুন"
            onPress={() => {
              setDraft({ title: '', body: '', link: '', photo: null, unitName: root.name });
              setLinkOn(false);
              setOut(null);
              setStep('write');
            }}
          />
        </ScrollView>
      </View>
    );
  }

  // ---- ২. লেখা ----
  if (step === 'write') {
    const first = chosen.slice(0, 5);
    return (
      <View style={s.screen}>
        <Header title="বার্তা লিখুন" subtitle={'ধাপ ২/২ · ' + bn(chosen.length) + ' জন প্রাপক'} onBack={() => setStep('pick')} />
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => setStep('pick')} accessibilityRole="button" style={st.whoCard}>
            <View style={st.stack}>
              {first.map((p, i) => (
                <View key={p.id} style={[st.stackItem, { marginLeft: i ? -12 : 0, zIndex: 10 - i }]}>
                  <Avatar id={p.id} has={p.hasPhoto} name={p.name} size={34} />
                </View>
              ))}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={st.whoTitle}>{bn(chosen.length)} জন প্রাপক</Text>
              <Text style={s.muted} numberOfLines={1}>
                {[ch.app.length ? 'অ্যাপে ' + bn(ch.app.length) : '', ch.sms.length ? 'SMS ' + bn(ch.sms.length) : '', ch.none.length ? 'নম্বর নেই ' + bn(ch.none.length) : ''].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Text style={st.change}>বদলান</Text>
          </Pressable>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {TEMPLATES.map((t) => (
              <Pressable
                key={t.label}
                onPress={() => setDraft((d) => ({ ...d, title: t.title, body: t.body || d.body }))}
                accessibilityRole="button"
                style={st.tpl}
              >
                <Icon name={t.icon} size={15} width={2} color={C.blue} />
                <Text style={st.tplText}>{t.label}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Card style={{ gap: 12 }}>
            <View style={{ gap: 6 }}>
              <Text style={st.label}>শিরোনাম (ঐচ্ছিক)</Text>
              <TextInput value={draft.title} onChangeText={(t) => setDraft((d) => ({ ...d, title: t.slice(0, MSG_TITLE_MAX) }))} placeholder="যেমন: জরুরি বৈঠক" placeholderTextColor="#8AA0AE" style={s.input} />
            </View>
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={st.label}>বার্তা</Text>
                <Text style={[st.label, draft.body.length > MSG_BODY_MAX - 100 && { color: '#B45309' }]}>{bn(draft.body.length)}/{bn(MSG_BODY_MAX)}</Text>
              </View>
              <TextInput
                value={draft.body}
                onChangeText={(t) => setDraft((d) => ({ ...d, body: t.slice(0, MSG_BODY_MAX) }))}
                placeholder="এখানে লিখুন…"
                placeholderTextColor="#8AA0AE"
                multiline
                style={[s.input, { height: 150, textAlignVertical: 'top', paddingTop: 12, lineHeight: 23 }]}
              />
            </View>
            <View style={st.attachRow}>
              <AttachBtn icon="image" label="ছবি" onPress={() => pickPhoto('library')} />
              <AttachBtn icon="camera" label="ক্যামেরা" onPress={() => pickPhoto('camera')} />
              <AttachBtn icon="link" label="লিংক" on={linkOn} onPress={() => setLinkOn((x) => !x)} />
            </View>
            {draft.photo ? (
              <View style={st.photoWrap}>
                <Image source={{ uri: draft.photo }} style={{ width: '100%', aspectRatio: photoSize ? Math.max(0.5, Math.min(2, photoSize.width / photoSize.height)) : 4 / 3, borderRadius: 12, backgroundColor: C.lineSoft }} resizeMode="cover" />
                <Pressable onPress={() => setDraft((d) => ({ ...d, photo: null }))} accessibilityRole="button" accessibilityLabel="ছবি সরান" style={st.photoX}>
                  <Icon name="close" size={16} width={2.6} color={C.white} />
                </Pressable>
              </View>
            ) : null}
            {linkOn ? (
              <View style={{ gap: 6 }}>
                <TextInput value={draft.link} onChangeText={(t) => setDraft((d) => ({ ...d, link: t.trim().slice(0, 500) }))} placeholder="https://…" placeholderTextColor="#8AA0AE" autoCapitalize="none" autoCorrect={false} keyboardType="url" style={[s.input, linkBad && { borderColor: '#DC2626' }]} />
                {linkBad ? <Text style={st.err}>শুধু https:// দিয়ে শুরু হওয়া সঠিক লিংক চলে।</Text> : link ? <Text style={st.ok}>✓ {hostOf(link)}</Text> : null}
              </View>
            ) : null}
          </Card>

          <Card style={{ gap: 12 }}>
            <Text style={st.cardHead}>কীভাবে পৌঁছাবে</Text>
            <DeliveryRow icon="inbox" color="#0A6A94" title={'অ্যাপে ও নোটিফিকেশনে — ' + bn(ch.app.length) + ' জন'} sub="যাঁরা কোড দিয়ে আপনার কাঠামোয় যুক্ত হয়েছেন" />
            {ch.sms.length ? (
              <DeliveryRow
                icon="chat"
                color="#B45309"
                title={'SMS-এ — ' + bn(ch.sms.length) + ' জন'}
                sub={'অ্যাপে নেই; ফোনের SMS অ্যাপ খুলবে, আপনি "পাঠান" চাপবেন' + (draft.photo ? '। ছবি SMS-এ যায় না' : '')}
                right={<Switch value={useSms} onValueChange={setUseSms} trackColor={{ true: C.blue, false: C.line }} thumbColor={C.white} accessibilityLabel="SMS-এ পাঠান" />}
              />
            ) : null}
            {ch.none.length ? <DeliveryRow icon="close" color="#94A3B8" title={bn(ch.none.length) + ' জন পাবেন না'} sub="অ্যাপে যুক্ত নন, ফোন নম্বরও নেই" /> : null}
            {online === false && ch.app.length ? <Notice text="অ্যাপে পাঠাতে লগইন লাগে। সেটিং থেকে Google দিয়ে লগইন করুন।" /> : null}
          </Card>

          {hasContent ? (
            <View style={{ gap: 8 }}>
              <Text style={st.section}>প্রাপকেরা যেমন দেখবেন</Text>
              <View style={st.preview}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={st.senderDot}>
                    <Text style={st.senderDotText}>{initialsOf(profile?.name || 'দা')}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={st.pName}>{profile?.name || 'আপনি'}</Text>
                    <Text style={st.pSub}>{draft.unitName} · এইমাত্র</Text>
                  </View>
                </View>
                {draft.title ? <Text style={st.mTitle}>{draft.title}</Text> : null}
                {draft.body ? <Text style={st.mBody} numberOfLines={6}>{draft.body}</Text> : null}
                {draft.photo ? <Image source={{ uri: draft.photo }} style={{ width: '100%', height: 140, borderRadius: 10 }} resizeMode="cover" /> : null}
                {linkOn && link ? <LinkCard link={link} /> : null}
              </View>
            </View>
          ) : null}
        </ScrollView>
        <BottomBar>
          <Btn title={sending ? 'পাঠানো হচ্ছে…' : 'পাঠান · ' + bn(reach) + ' জন'} disabled={sending || !hasContent || linkBad || reach === 0} onPress={() => setConfirm(true)} />
        </BottomBar>
        <Dialog visible={confirm} onClose={() => setConfirm(false)} title={bn(reach) + ' জনকে পাঠাবেন?'}>
          <Text style={st.confirmText}>
            {[ch.app.length ? '• অ্যাপে ' + bn(ch.app.length) + ' জন (নোটিফিকেশনসহ)' : '', useSms && ch.sms.length ? '• SMS-এ ' + bn(ch.sms.length) + ' জন' : ''].filter(Boolean).join('\n')}
          </Text>
          <Text style={s.muted}>পাঠানোর পর অ্যাপের বার্তা আপনি নিজে সবার কাছ থেকে মুছে দিতে পারবেন।</Text>
          <Btn title="হ্যাঁ, পাঠান" onPress={doSend} />
          <Btn kind="outline" title="আরেকবার দেখি" onPress={() => setConfirm(false)} />
        </Dialog>
      </View>
    );
  }

  // ---- ১. প্রাপক বাছাই ----
  return (
    <View style={s.screen}>
      <Header title="বার্তা পাঠান" subtitle={'ধাপ ১/২ · প্রাপক বাছাই'} onBack={nav.back} right={<HistoryBtn onPress={() => nav.go({ name: 'orgMessages', tab: 'out' })} />} />
      <ScrollView contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 30 }} keyboardShouldPersistTaps="handled" stickyHeaderIndices={[1]}>
        <View style={st.summary}>
          <View style={{ flex: 1 }}>
            <Text style={st.sumN}>{bn(chosen.length)}</Text>
            <Text style={st.sumL}>জন নির্বাচিত · মোট {bn(everyone.length)}</Text>
          </View>
          <View style={{ gap: 6, alignItems: 'flex-end' }}>
            <MiniTag label={'অ্যাপে ' + bn(ch.app.length)} bg="#E0F2FE" fg="#075985" />
            <MiniTag label={'SMS ' + bn(ch.sms.length)} bg="#FEF3C7" fg="#92400E" />
            {ch.none.length ? <MiniTag label={'নম্বর নেই ' + bn(ch.none.length)} bg="#F1F5F9" fg="#475569" /> : null}
          </View>
        </View>
        <View collapsable={false}>
        <View style={{ backgroundColor: C.ground, gap: 10, paddingBottom: 4 }}>
          <View style={st.search}>
            <Icon name="search" size={18} width={2} color={C.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder="নাম, ফোন, পদ বা ইউনিট খুঁজুন" placeholderTextColor="#8AA0AE" style={st.searchInput} />
            {q ? (
              <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityLabel="খোঁজা মুছুন">
                <Icon name="close" size={16} width={2.4} color={C.muted} />
              </Pressable>
            ) : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {QUICK.map((x) => (
              <Pill key={x.label} label={x.label + ' ' + bn(x.ids.length)} on={x.ids.length > 0 && x.ids.length === chosen.length && triOf(x.ids, sel) === 'all'} onPress={() => quick(x.ids)} />
            ))}
            <Pill label="কাউকে না" on={false} onPress={() => quick([])} />
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Pill icon="filter" label="শুধু অ্যাপে আছেন" on={filter.appOnly} onPress={() => setFilter((f) => ({ ...f, appOnly: !f.appOnly }))} light />
            {RANKS.map((r) => (
              <Pill key={r} label={r} on={filter.ranks.includes(r)} onPress={() => setFilter((f) => ({ ...f, ranks: f.ranks.includes(r) ? f.ranks.filter((x) => x !== r) : [...f.ranks, r] }))} light />
            ))}
          </ScrollView>
        </View>
        </View>
        {hidden ? (
          <Pressable onPress={() => setSel(new Set(chosen.filter((p) => passes(p, filter)).map((p) => p.id)))} accessibilityRole="button" style={st.hiddenNote}>
            <Text style={st.hiddenText}>ছাঁকনির বাইরে আরও {bn(hidden)} জন নির্বাচিত আছেন — বাদ দিন</Text>
          </Pressable>
        ) : null}
        {found ? (
          <Card style={{ gap: 2, paddingVertical: 6 }}>
            {found.length ? (
              <Pressable onPress={() => setSel(toggled(found.map((p) => p.id), sel))} style={st.groupRow} accessibilityRole="checkbox">
                <TriBox state={triOf(found.map((p) => p.id), sel)} size={20} />
                <Text style={st.groupText}>খোঁজের ফলাফলের সবাই</Text>
                <Text style={st.groupN}>{bn(found.length)}</Text>
              </Pressable>
            ) : (
              <Text style={[s.muted, { padding: 12 }]}>কাউকে পাওয়া যায়নি</Text>
            )}
            {found.map((p) => (
              <PickPerson
                key={p.id}
                p={p}
                on={sel.has(p.id)}
                sub={unitOf(org, p.unitId)?.name}
                onPress={() => {
                  const n = new Set(sel);
                  if (n.has(p.id)) n.delete(p.id);
                  else n.add(p.id);
                  setSel(n);
                }}
              />
            ))}
          </Card>
        ) : (
          <UnitNode u={root} depth={0} tree={tree} sel={sel} setSel={setSel} open={open} toggleOpen={toggleOpen} />
        )}
        {!everyone.length ? <Notice text="কাঠামোয় এখনো কোনো দায়িত্বশীল বা জনশক্তি নেই।" /> : null}
      </ScrollView>
      <BottomBar>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={st.barN}>{bn(chosen.length)} জন নির্বাচিত</Text>
            <Text style={s.muted} numberOfLines={1}>{chosen.length ? 'অ্যাপে ' + bn(ch.app.length) + ' · SMS ' + bn(ch.sms.length) : 'ইউনিট বা নামের পাশের ঘরে টিক দিন'}</Text>
          </View>
          <Pressable disabled={!chosen.length} onPress={() => setStep('write')} accessibilityRole="button" style={[st.next, !chosen.length && { opacity: 0.4 }]}>
            <Text style={st.nextText}>পরের ধাপ</Text>
            <Icon name="right" size={18} width={2.4} color={C.white} />
          </Pressable>
        </View>
      </BottomBar>
    </View>
  );
}

function HistoryBtn({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="পাঠানো বার্তা" hitSlop={8} style={st.histBtn}>
      <Icon name="clock" size={20} width={2} color={C.white} />
    </Pressable>
  );
}
function Pill({ label, on, onPress, icon, light }: { label: string; on: boolean; onPress: () => void; icon?: IconName; light?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[st.pill, light && st.pillLight, on && st.pillOn]}>
      {icon ? <Icon name={icon} size={14} width={2.2} color={on ? C.white : C.blue} /> : null}
      <Text style={[st.pillText, on && { color: C.white }]}>{label}</Text>
    </Pressable>
  );
}
function MiniTag({ label, bg, fg }: { label: string; bg: string; fg: string }) {
  return (
    <View style={[st.tag, { backgroundColor: bg }]}>
      <Text style={[st.tagText, { color: fg }]}>{label}</Text>
    </View>
  );
}
function AttachBtn({ icon, label, onPress, on }: { icon: IconName; label: string; onPress: () => void; on?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.attach, on && st.attachOn, pressed && { opacity: 0.7 }]}>
      <Icon name={icon} size={18} width={2} color={on ? C.white : C.blue} />
      <Text style={[st.attachText, on && { color: C.white }]}>{label}</Text>
    </Pressable>
  );
}
function DeliveryRow({ icon, color, title, sub, right }: { icon: IconName; color: string; title: string; sub: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={[st.dIcon, { backgroundColor: color + '1A' }]}>
        <Icon name={icon} size={18} width={2} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.dTitle}>{title}</Text>
        <Text style={s.muted}>{sub}</Text>
      </View>
      {right}
    </View>
  );
}
function Stat({ icon, label, value, tone }: { icon: IconName; label: string; value: string; tone: string }) {
  return (
    <View style={st.stat}>
      <View style={[st.dIcon, { backgroundColor: tone + '1A' }]}>
        <Icon name={icon} size={18} width={2} color={tone} />
      </View>
      <Text style={st.statValue}>{value}</Text>
      <Text style={st.statLabel}>{label}</Text>
    </View>
  );
}

function LinkCard({ link, onPress }: { link: string; onPress?: () => void }) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} accessibilityRole="link" style={st.linkCard}>
      <View style={st.linkIcon}>
        <Icon name="link" size={18} width={2} color={C.blue} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.linkHost} numberOfLines={1}>{hostOf(link)}</Text>
        <Text style={st.linkUrl} numberOfLines={1}>{link}</Text>
      </View>
      {onPress ? <Icon name="right" size={16} width={2} color={C.muted} /> : null}
    </Pressable>
  );
}

/** লিংক খোলার আগে কোন ওয়েবসাইট তা দেখিয়ে নিশ্চিত করে (প্রতারণামূলক লিংক থেকে সাবধান) */
function openLink(link: string) {
  Alert.alert('লিংকটি খুলবেন?', hostOf(link) + '\n\n' + link, [
    { text: 'না' },
    { text: 'খুলুন', onPress: () => WebBrowser.openBrowserAsync(link, { toolbarColor: C.navy, controlsColor: C.white }).catch(() => {}) },
  ]);
}

// ---------- বার্তার তালিকা (এসেছে / পাঠিয়েছি) ----------
export function OrgMessagesScreen({ tab: initial }: { tab?: 'in' | 'out' }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { org } = useOrg();
  const { list, unread } = useInboxMsgs();
  const [tab, setTab] = useState<'in' | 'out'>(initial ?? 'in');
  const [sent, setSent] = useState<SentMsg[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const owner = !!org.rootId;
  const load = useCallback(async () => {
    setBusy(true);
    setErr('');
    try {
      if (!(await loggedIn())) {
        setErr('বার্তা দেখতে লগইন লাগে। সেটিং থেকে Google দিয়ে লগইন করুন।');
        return;
      }
      if (tab === 'in') await refreshInbox();
      else setSent(await sentMessages());
    } catch (e) {
      setErr(msgError(e));
    } finally {
      setBusy(false);
    }
  }, [tab]);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <View style={s.screen}>
      <Header title="সাংগঠনিক বার্তা" onBack={nav.back} />
      {owner ? (
        <View style={st.tabs}>
          {(
            [
              ['in', 'আমার কাছে এসেছে', unread],
              ['out', 'আমি পাঠিয়েছি', 0],
            ] as const
          ).map(([id, label, n]) => (
            <Pressable key={id} onPress={() => setTab(id)} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} style={[st.tab, tab === id && st.tabOn]}>
              <Text style={[st.tabText, tab === id && { color: C.navy }]}>{label}</Text>
              {n ? (
                <View style={st.dotN}>
                  <Text style={st.dotNText}>{bn(n)}</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      <ScrollView contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: insets.bottom + 100 }} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} colors={[C.blue]} />}>
        {err ? <Notice text={err} /> : null}
        {tab === 'in' ? (
          list.length ? (
            list.map((m) => <InboxRow key={m.id} m={m} onPress={() => nav.go({ name: 'orgMsg', id: m.id })} />)
          ) : !busy ? (
            <EmptyState icon="inbox" title="কোনো বার্তা নেই" sub="আপনার দায়িত্বশীল কাঠামো থেকে বার্তা পাঠালে এখানে আসবে, সঙ্গে নোটিফিকেশন।" />
          ) : null
        ) : sent?.length ? (
          sent.map((m) => <SentRow key={m.id} m={m} onPress={() => nav.go({ name: 'orgMsg', id: m.id })} />)
        ) : sent && !busy ? (
          <EmptyState icon="megaphone" title="এখনো কিছু পাঠাননি" sub="কাঠামোর দায়িত্বশীল, জনশক্তি বা পুরো ইউনিটকে একসাথে লেখা, ছবি ও লিংক পাঠাতে পারেন।" />
        ) : null}
      </ScrollView>
      {owner ? (
        <Pressable onPress={() => nav.go({ name: 'orgSend' })} accessibilityRole="button" style={[st.fab, { bottom: insets.bottom + 20 }]}>
          <Icon name="megaphone" size={20} width={2} color={C.white} />
          <Text style={st.fabText}>নতুন বার্তা</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function EmptyState({ icon, title, sub }: { icon: IconName; title: string; sub: string }) {
  return (
    <View style={st.empty}>
      <View style={st.emptyIcon}>
        <Icon name={icon} size={28} width={2} color={C.blue} />
      </View>
      <Text style={st.emptyTitle}>{title}</Text>
      <Text style={[s.muted, { textAlign: 'center' }]}>{sub}</Text>
    </View>
  );
}

function InboxRow({ m, onPress }: { m: InboxMsg; onPress: () => void }) {
  const fresh = !m.readAt;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.row, fresh && st.rowFresh, pressed && { opacity: 0.8 }]}>
      <View style={st.senderDot}>
        <Text style={st.senderDotText}>{initialsOf(m.senderName || 'দা')}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={[st.rowName, fresh && { fontFamily: F.h7 }]} numberOfLines={1}>{m.senderName || 'দায়িত্বশীল'}</Text>
          <Text style={st.rowTime}>{ago(m.at)}</Text>
        </View>
        <Text style={st.rowUnit} numberOfLines={1}>{m.unitName}</Text>
        <Text style={[st.rowBody, fresh && { color: C.navy }]} numberOfLines={2}>
          {m.title ? m.title + ' — ' : ''}
          {m.body || (m.hasPhoto ? 'একটি ছবি' : m.link ? 'একটি লিংক' : '')}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {m.hasPhoto ? <MiniIcon icon="image" label="ছবি" /> : null}
          {m.link ? <MiniIcon icon="link" label={hostOf(m.link)} /> : null}
        </View>
      </View>
      {fresh ? <View style={st.unreadDot} /> : null}
    </Pressable>
  );
}
function MiniIcon({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={st.mini}>
      <Icon name={icon} size={12} width={2.2} color={C.blue} />
      <Text style={st.miniText} numberOfLines={1}>{label}</Text>
    </View>
  );
}
function SentRow({ m, onPress }: { m: SentMsg; onPress: () => void }) {
  const pct = m.recipients ? Math.round((m.read / m.recipients) * 100) : 0;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.row, { flexDirection: 'column', alignItems: 'stretch', gap: 8 }, pressed && { opacity: 0.8 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={st.rowUnit} numberOfLines={1}>{m.unitName || 'কাঠামো'}</Text>
        <View style={{ flex: 1 }} />
        <Text style={st.rowTime}>{ago(m.at)}</Text>
      </View>
      <Text style={[st.rowBody, { color: C.navy }]} numberOfLines={2}>
        {m.title ? m.title + ' — ' : ''}
        {m.body || (m.hasPhoto ? 'একটি ছবি' : m.link ? 'একটি লিংক' : '')}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={st.track}>
          <View style={[st.fill, { width: `${pct}%` }]} />
        </View>
        <Icon name="eye" size={14} width={2} color={C.muted} />
        <Text style={st.readText}>
          {bn(m.read)}/{bn(m.recipients)} দেখেছেন
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {m.hasPhoto ? <MiniIcon icon="image" label="ছবি" /> : null}
        {m.link ? <MiniIcon icon="link" label={hostOf(m.link)} /> : null}
        {!m.pushed ? <MiniIcon icon="bell" label="নোটিফিকেশন যায়নি" /> : null}
      </View>
    </Pressable>
  );
}

// ---------- একটি বার্তা ----------
export function OrgMsgScreen({ id }: { id: string }) {
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { org } = useOrg();
  const [m, setM] = useState<FullMsg | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'error'>('loading');
  const [err, setErr] = useState('');
  const [ratio, setRatio] = useState(4 / 3);
  const [zoom, setZoom] = useState(false);
  const [readers, setReaders] = useState<Reader[] | null>(null);
  useEffect(() => {
    let alive = true;
    openMessage(id)
      .then((x) => {
        if (!alive) return;
        setM(x);
        setState(x ? 'ok' : 'gone');
        if (x?.mine) readersOf(id).then((r) => alive && setReaders(r)).catch(() => {});
      })
      .catch((e) => {
        if (!alive) return;
        setErr(msgError(e));
        setState('error');
      });
    return () => {
      alive = false;
    };
  }, [id]);
  const named = useMemo(
    () =>
      (readers ?? []).map((r) => {
        const p = personByUser(org, r.member);
        return { ...r, p, name: p?.name || 'কাঠামো থেকে সরানো একজন', unit: p ? unitOf(org, p.unitId)?.name ?? '' : '' };
      }),
    [readers, org]
  );
  const seen = named.filter((r) => r.readAt);
  const unseen = named.filter((r) => !r.readAt);

  if (state !== 'ok' || !m) {
    return (
      <View style={s.screen}>
        <Header title="বার্তা" onBack={nav.back} />
        {state === 'loading' ? <ActivityIndicator style={{ marginTop: 50 }} color={C.blue} /> : <View style={{ padding: 16 }}><Notice text={state === 'gone' ? 'বার্তাটি আর নেই (হয়তো মুছে ফেলা হয়েছে)।' : err} /></View>}
      </View>
    );
  }
  const shareText = [m.title, m.body, m.link].filter(Boolean).join('\n\n');
  const remove = () =>
    Alert.alert(m.mine ? 'সবার কাছ থেকে মুছবেন?' : 'বার্তাটি মুছবেন?', m.mine ? 'যাঁদের পাঠিয়েছেন তাঁদের অ্যাপ থেকেও মুছে যাবে।' : 'শুধু আপনার তালিকা থেকে মুছবে।', [
      { text: 'না' },
      {
        text: 'মুছুন',
        style: 'destructive',
        onPress: () =>
          deleteMessage(m.id)
            .then(() => {
              toast('মুছে ফেলা হয়েছে');
              nav.back();
            })
            .catch((e) => toast(msgError(e))),
      },
    ]);

  return (
    <View style={s.screen}>
      <Header title={m.mine ? 'পাঠানো বার্তা' : 'বার্তা'} onBack={nav.back} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 28 }}>
        <View style={st.msgCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={[st.senderDot, { width: 46, height: 46, borderRadius: 23 }]}>
              <Text style={[st.senderDotText, { fontSize: 15 }]}>{initialsOf(m.senderName || 'দা')}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={st.pName}>{m.mine ? 'আপনি' : m.senderName || 'দায়িত্বশীল'}</Text>
              <Text style={st.pSub}>{[m.unitName, clock(m.at)].filter(Boolean).join(' · ')}</Text>
            </View>
          </View>
          {m.title ? <Text style={st.bigTitle}>{m.title}</Text> : null}
          {m.body ? (
            <Text selectable style={st.bigBody}>
              {m.body}
            </Text>
          ) : null}
          {m.photo ? (
            <Pressable onPress={() => setZoom(true)} accessibilityRole="imagebutton" accessibilityLabel="ছবি বড় করে দেখুন">
              <Image source={{ uri: m.photo }} onLoad={(e) => { const w = e.nativeEvent.source?.width; const h = e.nativeEvent.source?.height; if (w && h) setRatio(Math.max(0.5, Math.min(2, w / h))); }} style={{ width: '100%', aspectRatio: ratio, borderRadius: 14, backgroundColor: C.lineSoft }} resizeMode="cover" />
            </Pressable>
          ) : m.hasPhoto ? (
            <Text style={s.muted}>ছবিটি দেখতে ইন্টারনেট চালু করুন।</Text>
          ) : null}
          {m.link ? <LinkCard link={m.link} onPress={() => openLink(m.link)} /> : null}
          <View style={st.actions}>
            {shareText ? <ActionBtn icon="share" label="শেয়ার" onPress={() => Share.share({ message: shareText }).catch(() => {})} /> : null}
            {m.body ? <ActionBtn icon="copy" label="কপি" onPress={() => Clipboard.setStringAsync(shareText).then(() => toast('কপি হয়েছে'))} /> : null}
            <ActionBtn icon="trash" label={m.mine ? 'সবার থেকে মুছুন' : 'মুছুন'} onPress={remove} danger />
          </View>
        </View>

        {m.mine ? (
          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={st.cardHead}>কে কে দেখেছেন</Text>
                <Text style={s.muted}>
                  {bn(readers ? seen.length : m.read)} জন দেখেছেন · {bn(readers ? unseen.length : Math.max(0, m.recipients - m.read))} জন এখনো দেখেননি
                </Text>
              </View>
              <Text style={st.pctBig}>{bn(m.recipients ? Math.round(((readers ? seen.length : m.read) / m.recipients) * 100) : 0)}%</Text>
            </View>
            <View style={st.track}>
              <View style={[st.fill, { width: `${m.recipients ? ((readers ? seen.length : m.read) / m.recipients) * 100 : 0}%` }]} />
            </View>
            {readers === null ? <ActivityIndicator color={C.blue} /> : null}
            {unseen.length ? (
              <>
                <Text style={st.section}>এখনো দেখেননি</Text>
                {unseen.map((r) => (
                  <ReaderRow key={r.member} name={r.name} sub={r.unit} p={r.p} />
                ))}
                <Btn
                  kind="outline"
                  title={'এই ' + bn(unseen.length) + ' জনকে আবার মনে করিয়ে দিন'}
                  onPress={() =>
                    nav.go({
                      name: 'orgSend',
                      preset: unseen.map((r) => r.p?.id).filter((x): x is string => !!x),
                      prefill: { title: m.title ? 'স্মরণ: ' + m.title : 'স্মরণ', body: m.body, link: m.link },
                    })
                  }
                />
              </>
            ) : null}
            {seen.length ? (
              <>
                <Text style={st.section}>দেখেছেন</Text>
                {seen.map((r) => (
                  <ReaderRow key={r.member} name={r.name} sub={[r.unit, clock(r.readAt)].filter(Boolean).join(' · ')} p={r.p} seen />
                ))}
              </>
            ) : null}
          </Card>
        ) : null}
      </ScrollView>
      <Modal visible={zoom} transparent animationType="fade" onRequestClose={() => setZoom(false)} statusBarTranslucent>
        <View style={st.zoomBack}>
          {m.photo ? <Image source={{ uri: m.photo }} style={{ width: '100%', height: '100%' }} resizeMode="contain" /> : null}
          <Pressable onPress={() => setZoom(false)} accessibilityRole="button" accessibilityLabel="বন্ধ করুন" style={[st.zoomX, { top: insets.top + 14 }]}>
            <Icon name="close" size={22} width={2.4} color={C.white} />
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

function ReaderRow({ name, sub, p, seen }: { name: string; sub: string; p: OrgPerson | null; seen?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Avatar id={p?.id} has={p?.hasPhoto} name={name} size={34} />
      <View style={{ flex: 1 }}>
        <Text style={st.pName} numberOfLines={1}>{name}</Text>
        {sub ? <Text style={st.pSub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <Icon name={seen ? 'check' : 'clock'} size={16} width={2.2} color={seen ? '#16A34A' : '#B45309'} />
    </View>
  );
}
function ActionBtn({ icon, label, onPress, danger }: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.action, pressed && { opacity: 0.7 }]}>
      <Icon name={icon} size={16} width={2} color={danger ? '#B91C1C' : C.blue} />
      <Text style={[st.actionText, danger && { color: '#B91C1C' }]}>{label}</Text>
    </Pressable>
  );
}

/** হোম ও কাঠামোর পাতায়: নতুন বার্তা থাকলে চোখে পড়ার মতো কার্ড */
export function UnreadCard({ onPress }: { onPress: () => void }) {
  const { list, unread } = useInboxMsgs();
  if (!unread) return null;
  const last = list.find((m) => !m.readAt);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.unreadCard, pressed && { opacity: 0.85 }]}>
      <View style={st.unreadIcon}>
        <Icon name="megaphone" size={20} width={2} color={C.white} />
        <View style={st.unreadBadge}>
          <Text style={st.unreadBadgeText}>{bn(unread)}</Text>
        </View>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.unreadTitle}>নতুন সাংগঠনিক বার্তা</Text>
        <Text style={st.unreadSub} numberOfLines={1}>
          {last ? (last.senderName || 'দায়িত্বশীল') + ': ' + (last.title || last.body || (last.hasPhoto ? 'একটি ছবি' : 'একটি লিংক')) : bn(unread) + 'টি বার্তা পড়া হয়নি'}
        </Text>
      </View>
      <Icon name="right" size={18} width={2} color={C.onNavy} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  box: { borderWidth: 2, borderColor: '#9DBDCD', backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  tag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  tagText: { fontFamily: F.b6, fontSize: 11.5 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 12 },
  pName: { fontFamily: F.h6, fontSize: 15, color: C.navy },
  pSub: { fontFamily: F.b4, fontSize: 12.5, color: C.muted },
  node: { backgroundColor: C.white, borderRadius: 16, borderWidth: 1, borderColor: C.lineSoft, overflow: 'hidden' },
  nodeChild: { borderRadius: 14, marginTop: 8, marginLeft: 4, borderLeftWidth: 3, borderLeftColor: '#BFE3F3' },
  nodeBody: { paddingHorizontal: 8, paddingBottom: 10 },
  unitRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 12 },
  unitMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  uBadge: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  uBadgeText: { fontFamily: F.h7, fontSize: 16, color: C.white, maxWidth: 32, textAlign: 'center' },
  uName: { fontFamily: F.h6, fontSize: 15.5, color: C.navy },
  uSub: { fontFamily: F.b4, fontSize: 12.5, color: C.muted },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 8, marginTop: 4, backgroundColor: C.ground, borderRadius: 10 },
  groupText: { flex: 1, fontFamily: F.h6, fontSize: 13.5, color: C.navy2 },
  groupN: { fontFamily: F.b6, fontSize: 12.5, color: C.muted },
  summary: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.navy, borderRadius: 18, padding: 16 },
  sumN: { fontFamily: F.h7, fontSize: 34, color: C.white, lineHeight: 40 },
  sumL: { fontFamily: F.b5, fontSize: 13, color: C.onNavy },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 46, borderRadius: 14, backgroundColor: C.white, borderWidth: 1, borderColor: C.line },
  searchInput: { flex: 1, fontFamily: F.b4, fontSize: 15, color: C.navy },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: C.sky100, borderWidth: 1, borderColor: '#BFE3F3' },
  pillLight: { backgroundColor: C.white, borderColor: C.line },
  pillOn: { backgroundColor: C.navy, borderColor: C.navy },
  pillText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  hiddenNote: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderWidth: 1, borderRadius: 12, padding: 10 },
  hiddenText: { fontFamily: F.b5, fontSize: 13, color: '#92400E' },
  barN: { fontFamily: F.h7, fontSize: 16, color: C.navy },
  next: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.blue, paddingHorizontal: 18, height: 48, borderRadius: 14 },
  nextText: { fontFamily: F.h6, fontSize: 15.5, color: C.white },
  histBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  whoCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.white, borderRadius: 16, padding: 12, borderWidth: 1, borderColor: C.lineSoft },
  stack: { flexDirection: 'row', alignItems: 'center' },
  stackItem: { borderWidth: 2, borderColor: C.white, borderRadius: 20 },
  whoTitle: { fontFamily: F.h6, fontSize: 15, color: C.navy },
  change: { fontFamily: F.h6, fontSize: 14, color: C.blue },
  tpl: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18, backgroundColor: C.white, borderWidth: 1, borderColor: C.line },
  tplText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  label: { fontFamily: F.b6, fontSize: 13, color: C.muted },
  attachRow: { flexDirection: 'row', gap: 8 },
  attach: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 42, borderRadius: 12, backgroundColor: C.sky100 },
  attachOn: { backgroundColor: C.blue },
  attachText: { fontFamily: F.h6, fontSize: 13.5, color: C.blue },
  photoWrap: { position: 'relative' },
  photoX: { position: 'absolute', top: 8, right: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(11,36,52,0.7)', alignItems: 'center', justifyContent: 'center' },
  err: { fontFamily: F.b5, fontSize: 12.5, color: '#B91C1C' },
  ok: { fontFamily: F.b6, fontSize: 12.5, color: '#15803D' },
  cardHead: { fontFamily: F.h6, fontSize: 15.5, color: C.navy },
  dIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dTitle: { fontFamily: F.h6, fontSize: 14.5, color: C.navy },
  section: { fontFamily: F.h6, fontSize: 13.5, color: C.muted, letterSpacing: 0.2 },
  preview: { backgroundColor: C.white, borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: C.line, borderStyle: 'dashed' },
  senderDot: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' },
  senderDotText: { fontFamily: F.h6, fontSize: 13, color: C.white, maxWidth: 34, textAlign: 'center' },
  mTitle: { fontFamily: F.h7, fontSize: 16.5, color: C.navy },
  mBody: { fontFamily: F.b4, fontSize: 14.5, lineHeight: 23, color: C.navy2 },
  linkCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: C.ground, borderWidth: 1, borderColor: C.lineSoft },
  linkIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  linkHost: { fontFamily: F.h6, fontSize: 14, color: C.navy },
  linkUrl: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  confirmText: { fontFamily: F.b5, fontSize: 15, lineHeight: 24, color: C.navy },
  doneHero: { alignItems: 'center', gap: 10, backgroundColor: C.white, borderRadius: 20, padding: 22, borderWidth: 1, borderColor: C.lineSoft },
  doneIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#16A34A', alignItems: 'center', justifyContent: 'center' },
  doneTitle: { fontFamily: F.h7, fontSize: 19, color: C.navy, textAlign: 'center' },
  doneSub: { fontFamily: F.b4, fontSize: 14, color: C.muted, textAlign: 'center' },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { width: '48%', flexGrow: 1, backgroundColor: C.white, borderRadius: 16, padding: 14, gap: 6, borderWidth: 1, borderColor: C.lineSoft },
  statValue: { fontFamily: F.h7, fontSize: 17, color: C.navy },
  statLabel: { fontFamily: F.b5, fontSize: 12.5, color: C.muted },
  tabs: { flexDirection: 'row', backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.lineSoft, paddingHorizontal: 6 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderBottomWidth: 2.5, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: C.sky },
  tabText: { fontFamily: F.h6, fontSize: 14, color: C.muted },
  dotN: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  dotNText: { fontFamily: F.b6, fontSize: 11, color: C.white },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: C.white, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.lineSoft },
  rowFresh: { borderColor: '#BFE3F3', backgroundColor: '#F5FBFE' },
  rowName: { flex: 1, fontFamily: F.h6, fontSize: 15, color: C.navy },
  rowTime: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  rowUnit: { fontFamily: F.b6, fontSize: 12.5, color: C.blue },
  rowBody: { fontFamily: F.b4, fontSize: 14, lineHeight: 21, color: C.muted },
  unreadDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.sky, marginTop: 6 },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.sky100, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, maxWidth: 200 },
  miniText: { fontFamily: F.b5, fontSize: 11.5, color: C.blue },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: C.lineSoft, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: '#16A34A' },
  readText: { fontFamily: F.b6, fontSize: 12.5, color: C.navy2 },
  fab: { position: 'absolute', right: 18, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.blue, paddingHorizontal: 18, height: 52, borderRadius: 26, elevation: 6, shadowColor: '#0B2434', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  fabText: { fontFamily: F.h6, fontSize: 15, color: C.white },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 50, paddingHorizontal: 24 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: F.h6, fontSize: 17, color: C.navy },
  msgCard: { backgroundColor: C.white, borderRadius: 20, padding: 16, gap: 14, borderWidth: 1, borderColor: C.lineSoft },
  bigTitle: { fontFamily: F.h7, fontSize: 20, color: C.navy, lineHeight: 28 },
  bigBody: { fontFamily: F.b4, fontSize: 16, lineHeight: 27, color: C.navy2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, borderTopWidth: 1, borderTopColor: C.lineSoft, paddingTop: 12 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18, backgroundColor: C.ground },
  actionText: { fontFamily: F.h6, fontSize: 13, color: C.blue },
  pctBig: { fontFamily: F.h7, fontSize: 26, color: '#16A34A' },
  zoomBack: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  zoomX: { position: 'absolute', right: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  unreadCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.navy, borderRadius: 18, padding: 14 },
  unreadIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  unreadBadge: { position: 'absolute', top: -6, right: -6, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: C.navy },
  unreadBadgeText: { fontFamily: F.b6, fontSize: 10.5, color: C.white },
  unreadTitle: { fontFamily: F.h6, fontSize: 15, color: C.white },
  unreadSub: { fontFamily: F.b4, fontSize: 13, color: C.onNavy },
});
