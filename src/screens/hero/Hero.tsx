import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { addDays, bn, longDate } from '../../bn';
import { Icon, IconName } from '../../icons';
import { timeText } from '../../namaz';
import { HeroTab, useNav } from '../../nav';
import { C, F } from '../../theme';
import { Btn, Card, Group, Header, HeaderBtn, Row, s, useToast } from '../../ui';
import { fetchMe, live, signedIn } from '../../hero/api';
import { fajrCheckin } from '../../hero/actions';
import { nextAlarmText, useAlarms } from '../../alarm';
import { PTS } from '../../hero/engine';
import { useHero, useNowMin } from '../../hero/useHero';
import { BoardTab, CampaignTab } from './HeroBoard';
import { ProgressTab } from './HeroProgress';
import { useNavT } from '../../i18n';
import { CountUp, FadeUp, Stagger, GlowBar, H, HeroTabBar, HeroTabItem, hs, Orb, PentRing, PtsTag, Pulse, sk, SKY, SkyCard, SkyPill, Tint, useBarSpace } from './parts';

const TABS: (HeroTabItem<HeroTab> & { en: string })[] = [
  { id: 'today', label: 'আজ', en: 'Today', icon: 'today' },
  { id: 'progress', label: 'অগ্রগতি', en: 'Progress', icon: 'progress' },
  { id: 'board', label: 'লিডারবোর্ড', en: 'Leaderboard', icon: 'board' },
  { id: 'campaign', label: 'ক্যাম্পেইন', en: 'Campaign', icon: 'campaign' },
];

/** দিনের লক্ষ্য হিসেবে ১০০ পয়েন্ট ধরে পঞ্চভুজ ভরে */
export const DAY_TARGET = 100;

export type HeroData = ReturnType<typeof useHero>;

/** রিজালুল ফজর • ফজরের হিরো — মূল পাতা (থিম মেনে), নিচে নিজস্ব মেনু */
export default function Hero({ tab: initial }: { tab?: HeroTab }) {
  const nav = useNav();
  const [tab, setTab] = useState<HeroTab>(initial ?? 'today');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const data = useHero();
  const space = useBarSpace();
  const nt = useNavT();
  const tabs = useMemo(() => TABS.map((x) => ({ ...x, label: nt(x.label, x.en) })), [nt]);

  // পাতা খুললে সার্ভারের টাটকা অবস্থা (লগইন থাকলে)
  useEffect(() => {
    signedIn()
      .then((ok) => {
        if (ok) fetchMe().catch(() => {});
      })
      .catch(() => {});
  }, []);

  const pick = (t: HeroTab) => {
    setTab(t);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  return (
    <View style={{ flex: 1 }}>
      <Header
        title="রিজালুল ফজর"
        subtitle="ফজরের হিরো"
        onBack={nav.back}
        right={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <HeaderBtn icon="info" label="পয়েন্ট ও নিয়ম" onPress={() => nav.go({ name: 'heroRules' })} />
            <HeaderBtn icon="qr" label="ফজর সাথীর QR" onPress={() => nav.go({ name: 'heroQr' })} />
          </View>
        }
      />
      <ScrollView ref={scroll} contentContainerStyle={[s.body, { paddingBottom: space }]} showsVerticalScrollIndicator={false}>
        <FadeUp k={tab}>
          {tab === 'today' ? <TodayTab H={data} /> : tab === 'progress' ? <ProgressTab H={data} /> : tab === 'board' ? <BoardTab H={data} /> : <CampaignTab H={data} />}
        </FadeUp>
      </ScrollView>
      <HeroTabBar items={tabs} value={tab} onChange={pick} />
    </View>
  );
}

// ---------------- আজ ----------------
function TodayTab({ H: d }: { H: HeroData }) {
  const nav = useNav();
  return (
    <Stagger>
      <Summary H={d} />
      <FajrCard H={d} />
      <PalCard H={d} />
      <AlarmCard />
      <Breakdown H={d} />
      <Group>
        <Row icon="info" title="পয়েন্ট ও নিয়ম" sub="কোন কাজে কত পয়েন্ট, ধারা, ফ্রিজ, ফজর সাথী — সব এক পাতায়" onPress={() => nav.go({ name: 'heroRules' })} last />
      </Group>
    </Stagger>
  );
}

/** আজকের সারাংশ: পয়েন্টের পঞ্চভুজ, স্তর, ধারা, র‍্যাংক আর সফল দিনের তিন শর্ত */
function Summary({ H: d }: { H: HeroData }) {
  const { calc, extra, me } = d;
  const pts = extra?.todayTotal ?? 0;
  const lv = extra?.level;
  const t = calc?.today;
  const qMin = Math.floor((t?.qsec ?? 0) / 60);
  const core: { label: string; done: boolean; sub: string; icon: IconName }[] = [
    { icon: 'sun', label: 'ফজর', done: !!t?.fajrDone, sub: t?.checkin ? 'চেক-ইন' : t?.fajrDone ? 'আদায়' : 'বাকি' },
    { icon: 'pen', label: 'রিপোর্ট', done: !!t?.written, sub: t?.written ? 'লেখা' : '+ বোতামে' },
    { icon: 'quran', label: 'কুরআন', done: !!t && t.qsec >= PTS.minQuranSec, sub: bn(Math.min(5, qMin)) + '/৫ মিনিট' },
  ];
  const ok = core.every((x) => x.done);
  const n = core.filter((x) => x.done).length;
  return (
    <SkyCard glow={Math.min(1, pts / DAY_TARGET)} moon={[340, 34]} halo={0.8}>
      <View style={{ paddingRight: 70 }}>
        <Text style={sk.kicker}>আজকের অগ্রগতি</Text>
        <Text style={sk.h2} numberOfLines={1}>
          {longDate(d.today)}
        </Text>
      </View>
      <View style={[hs.row, { gap: 16 }]}>
        <PentRing pct={pts / DAY_TARGET} size={124} stroke={8} dark>
          <Text style={st.ringSmall}>আজ</Text>
          <CountUp n={pts} style={st.ringNum} />
          <Text style={st.ringSmall}>/{bn(DAY_TARGET)}</Text>
        </PentRing>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={sk.kicker}>
            স্তর {bn((lv?.i ?? 0) + 1)} · মোট {bn(extra?.total ?? 0)}
          </Text>
          <Text style={[sk.title, { fontSize: 19 }]} numberOfLines={1}>
            {lv?.name ?? 'সূচনা'}
          </Text>
          <GlowBar pct={lv?.pct ?? 0} />
          <Text style={sk.small} numberOfLines={2}>
            {lv?.next ? 'আর ' + bn(lv.left) + ' পয়েন্টে “' + lv.next.name + '”' : 'সর্বোচ্চ স্তর — মাশাআল্লাহ'}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Mini icon="fire" tint={SKY.flame} value={bn(calc?.streak ?? 0) + ' দিন'} label="ধারা" />
        <Mini icon="medal" tint={SKY.glow} value={me?.week.rank ? '#' + bn(me.week.rank) : '—'} label="এই সপ্তাহে" />
        <Mini icon="check" tint={SKY.green} value={bn(n) + '/৩'} label="আজকের শর্ত" />
      </View>
      <View style={st.skyLine} />
      <View style={{ gap: 10 }}>
        <View style={[hs.row, { justifyContent: 'space-between' }]}>
          <Text style={sk.h2}>{ok ? 'আজ সফল দিন — ধারা চলছে' : 'সফল দিনের তিন শর্ত'}</Text>
          {ok ? <Icon name="check" size={20} width={2.6} color={SKY.green} /> : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {core.map((c) => (
            <SkyPill key={c.label} on={c.done} style={st.core}>
              <View accessible accessibilityLabel={c.label + (c.done ? ', হয়েছে' : ', বাকি: ' + c.sub)} style={{ alignItems: 'center', gap: 3 }}>
                <View style={[st.coreDot, c.done && st.coreDotOn]}>
                  <Icon name={c.done ? 'check' : c.icon} size={15} width={2.4} color={c.done ? C.navy : SKY.ink} />
                </View>
                <Text style={st.coreLabel}>{c.label}</Text>
                <Text style={[sk.small, c.done && { color: SKY.green }]} numberOfLines={1}>
                  {c.sub}
                </Text>
              </View>
            </SkyPill>
          ))}
        </View>
      </View>
    </SkyCard>
  );
}

function Mini({ icon, value, label, tint }: { icon: IconName; value: string; label: string; tint: string }) {
  return (
    <SkyPill style={st.mini}>
      <Icon name={icon} size={16} width={2.2} color={tint} />
      <View style={{ flexShrink: 1 }}>
        <Text style={sk.val} numberOfLines={1}>
          {value}
        </Text>
        <Text style={st.miniLabel} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </SkyPill>
  );
}

function FajrCard({ H: d }: { H: HeroData }) {
  const toast = useToast();
  const now = useNowMin();
  const { log, today, me, win, calc } = d;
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
        .then((r) => {
          if (alive) setLiveN(r.today);
        })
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
  const waitMin = state === 'wait' ? win[0] - now : 0;
  const prayed = !!calc?.today.fajrDone && !checked;
  return (
    <Card style={state === 'open' ? st.glow : undefined}>
      <View style={hs.row}>
        {state === 'open' || state === 'done' ? (
          state === 'done' ? <Orb hero="sunrise" color={C.green} bg={H.greenSoft} size={46} /> : <Orb hero="sunrise" grad size={46} />
        ) : (
          <Orb icon="moon" color={H.ink} bg={H.soft} size={46} />
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={hs.label}>ফজরের চেক-ইন · +{bn(PTS.fajr)}</Text>
          <Text style={hs.h2}>{state === 'done' ? 'আলহামদুলিল্লাহ, ফজরে জেগেছেন' : state === 'open' ? 'ফজরের সময় চলছে' : state === 'wait' ? 'ভোরের অপেক্ষা' : 'আজ চেক-ইন হয়নি'}</Text>
          <Text style={hs.small}>
            {state === 'done'
              ? timeText(log!.fj[today]) + '-এ চেক-ইন' + (log!.fv[today] ? ' · সার্ভারে যাচাই হয়েছে' : '')
              : state === 'open'
                ? 'উঠে পড়েছেন? চেক-ইন করুন — ' + timeText(win[1]) + ' পর্যন্ত খোলা'
                : state === 'wait'
                  ? 'চেক-ইন খুলবে ' + timeText(win[0]) + '-এ · আর ' + (waitMin >= 60 ? bn(Math.floor(waitMin / 60)) + ' ঘণ্টা ' : '') + bn(waitMin % 60) + ' মিনিট'
                  : prayed
                    ? 'রিপোর্টে ফজর আদায় লেখা আছে — সফল দিনে গণ্য হবে'
                    : 'আগামীকাল ভোর ' + timeText(win[0]) + ' থেকে আবার'}
          </Text>
        </View>
      </View>
      {state === 'open' ? <Btn title="আমি জেগেছি · চেক-ইন" icon="sun" onPress={go} loading={busy} /> : null}
      {(state === 'open' || state === 'done') && liveCount > 0 ? (
        <Tint tone="green" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 }}>
          <Pulse />
          <Text style={[hs.p, { flex: 1, color: C.navy2 }]}>
            আজ ভোরে সারা দেশে জেগেছেন <Text style={{ fontFamily: F.h6, color: C.green }}>{bn(liveCount)} জন</Text>
          </Text>
        </Tint>
      ) : null}
    </Card>
  );
}

function PalCard({ H: d }: { H: HeroData }) {
  const nav = useNav();
  const { me } = d;
  const got = !!me?.fajr.got10;
  const n = me?.fajr.scans ?? 0;
  return (
    <Card>
      <View style={hs.row}>
        <Orb hero="pal" grad size={46} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={hs.label}>ফজর সাথী</Text>
          <Text style={hs.h2}>একে অন্যকে জাগিয়ে দিন</Text>
          <Text style={hs.small}>ভোরে সাথীর ফোনের QR স্ক্যান করুন — প্রথম স্ক্যানে দুজনেই +১০, এরপর প্রতিটি নতুন সাথীতে আপনি +৪।</Text>
        </View>
      </View>
      {me ? (
        <Tint tone={got ? 'green' : 'sky'} style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <Icon name={got ? 'check' : 'info'} size={16} width={2.3} color={got ? C.green : C.blue} />
          <Text style={[hs.small, { flex: 1, color: C.navy2 }]}>
            {got ? 'আজ আপনার ১০ পয়েন্ট নেওয়া হয়েছে' + (n > 1 ? ' · ' + bn(n) + 'টি স্ক্যান' : '') + '। আপনার QR আজ আর চলবে না — নতুনদের QR স্ক্যান করে +৪ পান।' : 'আজ এখনো কোনো স্ক্যান হয়নি।'}
          </Text>
        </Tint>
      ) : (
        <Text style={hs.small}>ফজর সাথী, মসজিদের QR ও লিডারবোর্ডের জন্য লগইন ও ইন্টারনেট লাগবে।</Text>
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn kind="soft" title="আমার QR" icon="qr" onPress={() => nav.go({ name: 'heroQr' })} style={{ flex: 1 }} />
        <Btn title="স্ক্যান" icon="scan" onPress={() => nav.go({ name: 'scan' })} style={{ flex: 1 }} />
      </View>
      <View style={[hs.row, { gap: 10 }]}>
        <Icon name="mosque" size={18} width={2} color={H.ink} />
        <Text style={[hs.small, { flex: 1 }]}>
          মসজিদে ফজরের QR থাকলে একই "স্ক্যান" দিয়ে স্ক্যান করুন · +১০ (দিনে একবার){me?.fajr.mosque ? ' — আজ: ' + me.fajr.mosque + ' ✓' : ''}
        </Text>
      </View>
    </Card>
  );
}

/** ফজর অ্যালার্ম: পরের অ্যালার্ম আর সাজানোর পাতা */
function AlarmCard() {
  const nav = useNav();
  const { fajr } = useAlarms();
  const on = fajr.filter((a) => a.on);
  return (
    <Pressable onPress={() => nav.go({ name: 'heroAlarm' })} accessibilityRole="button" accessibilityLabel="ফজর অ্যালার্ম" style={({ pressed }) => (pressed ? { opacity: 0.9 } : null)}>
      <Card>
        <View style={hs.row}>
          <Orb hero="alarm" grad size={46} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={hs.label}>ফজর অ্যালার্ম</Text>
            <Text style={hs.h2}>{on.length ? nextAlarmText(on) : 'এখনো কোনো অ্যালার্ম নেই'}</Text>
            <Text style={hs.small}>{on.length ? bn(on.length) + 'টি অ্যালার্ম চালু · নিজের রিংটোন বেছে নেওয়া যায়' : 'একাধিক অ্যালার্ম বসান, পছন্দের রিংটোন দিন'}</Text>
          </View>
          <Icon name="right" size={18} width={2.2} color={C.muted} />
        </View>
      </Card>
    </Pressable>
  );
}

function Breakdown({ H: d }: { H: HeroData }) {
  const nav = useNav();
  const { calc, extra, today } = d;
  if (!calc || !extra) return null;
  const t = calc.today;
  const yest = calc.by[addDays(today, -1)];
  const min = (sec: number) => bn(Math.floor(sec / 60)) + ' মিনিট';
  const rows: { icon: IconName; title: string; sub: string; n: number; max: number; go?: () => void }[] = [
    { icon: 'pen', title: 'আজকের রিপোর্ট', sub: t.written ? (t.report ? 'সেদিনই লেখা হয়েছে' : 'লেখা হয়েছে') : 'নিচের মেনুর + বোতাম থেকে আজই লিখুন', n: t.report, max: PTS.report },
    { icon: 'sun', title: 'ফজরের চেক-ইন', sub: t.checkin ? 'ভোরে জেগেছেন' : 'ভোরে চেক-ইন করুন', n: t.fajr, max: PTS.fajr },
    { icon: 'namaz', title: 'পাঁচ ওয়াক্ত পূর্ণ', sub: 'পাঁচ ওয়াক্তই জামায়াত বা একাকী', n: t.five, max: PTS.five },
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
    <Card style={{ gap: 4 }}>
      <View style={[hs.row, { justifyContent: 'space-between', paddingBottom: 4 }]}>
        <Text style={hs.h2}>আজকের পয়েন্ট</Text>
        <Text style={[hs.h2, { color: H.ink }]}>{bn(extra.todayTotal)}</Text>
      </View>
      {rows.map((r, i) => (
        <Pressable
          key={r.title}
          disabled={!r.go}
          onPress={r.go}
          accessibilityRole={r.go ? 'button' : undefined}
          style={({ pressed }) => [st.brk, i === rows.length - 1 && { borderBottomWidth: 0 }, pressed && { opacity: 0.7 }]}
        >
          <View style={[st.brkIcon, r.n > 0 && { backgroundColor: H.soft }]}>
            <Icon name={r.icon} size={17} width={2} color={r.n > 0 ? H.ink : C.muted} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={st.brkTitle}>{r.title}</Text>
            <Text style={hs.small} numberOfLines={2}>
              {r.sub}
            </Text>
          </View>
          <PtsTag n={r.n} on={r.n > 0} max={r.max} />
        </Pressable>
      ))}
      {t.signed || t.mult > 1 ? (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', paddingTop: 6 }}>
          {t.signed ? <Text style={st.mult}>সিগনেচার ×১.২</Text> : null}
          {t.mult > 1 ? <Text style={st.mult}>ধারার বোনাস ×{t.mult >= PTS.streak30 ? '১.২৫' : '১.১০'}</Text> : null}
        </View>
      ) : null}
      {yest && !yest.written && yest.d >= (d.log?.start ?? today) ? (
        <Tint tone="accent" style={{ flexDirection: 'row', alignItems: 'flex-start', marginTop: 6 }}>
          <Icon name="info" size={16} width={2.2} color={H.ink} />
          <Text style={[hs.small, { flex: 1, color: C.navy2 }]}>গতকালের ({longDate(yest.d)}) রিপোর্ট এখনো লেখা হয়নি — আজ লিখলে +১০ পাবেন।</Text>
        </Tint>
      ) : null}
    </Card>
  );
}

const st = StyleSheet.create({
  ringSmall: { fontFamily: F.b4, fontSize: 11.5, color: SKY.sub, lineHeight: 15 },
  ringNum: { fontFamily: F.h7, fontSize: 33, color: SKY.ink, lineHeight: 39 },
  mini: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 13, paddingHorizontal: 9, paddingVertical: 7 },
  miniLabel: { fontFamily: F.b4, fontSize: 11, color: SKY.mute, lineHeight: 14 },
  skyLine: { height: 1, backgroundColor: 'rgba(255,255,255,0.1)' },
  core: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 15 },
  coreDot: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  coreDotOn: { backgroundColor: SKY.green, borderColor: SKY.green },
  coreLabel: { fontFamily: F.h6, fontSize: 13.5, color: SKY.ink, lineHeight: 19 },
  glow: { borderColor: H.sky, borderWidth: 1.5 },
  brk: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  brkIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  brkTitle: { fontFamily: F.b6, fontSize: 14.5, color: C.navy, lineHeight: 20 },
  mult: { fontFamily: F.h6, fontSize: 12.5, color: H.ink, backgroundColor: H.soft, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: H.line },
});
