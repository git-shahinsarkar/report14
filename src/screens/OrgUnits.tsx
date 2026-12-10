import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Easing, Image, LayoutAnimation, Linking, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bn, MONTHS_SHORT } from '../bn';
import { loggedIn } from '../cloud';
import { Icon, IconName } from '../icons';
import { useNav } from '../nav';
import {
  addUnit, BLOOD, BRANCH_KINDS, cancelHandover, cancelJoin, chainOf, checkHandover, childLevels, childrenOf, claimHandover, createCode, decide, deletePerson,
  deleteUnit, importLegacy, JoinRequest, myChain, MyChain, legacyAvailable, Level, LEVELS, levelName, levelRank, loadInbox, Membership, movePerson, myStatus, MyRequest, normCode, OrgCode,
  OrgData, OrgPerson, OrgUnit, orgError, peekCode, CodePeek, peopleOf, POSTS, prettyCode, profileFromMemberships, RANKS, revokeCode, savePerson, searchOrg, sendJoin,
  startHandover, subtree, unitCounts, unitOf, unitType, updateUnit, useInbox, useOrg, usePhoto, leaveUnit,
} from '../org';
import { pickPhoto, shrink } from '../photo';
import { refreshInbox, useInboxMsgs } from '../orgmsg';
import { PROFILE_KEY, useDoc, useStore } from '../store';
import { C, F } from '../theme';
import { keep } from '../palette';
import { BottomBar, Btn, Card, Dialog, Header, Notice, Rise, s, useToast } from '../ui';
import { PentagonBackdrop, PentagonMark } from '../pentagon';

// ---------- ছোট উপাদান ----------
const TINTS = ['#0A6A94', '#7C3AED', '#0F766E', '#B45309', '#BE123C', '#1D4ED8', '#4D7C0F', '#9333EA'];
const tint = (t: string) => TINTS[[...t].reduce((a, c) => (a + c.charCodeAt(0)) % 997, 0) % TINTS.length];
const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('') || '?';
// ইউনিটের ব্যাজ: নামের শুরুর সংখ্যা ('২ নং ওয়ার্ড' → ২), না থাকলে প্রথম অক্ষর (যুক্ত চিহ্নসহ)
const badgeOf = (n: string) => n.trim().match(/^[০-৯0-9]{1,3}|^[\s\S][\u0981-\u0983\u09BC\u09BE-\u09CD\u09D7]*/)?.[0] || '•';
const dateText = (ms: number | string) => {
  const d = new Date(ms);
  return isNaN(d.getTime()) ? '' : bn(d.getDate()) + ' ' + MONTHS_SHORT[d.getMonth()] + ' ' + bn(d.getFullYear());
};
const left = (ms: number) => {
  const h = Math.max(0, Math.round((ms - Date.now()) / 3600e3));
  return h >= 24 ? bn(Math.round(h / 24)) + ' দিন' : bn(h) + ' ঘণ্টা';
};

export function Avatar({ id, has, name, size = 46, uri }: { id?: string; has?: boolean; name: string; size?: number; uri?: string | null }) {
  const photo = usePhoto(id, !!has);
  const src = uri ?? photo;
  return src ? (
    <Image source={{ uri: src }} accessibilityIgnoresInvertColors style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.lineSoft }} />
  ) : (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tint(name), alignItems: 'center', justifyContent: 'center' }}>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: F.h6, fontSize: size < 40 ? size * 0.42 : size * 0.3, color: C.white, maxWidth: size - 8, textAlign: 'center' }}>{size < 40 ? [...initials(name)][0] ?? '?' : initials(name)}</Text>
    </View>
  );
}

/**
 * ট্যাবের পুরো তালিকা একসাথে আলতো ভেসে ওঠে (সারি ধরে ধরে আলাদা নয়) — তাই ট্যাব বদলালে
 * লেখা ভেঙে ভেঙে আসে না। key হিসেবে ট্যাবের নাম দিলে প্রতিবার নতুন করে চলে।
 */
function TabFade({ children }: { children: React.ReactNode }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [a]);
  return <Animated.View style={{ gap: 10, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>{children}</Animated.View>;
}

/** খোঁজার ফল ও প্রথম খোলার তালিকা: সারিগুলো একটু পরপর নিচ থেকে ভেসে ওঠে (প্রথম ১২টি) */
function Appear({ i, children }: { i: number; children: React.ReactNode }) {
  const a = useRef(new Animated.Value(i < 12 ? 0 : 1)).current;
  useEffect(() => {
    if (i >= 12) return;
    Animated.timing(a, { toValue: 1, duration: 320, delay: 30 + i * 35, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [a, i]);
  return <Animated.View style={{ opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>{children}</Animated.View>;
}

/** ইউনিটের নাম/সংখ্যা ঢোকার সময় আলতো স্প্রিং */
function Pop({ i = 0, children }: { i?: number; children: React.ReactNode }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(a, { toValue: 1, delay: i * 70, useNativeDriver: true, damping: 13, stiffness: 150 }).start();
  }, [a, i]);
  return <Animated.View style={{ opacity: a, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }}>{children}</Animated.View>;
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[st.chip, on && st.chipOn]}>
      <Text style={[st.chipText, on && { color: C.white }]}>{label}</Text>
    </Pressable>
  );
}

function Field({ label, value, onChange, placeholder, keyboard, multiline, max = 120 }: { label: string; value: string; onChange: (t: string) => void; placeholder?: string; keyboard?: 'phone-pad' | 'email-address'; multiline?: boolean; max?: number }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={st.label}>{label}</Text>
      <TextInput value={value} onChangeText={(t) => onChange(t.slice(0, max))} placeholder={placeholder} placeholderTextColor="#8AA0AE" keyboardType={keyboard} multiline={multiline} autoCapitalize="none" style={[s.input, multiline && { height: 84, textAlignVertical: 'top', paddingTop: 10 }]} />
    </View>
  );
}

function Empty({ icon, title, sub, action }: { icon: IconName; title: string; sub?: string; action?: { title: string; onPress: () => void } }) {
  return (
    <View style={st.empty}>
      <View style={st.emptyIcon}>
        <Icon name={icon} size={28} color={C.blue} width={2} />
      </View>
      <Text style={st.emptyTitle}>{title}</Text>
      {sub ? <Text style={[st.wrapText, { textAlign: 'center' }]}>{sub}</Text> : null}
      {action ? (
        <Pressable onPress={action.onPress} accessibilityRole="button" style={({ pressed }) => [st.emptyBtn, pressed && st.pressed]}>
          <Icon name="pen" size={15} width={2.2} color={C.white} />
          <Text style={st.emptyBtnText}>{action.title}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function AddButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.add, pressed && { opacity: 0.7 }]}>
      <Icon name="plus" size={18} width={2.4} color={C.blue} />
      <Text style={st.addText}>{title}</Text>
    </Pressable>
  );
}

// ---------- কাঠামোর মূল পাতা ----------
/** সাংগঠনিক কাঠামো: কাঠামো থাকলে সরাসরি নিজের মূল ইউনিটে; না থাকলে তৈরি বা কোড দিয়ে যুক্ত হওয়ার পথ */
export function OrgHome() {
  const { org, ready } = useOrg();
  if (!ready) return <Loading />;
  if (org.rootId) return <UnitScreen id={org.rootId} root />;
  return <Welcome org={org} />;
}

function Loading() {
  const nav = useNav();
  return (
    <View style={s.screen}>
      <Header title="সাংগঠনিক কাঠামো" onBack={nav.back} />
      <ActivityIndicator style={{ marginTop: 40 }} color={C.blue} />
    </View>
  );
}

/** আমার সদস্যপদ ও অনুরোধের অবস্থা; অনুমোদিত দায়িত্ব প্রোফাইলে বসিয়ে দেয় */
export function useMembership(): { requests: MyRequest[]; memberships: Membership[]; refresh: () => void; online: boolean } {
  const { saveDoc } = useStore();
  const profile = useDoc(PROFILE_KEY);
  const linked = useDoc('orgmember');
  const [st8, setSt8] = useState<{ requests: MyRequest[]; memberships: Membership[] }>({ requests: [], memberships: [] });
  const [online, setOnline] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!(await loggedIn())) return;
      const r = await myStatus().catch(() => null);
      if (!alive || !r) return;
      setOnline(true);
      setSt8(r);
      if (!profile) return;
      // প্রথমবার অনুমোদনের আগে 'orgmember' থাকে না — তখনো যেন প্রোফাইলে পদ বসে
      const lk = linked ?? {};
      const want = profileFromMemberships(r.memberships);
      const was = { duty: lk.duty ?? '', branch: lk.branch ?? '', rank: lk.rank ?? '' };
      if (want) {
        if (want.duty !== profile.duty || want.branch !== profile.branch || (want.rank && want.rank !== profile.rank)) {
          await saveDoc(PROFILE_KEY, { ...profile, duty: want.duty, branch: want.branch, rank: want.rank || profile.rank || '' });
        }
        if (want.duty !== was.duty || want.branch !== was.branch || want.rank !== was.rank) await saveDoc('orgmember', { ...want, on: '1' });
      } else if (lk.on === '1') {
        // কাঠামো থেকে সরিয়ে দেওয়া হয়েছে: কাঠামোর বসানো দায়িত্ব মুছে যায়
        const next = { ...profile };
        if (next.duty === was.duty) next.duty = '';
        if (next.branch === was.branch) next.branch = '';
        await saveDoc(PROFILE_KEY, next);
        await saveDoc('orgmember', {});
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, !!profile, !!linked]);
  return { ...st8, refresh: () => setTick((x) => x + 1), online };
}

function MyStatus() {
  const toast = useToast();
  const { requests, memberships, refresh } = useMembership();
  const pending = requests.filter((r) => r.status === 'pending' || (r.status === 'rejected' && Date.now() - new Date(r.at).getTime() < 7 * 864e5));
  if (!memberships.length && !pending.length) return null;
  return (
    <View style={{ gap: 10 }}>
      <Text style={st.section}>আমার সদস্যপদ</Text>
      {memberships.map((m) => (
        <View key={m.owner + m.unitName} style={st.member}>
          <View style={[st.memberIcon, { backgroundColor: m.kind === 'resp' ? '#E0F2FE' : '#F0FDF4' }]}>
            <Icon name={m.kind === 'resp' ? 'shieldCheck' : 'users'} size={20} width={2} color={m.kind === 'resp' ? C.blue : '#15803D'} />
          </View>
          <View style={st.grow}>
            <Text style={st.memberTitle}>{m.kind === 'resp' ? m.post : 'জনশক্তি'} · {m.unitName}</Text>
            <Text style={st.wrapText}>{[m.unitLevel, m.rank, m.ownerName ? 'দায়িত্বশীল: ' + m.ownerName : ''].filter(Boolean).join(' · ')}</Text>
          </View>
          <Pressable
            onPress={() =>
              Alert.alert('সদস্যপদ ছাড়বেন?', m.unitName + ' থেকে আপনার যুক্ত থাকা শেষ হবে।', [
                { text: 'না' },
                { text: 'ছাড়ুন', style: 'destructive', onPress: () => leaveUnit(m.owner).then(refresh).catch((e) => toast(orgError(e))) },
              ])
            }
            accessibilityRole="button"
            accessibilityLabel="সদস্যপদ ছাড়ুন"
            style={st.iconSm}
          >
            <Icon name="logout" size={16} width={2} color={C.muted} />
          </Pressable>
        </View>
      ))}
      {pending.map((r) => (
        <View key={r.id} style={[st.member, { borderColor: r.status === 'rejected' ? '#FECACA' : '#FDE68A', backgroundColor: r.status === 'rejected' ? '#FEF2F2' : '#FFFBEB' }]}>
          <View style={[st.memberIcon, { backgroundColor: r.status === 'rejected' ? '#FEE2E2' : '#FEF3C7' }]}>
            <Icon name={r.status === 'rejected' ? 'close' : 'clock'} size={20} width={2} color={r.status === 'rejected' ? '#B91C1C' : '#B45309'} />
          </View>
          <View style={st.grow}>
            <Text style={st.memberTitle}>{r.kind === 'resp' ? r.post : 'জনশক্তি'} · {r.unitName}</Text>
            <Text style={[st.wrapText, { color: r.status === 'rejected' ? '#991B1B' : '#92400E' }]}>{r.status === 'rejected' ? 'অনুরোধ গ্রহণ করা হয়নি' : 'অনুমোদনের অপেক্ষায় (Request Approval Pending)'}</Text>
          </View>
          {r.status === 'pending' ? (
            <Pressable onPress={() => cancelJoin(r.id).then(refresh).catch((e) => toast(orgError(e)))} accessibilityRole="button" accessibilityLabel="অনুরোধ বাতিল" style={st.iconSm}>
              <Icon name="close" size={16} width={2} color={C.muted} />
            </Pressable>
          ) : null}
        </View>
      ))}
      <Text style={[st.wrapText, { fontSize: 12.5 }]}>অনুমোদনের পর আপনার দায়িত্ব ও শাখা প্রোফাইলে নিজে থেকে বসে যায়।</Text>
      {memberships.length ? <LeaderChain /> : null}
    </View>
  );
}

/**
 * আমার ঊর্ধ্বতন দায়িত্বশীল: নিজের ইউনিট থেকে ধাপে ধাপে ওপরের সব ইউনিটের দায়িত্বশীল (শুধু দায়িত্বশীল, জনশক্তি নয়;
 * পাশের ইউনিটের কেউ নয়) — যেমন উপশাখা → ওয়ার্ড → থানা।
 */
function LeaderChain() {
  const [list, setList] = useState<MyChain[] | null>(null);
  useEffect(() => {
    myChain().then(setList).catch(() => setList([]));
  }, []);
  if (list === null) return <ActivityIndicator color={C.blue} />;
  if (!list.length) return <Text style={[st.wrapText, { fontSize: 12.5 }]}>আপনার দায়িত্বশীল কাঠামো হালনাগাদ করলে এখানে ঊর্ধ্বতন দায়িত্বশীলদের দেখা যাবে।</Text>;
  return (
    <View style={{ gap: 10, marginTop: 6 }}>
      <Text style={st.section}>আমার ঊর্ধ্বতন দায়িত্বশীল</Text>
      {list.map((o) => (
        <View key={o.owner} style={st.chainCard}>
          {[...o.chain].reverse().map((u, i, all) => (
            <Appear key={i} i={i}>
              <View style={st.chainRow}>
                <View style={st.chainRail}>
                  <View style={[st.chainDot, u.mine && { backgroundColor: C.sky, borderColor: C.sky }]} />
                  {i < all.length - 1 ? <View style={st.chainLine} /> : null}
                </View>
                <View style={[st.grow, { paddingBottom: i < all.length - 1 ? 14 : 0, gap: 6 }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Text style={st.chainUnit}>{u.name}</Text>
                    <View style={[st.chainTag, u.mine && { backgroundColor: C.sky100 }]}>
                      <Text style={[st.chainTagText, u.mine && { color: C.blue }]}>{u.mine ? 'আপনার ' + u.type : u.type}</Text>
                    </View>
                  </View>
                  {u.leaders.length === 0 ? <Text style={st.wrapText}>দায়িত্বশীল যুক্ত হয়নি</Text> : null}
                  {u.leaders.map((l, k) => (
                    <View key={k} style={st.chainLeader}>
                      <View style={st.chainAvatar}><Text style={st.chainInit}>{(l.name.trim()[0] ?? '?')}</Text></View>
                      <View style={st.grow}>
                        <Text style={st.memberTitle} numberOfLines={1}>{l.name || 'নাম নেই'}</Text>
                        <Text style={st.wrapText} numberOfLines={1}>{[l.post, l.rank].filter(Boolean).join(' · ')}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            </Appear>
          ))}
        </View>
      ))}
    </View>
  );
}

/** যুক্ত জনশক্তি/দায়িত্বশীলের জন্য: দায়িত্বশীলের পাঠানো বার্তা */
function MessagesEntry() {
  const nav = useNav();
  const { list, unread } = useInboxMsgs();
  const [on, setOn] = useState(false);
  useEffect(() => {
    loggedIn().then((x) => {
      setOn(x);
      if (x) refreshInbox().catch(() => {});
    });
  }, []);
  if (!on && !list.length) return null;
  return (
    <Pressable onPress={() => nav.go({ name: 'orgMessages', tab: 'in' })} accessibilityRole="button" style={({ pressed }) => [st.bigAction, pressed && st.pressed]}>
      <View style={[st.bigIcon, { backgroundColor: '#7C3AED' }]}>
        <Icon name="inbox" size={24} width={2} color={C.white} />
      </View>
      <View style={st.grow}>
        <Text style={st.actionTitle}>সাংগঠনিক বার্তা</Text>
        <Text style={st.wrapText}>{unread ? bn(unread) + 'টি নতুন বার্তা' : list.length ? bn(list.length) + 'টি বার্তা' : 'দায়িত্বশীলের পাঠানো নোটিশ, ছবি ও লিংক'}</Text>
      </View>
      {unread ? (
        <View style={st.newBadge}>
          <Text style={st.newBadgeText}>{bn(unread)}</Text>
        </View>
      ) : (
        <Icon name="right" size={20} width={2} color={C.muted} />
      )}
    </Pressable>
  );
}

/** ধীরে ঘুরতে থাকা কক্ষপথ */
function Spin({ children }: { children: React.ReactNode }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 14000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [a]);
  return <Animated.View style={{ position: 'absolute', transform: [{ rotate: a.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>{children}</Animated.View>;
}

function Welcome({ org }: { org: OrgData }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [legacy, setLegacy] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    loggedIn().then((on) => (on ? legacyAvailable().then(setLegacy) : null));
  }, []);
  return (
    <View style={s.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View style={[st.welcome, { paddingTop: insets.top + 10 }]}>
          <PentagonBackdrop />
          <Pressable onPress={nav.back} accessibilityRole="button" accessibilityLabel="পেছনে যান" style={st.heroBack}>
            <Icon name="left" size={24} width={2} color={C.white} />
          </Pressable>
          <View style={st.orbit}>
            <Spin><View style={st.orbitRing} /></Spin>
            <View style={st.orbitCore}>
              <Icon name="tree" size={34} width={1.8} color={C.white} />
            </View>
            {(['users', 'shieldCheck', 'user'] as IconName[]).map((ic, i) => (
              <View key={ic} style={[st.orbitDot, [{ top: 4, left: 66 }, { top: 96, left: 6 }, { top: 92, left: 124 }][i]]}>
                <Icon name={ic} size={14} width={2} color={C.navy} />
              </View>
            ))}
          </View>
          <Text style={st.welcomeTitle}>সাংগঠনিক কাঠামো</Text>
          <Text style={st.welcomeSub}>কেন্দ্র থেকে উপশাখা — ইউনিট, দায়িত্বশীল ও জনশক্তি এক জায়গায়। সব আপনার ফোনেই থাকে, ইন্টারনেট ছাড়াও চলে।</Text>
        </View>
        <View style={{ paddingHorizontal: 16, gap: 12, marginTop: -28 }}>
          {org.gone ? <Notice text={`"${org.gone.name}" কাঠামোটি ${org.gone.to || 'নতুন দায়িত্বশীল'}-এর কাছে হস্তান্তর হয়েছে (${dateText(org.gone.at)})।`} /> : null}
          <Pressable onPress={() => nav.go({ name: 'orgUnitForm', parent: null })} accessibilityRole="button" style={({ pressed }) => [st.bigAction, pressed && st.pressed]}>
            <View style={[st.bigIcon, { backgroundColor: C.navy }]}>
              <Icon name="plus" size={26} width={2.4} color={C.white} />
            </View>
            <View style={st.grow}>
              <Text style={st.actionTitle}>কাঠামো তৈরি করুন</Text>
              <Text style={st.wrapText}>নিজের ইউনিট বানিয়ে দায়িত্বশীল, জনশক্তি ও অধীন ইউনিট (ওয়ার্ড, উপশাখা) যোগ করুন</Text>
            </View>
            <Icon name="right" size={20} width={2} color={C.muted} />
          </Pressable>
          <Pressable onPress={() => nav.go({ name: 'orgJoin' })} accessibilityRole="button" style={({ pressed }) => [st.bigAction, pressed && st.pressed]}>
            <View style={[st.bigIcon, { backgroundColor: C.sky }]}>
              <Icon name="shieldCheck" size={26} width={2} color={C.white} />
            </View>
            <View style={st.grow}>
              <Text style={st.actionTitle}>কোড দিয়ে যুক্ত হোন</Text>
              <Text style={st.wrapText}>দায়িত্বশীল বা জনশক্তি হিসেবে — দায়িত্বশীলের দেওয়া এক-বারের কোড বসান</Text>
            </View>
            <Icon name="right" size={20} width={2} color={C.muted} />
          </Pressable>
          <Pressable onPress={() => nav.go({ name: 'orgHandover', mode: 'take' })} accessibilityRole="button" style={({ pressed }) => [st.smallAction, pressed && st.pressed]}>
            <Icon name="send" size={18} width={2} color={C.blue} />
            <Text style={st.smallText}>হস্তান্তরের কোড পেয়েছেন? পুরো কাঠামো নিন</Text>
          </Pressable>
          {legacy ? (
            <Pressable
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  const n = await importLegacy();
                  toast(bn(n) + 'টি ইউনিট ফোনে আনা হয়েছে');
                } catch (e) {
                  toast(orgError(e));
                } finally {
                  setBusy(false);
                }
              }}
              accessibilityRole="button"
              style={({ pressed }) => [st.smallAction, pressed && st.pressed]}
            >
              <Icon name="cloud" size={18} width={2} color={C.blue} />
              <Text style={st.smallText}>{busy ? 'আনা হচ্ছে…' : 'আগের সংস্করণে বানানো কাঠামো ফোনে আনুন'}</Text>
            </Pressable>
          ) : null}
          <MessagesEntry />
          <MyStatus />
          <View style={st.trust}>
            <Text style={st.trustHead}>নিরাপদ ও ব্যক্তিগত</Text>
            {[
              ['lock', 'কাঠামো ও ছবি শুধু আপনার ফোনে'],
              ['cloud', 'Google Drive-এ নিজের ব্যাকআপ'],
              ['shieldCheck', 'কোড এক-বারের, অনুমোদন ছাড়া কেউ ঢুকতে পারে না'],
            ].map(([ic, t]) => (
              <View key={t} style={st.trustRow}>
                <Icon name={ic as IconName} size={16} width={2} color="#15803D" />
                <Text style={st.trustText}>{t}</Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

// ---------- ইউনিটের পাতা ----------
type Tab = 'resp' | 'member' | 'units';

export function UnitScreen({ id, root }: { id: string; root?: boolean }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { org, ready } = useOrg();
  const inbox = useInbox();
  const [edit, setEdit] = useState(false);
  const [tab, setTab] = useState<Tab>('resp');
  const [q, setQ] = useState('');
  const [searching, setSearching] = useState(false);
  const [codeShow, setCodeShow] = useState<OrgCode | null>(null);
  const unit = unitOf(org, id);
  const msgUnread = useInboxMsgs().unread;
  useEffect(() => {
    loggedIn().then((on) => {
      if (!on) return;
      loadInbox(true).catch(() => {});
      if (org.handover) checkHandover().catch(() => {});
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const counts = useMemo(() => (unit ? unitCounts(org, unit.id) : null), [org, unit]);
  const chain = useMemo(() => (unit ? chainOf(org, unit.id) : []), [org, unit]);
  if (!ready) return <Loading />;
  if (!unit || !counts) {
    return (
      <View style={s.screen}>
        <Header title="সাংগঠনিক কাঠামো" onBack={nav.back} />
        <Empty icon="tree" title="ইউনিটটি আর নেই" sub="হয়তো মুছে ফেলা হয়েছে।" />
      </View>
    );
  }
  const resp = peopleOf(org, unit.id, 'resp');
  const members = peopleOf(org, unit.id, 'member');
  const kids = childrenOf(org, unit.id);
  const below = subtree(org, unit.id).length - 1;
  const myInbox = inbox.filter((r) => r.unitKey === unit.id);
  const unitCodes = org.codes.filter((c) => c.unitId === unit.id && c.expiresAt > Date.now());
  // ওপরের হিসাব: "৩ দায়িত্বশীল · ১ জনশক্তি · ৫ ওয়ার্ড · ১ উপশাখা" — চাপলে সেই তালিকা খোলে
  const stats: { n: number; label: string; tab: Tab }[] = [
    { n: counts.resp, label: 'দায়িত্বশীল', tab: 'resp' },
    { n: counts.member, label: 'জনশক্তি', tab: 'member' },
    ...counts.below.map((b) => ({ n: b.n, label: b.label, tab: 'units' as Tab })),
  ];
  const switchTab = (t: Tab) => setTab(t);
  const toggleEdit = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setEdit((e) => !e);
  };
  const openPerson = (p: OrgPerson) => (edit ? nav.go({ name: 'orgPerson', unit: unit.id, id: p.id }) : nav.go({ name: 'orgPersonView', id: p.id }));
  const found = searching && root ? searchOrg(org, q, unit.id) : null;
  // "নিচের ইউনিট" নয় — নিচের স্তরের আসল নাম (থানার ভেতরে "ওয়ার্ড", ওয়ার্ডের ভেতরে "উপশাখা")
  const kidTypes = Array.from(new Set(kids.map((k) => unitType(k))));
  const nextLevel = LEVELS[levelRank(unit.level) + 1];
  const kidLabel = kidTypes.length ? kidTypes.join(' ও ') : nextLevel ? nextLevel.name : 'ইউনিট';
  const TABS: { id: Tab; label: string; n?: number }[] = [
    { id: 'resp', label: 'দায়িত্বশীল', n: resp.length + myInbox.filter((r) => r.kind === 'resp').length },
    { id: 'member', label: 'জনশক্তি', n: members.length + myInbox.filter((r) => r.kind === 'member').length },
    ...(unit.level === 'sub' && !kids.length ? [] : [{ id: 'units' as Tab, label: kidLabel, n: kids.length }]),
  ];

  return (
    <View style={s.screen}>
      <View style={[st.hero, { paddingTop: insets.top + 8 }]}>
        <PentagonBackdrop />
        <View style={st.heroTop}>
          <Pressable onPress={nav.back} accessibilityRole="button" accessibilityLabel="পেছনে যান" style={st.heroBtn}>
            <Icon name="left" size={22} width={2} color={C.white} />
          </Pressable>
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => nav.go({ name: 'orgMessages', tab: 'out' })} accessibilityRole="button" accessibilityLabel="সাংগঠনিক বার্তা" style={st.heroBtn}>
            <Icon name="inbox" size={19} width={2} color={C.white} />
            {msgUnread ? <View style={st.heroDot} /> : null}
          </Pressable>
          {root ? (
            <Pressable onPress={() => { setSearching((x) => !x); setQ(''); }} accessibilityRole="button" accessibilityLabel="পুরো কাঠামোয় খুঁজুন" style={st.heroBtn}>
              <Icon name={searching ? 'close' : 'search'} size={20} width={2} color={C.white} />
            </Pressable>
          ) : null}
          <Pressable onPress={toggleEdit} accessibilityRole="button" accessibilityLabel={edit ? 'সম্পাদনা শেষ' : 'সম্পাদনা'} style={[st.heroBtn, edit && { backgroundColor: C.sky, width: undefined, paddingHorizontal: 14 }]}>
            {edit ? <Text style={st.doneText}>সম্পন্ন</Text> : <Icon name="pen" size={18} width={2.2} color={C.white} />}
          </Pressable>
        </View>
        {chain.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
            {chain.slice(0, -1).map((u) => (
              <Pressable key={u.id} onPress={() => nav.go({ name: 'orgUnit', id: u.id })} accessibilityRole="button" style={st.crumb}>
                <Text style={st.crumbText} numberOfLines={1}>{u.name}</Text>
                <Icon name="right" size={12} width={2.2} color={C.onNavy} />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        <View style={{ gap: 2 }}>
          <View style={st.levelPill}>
            <Icon name="tree" size={12} width={2.2} color="#BAE6FD" />
            <Text style={st.levelText} numberOfLines={1}>{unitType(unit)}</Text>
          </View>
          <Pop>
            <Text style={st.heroTitle} numberOfLines={2}>{unit.name}</Text>
          </Pop>
          {unit.from || unit.to ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <Icon name="pin" size={14} width={2} color={C.onNavy} />
              <Text style={st.heroArea} numberOfLines={1}>{[unit.from, unit.to].filter(Boolean).join(' — ')}</Text>
            </View>
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 4 }}>
          {stats.map((x, si) => (
            <Pop key={x.label} i={si + 1}>
            <Pressable
              key={x.label}
              onPress={() => (found ? null : switchTab(x.tab))}
              accessibilityRole="button"
              accessibilityLabel={bn(x.n) + ' ' + x.label}
              style={({ pressed }) => [st.stat, !found && tab === x.tab && st.statOn, pressed && { opacity: 0.8 }]}
            >
              <Text style={st.statN}>{bn(x.n)}</Text>
              <Text style={st.statL} numberOfLines={1}>{x.label}</Text>
            </Pressable>
            </Pop>
          ))}
        </ScrollView>
        {edit ? (
          <View style={st.editBanner}>
            <Icon name="pen" size={15} width={2.2} color="#7C2D12" />
            <Text style={st.editBannerText}>সম্পাদনা চালু — যোগ করুন, নামে চাপ দিয়ে বদলান, শেষে "সম্পন্ন"</Text>
          </View>
        ) : (
          <Pressable onPress={() => nav.go({ name: 'orgSend', unitId: unit.id })} accessibilityRole="button" style={({ pressed }) => [st.sendPill, pressed && { opacity: 0.85 }]}>
            <View style={st.sendIcon}>
              <Icon name="megaphone" size={17} width={2} color={C.white} />
            </View>
            <Text style={st.sendPillText} numberOfLines={1}>{root ? 'সবাইকে বার্তা পাঠান' : 'এই ইউনিটে বার্তা পাঠান'}</Text>
            <Icon name="right" size={16} width={2.2} color={C.navy} />
          </Pressable>
        )}
      </View>

      {found ? (
        <View style={{ flex: 1 }}>
          <View style={{ padding: 12 }}>
            <View style={st.search}>
              <Icon name="search" size={18} width={2} color={C.muted} />
              <TextInput value={q} onChangeText={setQ} autoFocus placeholder="নাম, ফোন, পদ বা ইউনিট খুঁজুন" placeholderTextColor="#8AA0AE" style={st.searchInput} />
            </View>
          </View>
          <ScrollView contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 8, paddingBottom: insets.bottom + 20 }} keyboardShouldPersistTaps="handled">
            {found.units.map((u) => (
              <UnitCard key={u.id} org={org} u={u} onPress={() => nav.go({ name: 'orgUnit', id: u.id })} />
            ))}
            {found.people.map((p, i) => (
              <Appear key={p.id} i={i}>
                <PersonRow p={p} sub={unitOf(org, p.unitId)?.name} onPress={() => nav.go({ name: 'orgPersonView', id: p.id })} />
              </Appear>
            ))}
            {q.trim() && !found.units.length && !found.people.length ? <Empty icon="search" title="কিছু পাওয়া যায়নি" /> : null}
          </ScrollView>
        </View>
      ) : (
        <>
          <View style={st.tabsWrap}>
            <View style={st.tabs} accessibilityRole="tablist">
              {TABS.map((t) => {
                const on = tab === t.id;
                return (
                  <Pressable key={t.id} onPress={() => switchTab(t.id)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[st.tab, on && st.tabOn]}>
                    <Text style={[st.tabText, on && st.tabTextOn]} numberOfLines={1}>{t.label}</Text>
                    {t.n != null ? (
                      <View style={[st.tabBadge, on && st.tabBadgeOn]}>
                        <Text style={[st.tabN, on && { color: C.navy }]}>{bn(t.n)}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
          <Rise>
            <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 12, gap: 10, paddingBottom: insets.bottom + 28 }}>
              {tab === 'resp' || tab === 'member' ? (
                <TabFade key={tab}>
                  {myInbox.filter((r) => r.kind === tab).map((r) => (
                    <PendingRow key={r.id} r={r} onPress={() => nav.go({ name: 'orgRequest', id: r.id })} />
                  ))}
                  {(tab === 'resp' ? resp : members).map((p, i, all) => (
                    <PersonRow
                      key={p.id}
                      p={p}
                      onPress={() => openPerson(p)}
                      edit={edit}
                      onUp={i > 0 ? () => movePerson(p.id, -1) : undefined}
                      onDown={i < all.length - 1 ? () => movePerson(p.id, 1) : undefined}
                    />
                  ))}
                  {!(tab === 'resp' ? resp : members).length && !myInbox.some((r) => r.kind === tab) ? (
                    <Empty
                      icon={tab === 'resp' ? 'shieldCheck' : 'users'}
                      title={tab === 'resp' ? 'এখনো কোনো দায়িত্বশীল নেই' : 'এখনো কোনো জনশক্তি নেই'}
                      sub={edit ? 'নিচের বোতাম থেকে নিজে লিখে বা এক-বারের কোড দিয়ে যোগ করুন' : 'সম্পাদনা চালু করলে যোগ করার বোতাম আসবে'}
                      action={edit ? undefined : { title: 'সম্পাদনা চালু করুন', onPress: toggleEdit }}
                    />
                  ) : null}
                  {edit ? <AddButton title={tab === 'resp' ? 'দায়িত্বশীল যোগ করুন' : 'জনশক্তি যোগ করুন'} onPress={() => nav.go({ name: 'orgPerson', unit: unit.id, member: tab === 'member' })} /> : null}
                  {edit && unitCodes.filter((c) => c.kind === tab).length ? (
                    <View style={{ gap: 8, marginTop: 6 }}>
                      <Text style={st.section}>চালু কোড</Text>
                      {unitCodes.filter((c) => c.kind === tab).map((c) => (
                        <Pressable key={c.id} onPress={() => setCodeShow(c)} accessibilityRole="button" style={st.codeRow}>
                          <View style={st.codeIcon}>
                            <Icon name="qr" size={18} width={2} color={C.blue} />
                          </View>
                          <View style={st.grow}>
                            <Text style={st.codeText}>{prettyCode(c.code)}</Text>
                            <Text style={st.wrapText} numberOfLines={1}>{(c.post || 'জনশক্তি') + ' · আর ' + left(c.expiresAt)}</Text>
                          </View>
                          <Pressable onPress={() => revokeCode(c.id)} accessibilityRole="button" accessibilityLabel="কোড বাতিল" style={st.iconSm}>
                            <Icon name="trash" size={16} width={2} color="#B91C1C" />
                          </Pressable>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </TabFade>
              ) : null}

              {tab === 'units' ? (
                <TabFade key="units">
                  {groupByType(kids).map(([label, list]) => (
                    <View key={label} style={{ gap: 8 }}>
                      <Text style={st.section}>{label} · {bn(list.length)}</Text>
                      {list.map((u) => (
                        <UnitCard key={u.id} org={org} u={u} onPress={() => nav.go({ name: 'orgUnit', id: u.id })} />
                      ))}
                    </View>
                  ))}
                  {!kids.length ? (
                    <Empty
                      icon="tree"
                      title={'কোনো ' + kidLabel + ' নেই'}
                      sub={unit.level === 'sub' ? 'উপশাখা সবচেয়ে নিচের স্তর।' : edit ? 'নিচের বোতাম থেকে ' + kidLabel + ' যোগ করুন' : 'সম্পাদনা চালু করলে ' + kidLabel + ' যোগ করা যাবে'}
                      action={edit || unit.level === 'sub' ? undefined : { title: 'সম্পাদনা চালু করুন', onPress: toggleEdit }}
                    />
                  ) : null}
                  {edit && unit.level !== 'sub' ? <AddButton title={kidLabel + ' যোগ করুন'} onPress={() => nav.go({ name: 'orgUnitForm', parent: unit.id })} /> : null}
                  {below > kids.length ? <Text style={[st.wrapText, { textAlign: 'center' }]}>সব মিলিয়ে এর অধীনে {bn(below)}টি ইউনিট</Text> : null}
                </TabFade>
              ) : null}

              {edit ? (
                <View style={{ gap: 8, marginTop: 10 }}>
                  <Text style={st.section}>ইউনিট</Text>
                  <ManageRow icon="pen" title="ইউনিটের নাম ও এলাকা বদলান" onPress={() => nav.go({ name: 'orgUnitForm', id: unit.id })} />
                  {root ? <ManageRow icon="send" title="কাঠামো হস্তান্তর করুন" sub="নতুন দায়িত্বশীলের ফোনে পুরো কাঠামো চলে যাবে" onPress={() => nav.go({ name: 'orgHandover', mode: 'give' })} /> : null}
                  <ManageRow
                    icon="trash"
                    danger
                    title={root ? 'পুরো কাঠামো মুছুন' : 'ইউনিটটি মুছুন'}
                    sub={below ? `নিচের ${bn(below)}টি ইউনিট ও সবার তথ্যও মুছে যাবে` : undefined}
                    onPress={() =>
                      Alert.alert(root ? 'পুরো কাঠামো মুছবেন?' : unit.name + ' মুছবেন?', 'এই ইউনিট, নিচের সব ইউনিট, দায়িত্বশীল, জনশক্তি ও ছবি এই ফোন থেকে মুছে যাবে। Drive-এ আগের ব্যাকআপ থাকলে সেখান থেকে ফেরানো যাবে।', [
                        { text: 'না' },
                        { text: 'মুছুন', style: 'destructive', onPress: () => deleteUnit(unit.id).then(() => (root ? null : nav.back())).catch((e) => toast(orgError(e))) },
                      ])
                    }
                  />
                </View>
              ) : null}

              {root && !edit ? (
                <View style={{ gap: 10, marginTop: 10 }}>
                  {org.handover ? <Notice text={`হস্তান্তর চলছে: কোড ${prettyCode(org.handover.code)} · আর ${left(org.handover.expiresAt)} চলবে। নতুন দায়িত্বশীল কোড দিলে কাঠামো এই ফোন থেকে সরে যাবে।`} /> : null}
                  <MyStatus />
                  <Pressable onPress={() => nav.go({ name: 'orgJoin' })} accessibilityRole="button" style={({ pressed }) => [st.smallAction, pressed && st.pressed]}>
                    <Icon name="shieldCheck" size={18} width={2} color={C.blue} />
                    <Text style={st.smallText}>কোড দিয়ে অন্য ইউনিটে যুক্ত হোন</Text>
                  </Pressable>
                </View>
              ) : null}
            </ScrollView>
          </Rise>
        </>
      )}
      <CodeDialog code={codeShow} onClose={() => setCodeShow(null)} />
    </View>
  );
}

function groupByType(list: OrgUnit[]): [string, OrgUnit[]][] {
  const m = new Map<string, OrgUnit[]>();
  for (const u of [...list].sort((a, b) => levelRank(a.level) - levelRank(b.level))) {
    const k = unitType(u);
    m.set(k, [...(m.get(k) ?? []), u]);
  }
  return [...m.entries()];
}

function ManageRow({ icon, title, sub, onPress, danger }: { icon: IconName; title: string; sub?: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.manage, pressed && st.pressed]}>
      <View style={[st.manageIcon, danger && { backgroundColor: '#FEE2E2' }]}>
        <Icon name={icon} size={18} width={2} color={danger ? '#B91C1C' : C.blue} />
      </View>
      <View style={st.grow}>
        <Text style={[st.manageTitle, danger && { color: '#B91C1C' }]}>{title}</Text>
        {sub ? <Text style={st.wrapText}>{sub}</Text> : null}
      </View>
      <Icon name="right" size={18} width={2} color={C.muted} />
    </Pressable>
  );
}

function UnitCard({ org, u, onPress }: { org: OrgData; u: OrgUnit; onPress: () => void }) {
  const c = unitCounts(org, u.id);
  const head = peopleOf(org, u.id, 'resp')[0];
  const color = tint(unitType(u));
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={u.name + ', ' + unitType(u)} style={({ pressed }) => [st.unitCard, pressed && st.pressed]}>
      <View style={[st.unitAccent, { backgroundColor: color }]} />
      <PentagonMark size={50} fill={color} line="rgba(255,255,255,0.75)">
        <Text style={[st.unitBadgeText, { marginTop: 4 }]} numberOfLines={1} adjustsFontSizeToFit>{badgeOf(u.name)}</Text>
      </PentagonMark>
      <View style={[st.grow, { gap: 3 }]}>
        <Text style={st.unitName} numberOfLines={1}>{u.name}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name={head ? 'shieldCheck' : 'info'} size={13} width={2} color={head ? C.blue : '#B45309'} />
          <Text style={[st.unitHead, !head && { color: '#B45309' }]} numberOfLines={1}>
            {head ? (head.post ? head.post + ': ' : '') + head.name : 'দায়িত্বশীল এখনো নেই'}
          </Text>
        </View>
        <View style={st.miniStats}>
          <Text style={st.mini}>{bn(c.resp)} দায়িত্বশীল</Text>
          <Text style={st.mini}>{bn(c.member)} জনশক্তি</Text>
          {c.below.map((b) => (
            <Text key={b.label} style={st.mini}>{bn(b.n)} {b.label}</Text>
          ))}
        </View>
      </View>
      <View style={st.chev}>
        <Icon name="right" size={16} width={2.2} color={C.blue} />
      </View>
    </Pressable>
  );
}

function PersonRow({ p, sub, onPress, edit, onUp, onDown }: { p: OrgPerson; sub?: string; onPress: () => void; edit?: boolean; onUp?: () => void; onDown?: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={p.name + (p.post ? ', ' + p.post : '')} style={({ pressed }) => [st.person, edit && st.personEdit, pressed && st.pressed]}>
      <View>
        <Avatar id={p.id} has={p.hasPhoto} name={p.name} size={50} />
        {p.userId ? (
          <View style={st.onlineDot}>
            <Icon name="check" size={9} width={3.4} color={C.white} />
          </View>
        ) : null}
      </View>
      <View style={[st.grow, { gap: 4 }]}>
        <Text style={st.personName} numberOfLines={1}>{p.name}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {p.post ? (
            <View style={st.postChip}>
              <Text style={st.postChipText} numberOfLines={1}>{p.post}</Text>
            </View>
          ) : null}
          {p.rank ? <Text style={st.rankText}>{p.rank}</Text> : null}
          {p.userId ? <Text style={st.linkedText}>অ্যাপে যুক্ত</Text> : null}
        </View>
        {sub ? <Text style={st.wrapText} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {edit ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pressable disabled={!onUp} onPress={onUp} hitSlop={4} accessibilityRole="button" accessibilityLabel="ওপরে" style={[st.iconSm, !onUp && { opacity: 0.3 }]}>
            <Icon name="up" size={17} width={2.2} color={C.navy} />
          </Pressable>
          <Pressable disabled={!onDown} onPress={onDown} hitSlop={4} accessibilityRole="button" accessibilityLabel="নিচে" style={[st.iconSm, !onDown && { opacity: 0.3 }]}>
            <Icon name="down" size={17} width={2.2} color={C.navy} />
          </Pressable>
        </View>
      ) : p.phone ? (
        <Pressable onPress={() => Linking.openURL('tel:' + p.phone)} accessibilityRole="button" accessibilityLabel={p.name + '-কে কল করুন'} style={({ pressed }) => [st.callBtn, pressed && { opacity: 0.7 }]}>
          <Icon name="call" size={18} width={2} color="#15803D" />
        </Pressable>
      ) : (
        <Icon name="right" size={16} width={2} color={C.muted} />
      )}
    </Pressable>
  );
}

function PendingRow({ r, onPress }: { r: JoinRequest; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.pending, pressed && st.pressed]}>
      <Avatar name={r.profile.name || '?'} uri={r.photo} size={50} />
      <View style={[st.grow, { gap: 4 }]}>
        <Text style={st.personName} numberOfLines={1}>{r.profile.name || 'নাম নেই'}</Text>
        <View style={st.postChip}>
          <Text style={st.postChipText} numberOfLines={1}>{r.kind === 'resp' ? r.post : 'জনশক্তি'}</Text>
        </View>
        <View style={st.pendingBadge}>
          <Icon name="clock" size={11} width={2.4} color="#92400E" />
          <Text style={st.pendingText}>Request Approval Pending</Text>
        </View>
      </View>
      <Icon name="right" size={18} width={2} color="#B45309" />
    </Pressable>
  );
}

function CodeDialog({ code, onClose }: { code: OrgCode | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  if (!code) return null;
  const msg = `ব্যক্তিগত রিপোর্ট অ্যাপে সাংগঠনিক কাঠামোতে যুক্ত হতে এই এক-বারের কোডটি ব্যবহার করুন: ${prettyCode(code.code)}\n(${code.post || 'জনশক্তি'} · ${left(code.expiresAt)} চলবে)`;
  return (
    <Dialog visible onClose={() => { setCopied(false); onClose(); }} title={code.kind === 'resp' ? 'দায়িত্বশীল যুক্ত করার কোড' : 'জনশক্তি যুক্ত করার কোড'}>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <View style={st.qrBox}>
          <QRCode value={'RPT-ORG:' + code.code} size={170} color={keep('#0B2434')} backgroundColor={keep('#FFFFFF')} quietZone={10} />
        </View>
        <Text style={st.bigCode}>{prettyCode(code.code)}</Text>
        <Text style={[s.muted, { textAlign: 'center' }]}>{(code.post || 'জনশক্তি') + ' · একবারই ব্যবহার করা যাবে · আর ' + left(code.expiresAt) + ' চলবে'}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Btn kind="outline" title={copied ? 'কপি হয়েছে ✓' : 'কপি'} onPress={async () => { await Clipboard.setStringAsync(code.code); setCopied(true); }} />
        </View>
        <View style={{ flex: 1 }}>
          <Btn title="শেয়ার" onPress={() => Share.share({ message: msg }).catch(() => {})} />
        </View>
      </View>
    </Dialog>
  );
}

// ---------- ইউনিট তৈরি / বদল ----------
export function UnitForm({ parent, id }: { parent?: string | null; id?: string }) {
  const nav = useNav();
  const toast = useToast();
  const { org } = useOrg();
  const existing = unitOf(org, id);
  const parentUnit = unitOf(org, existing ? existing.parentId : parent ?? null);
  const options = existing ? LEVELS.filter((l) => l.id === existing.level) : childLevels(parentUnit ? parentUnit.level : null);
  const [level, setLevel] = useState<Level>(existing?.level ?? options[0]?.id ?? 'ward');
  const [kind, setKind] = useState(existing?.kind || BRANCH_KINDS[0]);
  const [name, setName] = useState(existing?.name ?? '');
  const [from, setFrom] = useState(existing?.from ?? '');
  const [to, setTo] = useState(existing?.to ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      if (existing) {
        await updateUnit(existing.id, { level, kind, name, from, to });
        nav.back();
      } else {
        const nid = await addUnit(parentUnit ? parentUnit.id : null, { level, kind, name, from, to });
        if (parentUnit) nav.replace({ name: 'orgUnit', id: nid });
        else nav.back();
        toast('ইউনিট তৈরি হয়েছে');
      }
    } catch (e) {
      toast(orgError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={s.screen}>
      <Header title={existing ? 'ইউনিটের তথ্য' : parentUnit ? (LEVELS[levelRank(parentUnit.level) + 1]?.name ?? 'নতুন ইউনিট') + ' যোগ' : 'কাঠামো তৈরি'} subtitle={parentUnit ? parentUnit.name + '-এর নিচে' : existing ? unitType(existing) : 'সবার ওপরের ইউনিট দিয়ে শুরু করুন'} onBack={nav.back} />
      <ScrollView contentContainerStyle={[s.body, { gap: 14 }]} keyboardShouldPersistTaps="handled">
        {!existing ? (
          <Card style={{ gap: 10 }}>
            <Text style={st.label}>স্তর</Text>
            <View style={st.levelGrid}>
              {options.map((l) => {
                const on = level === l.id;
                return (
                  <Pressable key={l.id} onPress={() => setLevel(l.id)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[st.levelOpt, on && st.levelOptOn]}>
                    <Icon name="tree" size={18} width={2} color={on ? C.white : C.blue} />
                    <Text style={[st.levelOptText, on && { color: C.white }]}>{l.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        ) : null}
        {level === 'branch' ? (
          <Card style={{ gap: 10 }}>
            <Text style={st.label}>শাখার ধরন</Text>
            <View style={st.chips}>
              {BRANCH_KINDS.map((k) => (
                <Chip key={k} label={k} on={kind === k} onPress={() => setKind(k)} />
              ))}
            </View>
          </Card>
        ) : null}
        <Card style={{ gap: 12 }}>
          <Field label={'নাম (যেমন: ' + (level === 'ward' ? '১২ নং ওয়ার্ড' : level === 'thana' ? 'মিরপুর থানা' : level === 'sub' ? 'আল-আমিন উপশাখা' : 'ঢাকা মহানগরী উত্তর') + ')'} value={name} onChange={setName} max={80} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field label="এলাকা: কোথা থেকে" value={from} onChange={setFrom} placeholder="যেমন: মিরপুর ১০" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="কোথা পর্যন্ত" value={to} onChange={setTo} placeholder="যেমন: কাজীপাড়া" />
            </View>
          </View>
        </Card>
        <Text style={[s.muted, { paddingHorizontal: 4 }]}>সব তথ্য আপনার ফোনেই থাকে; ইন্টারনেট ছাড়াও তৈরি, বদল ও মোছা যায়।</Text>
      </ScrollView>
      <BottomBar>
        <Btn title={busy ? 'রাখা হচ্ছে…' : existing ? 'সংরক্ষণ করুন' : 'তৈরি করুন'} disabled={busy || !name.trim()} onPress={save} />
      </BottomBar>
    </View>
  );
}

// ---------- দায়িত্বশীল / জনশক্তি যোগ ও বদল ----------
export function PersonForm({ unit, id, member }: { unit: string; id?: string; member?: boolean }) {
  const nav = useNav();
  const toast = useToast();
  const { org } = useOrg();
  const u = unitOf(org, unit);
  const old = id ? org.people.find((p) => p.id === id) : undefined;
  const kind = old ? old.kind : member ? 'member' : 'resp';
  const oldPhoto = usePhoto(old?.id, !!old?.hasPhoto);
  const [mode, setMode] = useState<'write' | 'code'>('write');
  const [f, setF] = useState<Record<string, string>>(() => ({
    post: old?.post ?? '', name: old?.name ?? '', phone: old?.phone ?? '', email: old?.email ?? '', rank: old?.rank ?? '', inst: old?.inst ?? '', dept: old?.dept ?? '',
    cls: old?.cls ?? '', year: old?.year ?? '', address: old?.address ?? '', blood: old?.blood ?? '', note: old?.note ?? '',
  }));
  const [photo, setPhotoState] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<OrgCode | null>(null);
  const [codePost, setCodePost] = useState('');
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    loggedIn().then(setOnline);
  }, []);
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const shown = photo === undefined ? oldPhoto : photo;
  const usedPosts = new Set(peopleOf(org, unit, 'resp').filter((p) => p.id !== id).map((p) => p.post));
  if (!u) return <Loading />;
  const save = async () => {
    setBusy(true);
    try {
      await savePerson(unit, old?.id ?? null, { kind, ...f }, photo);
      nav.back();
    } catch (e) {
      toast(orgError(e));
    } finally {
      setBusy(false);
    }
  };
  const choosePhoto = () =>
    Alert.alert('ছবি', undefined, [
      { text: 'গ্যালারি', onPress: () => pickPhoto('library').then((p) => p && setPhotoState(p)) },
      { text: 'ক্যামেরা', onPress: () => pickPhoto('camera').then((p) => p && setPhotoState(p)) },
      ...(shown ? [{ text: 'ছবি সরান', style: 'destructive' as const, onPress: () => setPhotoState(null) }] : []),
      { text: 'বাতিল', style: 'cancel' as const },
    ]);
  const makeCode = async () => {
    setBusy(true);
    try {
      setCode(await createCode(kind, unit, codePost));
    } catch (e) {
      toast(orgError(e));
    } finally {
      setBusy(false);
    }
  };
  const postChooser = (value: string, onPick: (p: string) => void) => (
    <View style={{ gap: 8 }}>
      <Text style={st.label}>দায়িত্ব (পদ)</Text>
      <View style={st.chips}>
        {POSTS.map((p) => (
          <Chip key={p} label={p + (usedPosts.has(p) && value !== p ? ' ✓' : '')} on={value === p} onPress={() => onPick(p)} />
        ))}
      </View>
      <TextInput value={value} onChangeText={(t) => onPick(t.slice(0, 40))} placeholder="অথবা নিজে লিখুন" placeholderTextColor="#8AA0AE" style={s.input} />
    </View>
  );
  return (
    <View style={s.screen}>
      <Header title={old ? old.name : kind === 'resp' ? 'দায়িত্বশীল যোগ' : 'জনশক্তি যোগ'} subtitle={u.name + ' · ' + unitType(u)} onBack={nav.back} />
      {!old ? (
        <View style={st.segment}>
          {(['write', 'code'] as const).map((m) => (
            <Pressable key={m} onPress={() => setMode(m)} accessibilityRole="tab" accessibilityState={{ selected: mode === m }} style={[st.segBtn, mode === m && st.segOn]}>
              <Icon name={m === 'write' ? 'pen' : 'qr'} size={16} width={2} color={mode === m ? C.white : C.navy} />
              <Text style={[st.segText, mode === m && { color: C.white }]}>{m === 'write' ? 'নিজে লিখে যোগ' : 'এক-বারের কোড'}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {mode === 'code' && !old ? (
        <ScrollView contentContainerStyle={[s.body, { gap: 14 }]} keyboardShouldPersistTaps="handled">
          <Card style={{ gap: 12 }}>
            <Text style={st.cardHead}>কোড দিয়ে আমন্ত্রণ</Text>
            <Text style={s.muted}>কোডটি যাঁকে দেবেন, তিনি নিজের অ্যাপে "কোড দিয়ে যুক্ত হোন"-এ বসিয়ে অনুরোধ পাঠাবেন। তাঁর ছবিসহ পুরো প্রোফাইল এখানে "Request Approval Pending" হিসেবে দেখাবে; আপনি অনুমোদন দিলেই তিনি এই পদে যুক্ত হবেন, আর পদটি তাঁর প্রোফাইলে নিজে থেকে বসে যাবে।</Text>
            {kind === 'resp' ? postChooser(codePost, setCodePost) : null}
            {online === false ? <Notice text="কোড তৈরি করতে ইন্টারনেট ও লগইন লাগে (কাঠামোর বাকি কাজ অফলাইনেই চলে)।" /> : null}
            <Btn title={busy ? 'তৈরি হচ্ছে…' : 'এক-বারের কোড তৈরি করুন'} disabled={busy || online === false || (kind === 'resp' && !codePost.trim())} onPress={makeCode} />
          </Card>
          <View style={st.trust}>
            {['কোড একবারই চলে, ৭২ ঘণ্টা পর নিজে বাতিল', 'অনুমোদন না দিলে কেউ যুক্ত হতে পারে না', 'চালু কোড ইউনিটের সম্পাদনা মোডে দেখা ও বাতিল করা যায়'].map((t) => (
              <View key={t} style={st.trustRow}>
                <Icon name="shieldCheck" size={16} width={2} color="#15803D" />
                <Text style={st.trustText}>{t}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      ) : (
        <>
          <ScrollView contentContainerStyle={[s.body, { gap: 14 }]} keyboardShouldPersistTaps="handled">
            <View style={{ alignItems: 'center', gap: 8 }}>
              <Pressable onPress={choosePhoto} accessibilityRole="button" accessibilityLabel="ছবি যোগ বা বদল" style={st.photoPick}>
                <Avatar name={f.name || '?'} uri={shown ?? null} size={96} />
                <View style={st.photoBadge}>
                  <Icon name="camera" size={16} width={2} color={C.white} />
                </View>
              </Pressable>
              {old?.userId ? <Text style={st.linkedBig}>✓ অ্যাপে যুক্ত · কোড {old.code}</Text> : null}
            </View>
            <Card style={{ gap: 12 }}>
              <Field label="নাম" value={f.name} onChange={set('name')} max={80} />
              {kind === 'resp' ? postChooser(f.post, set('post')) : null}
              <View style={{ gap: 8 }}>
                <Text style={st.label}>সাংগঠনিক মান</Text>
                <View style={st.chips}>
                  {RANKS.map((r) => (
                    <Chip key={r} label={r} on={f.rank === r} onPress={() => set('rank')(f.rank === r ? '' : r)} />
                  ))}
                </View>
              </View>
            </Card>
            <Card style={{ gap: 12 }}>
              <Text style={st.cardHead}>যোগাযোগ</Text>
              <Field label="মোবাইল নম্বর" value={f.phone} onChange={set('phone')} keyboard="phone-pad" max={20} placeholder="01XXXXXXXXX" />
              <Field label="ই-মেইল" value={f.email} onChange={set('email')} keyboard="email-address" max={80} />
              <Field label="ঠিকানা" value={f.address} onChange={set('address')} max={160} />
            </Card>
            <Card style={{ gap: 12 }}>
              <Text style={st.cardHead}>পড়াশোনা ও অন্যান্য</Text>
              <Field label="শিক্ষাপ্রতিষ্ঠান" value={f.inst} onChange={set('inst')} max={100} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Field label="বিভাগ" value={f.dept} onChange={set('dept')} max={60} />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="শ্রেণি / বর্ষ" value={f.year || f.cls} onChange={set('year')} max={30} />
                </View>
              </View>
              <View style={{ gap: 8 }}>
                <Text style={st.label}>রক্তের গ্রুপ</Text>
                <View style={st.chips}>
                  {BLOOD.map((b) => (
                    <Chip key={b} label={b} on={f.blood === b} onPress={() => set('blood')(f.blood === b ? '' : b)} />
                  ))}
                </View>
              </View>
              <Field label="নোট" value={f.note} onChange={set('note')} multiline max={300} />
            </Card>
            {old ? (
              <Pressable
                onPress={() =>
                  Alert.alert(old.name + '-কে সরাবেন?', old.userId ? 'তাঁর প্রোফাইল থেকেও এই দায়িত্ব সরে যাবে।' : undefined, [
                    { text: 'না' },
                    { text: 'সরান', style: 'destructive', onPress: () => deletePerson(old.id).then(nav.back) },
                  ])
                }
                accessibilityRole="button"
                style={st.deleteRow}
              >
                <Icon name="trash" size={18} width={2} color="#B91C1C" />
                <Text style={st.deleteText}>কাঠামো থেকে সরান</Text>
              </Pressable>
            ) : null}
          </ScrollView>
          <BottomBar>
            <Btn title={busy ? 'রাখা হচ্ছে…' : 'সংরক্ষণ করুন'} disabled={busy || !f.name.trim() || (kind === 'resp' && !f.post.trim())} onPress={save} />
          </BottomBar>
        </>
      )}
      <CodeDialog code={code} onClose={() => { setCode(null); nav.back(); }} />
    </View>
  );
}

// ---------- একজনের প্রোফাইল (শুধু দেখা) ----------
export function PersonView({ id }: { id: string }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { org } = useOrg();
  const p = org.people.find((x) => x.id === id);
  const photo = usePhoto(p?.id, !!p?.hasPhoto);
  if (!p) {
    return (
      <View style={s.screen}>
        <Header title="প্রোফাইল" onBack={nav.back} />
        <Empty icon="user" title="পাওয়া যায়নি" />
      </View>
    );
  }
  const u = unitOf(org, p.unitId);
  const wa = p.phone.replace(/\D/g, '').replace(/^0/, '880');
  const rows: [IconName, string, string][] = (
    [
      ['phone', 'মোবাইল', p.phone],
      ['chat', 'ই-মেইল', p.email],
      ['cap', 'শিক্ষাপ্রতিষ্ঠান', p.inst],
      ['book', 'বিভাগ', p.dept],
      ['calendar', 'শ্রেণি / বর্ষ', [p.cls, p.year].filter(Boolean).join(' · ')],
      ['heart', 'রক্তের গ্রুপ', p.blood],
      ['pin', 'ঠিকানা', p.address],
      ['qr', 'পরিচয় কোড', p.code],
      ['info', 'নোট', p.note],
      ['clock', 'কাঠামোতে যুক্ত', p.addedAt ? dateText(p.addedAt) : ''],
    ] as [IconName, string, string][]
  ).filter((r) => r[2]);
  return (
    <View style={s.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View style={[st.pHero, { paddingTop: insets.top + 8 }]}>
          <PentagonBackdrop strength={0.8} />
          <Pressable onPress={nav.back} accessibilityRole="button" accessibilityLabel="পেছনে যান" style={[st.heroBtn, { alignSelf: 'flex-start' }]}>
            <Icon name="left" size={22} width={2} color={C.white} />
          </Pressable>
          <View style={st.pPhotoRing}>
            <Avatar name={p.name} uri={photo} size={112} />
          </View>
          <Text style={st.pName}>{p.name}</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Text style={st.pPost}>{p.kind === 'resp' ? p.post : 'জনশক্তি'}</Text>
            {p.rank ? <Text style={st.pRank}>{p.rank}</Text> : null}
          </View>
          {u ? (
            <Pressable onPress={() => nav.go({ name: 'orgUnit', id: u.id })}>
              <Text style={st.pUnit}>{u.name} · {unitType(u)}</Text>
            </Pressable>
          ) : null}
          {p.userId ? (
            <View style={[st.linked, { backgroundColor: 'rgba(220,252,231,0.95)', marginTop: 4 }]}>
              <Icon name="check" size={12} width={3} color="#15803D" />
              <Text style={st.linkedText}>অ্যাপে যুক্ত</Text>
            </View>
          ) : null}
        </View>
        {p.phone ? (
          <View style={st.actions}>
            {(
              [
                ['call', 'কল', 'tel:' + p.phone, '#15803D'],
                ['chat', 'SMS', 'sms:' + p.phone, C.blue],
                ['send', 'WhatsApp', 'https://wa.me/' + wa, '#16A34A'],
              ] as [IconName, string, string, string][]
            ).map(([ic, label, url, color]) => (
              <Pressable key={label} onPress={() => Linking.openURL(url).catch(() => {})} accessibilityRole="button" style={({ pressed }) => [st.action, pressed && st.pressed]}>
                <View style={[st.actionIcon, { backgroundColor: color }]}>
                  <Icon name={ic} size={20} width={2} color={C.white} />
                </View>
                <Text style={st.actionText}>{label}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => Clipboard.setStringAsync(p.phone)} accessibilityRole="button" style={({ pressed }) => [st.action, pressed && st.pressed]}>
              <View style={[st.actionIcon, { backgroundColor: C.navy2 }]}>
                <Icon name="copy" size={20} width={2} color={C.white} />
              </View>
              <Text style={st.actionText}>কপি</Text>
            </Pressable>
          </View>
        ) : null}
        <View style={{ padding: 16, gap: 10 }}>
          <Card style={{ gap: 0, paddingVertical: 4 }}>
            {rows.map(([ic, label, value], i) => (
              <View key={label} style={[st.infoRow, i === rows.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={st.infoIcon}>
                  <Icon name={ic} size={16} width={2} color={C.blue} />
                </View>
                <View style={st.grow}>
                  <Text style={st.infoLabel}>{label}</Text>
                  <Text selectable style={st.infoValue}>{value}</Text>
                </View>
              </View>
            ))}
            {!rows.length ? <Text style={[s.muted, { padding: 12 }]}>আর কোনো তথ্য লেখা নেই।</Text> : null}
          </Card>
          <Text style={[s.muted, { textAlign: 'center', fontSize: 12 }]}>বদলাতে: ইউনিটের পাতায় ✎ চেপে সম্পাদনা চালু করুন, তারপর নামে চাপ দিন</Text>
        </View>
      </ScrollView>
    </View>
  );
}

// ---------- অনুরোধ দেখা ও সিদ্ধান্ত ----------
export function RequestView({ id }: { id: string }) {
  const nav = useNav();
  const toast = useToast();
  const inbox = useInbox();
  const { org } = useOrg();
  const r = inbox.find((x) => x.id === id);
  const [post, setPost] = useState(r?.post ?? '');
  const [rank, setRank] = useState(r?.profile.rank ?? '');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (r) {
      setPost(r.post);
      setRank(r.profile.rank ?? '');
    }
  }, [r]);
  if (!r) {
    return (
      <View style={s.screen}>
        <Header title="অনুরোধ" onBack={nav.back} />
        <Empty icon="inbox" title="অনুরোধটি আর নেই" sub="হয়তো আগেই সিদ্ধান্ত হয়েছে বা বাতিল হয়েছে।" />
      </View>
    );
  }
  const u = unitOf(org, r.unitKey);
  const act = async (approve: boolean) => {
    setBusy(true);
    try {
      await decide(r, approve, post, rank);
      toast(approve ? 'অনুমোদন দেওয়া হয়েছে' : 'অনুরোধ বাতিল হয়েছে');
      nav.back();
    } catch (e) {
      toast(orgError(e));
    } finally {
      setBusy(false);
    }
  };
  const p = r.profile;
  const info: [string, string | undefined][] = [
    ['মোবাইল', p.phone],
    ['ই-মেইল', p.email],
    ['শাখা (তাঁর প্রোফাইলে)', p.branch],
    ['শিক্ষাপ্রতিষ্ঠান', p.inst],
    ['বিভাগ', p.dept],
    ['শ্রেণি / বর্ষ', [p.cls, p.year].filter(Boolean).join(' · ')],
    ['রক্তের গ্রুপ', p.blood],
    ['পরিচয় কোড', r.code],
  ];
  return (
    <View style={s.screen}>
      <Header title="যুক্ত হওয়ার অনুরোধ" subtitle={(u?.name ?? r.unitName) + ' · ' + (r.kind === 'resp' ? r.post : 'জনশক্তি')} onBack={nav.back} />
      <ScrollView contentContainerStyle={[s.body, { gap: 14 }]} keyboardShouldPersistTaps="handled">
        <Card style={{ alignItems: 'center', gap: 8 }}>
          <Avatar name={p.name || '?'} uri={r.photo} size={96} />
          <Text style={st.pNameDark}>{p.name || 'নাম নেই'}</Text>
          <View style={[st.pendingBadge, { alignSelf: 'center' }]}>
            <Icon name="clock" size={11} width={2.4} color="#92400E" />
            <Text style={st.pendingText}>Request Approval Pending</Text>
          </View>
        </Card>
        <Card style={{ gap: 0, paddingVertical: 4 }}>
          {info.filter(([, v]) => v).map(([l, v], i, all) => (
            <View key={l} style={[st.infoRow, i === all.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={st.grow}>
                <Text style={st.infoLabel}>{l}</Text>
                <Text selectable style={st.infoValue}>{v}</Text>
              </View>
            </View>
          ))}
        </Card>
        <Card style={{ gap: 12 }}>
          <Text style={st.cardHead}>কাঠামোতে যেভাবে বসবেন</Text>
          {r.kind === 'resp' ? (
            <View style={{ gap: 8 }}>
              <Text style={st.label}>দায়িত্ব (পদ)</Text>
              <View style={st.chips}>
                {POSTS.slice(0, 6).map((x) => (
                  <Chip key={x} label={x} on={post === x} onPress={() => setPost(x)} />
                ))}
              </View>
              <TextInput value={post} onChangeText={(t) => setPost(t.slice(0, 40))} style={s.input} />
            </View>
          ) : null}
          <View style={{ gap: 8 }}>
            <Text style={st.label}>সাংগঠনিক মান</Text>
            <View style={st.chips}>
              {RANKS.map((x) => (
                <Chip key={x} label={x} on={rank === x} onPress={() => setRank(rank === x ? '' : x)} />
              ))}
            </View>
          </View>
          <Text style={s.muted}>অনুমোদনের পর এই পদ ও মান তাঁর অ্যাপের প্রোফাইলে নিজে থেকে বসবে।</Text>
        </Card>
      </ScrollView>
      <BottomBar>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Btn kind="outline" title="বাতিল করুন" disabled={busy} onPress={() => act(false)} />
          </View>
          <View style={{ flex: 1.4 }}>
            <Btn title={busy ? 'হচ্ছে…' : 'অনুমোদন দিন'} disabled={busy || (r.kind === 'resp' && !post.trim())} onPress={() => act(true)} />
          </View>
        </View>
      </BottomBar>
    </View>
  );
}

// ---------- কোড দিয়ে যুক্ত হওয়া ----------
export function JoinScreen() {
  const nav = useNav();
  const toast = useToast();
  const profile = useDoc(PROFILE_KEY) ?? {};
  const [code, setCode] = useState('');
  const [peek, setPeek] = useState<CodePeek | null>(null);
  const [phone, setPhone] = useState(profile.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    loggedIn().then(setOnline);
  }, []);
  const check = async () => {
    setBusy(true);
    try {
      setPeek(await peekCode(code));
    } catch (e) {
      toast(orgError(e));
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    setBusy(true);
    try {
      const photo = profile.photo ? await shrink(profile.photo) : null;
      await sendJoin(code, { ...profile, phone }, photo);
      setDone(true);
    } catch (e) {
      toast(orgError(e));
    } finally {
      setBusy(false);
    }
  };
  if (done) {
    return (
      <View style={s.screen}>
        <Header title="অনুরোধ পাঠানো হয়েছে" onBack={nav.back} />
        <View style={{ padding: 24, alignItems: 'center', gap: 14 }}>
          <View style={[st.emptyIcon, { width: 84, height: 84, borderRadius: 42, backgroundColor: '#DCFCE7' }]}>
            <Icon name="check" size={40} width={2.6} color="#15803D" />
          </View>
          <Text style={st.bigTitle}>Request Approval Pending</Text>
          <Text style={[s.muted, { textAlign: 'center' }]}>{peek?.ownerName || 'দায়িত্বশীল'} অনুমোদন দিলেই আপনি {peek?.unitName}-এ {peek?.kind === 'resp' ? peek.post : 'জনশক্তি'} হিসেবে যুক্ত হবেন, আর আপনার প্রোফাইলে দায়িত্ব নিজে থেকে বসে যাবে।</Text>
          <Btn title="ঠিক আছে" onPress={nav.back} />
        </View>
      </View>
    );
  }
  return (
    <View style={s.screen}>
      <Header title="কোড দিয়ে যুক্ত হোন" subtitle="দায়িত্বশীলের দেওয়া এক-বারের কোড" onBack={nav.back} />
      <ScrollView contentContainerStyle={[s.body, { gap: 14 }]} keyboardShouldPersistTaps="handled">
        {online === false ? <Notice text="যুক্ত হতে ইন্টারনেট ও লগইন লাগে। সেটিং থেকে Google দিয়ে লগইন করুন।" /> : null}
        <Card style={{ gap: 12 }}>
          <Text style={st.label}>কোড</Text>
          <TextInput
            value={prettyCode(code)}
            onChangeText={(t) => { setCode(normCode(t).slice(0, 12)); setPeek(null); }}
            placeholder="XXXX-XXXX"
            placeholderTextColor="#8AA0AE"
            autoCapitalize="characters"
            autoCorrect={false}
            style={[s.input, st.codeInput]}
          />
          {!peek ? <Btn title={busy ? 'যাচাই হচ্ছে…' : 'কোড যাচাই করুন'} disabled={busy || normCode(code).length < 6 || online === false} onPress={check} /> : null}
        </Card>
        {!peek ? (
          <Card style={{ gap: 14 }}>
            <Text style={st.cardHead}>কীভাবে কাজ করে</Text>
            {[
              ['key', 'আপনার দায়িত্বশীলের কাছ থেকে এক-বারের কোড নিন'],
              ['user', 'কোড দিলে আপনার প্রোফাইল ও ছবি তাঁর কাছে যাবে'],
              ['clock', 'তিনি অনুমোদন দেওয়া পর্যন্ত "Request Approval Pending" থাকবে'],
              ['check', 'অনুমোদনের পর পদ ও শাখা আপনার প্রোফাইলে নিজে থেকে বসবে'],
            ].map(([ic, t], i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={st.stepDot}>
                  <Text style={st.stepNum}>{bn(i + 1)}</Text>
                </View>
                <Text style={[st.stepText, { flex: 1 }]}>{t}</Text>
              </View>
            ))}
          </Card>
        ) : null}
        {peek ? (
          <>
            <View style={st.peek}>
              <Icon name="tree" size={22} width={2} color={C.blue} />
              <View style={st.grow}>
                <Text style={st.peekTitle}>{peek.unitName}</Text>
                <Text style={st.wrapText}>{peek.unitLevel}{peek.ownerName ? ' · দায়িত্বশীল: ' + peek.ownerName : ''}</Text>
                <Text style={st.peekPost}>{peek.kind === 'resp' ? 'পদ: ' + peek.post : 'জনশক্তি হিসেবে'}</Text>
              </View>
            </View>
            <Card style={{ gap: 12 }}>
              <Text style={st.cardHead}>যে তথ্য যাবে</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar name={profile.name || '?'} uri={profile.photo || null} size={56} />
                <View style={st.grow}>
                  <Text style={st.personName}>{profile.name || 'নাম লেখা হয়নি'}</Text>
                  <Text style={st.wrapText}>{[profile.rank, profile.inst, profile.dept].filter(Boolean).join(' · ') || 'প্রোফাইলে আরও তথ্য লিখতে পারেন'}</Text>
                </View>
              </View>
              <Field label="মোবাইল নম্বর (দায়িত্বশীল দেখবেন)" value={phone} onChange={setPhone} keyboard="phone-pad" max={20} />
              {!profile.name ? <Btn kind="outline" title="আগে প্রোফাইলে নাম লিখুন" onPress={() => nav.go({ name: 'settings', section: 'profile' })} /> : null}
            </Card>
            <Btn title={busy ? 'পাঠানো হচ্ছে…' : 'অনুরোধ পাঠান'} disabled={busy || !profile.name} onPress={send} />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

// ---------- হস্তান্তর ----------
export function HandoverScreen({ mode }: { mode: 'give' | 'take' }) {
  const nav = useNav();
  const toast = useToast();
  const { org } = useOrg();
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<{ name: string; units: number; people: number } | null>(null);
  const root = unitOf(org, org.rootId);
  const h = org.handover;
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast(orgError(e));
    } finally {
      setBusy(false);
    }
  };
  if (mode === 'take') {
    return (
      <View style={s.screen}>
        <Header title="কাঠামো গ্রহণ" subtitle="আগের দায়িত্বশীলের দেওয়া ১৬ অক্ষরের কোড" onBack={nav.back} />
        <ScrollView contentContainerStyle={[s.body, { gap: 14 }]} keyboardShouldPersistTaps="handled">
          {result ? (
            <Card style={{ alignItems: 'center', gap: 10 }}>
              <View style={[st.emptyIcon, { width: 80, height: 80, borderRadius: 40, backgroundColor: '#DCFCE7' }]}>
                <Icon name="check" size={38} width={2.6} color="#15803D" />
              </View>
              <Text style={st.bigTitle}>{result.name}</Text>
              <Text style={s.muted}>{bn(result.units)}টি ইউনিট · {bn(result.people)} জন এখন আপনার ফোনে</Text>
              <Btn title="কাঠামো খুলুন" onPress={() => nav.replace({ name: 'org' })} />
            </Card>
          ) : (
            <Card style={{ gap: 12 }}>
              <Text style={s.muted}>কোড দিলে পুরো কাঠামো (সব ইউনিট, দায়িত্বশীল, জনশক্তি ও ছবি) এনক্রিপ্ট অবস্থায় আপনার ফোনে আসবে, আর আগের ফোন থেকে সরে যাবে। যুক্ত হওয়ার অনুরোধও এখন থেকে আপনার কাছে আসবে।</Text>
              <TextInput value={prettyCode(code)} onChangeText={(t) => setCode(normCode(t).slice(0, 16))} placeholder="XXXX-XXXX-XXXX-XXXX" placeholderTextColor="#8AA0AE" autoCapitalize="characters" autoCorrect={false} style={[s.input, st.codeInput]} />
              <Btn title={busy ? 'আনা হচ্ছে…' : 'কাঠামো গ্রহণ করুন'} disabled={busy || normCode(code).length !== 16} onPress={() => run(async () => setResult(await claimHandover(code)))} />
            </Card>
          )}
        </ScrollView>
      </View>
    );
  }
  const msg = h ? `ব্যক্তিগত রিপোর্ট অ্যাপে "${root?.name ?? ''}" সাংগঠনিক কাঠামো গ্রহণের কোড: ${prettyCode(h.code)}\nসাংগঠনিক কাঠামো → "হস্তান্তরের কোড পেয়েছেন?" এ বসান।` : '';
  return (
    <View style={s.screen}>
      <Header title="কাঠামো হস্তান্তর" subtitle={root ? root.name + ' · ' + unitType(root) : undefined} onBack={nav.back} />
      <ScrollView contentContainerStyle={[s.body, { gap: 14 }]}>
        {h ? (
          <Card style={{ alignItems: 'center', gap: 10 }}>
            <View style={st.qrBox}>
              <QRCode value={'RPT-HANDOVER:' + h.code} size={180} color={keep('#0B2434')} backgroundColor={keep('#FFFFFF')} quietZone={10} />
            </View>
            <Text style={st.bigCode}>{prettyCode(h.code)}</Text>
            <Text style={[s.muted, { textAlign: 'center' }]}>নতুন দায়িত্বশীলকে কোডটি দিন। আর {left(h.expiresAt)} চলবে। তিনি কোড দিলেই কাঠামো তাঁর ফোনে চলে যাবে এবং এই ফোন থেকে সরে যাবে।</Text>
            <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
              <View style={{ flex: 1 }}>
                <Btn kind="outline" title={copied ? 'কপি ✓' : 'কপি'} onPress={async () => { await Clipboard.setStringAsync(h.code); setCopied(true); }} />
              </View>
              <View style={{ flex: 1 }}>
                <Btn title="শেয়ার" onPress={() => Share.share({ message: msg }).catch(() => {})} />
              </View>
            </View>
            <Btn
              kind="outline"
              title={busy ? 'দেখা হচ্ছে…' : 'হস্তান্তর হয়েছে কি না দেখুন'}
              disabled={busy}
              onPress={() =>
                run(async () => {
                  const r = await checkHandover();
                  if (r === 'done') {
                    toast('হস্তান্তর সম্পন্ন হয়েছে');
                    nav.replace({ name: 'org' });
                  } else toast(r === 'waiting' ? 'এখনো নেওয়া হয়নি' : 'হস্তান্তরের মেয়াদ শেষ');
                })
              }
            />
            <Text style={[st.link, { color: '#B91C1C' }]} onPress={() => run(cancelHandover)}>হস্তান্তর বাতিল করুন</Text>
          </Card>
        ) : (
          <>
            <Card style={{ gap: 10 }}>
              <Text style={st.cardHead}>যা হবে</Text>
              {[
                'পুরো কাঠামো (সব ইউনিট, দায়িত্বশীল, জনশক্তি ও ছবি) এনক্রিপ্ট করে পাঠানো হবে — সার্ভার ভেতরের কিছুই পড়তে পারে না।',
                'একটি ১৬ অক্ষরের কোড তৈরি হবে, যা ৪৮ ঘণ্টা চলবে।',
                'নতুন দায়িত্বশীল কোড দিলেই কাঠামো তাঁর অধীনে চলে যাবে; এই ফোন থেকে সরে যাবে।',
                'যুক্ত মানুষ ও অপেক্ষমাণ অনুরোধও নতুন দায়িত্বশীলের কাছে যাবে।',
              ].map((t, i) => (
                <View key={i} style={st.trustRow}>
                  <View style={st.stepDotSm}>
                    <Text style={st.stepNum}>{bn(i + 1)}</Text>
                  </View>
                  <Text style={[st.trustText, { color: C.navy }]}>{t}</Text>
                </View>
              ))}
            </Card>
            <Notice text="হস্তান্তরের আগে Drive-এ একটি ব্যাকআপ নিয়ে রাখা ভালো।" />
            <Btn title={busy ? 'তৈরি হচ্ছে…' : 'হস্তান্তরের কোড তৈরি করুন'} disabled={busy || !root} onPress={() => run(async () => { await startHandover(); })} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  chainCard: { backgroundColor: C.white, borderRadius: 20, borderWidth: 1, borderColor: C.lineSoft, padding: 14 },
  chainRow: { flexDirection: 'row', gap: 12 },
  chainRail: { width: 16, alignItems: 'center' },
  chainDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 3, borderColor: C.blue, backgroundColor: C.white, marginTop: 4 },
  chainLine: { flex: 1, width: 2, backgroundColor: C.line, marginTop: 2 },
  chainUnit: { fontFamily: F.h6, fontSize: 15.5, color: C.navy },
  chainTag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: C.ground },
  chainTagText: { fontFamily: F.b6, fontSize: 11.5, color: C.muted },
  chainLeader: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 12, backgroundColor: C.ground },
  chainAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  chainInit: { fontFamily: F.h6, fontSize: 14, color: C.blue },
  pressed: { opacity: 0.88, transform: [{ scale: 0.985 }] },
  grow: { flex: 1, minWidth: 0 },
  wrapText: { fontFamily: F.b4, fontSize: 13.5, lineHeight: 21, color: C.muted, flexShrink: 1 },
  section: { fontFamily: F.h6, fontSize: 14, lineHeight: 21, color: C.muted, marginTop: 6, letterSpacing: 0.2 },
  label: { fontFamily: F.b6, fontSize: 13, color: C.muted },
  cardHead: { fontFamily: F.h6, fontSize: 16, color: C.navy },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, minHeight: 36, justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
  chipOn: { backgroundColor: C.navy, borderColor: C.navy },
  chipText: { fontFamily: F.b5, fontSize: 13, color: C.navy },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 32, paddingHorizontal: 24, borderRadius: 20, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontFamily: F.h6, fontSize: 16.5, lineHeight: 24, color: C.navy, textAlign: 'center' },
  emptyBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, paddingHorizontal: 18, minHeight: 44, borderRadius: 22, backgroundColor: C.navy },
  emptyBtnText: { fontFamily: F.h6, fontSize: 14, color: C.white },
  add: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.sky, backgroundColor: '#F0FAFE' },
  addText: { fontFamily: F.b6, fontSize: 15, color: C.blue },
  // স্বাগত
  welcome: { backgroundColor: C.navy, overflow: 'hidden', paddingHorizontal: 20, paddingBottom: 48, alignItems: 'center', gap: 10, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  heroBack: { alignSelf: 'flex-start', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  orbit: { width: 152, height: 128, alignItems: 'center', justifyContent: 'center' },
  orbitRing: { position: 'absolute', width: 128, height: 128, borderRadius: 64, borderWidth: 1.5, borderColor: 'rgba(0,181,241,0.35)', borderStyle: 'dashed' },
  orbitCore: { width: 76, height: 76, borderRadius: 38, backgroundColor: C.sky, alignItems: 'center', justifyContent: 'center', shadowColor: C.sky, shadowOpacity: 0.6, shadowRadius: 18, elevation: 8 },
  orbitDot: { position: 'absolute', width: 26, height: 26, borderRadius: 13, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  welcomeTitle: { fontFamily: F.h7, fontSize: 26, lineHeight: 36, color: C.white, textAlign: 'center' },
  welcomeSub: { fontFamily: F.b4, fontSize: 14, lineHeight: 22, color: C.onNavy, textAlign: 'center', maxWidth: 340 },
  bigAction: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 20, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft, shadowColor: C.navy, shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  bigIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  bigTitle: { fontFamily: F.h6, fontSize: 17, lineHeight: 26, color: C.navy, textAlign: 'center' },
  actionTitle: { fontFamily: F.h6, fontSize: 16.5, lineHeight: 25, color: C.navy, marginBottom: 2 },
  smallAction: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, minHeight: 52, borderRadius: 16, backgroundColor: C.sky100 },
  smallText: { flex: 1, minWidth: 0, fontFamily: F.b6, fontSize: 14, lineHeight: 21, color: C.blue },
  trust: { gap: 10, padding: 14, borderRadius: 16, backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#BBF7D0' },
  trustHead: { fontFamily: F.h6, fontSize: 14, color: '#166534' },
  trustRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  trustText: { flex: 1, minWidth: 0, fontFamily: F.b5, fontSize: 13.5, lineHeight: 21, color: '#166534' },
  stepDotSm: { width: 24, height: 24, borderRadius: 12, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft },
  memberIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  memberTitle: { fontFamily: F.b6, fontSize: 14.5, lineHeight: 22, color: C.navy },
  iconSm: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  // হিরো
  hero: { backgroundColor: C.navy, paddingHorizontal: 16, paddingBottom: 18, gap: 12, overflow: 'hidden', borderBottomLeftRadius: 26, borderBottomRightRadius: 26 },
  heroGlow: { position: 'absolute', width: 260, height: 260, borderRadius: 130, right: -90, top: -110, backgroundColor: 'rgba(0,181,241,0.18)' },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroBtn: { minWidth: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  heroDot: { position: 'absolute', top: 8, right: 9, width: 10, height: 10, borderRadius: 5, backgroundColor: '#F43F5E', borderWidth: 1.5, borderColor: C.navy },
  sendPill: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.sky, paddingLeft: 6, paddingRight: 14, minHeight: 48, borderRadius: 24 },
  sendIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' },
  sendPillText: { flex: 1, minWidth: 0, fontFamily: F.h6, fontSize: 15, color: C.navy },
  stat: { minWidth: 82, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  statOn: { backgroundColor: 'rgba(0,181,241,0.22)', borderColor: 'rgba(0,181,241,0.7)' },
  statN: { fontFamily: F.h7, fontSize: 20, lineHeight: 26, color: C.white },
  statL: { fontFamily: F.b5, fontSize: 12, lineHeight: 18, color: C.onNavy },
  newBadge: { minWidth: 26, height: 26, borderRadius: 13, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  newBadgeText: { fontFamily: F.b6, fontSize: 12.5, color: C.white },
  doneText: { fontFamily: F.b6, fontSize: 14, color: C.white },
  crumb: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, minHeight: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.1)', maxWidth: 200 },
  crumbText: { fontFamily: F.b5, fontSize: 12.5, lineHeight: 18, color: C.onNavy, flexShrink: 1 },
  levelPill: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, backgroundColor: 'rgba(0,181,241,0.22)', marginBottom: 4, maxWidth: '100%' },
  levelText: { fontFamily: F.b6, fontSize: 12, lineHeight: 18, color: '#BAE6FD', flexShrink: 1 },
  heroTitle: { fontFamily: F.h7, fontSize: 26, lineHeight: 36, color: C.white },
  heroArea: { fontFamily: F.b4, fontSize: 13, lineHeight: 20, color: C.onNavy, flex: 1, minWidth: 0 },
  editBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, minHeight: 48, borderRadius: 14, backgroundColor: '#FED7AA' },
  editBannerText: { flex: 1, minWidth: 0, fontFamily: F.b6, fontSize: 13, lineHeight: 20, color: '#7C2D12' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 46, borderRadius: 14, backgroundColor: C.white, borderWidth: 1, borderColor: C.line },
  searchInput: { flex: 1, fontFamily: F.b4, fontSize: 15, color: C.navy },
  tabsWrap: { paddingHorizontal: 16, paddingTop: 14 },
  tabs: { flexDirection: 'row', padding: 4, gap: 4, borderRadius: 16, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingHorizontal: 6, borderRadius: 12 },
  tabOn: { backgroundColor: C.navy },
  tabText: { flexShrink: 1, fontFamily: F.b6, fontSize: 13.5, color: C.muted },
  tabTextOn: { color: C.white },
  tabBadge: { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  tabBadgeOn: { backgroundColor: C.sky },
  tabN: { fontFamily: F.h6, fontSize: 12, color: C.muted },
  // মানুষ
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft, shadowColor: C.navy, shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  personEdit: { borderColor: '#FDBA74', borderStyle: 'dashed' },
  personName: { fontFamily: F.h6, fontSize: 16, lineHeight: 24, color: C.navy },
  postChip: { alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: C.sky100, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  postChipText: { fontFamily: F.b6, fontSize: 12, lineHeight: 18, color: C.blue },
  rankText: { fontFamily: F.b5, fontSize: 12, lineHeight: 18, color: C.muted },
  onlineDot: { position: 'absolute', right: -2, bottom: -2, width: 18, height: 18, borderRadius: 9, backgroundColor: '#16A34A', borderWidth: 2, borderColor: C.white, alignItems: 'center', justifyContent: 'center' },
  linked: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 8, backgroundColor: '#DCFCE7' },
  linkedText: { fontFamily: F.b6, fontSize: 11.5, lineHeight: 18, color: '#15803D' },
  linkedBig: { fontFamily: F.b6, fontSize: 13, color: '#15803D' },
  callBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#DCFCE7', alignItems: 'center', justifyContent: 'center' },
  pending: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A' },
  pendingBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: '#FEF3C7' },
  pendingText: { fontFamily: F.b6, fontSize: 11, color: '#92400E' },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft },
  codeIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  codeText: { fontFamily: F.h6, fontSize: 16, letterSpacing: 1.5, color: C.navy },
  // ইউনিট কার্ড
  unitCard: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingLeft: 16, paddingRight: 12, borderRadius: 18, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft, overflow: 'hidden', shadowColor: C.navy, shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  unitAccent: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  unitHead: { flex: 1, minWidth: 0, fontFamily: F.b5, fontSize: 13, lineHeight: 20, color: C.navy2 },
  chev: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  stepDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  stepNum: { fontFamily: F.h6, fontSize: 14, color: C.blue },
  stepText: { fontFamily: F.b5, fontSize: 14.5, lineHeight: 22, color: C.navy },
  unitBadge: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  unitBadgeText: { fontFamily: F.h7, fontSize: 17, color: C.white, maxWidth: 30, textAlign: 'center' },
  unitName: { fontFamily: F.h6, fontSize: 16, lineHeight: 24, color: C.navy },
  miniStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  mini: { fontFamily: F.b5, fontSize: 11.5, lineHeight: 17, color: C.navy2, backgroundColor: C.ground, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7, overflow: 'hidden' },
  manage: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 56, borderRadius: 16, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft },
  manageIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  manageTitle: { fontFamily: F.b6, fontSize: 15, lineHeight: 22, color: C.navy },
  // ফর্ম
  levelGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  levelOpt: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
  levelOptOn: { backgroundColor: C.navy, borderColor: C.navy },
  levelOptText: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  segment: { flexDirection: 'row', margin: 12, marginBottom: 0, padding: 4, borderRadius: 16, backgroundColor: C.lineSoft, gap: 4 },
  segBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 42, borderRadius: 12 },
  segOn: { backgroundColor: C.navy },
  segText: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  photoPick: { width: 104, height: 104, alignItems: 'center', justifyContent: 'center' },
  photoBadge: { position: 'absolute', right: 2, bottom: 2, width: 32, height: 32, borderRadius: 16, backgroundColor: C.blue, borderWidth: 3, borderColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  deleteRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, borderRadius: 14, backgroundColor: '#FEF2F2' },
  deleteText: { fontFamily: F.b6, fontSize: 15, color: '#B91C1C' },
  qrBox: { padding: 12, backgroundColor: C.white, borderRadius: 18, borderWidth: 1, borderColor: C.line },
  bigCode: { fontFamily: F.h7, fontSize: 22, letterSpacing: 2, color: C.navy, textAlign: 'center' },
  codeInput: { fontFamily: F.h6, fontSize: 20, letterSpacing: 2, textAlign: 'center', height: 56 },
  peek: { flexDirection: 'row', gap: 12, padding: 16, borderRadius: 18, backgroundColor: C.sky100, borderWidth: 1, borderColor: '#BAE6FD' },
  peekTitle: { fontFamily: F.h6, fontSize: 17, lineHeight: 25, color: C.navy },
  peekPost: { fontFamily: F.b6, fontSize: 14, color: C.blue, marginTop: 4 },
  link: { fontFamily: F.b6, fontSize: 14, color: C.blue, paddingVertical: 6 },
  // প্রোফাইল দেখা
  pHero: { backgroundColor: C.navy, alignItems: 'center', paddingHorizontal: 16, paddingBottom: 26, gap: 6, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' },
  pPhotoRing: { padding: 4, borderRadius: 64, borderWidth: 2, borderColor: 'rgba(0,181,241,0.7)' },
  pName: { fontFamily: F.h7, fontSize: 24, lineHeight: 34, color: C.white, textAlign: 'center', marginTop: 6 },
  pNameDark: { fontFamily: F.h7, fontSize: 22, lineHeight: 32, color: C.navy, textAlign: 'center' },
  pPost: { fontFamily: F.b6, fontSize: 13, color: C.navy, backgroundColor: C.sky, paddingHorizontal: 12, paddingVertical: 3, borderRadius: 12, overflow: 'hidden' },
  pRank: { fontFamily: F.b6, fontSize: 13, color: C.white, backgroundColor: 'rgba(255,255,255,0.15)', paddingHorizontal: 12, paddingVertical: 3, borderRadius: 12, overflow: 'hidden' },
  pUnit: { fontFamily: F.b5, fontSize: 14, lineHeight: 22, color: C.onNavy, textDecorationLine: 'underline', textAlign: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: -24 },
  action: { alignItems: 'center', gap: 4, minWidth: 56 },
  actionIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: C.ground },
  actionText: { fontFamily: F.b5, fontSize: 12, color: C.navy },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  infoIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  infoLabel: { fontFamily: F.b5, fontSize: 12, color: C.muted },
  infoValue: { fontFamily: F.b6, fontSize: 15, lineHeight: 22, color: C.navy },
});

/** কাঠামোর কোনো জিনিস স্তরের নাম দিয়ে খোঁজা (Reports পাতার জন্য) */
export const orgLevelName = levelName;
