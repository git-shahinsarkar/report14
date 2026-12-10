import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { bn, longDate } from '../../bn';
import { Icon } from '../../icons';
import { Btn, Card, useToast } from '../../ui';
import { C, F } from '../../theme';
import { Board, board, Campaign, campaigns, errText, HeroOffline, joinCampaign } from '../../hero/api';
import type { HeroData } from './Hero';
import { keep } from '../../palette';
import { Bar, GradBox, H, hs, MiniRing, Orb, Segment, sk, SKY, SkyCard } from './parts';

type Scope = Board['scope'];
type Period = Board['period'];
const cache = new Map<string, Board>();

export function BoardTab({ H: hero }: { H: HeroData }) {
  const [scope, setScope] = useState<Scope>('unit');
  const [period, setPeriod] = useState<Period>('week');
  const key = scope + ':' + period;
  const [data, setData] = useState<Board | null>(cache.get(key) ?? null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const owner = hero.log?.owner || undefined;

  const load = useCallback(() => {
    setLoading(true);
    setErr('');
    setData(cache.get(key) ?? null);
    board(scope, period, owner)
      .then((b) => {
        cache.set(key, b);
        setData(b);
      })
      .catch((e) => setErr(errText(e)))
      .finally(() => setLoading(false));
  }, [key, scope, period, owner]);
  useEffect(load, [load]);

  return (
    <>
      <Segment
        items={[
          { id: 'unit', label: 'আমার ইউনিট' },
          { id: 'org', label: 'পুরো সংগঠন' },
          { id: 'all', label: 'সারা দেশ' },
        ]}
        value={scope}
        onChange={setScope}
      />
      <Segment
        items={[
          { id: 'week', label: 'এই সপ্তাহ' },
          { id: 'month', label: 'এই মাস' },
          { id: 'all', label: 'সর্বকালের' },
        ]}
        value={period}
        onChange={setPeriod}
      />
      {err && !data ? (
        <Card>
          <Text style={hs.h3}>লিডারবোর্ড আনা যায়নি</Text>
          <Text style={hs.small}>{err}</Text>
          <Btn kind="outline" title="আবার চেষ্টা" icon="refresh" onPress={load} />
        </Card>
      ) : !data ? (
        <ActivityIndicator color={C.blue} style={{ marginTop: 24 }} />
      ) : data.none ? (
        <Card>
          <Orb icon="tree" size={46} />
          <Text style={hs.h2}>কাঠামোর সাথে যুক্ত নন</Text>
          <Text style={hs.p}>দায়িত্বশীলের সাংগঠনিক কাঠামোতে যুক্ত হলে এখানে নিজের ইউনিট ও সংগঠনের লিডারবোর্ড আর দলের ফজরের হার দেখাবে।</Text>
          <Btn kind="soft" title="সারা দেশের লিডারবোর্ড দেখুন" icon="globe" onPress={() => setScope('all')} />
        </Card>
      ) : (
        <>
          {data.team ? <TeamCard b={data} /> : null}
          <MyRank b={data} />
          <TopList b={data} />
          <Text style={[hs.small, { textAlign: 'center', paddingHorizontal: 8 }]}>
            ক্রম: আগে সফল দিন, তারপর পয়েন্ট · সাপ্তাহিক বোর্ড প্রতি শনিবার নতুন · আসল নাম কোথাও দেখায় না; নিজের নাম লুকাতে “অগ্রগতি” ট্যাবে যান
          </Text>
          {loading ? <ActivityIndicator color={C.blue} /> : null}
        </>
      )}
    </>
  );
}

function TeamCard({ b }: { b: Board }) {
  const t = b.team!;
  const possible = Math.max(1, t.members * t.days_gone);
  const pct = Math.min(1, t.fajr_week / possible);
  return (
    <Card style={pct >= 0.7 ? st.glowGreen : undefined}>
      <View style={hs.row}>
        <MiniRing pct={pct} size={78} color={pct >= 0.7 ? C.green : H.sky}>
          <Text style={[hs.h2, { fontSize: 18 }]}>{bn(Math.round(pct * 100))}%</Text>
        </MiniRing>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={hs.label}>দলের চ্যালেঞ্জ · এই সপ্তাহ</Text>
          <Text style={hs.h2}>{t.whole ? 'পুরো সংগঠনের ফজর' : 'ইউনিটের ফজর'}</Text>
          <Text style={hs.small}>
            আজ ভোরে জেগেছেন {bn(t.fajr_today)}/{bn(t.members)} জন · সপ্তাহে {bn(t.fajr_week)}টি ফজর
          </Text>
        </View>
      </View>
      <Bar pct={pct} color={pct >= 0.7 ? C.green : H.sky} height={8} />
      <Text style={hs.small}>{pct >= 0.7 ? 'মাশাআল্লাহ! দল ৭০%-এর ওপরে।' : 'লক্ষ্য ৭০% — সাথীদের ভোরে জাগিয়ে দিন।'}</Text>
    </Card>
  );
}

function MyRank({ b }: { b: Board }) {
  const r = b.me.rank;
  const top = r && b.n ? Math.max(1, Math.ceil((r / b.n) * 100)) : null;
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <GradBox size={68} radius={22}>
        <Text style={st.myRankText} adjustsFontSizeToFit numberOfLines={1}>
          {r ? '#' + bn(r) : '—'}
        </Text>
      </GradBox>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={hs.label}>আমার অবস্থান</Text>
        <Text style={hs.h3}>{r ? (top! <= 50 ? 'শীর্ষ ' + bn(top!) + '%-এ আছেন' : bn(b.n) + ' জনের মধ্যে ' + bn(r)) : 'এখনো তালিকায় নেই'}</Text>
        <Text style={hs.small}>
          {bn(b.me.days)} সফল দিন · {bn(b.me.pts)} পয়েন্ট · মোট {bn(b.n)} জন
        </Text>
      </View>
    </Card>
  );
}

/** প্রথম তিনজনের রং — অ্যাপের আকাশি, বরফ-রুপালি আর ইস্পাত-নীল (হলুদ/সোনালি নয়) */
const MEDAL = [SKY.glow, keep('#D6E9F3'), keep('#7DB4D1')];

function TopList({ b }: { b: Board }) {
  if (!b.top.length) {
    return (
      <Card>
        <Text style={hs.h3}>এখনো কেউ নেই</Text>
        <Text style={hs.small}>প্রথম হিরো হয়ে যান — আজকের সফল দিন দিয়েই শুরু।</Text>
      </Card>
    );
  }
  const podium = b.top.length >= 3 ? [b.top[1], b.top[0], b.top[2]] : [];
  const rest = b.top.length >= 3 ? b.top.slice(3) : b.top;
  return (
    <>
      {podium.length ? (
        <SkyCard mosque={false} moon={[52, 30]} halo={0.6} glow={0.7}>
          <View style={[hs.row, { justifyContent: 'center' }]}>
            <Text style={sk.kicker}>এই তালিকার সেরা তিন হিরো</Text>
          </View>
          <View style={st.podium}>
            {podium.map((p) => {
              const h = p.r === 1 ? 124 : p.r === 2 ? 100 : 86;
              const m = MEDAL[p.r - 1];
              return (
                <View key={p.r} style={{ flex: 1, alignItems: 'center', gap: 6 }} accessible accessibilityLabel={bn(p.r) + ' নম্বর: ' + p.a + ', ' + bn(p.days) + ' সফল দিন, ' + bn(p.pts) + ' পয়েন্ট'}>
                  <View style={[st.medal, { borderColor: m }, p.r === 1 && st.medalOne]}>
                    <Icon name={p.r === 1 ? 'crown' : 'medal'} size={p.r === 1 ? 24 : 18} width={2} color={m} />
                  </View>
                  <Text style={[st.podName, p.me && { color: SKY.glow }]} numberOfLines={2}>
                    {p.a}
                  </Text>
                  <View style={[st.podBar, { height: h, borderTopColor: m }]}>
                    <Text style={[st.podRank, { color: m }]}>{bn(p.r)}</Text>
                    <Text style={st.podPts}>{bn(p.days)} দিন</Text>
                    <Text style={[st.podPts, { color: SKY.ink, fontFamily: F.h6 }]}>{bn(p.pts)}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </SkyCard>
      ) : null}
      {rest.length ? (
        <Card style={{ gap: 0 }}>
          {rest.map((p, i) => (
            <View key={p.r} style={[st.row, p.me && st.rowMe, i === rest.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={st.rank}>{bn(p.r)}</Text>
              <Text style={[hs.h3, { flex: 1 }, p.me && { color: H.ink }]} numberOfLines={1}>
                {p.a}
                {p.me ? ' (আমি)' : ''}
              </Text>
              <Text style={hs.small}>{bn(p.days)} দিন</Text>
              <Text style={[hs.h3, { minWidth: 54, textAlign: 'right' }]}>{bn(p.pts)}</Text>
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

// ---------------- ক্যাম্পেইন ----------------
const KIND: Record<Campaign['kind'], string> = { fajr: 'ফজরের দিন', days: 'সফল দিন', points: 'পয়েন্ট' };

export function CampaignTab({ H: hero }: { H: HeroData }) {
  const toast = useToast();
  const [list, setList] = useState<Campaign[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(() => {
    setErr('');
    campaigns()
      .then(setList)
      .catch((e) => {
        setErr(errText(e));
        if (e instanceof HeroOffline) setList([]);
      });
  }, []);
  useEffect(load, [load]);

  const join = async (c: Campaign) => {
    setBusy(c.id);
    try {
      await joinCampaign(c.id);
      toast('অংশ নিয়েছেন — শুভকামনা!');
      load();
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy('');
    }
  };

  if (err && !list?.length)
    return (
      <Card>
        <Text style={hs.h3}>ক্যাম্পেইন আনা যায়নি</Text>
        <Text style={hs.small}>{err}</Text>
        <Btn kind="outline" title="আবার চেষ্টা" icon="refresh" onPress={load} />
      </Card>
    );
  if (!list) return <ActivityIndicator color={C.blue} style={{ marginTop: 24 }} />;
  if (!list.length)
    return (
      <Card>
        <Orb icon="gift" size={46} />
        <Text style={hs.h2}>এখন কোনো ক্যাম্পেইন নেই</Text>
        <Text style={hs.p}>রমজান, শীতের ফজর বা বিশেষ মৌসুমে ক্যাম্পেইন এখানে আসবে। ততদিন প্রতিদিনের সফল দিন জমাতে থাকুন।</Text>
      </Card>
    );
  const today = hero.today;
  return (
    <>
      {list.map((c) => {
        const status = c.starts > today ? 'soon' : c.ends < today ? 'over' : 'live';
        const pct = Math.min(1, c.progress / Math.max(1, c.target));
        return (
          <Card key={c.id} style={c.won ? st.glow : undefined}>
            {c.image ? <Image source={{ uri: c.image }} style={st.cover} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Text style={[st.badge, status === 'live' ? { backgroundColor: C.green } : status === 'soon' ? { backgroundColor: C.blue } : null]}>
                {status === 'live' ? 'চলছে' : status === 'soon' ? 'শীঘ্রই' : 'শেষ'}
              </Text>
              <Text style={hs.small}>
                {longDate(c.starts)} – {longDate(c.ends)}
              </Text>
            </View>
            <Text style={hs.h2}>{c.title}</Text>
            {c.body ? <Text style={hs.p}>{c.body}</Text> : null}
            <View style={st.target}>
              <Icon name="target" size={16} width={2.2} color={C.blue} />
              <Text style={[hs.small, { flex: 1, color: C.muted }]}>
                লক্ষ্য: {bn(c.target)} {KIND[c.kind]}
                {c.prize ? ' · পুরস্কার: ' + c.prize : ''}
              </Text>
            </View>
            {c.joined ? (
              <View style={{ gap: 6 }}>
                <View style={[hs.row, { justifyContent: 'space-between' }]}>
                  <Text style={hs.h3}>আমার অগ্রগতি</Text>
                  <Text style={[hs.h3, { color: pct >= 1 ? C.green : H.sky }]}>
                    {bn(c.progress)}/{bn(c.target)}
                  </Text>
                </View>
                <Bar pct={pct} color={pct >= 1 ? C.green : H.sky} height={8} />
                {pct >= 1 ? <Text style={[hs.small, { color: C.green }]}>লক্ষ্য পূরণ — পুরস্কারের লটারিতে আছেন।</Text> : null}
              </View>
            ) : status !== 'over' ? (
              <Btn title="অংশ নিন" icon="flag" onPress={() => join(c)} loading={busy === c.id} />
            ) : null}
            {c.won ? (
              <View style={st.won}>
                <Icon name="crown" size={20} width={2} color={H.ink} />
                <Text style={[hs.h3, { color: C.navy, flex: 1 }]}>অভিনন্দন! আপনি বিজয়ী — যোগাযোগ করা হবে।</Text>
              </View>
            ) : null}
            {c.top.length ? (
              <View style={{ gap: 4 }}>
                <Text style={hs.label}>শীর্ষে · {bn(c.members)} জন অংশ নিয়েছেন</Text>
                {c.top.map((t, i) => (
                  <View key={i} style={hs.row}>
                    <Text style={[st.rank, { width: 22 }]}>{bn(i + 1)}</Text>
                    <Text style={[hs.p, { flex: 1, color: C.navy }]} numberOfLines={1}>{t.a}</Text>
                    <Text style={hs.small}>{bn(t.v)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {c.winners.length ? <Text style={hs.small}>বিজয়ী: {c.winners.join(', ')}</Text> : null}
          </Card>
        );
      })}
      <Text style={[hs.small, { textAlign: 'center' }]}>অংশ নিতে কোনো টাকা লাগে না। লক্ষ্য পূরণকারীদের মধ্য থেকে লটারিতে বিজয়ী বাছাই হয়।</Text>
    </>
  );
}

const st = StyleSheet.create({
  glow: { borderColor: H.line, borderWidth: 1.5 },
  glowGreen: { borderColor: C.greenLine, borderWidth: 1.5 },
  myRankText: { fontFamily: F.h7, fontSize: 24, color: C.white, paddingHorizontal: 4 },
  podium: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginBottom: -18 },
  medal: { width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  medalOne: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(95,211,247,0.16)' },
  podName: { fontFamily: F.b6, fontSize: 13, color: SKY.ink, textAlign: 'center', lineHeight: 18, minHeight: 36 },
  podBar: { width: '100%', borderTopLeftRadius: 16, borderTopRightRadius: 16, borderTopWidth: 3, backgroundColor: 'rgba(255,255,255,0.09)', alignItems: 'center', paddingTop: 8, gap: 2 },
  podRank: { fontFamily: F.h7, fontSize: 28, lineHeight: 34 },
  podPts: { fontFamily: F.b4, fontSize: 11.5, color: SKY.sub },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: C.lineSoft, paddingHorizontal: 4 },
  rowMe: { backgroundColor: H.soft, borderRadius: 12 },
  rank: { fontFamily: F.h6, fontSize: 15, color: C.faint, width: 26, textAlign: 'center' },
  cover: { width: '100%', height: 140, borderRadius: 16, backgroundColor: C.ground },
  badge: { fontFamily: F.h6, fontSize: 12, color: C.white, backgroundColor: C.faint, paddingHorizontal: 9, paddingVertical: 2, borderRadius: 9, overflow: 'hidden' },
  target: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.ground, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: C.lineSoft },
  won: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: H.soft, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: H.line },
});
