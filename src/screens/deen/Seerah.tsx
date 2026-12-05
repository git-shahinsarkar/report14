import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { addDays, dateKey } from '../../bn';
import { playQueue, Track, useAudio } from '../../audio';
import { Icon } from '../../icons';
import { useT } from '../../i18n';
import { MainHeader } from '../../mainHeader';
import { useNav } from '../../nav';
import { C, F, R } from '../../theme';
import { Rise, s, SectionHead, useTabSpace, useToast } from '../../ui';
import { readList, useDeenPrefs } from '../../deen/prefs';
import { cachedEpisodes, download, Episode, Era, fetchEpisodes, fmtTime, isDownloaded, ListenLog, listenLog, Series } from '../../deen/seerah';
import { DeenTitle, MiniPlayer, MiniStat, PentaMark, RoundBtn } from './parts';

export type SNote = { id: string; t: number; text: string; at: string };

const MILES: { y: string; bn: string; en: string; dbn: string; den: string; era: Era }[] = [
  { y: '570', bn: 'জন্ম', en: 'Birth', dbn: '৫৭০ খ্রি. · মক্কায় জন্ম, হস্তীবাহিনীর বছরে', den: '570 CE · Born in Makkah, the Year of the Elephant', era: 'makki' },
  { y: '610', bn: 'নবুওয়াত', en: 'Prophethood', dbn: '৬১০ খ্রি. · হেরা গুহায় প্রথম ওহী, বয়স ৪০', den: '610 CE · First revelation in the cave of Hira, aged 40', era: 'makki' },
  { y: '622', bn: 'হিজরত', en: 'Hijrah', dbn: '৬২২ খ্রি. · মক্কা থেকে মদীনায় হিজরত, বয়স ৫৩', den: '622 CE · Migration from Makkah to Madinah, aged 53', era: 'madani' },
  { y: '632', bn: 'ওফাত', en: 'Passing', dbn: '৬৩২ খ্রি. · মদীনায় ইন্তেকাল, বয়স ৬৩', den: '632 CE · Passed away in Madinah, aged 63', era: 'madani' },
];

/** এপিসোড থেকে প্লেয়ারের ট্র্যাক */
export function epTrack(e: Episode, series: Series | null, t: (b: string, en: string) => string, n: (x: number) => string): Track {
  return { id: e.id, kind: 'seerah', url: e.url, title: t('পর্ব ', 'Episode ') + n(e.num) + ' · ' + e.title, artist: series?.title || t('সীরাতুন নবী (সা.)', 'Seerah of the Prophet (PBUH)'), ref: e.id };
}

function Eq() {
  const a = React.useRef([0, 1, 2].map(() => new Animated.Value(0.4))).current;
  useEffect(() => {
    const loops = a.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 150),
          Animated.timing(v, { toValue: 1, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0.35, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ])
      )
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [a]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 14 }}>
      {a.map((v, i) => (
        <Animated.View key={i} style={{ width: 3, height: 14, borderRadius: 2, backgroundColor: C.white, transform: [{ scaleY: v }] }} />
      ))}
    </View>
  );
}

/** সীরাহর মূল পাতা: প্লেলিস্ট ("আরো" মেনু থেকে) */
export default function Seerah() {
  const nav = useNav();
  const t = useT();
  const toast = useToast();
  const tabSpace = useTabSpace();
  const audio = useAudio();
  const [prefs, , doc] = useDeenPrefs();
  const [list, setList] = useState<Episode[] | null>(null);
  const [series, setSeries] = useState<Series | null>(null);
  const [log, setLog] = useState<ListenLog | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filt, setFilt] = useState<'all' | 'left' | 'dl'>('all');
  const [mile, setMile] = useState(1);
  const [era, setEra] = useState<Era | null>(null);
  const [dlTick, setDlTick] = useState(0);
  const [dlAll, setDlAll] = useState(false);
  const notes = readList<SNote>(doc, 'snotes');

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const r = await fetchEpisodes();
      setList(r.list);
      setSeries(r.series);
    } catch {
      // অফলাইনে আগের তালিকা; কিছুই না থাকলে "শিগগিরই আসছে"
      setList((l) => l ?? []);
    } finally {
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    cachedEpisodes().then((c) => {
      if (c.list.length) setList(c.list);
      if (c.series) setSeries(c.series);
    });
    refresh().catch(() => {});
  }, [refresh]);
  useEffect(() => {
    listenLog().then((l) => setLog({ ...l }));
  }, [audio.index, audio.playing]);

  const done = new Set(log?.done ?? []);
  const curId = audio.current?.kind === 'seerah' ? audio.current.id : '';
  const resumeEp = list?.find((e) => e.id === (curId || log?.last)) ?? list?.find((e) => !done.has(e.id)) ?? list?.[0];
  const shown = useMemo(
    () =>
      (list ?? []).filter((e) => (filt === 'left' ? !done.has(e.id) : filt === 'dl' ? isDownloaded(e) : true)).filter((e) => (era ? e.era === era : true)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, filt, era, log, dlTick]
  );

  const play = (e: Episode) => {
    if (!list) return;
    const idx = list.findIndex((x) => x.id === e.id);
    const pos = log?.pos[e.id] ?? 0;
    playQueue(list.map((x) => epTrack(x, series, t, t.n)), Math.max(0, idx), done.has(e.id) || pos < 10 ? 0 : pos - 3);
  };
  const today = dateKey(new Date());
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const weekSec = week.reduce((n, d) => n + (log?.days[d] ?? 0), 0);
  let streak = 0;
  for (let d = (log?.days[today] ?? 0) > 30 ? today : addDays(today, -1); (log?.days[d] ?? 0) > 30 && streak < 400; d = addDays(d, -1)) streak++;
  const hours = Math.floor((log?.total ?? 0) / 3600);
  const mins = Math.floor(((log?.total ?? 0) % 3600) / 60);
  const pct = list?.length ? done.size / list.length : 0;

  const downloadAll = async () => {
    if (!list) return;
    setDlAll(true);
    let n = 0;
    for (const e of list) {
      if (!isDownloaded(e)) {
        await download(e);
        n++;
        setDlTick((x) => x + 1);
      }
    }
    setDlAll(false);
    toast(n ? t.n(n) + t('টি পর্ব ডাউনলোড হলো', ' episodes downloaded') : t('সব পর্ব আগেই ফোনে আছে', 'All episodes are already downloaded'));
  };

  return (
    <View style={s.screen}>
      <MainHeader />
      <Rise>
        <ScrollView contentContainerStyle={[s.body, { gap: 14, paddingBottom: tabSpace + 90 }]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.blue} />}>
          <DeenTitle icon="headphones" title={t('সীরাহ', 'Seerah')} sub={t('রাসূলুল্লাহ (সা.)-এর জীবনী — শুনে শিখুন', 'The life of the Prophet (PBUH) — listen and learn')} />

          <View style={st.hero}>
            <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
              <PentaMark size={96}><Icon name="headphones" size={30} color={C.white} width={1.8} /></PentaMark>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={st.heroTitle}>{series?.title || t('সীরাতুন নবী (সা.)', 'Seerah of the Prophet (PBUH)')}</Text>
                <Text style={st.heroSub}>{t('অডিও লেকচার · ', 'Audio lectures · ') + t.n(list?.length ?? 0) + t(' পর্ব', ' episodes')}</Text>
                {series?.credit ? <Text style={st.heroSub}>{t('সৌজন্যে: ', 'Courtesy: ') + series.credit}</Text> : null}
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={st.track}><View style={[st.fill, { width: ((pct * 100) + '%') as `${number}%` }]} /></View>
              <Text style={st.heroCount}>{t.n(done.size) + ' / ' + t.n(list?.length ?? 0) + t(' শোনা', ' heard')}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable disabled={!resumeEp} onPress={() => resumeEp && (curId === resumeEp.id ? nav.go({ name: 'seerahPlayer' }) : (play(resumeEp), nav.go({ name: 'seerahPlayer' })))} accessibilityRole="button" style={[st.heroBtn, !resumeEp && { opacity: 0.5 }]}>
                <Icon name="play" size={15} color={C.navy} />
                <Text style={st.heroBtnText} numberOfLines={1}>{resumeEp ? t('চালিয়ে যান · পর্ব ', 'Continue · Episode ') + t.n(resumeEp.num) : t('শিগগিরই আসছে', 'Coming soon')}</Text>
              </Pressable>
              <RoundBtn label={t('সব পর্ব ডাউনলোড', 'Download all episodes')} onPress={downloadAll} bg="transparent">
                {dlAll ? <ActivityIndicator color="#B9DDEE" /> : <Icon name="download" size={19} color="#B9DDEE" />}
              </RoundBtn>
              <RoundBtn icon="share" label={t('শেয়ার', 'Share')} tint="#B9DDEE" bg="transparent" onPress={() => Share.share({ message: (series?.title || 'Seerah') + ' — ' + t('ব্যক্তিগত রিপোর্ট অ্যাপে শুনুন', 'listen in the Personal Report app') }).catch(() => {})} />
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <MiniStat icon={<Icon name="clock" size={20} color={C.blue} />} value={t.n(hours) + t(' ঘ. ', 'h ') + t.n(mins) + t(' মি.', 'm')} label={t('মোট শোনা', 'Total listened')} />
            <MiniStat icon={<Icon name="headphones" size={20} color={C.blue} />} value={t.n(Math.round(weekSec / 60)) + t(' মিনিট', ' min')} label={t('এই সপ্তাহে', 'This week')} />
            <MiniStat icon={<Icon name="fire" size={20} color={C.blue} />} value={t('টানা ', '') + t.n(streak) + t(' দিন', ' days')} label={t('প্রতিদিন শোনা', 'Daily streak')} />
          </View>

          <SectionHead title={t('জীবনের ধাপ', 'Stages of life')} />
          <View style={st.card}>
            <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden' }}>
              <View style={{ flex: 53, backgroundColor: C.blue }} />
              <View style={{ flex: 10, backgroundColor: C.sky }} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={s.muted}>{t('মক্কী জীবন · ৫৩ বছর', 'Makkan life · 53 years')}</Text>
              <Text style={s.muted}>{t('মাদানী জীবন · ১০ বছর', 'Madinan life · 10 years')}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {MILES.map((m, i) => (
                <Pressable key={m.y} onPress={() => setMile(i)} accessibilityRole="button" accessibilityState={{ selected: mile === i }} style={[st.mile, mile === i && st.mileOn]}>
                  <Text style={[st.mileY, mile === i && { color: C.white }]}>{t.n(m.y)}</Text>
                  <Text style={[st.mileT, mile === i && { color: C.onNavy }]} numberOfLines={1}>{t(m.bn, m.en)}</Text>
                </Pressable>
              ))}
            </View>
            <View style={st.mileBox}>
              <Text style={[st.p, { flex: 1 }]}>{t(MILES[mile].dbn, MILES[mile].den)}</Text>
              <Pressable onPress={() => setEra((e) => (e === MILES[mile].era ? null : MILES[mile].era))} accessibilityRole="button" hitSlop={6}>
                <Text style={st.link}>{era === MILES[mile].era ? t('সব পর্ব', 'All') : MILES[mile].era === 'makki' ? t('মক্কী পর্ব', 'Makkan') : t('মাদানী পর্ব', 'Madinan')}</Text>
              </Pressable>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }} accessibilityRole="tablist">
            {([['all', t('সব পর্ব', 'All')], ['left', t('শোনা হয়নি', 'Not heard')], ['dl', t('ডাউনলোড করা', 'Downloaded')]] as const).map(([id, label]) => (
              <Pressable key={id} onPress={() => setFilt(id)} accessibilityRole="tab" accessibilityState={{ selected: filt === id }} style={[st.chip, filt === id && st.chipOn]}>
                <Text style={[st.chipText, filt === id && { color: C.white }]}>{label}</Text>
              </Pressable>
            ))}
            {era ? (
              <Pressable onPress={() => setEra(null)} accessibilityRole="button" style={[st.chip, { borderStyle: 'dashed' }]}>
                <Text style={st.chipText}>{(era === 'makki' ? t('মক্কী', 'Makkan') : t('মাদানী', 'Madinan')) + ' ✕'}</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={[st.card, { paddingVertical: 2, paddingHorizontal: 10, gap: 0 }]}>
            {list === null ? (
              <ActivityIndicator color={C.blue} style={{ margin: 20 }} />
            ) : list.length === 0 ? (
              <View style={{ padding: 16, gap: 6, alignItems: 'center' }}>
                <Icon name="headphones" size={28} color={C.blue} />
                <Text style={st.h}>{t('শিগগিরই আসছে', 'Coming soon')}</Text>
                <Text style={[s.muted, { textAlign: 'center' }]}>{series?.note || t('অনুমতি পাওয়ার পর সীরাহর পর্বগুলো এখানে যোগ হবে, ইনশাআল্লাহ।', 'Seerah episodes will be added here once permission is received, insha’Allah.')}</Text>
              </View>
            ) : shown.length === 0 ? (
              <Text style={[s.muted, { padding: 16, textAlign: 'center' }]}>{t('এই তালিকায় কোনো পর্ব নেই', 'No episodes in this list')}</Text>
            ) : (
              shown.map((e, i) => {
                const isCur = curId === e.id;
                const heard = done.has(e.id);
                const dl = isDownloaded(e);
                const pos = log?.pos[e.id] ?? 0;
                return (
                  <Pressable key={e.id} onPress={() => (isCur ? nav.go({ name: 'seerahPlayer' }) : play(e))} accessibilityRole="button" accessibilityLabel={t('পর্ব ', 'Episode ') + t.n(e.num) + ', ' + e.title} style={[st.ep, isCur && st.epOn, i === shown.length - 1 && { borderBottomWidth: 0 }]}>
                    <View style={[st.dot, isCur ? { backgroundColor: C.blue } : heard ? { backgroundColor: C.greenBg } : null]}>
                      {isCur && audio.playing ? <Eq /> : <Text style={[st.dotText, isCur ? { color: C.white } : heard ? { color: C.green } : null]}>{t.n(e.num)}</Text>}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[st.epTitle, isCur && { color: C.blue }]} numberOfLines={2}>{e.title}</Text>
                      <Text style={s.muted} numberOfLines={1}>
                        {isCur ? (audio.playing ? t('এখন বাজছে', 'Now playing') : t('থেমে আছে', 'Paused')) + ' · ' : ''}
                        {e.duration ? t.n(fmtTime(e.duration)) : ''}
                        {!heard && pos > 30 && !isCur ? t(' · থেমেছেন ', ' · stopped at ') + t.n(fmtTime(pos)) : ''}
                        {dl ? t(' · ফোনে আছে', ' · offline') : ''}
                      </Text>
                    </View>
                    {heard ? <Icon name="check" size={18} color={C.green} width={2.4} /> : !dl ? (
                      <Pressable onPress={() => download(e).then(() => setDlTick((x) => x + 1))} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('ডাউনলোড', 'Download')} style={{ padding: 6 }}>
                        <Icon name="download" size={18} color={C.muted} />
                      </Pressable>
                    ) : null}
                  </Pressable>
                );
              })
            )}
          </View>

          <SectionHead title={t('আমার নোট', 'My notes')} sub={t('শোনার সময় প্লেয়ার থেকে লিখুন', 'Write them from the player while listening')} />
          <View style={st.card}>
            {notes.length === 0 ? (
              <Text style={s.muted}>{t('এখনো কোনো নোট নেই। প্লেয়ারে "নোট" ট্যাব থেকে ঠিক ওই মুহূর্তে নোট রাখা যায় — পরে চাপ দিলে সেখান থেকেই বাজবে।', 'No notes yet. Use the Notes tab in the player to note the exact moment — tap later to play from there.')}</Text>
            ) : (
              notes.slice(0, 4).map((n, i) => {
                const ep = list?.find((x) => x.id === n.id);
                return (
                  <Pressable key={i} onPress={() => ep && list && (playQueue(list.map((x) => epTrack(x, series, t, t.n)), list.indexOf(ep), n.t), nav.go({ name: 'seerahPlayer' }))} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                    <View style={st.noteTag}><Text style={st.noteTagText}>{(ep ? t('পর্ব ', 'Ep ') + t.n(ep.num) + ' · ' : '') + t.n(fmtTime(n.t))}</Text></View>
                    <Text style={[st.p, { flex: 1 }]} numberOfLines={3}>{n.text}</Text>
                  </Pressable>
                );
              })
            )}
          </View>
          <Text style={[s.muted, { textAlign: 'center' }]}>{prefs.auto ? t('অটো ডাউনলোড চালু: যে পর্ব শুনবেন তা ফোনে থেকে যাবে', 'Auto download is on: episodes you play stay on the phone') : t('অটো ডাউনলোড বন্ধ (কুরআনের সেটিং থেকে চালু করা যায়)', 'Auto download is off (turn on in Quran settings)')}</Text>
        </ScrollView>
      </Rise>
      <MiniPlayer kind="seerah" bottom={tabSpace + 6} />
    </View>
  );
}

const st = StyleSheet.create({
  hero: { backgroundColor: C.navy, borderRadius: 24, padding: 16, gap: 14 },
  heroTitle: { fontFamily: F.h7, fontSize: 20, lineHeight: 28, color: C.white },
  heroSub: { fontFamily: F.b4, fontSize: 13, color: C.onNavy },
  heroCount: { fontFamily: F.b6, fontSize: 12.5, color: C.white },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: C.navy2, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: C.sky },
  heroBtn: { flex: 1, height: 46, borderRadius: 23, backgroundColor: C.white, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
  heroBtnText: { fontFamily: F.b6, fontSize: 14.5, color: C.navy, flexShrink: 1 },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 22, padding: 16, gap: 12 },
  h: { fontFamily: F.h6, fontSize: 16, color: C.navy },
  p: { fontFamily: F.b4, fontSize: 14.5, lineHeight: 22, color: C.navy },
  link: { fontFamily: F.b6, fontSize: 12.5, color: C.blue },
  mile: { flex: 1, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 2, alignItems: 'center', backgroundColor: C.ground, borderWidth: 1, borderColor: C.lineSoft },
  mileOn: { backgroundColor: C.navy, borderColor: C.navy },
  mileY: { fontFamily: F.h7, fontSize: 15, color: C.navy },
  mileT: { fontFamily: F.b4, fontSize: 11.5, color: C.muted },
  mileBox: { backgroundColor: C.ground, borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  chip: { height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, justifyContent: 'center' },
  chipOn: { backgroundColor: C.navy, borderColor: C.navy },
  chipText: { fontFamily: F.b6, fontSize: 13.5, color: C.navy },
  ep: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: C.lineSoft, borderRadius: 12, minHeight: 60 },
  epOn: { backgroundColor: C.infoBg },
  dot: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  dotText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  epTitle: { fontFamily: F.h6, fontSize: 15, lineHeight: 21, color: C.navy },
  noteTag: { backgroundColor: C.sky100, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  noteTagText: { fontFamily: F.b6, fontSize: 12, color: C.blue },
});
