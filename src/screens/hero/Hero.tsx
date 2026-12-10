import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addDays, bn, longDate } from '../../bn';
import { Icon, IconName } from '../../icons';
import { timeText } from '../../namaz';
import { HeroTab, useNav } from '../../nav';
import { useToast } from '../../ui';
import { fetchMe, live, signedIn } from '../../hero/api';
import { fajrCheckin } from '../../hero/actions';
import { PTS } from '../../hero/engine';
import { useHero, useNowMin } from '../../hero/useHero';
import { BoardTab, CampaignTab } from './HeroBoard';
import { ProgressTab } from './HeroProgress';
import { D, DawnSky, FadeUp, GhostBtn, Glass, GoldBtn, hs, Orb, PentRing, PtsTag, Pulse, Seg, Twinkles } from './parts';

const TABS: { id: HeroTab; label: string; icon: IconName }[] = [
  { id: 'today', label: 'আজ', icon: 'sun' },
  { id: 'progress', label: 'অগ্রগতি', icon: 'trend' },
  { id: 'board', label: 'লিডারবোর্ড', icon: 'medal' },
  { id: 'campaign', label: 'ক্যাম্পেইন', icon: 'gift' },
];

/** আজকের লক্ষ্য হিসেবে ১০০ পয়েন্ট ধরে পঞ্চভুজ ভরে */
const DAY_TARGET = 100;

export type HeroData = ReturnType<typeof useHero>;

/** রিজালুল ফজর • ফজরের হিরো — মূল পাতা */
export default function Hero({ tab: initial }: { tab?: HeroTab }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<HeroTab>(initial ?? 'today');
  const H = useHero();
  const { calc, extra, me } = H;

  // পাতা খুললে সার্ভারের টাটকা অবস্থা (লগইন থাকলে)
  useEffect(() => {
    signedIn()
      .then((ok) => {
        if (ok) fetchMe().catch(() => {});
      })
      .catch(() => {});
  }, []);

  const pts = extra?.todayTotal ?? 0;
  const headH = 316 + insets.top;
  return (
    <View style={{ flex: 1, backgroundColor: D.night }}>
      <StatusBar style="light" />
      <ScrollView stickyHeaderIndices={[1]} contentContainerStyle={{ paddingBottom: insets.bottom + 48 }} showsVerticalScrollIndicator={false}>
        <View style={{ height: headH, overflow: 'hidden' }}>
          <DawnSky height={headH} glow={Math.min(1, pts / DAY_TARGET)} moonX={338} moonY={headH - 230} />
          <Twinkles height={headH} />
          <View style={[st.top, { paddingTop: insets.top + 6 }]}>
            <Pressable onPress={nav.back} accessibilityRole="button" accessibilityLabel="পেছনে যান" style={st.round}>
              <Icon name="left" size={22} width={2.2} color={D.ink} />
            </Pressable>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={hs.label}>রিজালুল ফজর</Text>
              <Text style={st.title}>ফজরের হিরো</Text>
            </View>
            <Pressable onPress={() => nav.go({ name: 'heroQr' })} accessibilityRole="button" accessibilityLabel="ফজর সাথীর QR" style={st.round}>
              <Icon name="qr" size={20} width={2.1} color={D.ink} />
            </Pressable>
          </View>
          <View style={st.center}>
            <PentRing pct={pts / DAY_TARGET} size={154} stroke={8}>
              <Text style={st.ringSmall}>আজ</Text>
              <Text style={st.ringNum} accessibilityLabel={'আজ ' + bn(pts) + ' পয়েন্ট'}>{bn(pts)}</Text>
              <Text style={st.ringSmall}>পয়েন্ট</Text>
            </PentRing>
          </View>
          <View style={st.stats}>
            <Stat icon="fire" value={bn(calc?.streak ?? 0)} label="দিনের ধারা" />
            <Stat icon="crown" value={extra?.level.name ?? '…'} label={'মোট ' + bn(extra?.total ?? 0)} />
            <Stat icon="medal" value={me?.week.rank ? '#' + bn(me.week.rank) : '—'} label="এই সপ্তাহে" />
          </View>
        </View>
        <View style={st.segWrap}>
          <Seg items={TABS} value={tab} onChange={(t) => setTab(t)} />
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 4 }}>
          <FadeUp k={tab}>
            {tab === 'today' ? <TodayTab H={H} /> : tab === 'progress' ? <ProgressTab H={H} /> : tab === 'board' ? <BoardTab H={H} /> : <CampaignTab H={H} />}
          </FadeUp>
        </View>
      </ScrollView>
    </View>
  );
}

function Stat({ icon, value, label }: { icon: IconName; value: string; label: string }) {
  return (
    <View style={st.stat}>
      <Icon name={icon} size={17} width={2.1} color={D.gold} />
      <View style={{ flexShrink: 1 }}>
        <Text style={st.statVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{value}</Text>
        <Text style={st.statLabel} numberOfLines={1}>{label}</Text>
      </View>
    </View>
  );
}

// ---------------- আজ ----------------
function TodayTab({ H }: { H: HeroData }) {
  return (
    <>
      <FajrCard H={H} />
      <PalCard H={H} />
      <CoreCard H={H} />
      <Breakdown H={H} />
    </>
  );
}

function FajrCard({ H }: { H: HeroData }) {
  const toast = useToast();
  const now = useNowMin();
  const { log, today, me, win, calc } = H;
  const [busy, setBusy] = useState(false);
  const [liveN, setLiveN] = useState<number | null>(null);
  const checked = log?.fj[today] != null;
  const state = checked ? 'done' : now < win[0] ? 'wait' : now <= win[1] ? 'open' : 'missed';

  // ভোরে লাইভ কাউন্টার প্রতি মিনিটে টাটকা
  useEffect(() => {
    if (state !== 'open' && state !== 'done') return;
    let alive = true;
    const pull = () =>
      live()
        .then((r) => alive && setLiveN(r.today))
        .catch(() => {});
    pull();
    const id = setInterval(pull, 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [state]);
  const liveCount = liveN ?? me?.live ?? 0;

  const go = async () => {
    setBusy(true);
    const r = await fajrCheckin(win);
    setBusy(false);
    if (r.ok) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (r.live) setLiveN(r.live);
    toast(r.msg);
  };

  const prayedInReport = !!calc?.today.fajrDone && !checked;
  const waitMin = state === 'wait' ? win[0] - now : 0;
  return (
    <Glass glow={state === 'open'} style={{ overflow: 'hidden' }}>
      <View style={hs.row}>
        <Orb icon={state === 'done' ? 'check' : state === 'open' ? 'alarm' : 'crescent'} color={state === 'done' ? D.green : D.gold} bg={state === 'done' ? D.greenSoft : D.goldSoft} size={46} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={hs.label}>ফজরের চেক-ইন · +{bn(PTS.fajr)}</Text>
          <Text style={hs.h2}>
            {state === 'done'
              ? 'আলহামদুলিল্লাহ, ফজরে জেগেছেন'
              : state === 'open'
                ? 'ফজরের সময় চলছে'
                : state === 'wait'
                  ? 'ভোরের অপেক্ষা'
                  : 'আজ চেক-ইন হয়নি'}
          </Text>
          <Text style={hs.small}>
            {state === 'done'
              ? timeText(log!.fj[today]) + '-এ চেক-ইন' + (log!.fv[today] ? ' · সার্ভারে যাচাই হয়েছে' : '')
              : state === 'open'
                ? 'উঠে পড়েছেন? চেক-ইন করুন — ' + timeText(win[1]) + ' পর্যন্ত খোলা'
                : state === 'wait'
                  ? 'চেক-ইন খুলবে ' + timeText(win[0]) + '-এ · আর ' + (waitMin >= 60 ? bn(Math.floor(waitMin / 60)) + ' ঘণ্টা ' : '') + bn(waitMin % 60) + ' মিনিট'
                  : prayedInReport
                    ? 'রিপোর্টে ফজর আদায় লেখা আছে — সফল দিনে গণ্য হবে'
                    : 'আগামীকাল ভোর ' + timeText(win[0]) + ' থেকে আবার'}
          </Text>
        </View>
      </View>
      {state === 'open' ? <GoldBtn title="আমি জেগেছি · চেক-ইন" icon="sun" onPress={go} loading={busy} /> : null}
      {(state === 'open' || state === 'done') && liveCount > 0 ? (
        <View style={st.live}>
          <Pulse />
          <Text style={[hs.p, { flex: 1 }]}>
            আজ ভোরে সারা দেশে জেগেছেন <Text style={{ color: D.ink, fontFamily: hs.h3.fontFamily }}>{bn(liveCount)} জন</Text>
          </Text>
        </View>
      ) : null}
    </Glass>
  );
}

function PalCard({ H }: { H: HeroData }) {
  const nav = useNav();
  const { me } = H;
  const got = !!me?.fajr.got10;
  const n = me?.fajr.scans ?? 0;
  return (
    <Glass>
      <View style={hs.row}>
        <Orb icon="users" size={46} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={hs.label}>ফজর সাথী</Text>
          <Text style={hs.h2}>একে অন্যকে জাগিয়ে দিন</Text>
          <Text style={hs.small}>ভোরে সাথীর ফোনের QR স্ক্যান করুন। প্রথম স্ক্যানে দুজনেই +১০; এরপর প্রতিটি নতুন সাথীর QR স্ক্যানে আপনি +৪, সাথী +১০।</Text>
        </View>
      </View>
      {me ? (
        <View style={st.palState}>
          <Icon name={got ? 'check' : 'info'} size={16} width={2.3} color={got ? D.green : D.gold} />
          <Text style={[hs.small, { flex: 1, color: D.sub }]}>
            {got
              ? 'আজ আপনার ১০ পয়েন্ট নেওয়া হয়েছে' + (n > 1 ? ' · আজ ' + bn(n) + 'টি স্ক্যান' : '') + '। আপনার QR আজ আর চলবে না — নতুন সাথীদের QR স্ক্যান করে +৪ পান।'
              : 'আজ এখনো কোনো স্ক্যান হয়নি। যিনি আগে স্ক্যান করবেন বা যাঁর QR স্ক্যান হবে, দুজনেই ১০ পাবেন।'}
          </Text>
        </View>
      ) : (
        <Text style={hs.small}>ফজর সাথী, মসজিদের QR ও লিডারবোর্ডের জন্য লগইন ও ইন্টারনেট লাগবে।</Text>
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <GhostBtn title="আমার QR" icon="qr" onPress={() => nav.go({ name: 'heroQr' })} style={{ flex: 1 }} />
        <GoldBtn title="স্ক্যান করুন" icon="scan" onPress={() => nav.go({ name: 'scan' })} style={{ flex: 1 }} />
      </View>
      <View style={st.mosqueRow}>
        <Icon name="mosque" size={18} width={2} color={D.gold} />
        <Text style={[hs.small, { flex: 1 }]}>
          মসজিদে ফজরের QR থাকলে একই বোতামে স্ক্যান করুন · +১০ (দিনে একবার){me?.fajr.mosque ? ' — আজ: ' + me.fajr.mosque + ' ✓' : ''}
        </Text>
      </View>
    </Glass>
  );
}

function CoreCard({ H }: { H: HeroData }) {
  const { calc } = H;
  if (!calc) return null;
  const t = calc.today;
  const qMin = Math.floor(t.qsec / 60);
  const items: { icon: IconName; label: string; done: boolean; sub: string }[] = [
    { icon: 'sun', label: 'ফজর', done: t.fajrDone, sub: t.checkin ? 'চেক-ইন' : t.fajrDone ? 'আদায়' : 'বাকি' },
    { icon: 'pen', label: 'রিপোর্ট', done: t.written, sub: t.written ? 'লেখা' : '+ বোতামে' },
    { icon: 'quran', label: 'কুরআন', done: t.qsec >= PTS.minQuranSec, sub: bn(Math.min(5, qMin)) + '/৫ মিনিট' },
  ];
  const ok = items.every((x) => x.done);
  return (
    <Glass glow={ok}>
      <View style={[hs.row, { justifyContent: 'space-between' }]}>
        <View style={{ flex: 1 }}>
          <Text style={hs.label}>সফল দিনের তিন শর্ত</Text>
          <Text style={hs.h3}>{ok ? 'আজ সফল দিন — ধারা চলছে!' : 'তিনটি পূরণ হলেই আজ সফল দিন'}</Text>
        </View>
        {ok ? <Icon name="fire" size={26} width={2} color={D.coral} /> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {items.map((it) => (
          <View key={it.label} style={[st.core, it.done && st.coreOn]}>
            <View style={[st.coreDot, it.done && { backgroundColor: D.green, borderColor: D.green }]}>
              <Icon name={it.done ? 'check' : it.icon} size={16} width={2.4} color={it.done ? D.night : D.mute} />
            </View>
            <Text style={[hs.h3, { fontSize: 14 }]}>{it.label}</Text>
            <Text style={hs.small} numberOfLines={1}>{it.sub}</Text>
          </View>
        ))}
      </View>
    </Glass>
  );
}

function Breakdown({ H }: { H: HeroData }) {
  const nav = useNav();
  const { calc, extra, today } = H;
  if (!calc || !extra) return null;
  const t = calc.today;
  const yest = calc.by[addDays(today, -1)];
  const min = (sec: number) => bn(Math.floor(sec / 60)) + ' মিনিট';
  const rows: { icon: IconName; title: string; sub: string; n: number; max: number; go?: () => void }[] = [
    {
      icon: 'pen',
      title: 'আজকের রিপোর্ট',
      sub: t.written ? (t.report ? 'সেদিনই লেখা হয়েছে' : 'লেখা হয়েছে') : 'নিচের মেনুর + বোতাম থেকে আজই লিখুন',
      n: t.report,
      max: PTS.report,
    },
    { icon: 'sun', title: 'ফজরের চেক-ইন', sub: t.checkin ? 'ভোরে জেগেছেন' : 'ভোরে চেক-ইন করুন', n: t.fajr, max: PTS.fajr },
    { icon: 'namaz', title: 'পাঁচ ওয়াক্ত পূর্ণ', sub: 'রিপোর্টে পাঁচ ওয়াক্তই জামায়াত বা একাকী', n: t.five, max: PTS.five },
    { icon: 'quran', title: 'কুরআন পড়া', sub: min(t.qsec) + ' · প্রতি ৫ মিনিটে ২', n: t.q, max: PTS.quranMax, go: () => nav.go({ name: 'quran' }) },
    { icon: 'hadis', title: 'হাদীস পড়া', sub: min(t.hsec) + ' · প্রতি ৫ মিনিটে ২', n: t.h, max: PTS.hadithMax, go: () => nav.go({ name: 'hadith' }) },
    {
      icon: 'headphones',
      title: 'সীরাহ শোনা',
      sub: min(t.ssec) + (t.eps ? ' · ' + bn(t.eps) + 'টি পর্ব শেষ' : ' · প্রতি ১০ মিনিটে ২, পর্ব শেষে +৫'),
      n: t.s,
      max: PTS.seerahMax,
      go: () => nav.go({ name: 'seerah' }),
    },
  ];
  if (t.goalMin > 0) rows.push({ icon: 'target', title: 'কুরআনের লক্ষ্য', sub: 'দিনে ' + bn(t.goalMin) + ' মিনিট', n: t.goal, max: PTS.goal });
  if (extra.todayServer) rows.push({ icon: 'users', title: 'ফজর সাথী ও মসজিদ', sub: 'সার্ভারে যাচাই করা', n: extra.todayServer, max: extra.todayServer });
  return (
    <Glass>
      <View style={[hs.row, { justifyContent: 'space-between' }]}>
        <Text style={hs.h2}>আজকের পয়েন্ট</Text>
        <Text style={[hs.h2, { color: D.gold }]}>{bn(extra.todayTotal)}</Text>
      </View>
      {rows.map((r, i) => (
        <Pressable key={r.title} disabled={!r.go} onPress={r.go} accessibilityRole={r.go ? 'button' : undefined} style={({ pressed }) => [st.brk, i === rows.length - 1 && { borderBottomWidth: 0 }, pressed && { opacity: 0.75 }]}>
          <Icon name={r.icon} size={19} width={2} color={r.n > 0 ? D.gold : D.mute} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={hs.h3}>{r.title}</Text>
            <Text style={hs.small} numberOfLines={2}>{r.sub}</Text>
          </View>
          <PtsTag n={r.n} on={r.n > 0} max={r.max} />
        </Pressable>
      ))}
      {t.signed || t.mult > 1 ? (
        <View style={st.mults}>
          {t.signed ? <Text style={st.mult}>সিগনেচার ×১.২</Text> : null}
          {t.mult > 1 ? <Text style={st.mult}>ধারার বোনাস ×{t.mult >= PTS.streak30 ? '১.২৫' : '১.১০'}</Text> : null}
        </View>
      ) : null}
      {yest && !yest.written && yest.d >= (H.log?.start ?? today) ? (
        <View style={st.tip}>
          <Icon name="info" size={16} width={2.2} color={D.amber} />
          <Text style={[hs.small, { flex: 1, color: D.sub }]}>গতকালের ({longDate(yest.d)}) রিপোর্ট এখনো লেখা হয়নি — আজ লিখলে +১০ পাবেন।</Text>
        </View>
      ) : null}
    </Glass>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: hs.h1.fontFamily, fontSize: 22, color: D.ink, lineHeight: 30 },
  center: { alignItems: 'center', marginTop: 6 },
  ringSmall: { fontFamily: hs.p.fontFamily, fontSize: 12.5, color: D.sub },
  ringNum: { fontFamily: hs.big.fontFamily, fontSize: 42, color: D.ink, lineHeight: 50 },
  stats: { position: 'absolute', left: 14, right: 14, bottom: 14, flexDirection: 'row', gap: 8 },
  stat: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(6,10,31,0.55)', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  statVal: { fontFamily: hs.h3.fontFamily, fontSize: 15, color: D.ink },
  statLabel: { fontFamily: hs.small.fontFamily, fontSize: 11, color: D.mute },
  segWrap: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, backgroundColor: D.night },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(94,230,168,0.08)', borderRadius: 14, paddingHorizontal: 8, paddingVertical: 4 },
  palState: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 14, padding: 10 },
  mosqueRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: D.line, paddingTop: 12 },
  core: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: D.line },
  coreOn: { backgroundColor: 'rgba(94,230,168,0.1)', borderColor: 'rgba(94,230,168,0.35)' },
  coreDot: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: D.line, alignItems: 'center', justifyContent: 'center' },
  brk: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: D.line },
  mults: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  mult: { fontFamily: hs.h3.fontFamily, fontSize: 13, color: D.night, backgroundColor: D.gold, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, overflow: 'hidden' },
  tip: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: 'rgba(247,178,103,0.1)', borderRadius: 14, padding: 10 },
});
