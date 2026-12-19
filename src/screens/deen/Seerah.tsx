import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, FlatList, Pressable, RefreshControl, Share, StyleSheet, Text, View } from 'react-native';
import { addDays, dateKey } from '../../bn';
import { playQueue, Track, useAudioPick } from '../../audio';
import { Icon } from '../../icons';
import { useT } from '../../i18n';
import { MainHeader } from '../../mainHeader';
import { useNav } from '../../nav';
import { C, F, R } from '../../theme';
import { Rise, s, SectionHead, useTabSpace, useToast } from '../../ui';
import { readList, useDeenPrefs } from '../../deen/prefs';
import { cachedEpisodes, download, Episode, fetchEpisodes, fmtTime, isDownloaded, ListenLog, listenLog, Series } from '../../deen/seerah';
import { DeenTitle, FadeSwap, MiniPlayer, MiniStat, PentaMark, RoundBtn, useMiniBottom } from './parts';

export type SNote = { id: string; t: number; text: string; at: string };

/** এপিসোড থেকে প্লেয়ারের ট্র্যাক */
export function epTrack(e: Episode, series: Series | null, t: (b: string, en: string) => string, n: (x: number) => string): Track {
  return { id: e.id, kind: 'seerah', url: e.url, title: t('পর্ব ', 'Episode ') + n(e.num) + ' · ' + e.title, artist: series?.title || 'সীরাহ', ref: e.id };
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

/**
 * সীরাহর মূল পাতা: প্লেলিস্ট।
 * দ্রুত খোলার জন্য: পর্বের তালিকা ভার্চুয়াল (FlatList — শুধু পর্দার সারিগুলো আঁকা হয়), প্রতিটি সারি memo,
 * আর অডিওর শুধু দরকারি অংশ শোনা হয় (কোন পর্ব/বাজছে কি না) — প্রতি আধা সেকেন্ডের সময়-হালনাগাদে পুরো পাতা আঁকা হয় না।
 */
export default function Seerah() {
  const nav = useNav();
  const t = useT();
  const toast = useToast();
  const tabSpace = useTabSpace();
  const miniBottom = useMiniBottom();
  const curId = useAudioPick((a) => (a.current?.kind === 'seerah' ? a.current.id : ''));
  const playing = useAudioPick((a) => a.playing);
  const index = useAudioPick((a) => a.index);
  const [prefs, , doc] = useDeenPrefs();
  const [list, setList] = useState<Episode[] | null>(null);
  const [series, setSeries] = useState<Series | null>(null);
  const [log, setLog] = useState<ListenLog | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filt, setFilt] = useState<'all' | 'left' | 'dl'>('all');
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
      setList((l) => l ?? []);
    } finally {
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    cachedEpisodes().then((c) => {
      setList(c.list);
      if (c.series) setSeries(c.series);
    });
  }, []);
  useEffect(() => {
    listenLog().then((l) => setLog({ ...l }));
  }, [index, playing]);

  const done = useMemo(() => new Set(log?.done ?? []), [log]);
  // কোন পর্ব ফোনে আছে — একবারই দেখা (প্রতি আঁকায় নয়)
  const dlSet = useMemo(
    () => new Set((list ?? []).filter((e) => isDownloaded(e)).map((e) => e.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, dlTick]
  );
  const resumeEp = list?.find((e) => e.id === (curId || log?.last)) ?? list?.find((e) => !done.has(e.id)) ?? list?.[0];
  const shown = useMemo(() => (list ?? []).filter((e) => (filt === 'left' ? !done.has(e.id) : filt === 'dl' ? dlSet.has(e.id) : true)), [list, filt, done, dlSet]);

  // সারির কলব্যাক স্থির রাখতে সর্বশেষ অবস্থা ref-এ
  const live = useRef({ list, log, series, done, curId });
  live.current = { list, log, series, done, curId };
  const play = useCallback(
    (e: Episode) => {
      const { list: l, log: lg, series: sr, done: dn } = live.current;
      if (!l) return;
      const idx = l.findIndex((x) => x.id === e.id);
      const pos = lg?.pos[e.id] ?? 0;
      playQueue(l.map((x) => epTrack(x, sr, t, t.n)), Math.max(0, idx), dn.has(e.id) || pos < 10 ? 0 : pos - 3);
    },
    [t]
  );
  const onRow = useCallback((e: Episode) => (live.current.curId === e.id ? nav.go({ name: 'seerahPlayer' }) : play(e)), [nav, play]);
  const onDl = useCallback((e: Episode) => {
    download(e).then(() => setDlTick((x) => x + 1));
  }, []);

  const today = dateKey(new Date());
  const weekSec = Array.from({ length: 7 }, (_, i) => addDays(today, -i)).reduce((n, d) => n + (log?.days[d] ?? 0), 0);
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
    toast(n ? t.n(n) + 'টি পর্ব ডাউনলোড হয়েছে' : 'সব পর্ব ডাউনলোড করা আছে');
  };

  const header = (
    <View style={{ gap: 14, paddingBottom: 14 }}>
      <DeenTitle icon="headphones" title="সীরাহ" sub="রাসূলুল্লাহ (সা.)-এর জীবনী" />

      <View style={st.hero}>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <PentaMark size={96}><Icon name="headphones" size={30} color={C.white} width={1.8} /></PentaMark>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={st.heroTitle}>{series?.title || 'সীরাহ'}</Text>
            <Text style={st.heroSub}>{'অডিও লেকচার · ' + t.n(list?.length ?? 0) + ' পর্ব'}</Text>
            {series?.credit ? <Text style={st.heroSub}>{'সৌজন্যে: ' + series.credit}</Text> : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={st.track}><View style={[st.fill, { width: ((pct * 100) + '%') as `${number}%` }]} /></View>
          <Text style={st.heroCount}>{t.n(done.size) + ' / ' + t.n(list?.length ?? 0) + ' শোনা'}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable disabled={!resumeEp} onPress={() => resumeEp && (curId === resumeEp.id ? nav.go({ name: 'seerahPlayer' }) : (play(resumeEp), nav.go({ name: 'seerahPlayer' })))} accessibilityRole="button" style={[st.heroBtn, !resumeEp && { opacity: 0.5 }]}>
            <Icon name="play" size={15} color={C.navy} />
            <Text style={st.heroBtnText} numberOfLines={1}>{resumeEp ? 'চালিয়ে যান · পর্ব ' + t.n(resumeEp.num) : 'শুরু করুন'}</Text>
          </Pressable>
          <RoundBtn label="সব পর্ব ডাউনলোড" onPress={downloadAll} bg="transparent">
            {dlAll ? <ActivityIndicator color="#B9DDEE" /> : <Icon name="download" size={19} color="#B9DDEE" />}
          </RoundBtn>
          <RoundBtn icon="share" label="শেয়ার" tint="#B9DDEE" bg="transparent" onPress={() => Share.share({ message: (series?.title || 'সীরাহ') + ' — ব্যক্তিগত রিপোর্ট অ্যাপে শুনুন' }).catch(() => {})} />
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <MiniStat icon={<Icon name="clock" size={20} color={C.blue} />} value={t.n(hours) + ' ঘ. ' + t.n(mins) + ' মি.'} label="মোট শোনা" />
        <MiniStat icon={<Icon name="headphones" size={20} color={C.blue} />} value={t.n(Math.round(weekSec / 60)) + ' মিনিট'} label="এই সপ্তাহে" />
        <MiniStat icon={<Icon name="fire" size={20} color={C.blue} />} value={t.n(streak) + ' দিন'} label="টানা শোনা" />
      </View>

      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }} accessibilityRole="tablist">
        {([['all', 'সব পর্ব'], ['left', 'শোনা হয়নি'], ['dl', 'ডাউনলোড করা']] as const).map(([id, label]) => (
          <Pressable key={id} onPress={() => setFilt(id)} accessibilityRole="tab" accessibilityState={{ selected: filt === id }} style={[st.chip, filt === id && st.chipOn]}>
            <Text style={[st.chipText, filt === id && { color: C.white }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  const footer = (
    <View style={{ gap: 14, paddingTop: 14 }}>
      <SectionHead title="আমার নোট" />
      <View style={st.card}>
        {notes.length === 0 ? (
          <Text style={s.muted}>কোনো নোট নেই।</Text>
        ) : (
          notes.slice(0, 4).map((n, i) => {
            const ep = list?.find((x) => x.id === n.id);
            return (
              <Pressable key={i} onPress={() => ep && list && (playQueue(list.map((x) => epTrack(x, series, t, t.n)), list.indexOf(ep), n.t), nav.go({ name: 'seerahPlayer' }))} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <View style={st.noteTag}><Text style={st.noteTagText}>{(ep ? 'পর্ব ' + t.n(ep.num) + ' · ' : '') + t.n(fmtTime(n.t))}</Text></View>
                <Text style={[st.p, { flex: 1 }]} numberOfLines={3}>{n.text}</Text>
              </Pressable>
            );
          })
        )}
      </View>
      <Text style={[s.muted, { textAlign: 'center' }]}>{prefs.auto ? 'অটো ডাউনলোড: চালু' : 'অটো ডাউনলোড: বন্ধ (কুরআনের সেটিং)'}</Text>
    </View>
  );

  const last = shown.length - 1;
  return (
    <View style={s.screen}>
      <MainHeader />
      <Rise>
        <FlatList
          data={list === null ? [] : shown}
          keyExtractor={(e) => e.id}
          renderItem={({ item, index: i }) => (
            <EpRow
              e={item}
              n={t.n(item.num)}
              cur={curId === item.id}
              playing={curId === item.id && playing}
              heard={done.has(item.id)}
              dl={dlSet.has(item.id)}
              pos={done.has(item.id) || curId === item.id ? 0 : Math.floor((log?.pos[item.id] ?? 0) / 30)}
              first={i === 0}
              last={i === last}
              onPress={onRow}
              onDl={onDl}
            />
          )}
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          ListEmptyComponent={
            <View style={[st.card, { alignItems: 'center' }]}>
              {list === null ? <ActivityIndicator color={C.blue} /> : <Text style={s.muted}>এই তালিকায় কোনো পর্ব নেই</Text>}
            </View>
          }
          contentContainerStyle={[s.body, { gap: 0, paddingBottom: tabSpace + 90 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.blue} />}
          initialNumToRender={8}
          maxToRenderPerBatch={10}
          windowSize={9}
          removeClippedSubviews
        />
      </Rise>
      <MiniPlayer kind="seerah" bottom={miniBottom} />
    </View>
  );
}

/** পর্বের একটি সারি — শুধু নিজের তথ্য বদলালে আবার আঁকা হয় */
const EpRow = memo(function EpRow({ e, n, cur, playing, heard, dl, pos, first, last, onPress, onDl }: { e: Episode; n: string; cur: boolean; playing: boolean; heard: boolean; dl: boolean; pos: number; first: boolean; last: boolean; onPress: (e: Episode) => void; onDl: (e: Episode) => void }) {
  const meta = [cur ? (playing ? 'এখন বাজছে' : 'থেমে আছে') : '', e.duration ? fmtTime(e.duration) : '', pos > 0 ? 'থেমেছেন ' + fmtTime(pos * 30) : '', dl ? 'ফোনে আছে' : ''].filter(Boolean).join(' · ');
  return (
    <View style={[st.rowWrap, first && st.rowFirst, last && st.rowLast]}>
      <Pressable onPress={() => onPress(e)} accessibilityRole="button" accessibilityLabel={'পর্ব ' + n + ', ' + e.title} style={({ pressed }) => [st.ep, cur && st.epOn, last && { borderBottomWidth: 0 }, pressed && { opacity: 0.7 }]}>
        <View style={[st.dot, cur ? { backgroundColor: C.blue } : heard ? { backgroundColor: C.greenBg } : null]}>
          {cur && playing ? <Eq /> : <Text style={[st.dotText, cur ? { color: C.white } : heard ? { color: C.green } : null]}>{n}</Text>}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[st.epTitle, cur && { color: C.blue }]} numberOfLines={2}>{e.title}</Text>
          <Text style={s.muted} numberOfLines={1}>{meta.replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)])}</Text>
        </View>
        {heard ? <Icon name="check" size={18} color={C.green} width={2.4} /> : !dl ? (
          <Pressable onPress={() => onDl(e)} hitSlop={8} accessibilityRole="button" accessibilityLabel="ডাউনলোড" style={{ padding: 6 }}>
            <Icon name="download" size={18} color={C.muted} />
          </Pressable>
        ) : null}
      </Pressable>
    </View>
  );
});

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
  rowWrap: { backgroundColor: C.white, borderLeftWidth: 1, borderRightWidth: 1, borderColor: C.line, paddingHorizontal: 10 },
  rowFirst: { borderTopWidth: 1, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 2 },
  rowLast: { borderBottomWidth: 1, borderBottomLeftRadius: 22, borderBottomRightRadius: 22, paddingBottom: 2 },
  ep: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: C.lineSoft, borderRadius: 12, minHeight: 60 },
  epOn: { backgroundColor: C.infoBg },
  dot: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  dotText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  epTitle: { fontFamily: F.h6, fontSize: 15, lineHeight: 21, color: C.navy },
  noteTag: { backgroundColor: C.sky100, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  noteTagText: { fontFamily: F.b6, fontSize: 12, color: C.blue },
});
