import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, ListViewToken, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Svg, { Polygon } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dateKey } from '../../bn';
import { playQueue, setAutoDownload, setRate, toggle, useAudio, Track } from '../../audio';
import { Icon } from '../../icons';
import { useT } from '../../i18n';
import { useNav } from '../../nav';
import { C, F, R } from '../../theme';
import { Btn, Header, HeaderBtn, s, useToast } from '../../ui';
import { readList, RECITERS, useDeenPrefs } from '../../deen/prefs';
import { audioUrl, Edition, globalAyah, juzOf, loadChapter, loadEditions, markEver, markRead, readLog, setAdded, Verse } from '../../deen/quran';
import { SURAHS } from '../../deen/quranMeta';
import { OcrBadge, PentaNum, pentPoints, useReportAdd } from './parts';
import { QuranSettings } from './QuranSettings';
import { surahName } from './Quran';

type Bm = { s: number; a: number; at: string };
type Row = { verse: number; ar: string; tr: string };
const BISMILLAH = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ';
const SPEEDS = [1, 1.25, 1.5, 0.75];
const REPEATS = [1, 3, 5];

/** একটি সূরা পড়ার পাতা: আরবি + বেছে নেওয়া অনুবাদ, তিলাওয়াত, বুকমার্ক, রিপোর্টে যোগ */
export default function QuranRead({ surah, ayah }: { surah: number; ayah?: number }) {
  const nav = useNav();
  const t = useT();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [prefs, setPrefs, doc] = useDeenPrefs();
  const audio = useAudio();
  const addReport = useReportAdd();
  const info = SURAHS[surah - 1];
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState(false);
  const [settings, setSettings] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [edition, setEdition] = useState<Edition | null>(null);
  const [current, setCurrent] = useState(ayah ?? 1);
  const [pending, setPending] = useState(0);
  const list = useRef<FlatList<Row>>(null);
  const today = dateKey(new Date());
  const bms = readList<Bm>(doc, 'qbm');

  useEffect(() => setAutoDownload(prefs.auto), [prefs.auto]);

  const load = useCallback(() => {
    setErr(false);
    setRows(null);
    Promise.all([loadChapter(prefs.ar, surah, prefs.auto), prefs.mode === 'a' ? Promise.resolve([] as Verse[]) : loadChapter(prefs.tr, surah, prefs.auto).catch(() => [] as Verse[])])
      .then(([ar, tr]) => {
        const trMap = new Map(tr.map((v) => [v.verse, v.text]));
        setRows(ar.map((v) => ({ verse: v.verse, ar: v.text, tr: trMap.get(v.verse) ?? '' })));
      })
      .catch(() => setErr(true));
  }, [prefs.ar, prefs.tr, prefs.mode, prefs.auto, surah]);
  useEffect(load, [load]);

  useEffect(() => {
    loadEditions()
      .then((e) => setEdition(e.find((x) => x.name === prefs.tr) ?? null))
      .catch(() => setEdition(null));
  }, [prefs.tr]);

  // রিপোর্টে এখনো যোগ হয়নি এমন পড়া আয়াত
  const refreshPending = useCallback(() => {
    readLog(today).then((l) => setPending(Math.max(0, l.r.length - l.added)));
  }, [today]);
  useEffect(refreshPending, [refreshPending]);

  // শুরুতে নির্দিষ্ট আয়াতে যাওয়া
  const jumped = useRef(false);
  useEffect(() => {
    if (!rows || jumped.current || !ayah || ayah <= 1) return;
    jumped.current = true;
    const idx = Math.min(rows.length - 1, ayah - 1);
    setTimeout(() => list.current?.scrollToIndex({ index: idx, animated: false, viewPosition: 0.1 }), 60);
  }, [rows, ayah]);

  // স্ক্রিনে আসা আয়াতগুলো "পড়া" হিসেবে জমা (৩ সেকেন্ড দেখা গেলে)
  const seen = useRef(new Map<number, number>());
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onViewable = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const now = Date.now();
    const visible = viewableItems.map((v) => (v.item as Row | undefined)?.verse).filter((x): x is number => typeof x === 'number');
    for (const v of visible) if (!seen.current.has(v)) seen.current.set(v, now);
    if (visible.length) setCurrent(Math.min(...visible));
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const ready = [...seen.current.entries()].filter(([, at]) => Date.now() - at > 2500).map(([v]) => globalAyah(surah, v));
      if (!ready.length) return;
      markRead(dateKey(new Date()), ready).then(refreshPendingRef.current);
      const lastNow = surah + ':' + Math.min(...visible);
      markEver(ready).then((n) => {
        // একই মান আবার লিখে পুরো অ্যাপ নতুন করে আঁকা এড়াতে
        if (docRef.current?.qlast !== lastNow || Number(docRef.current?.qdone) !== n) setPrefsRef.current({ qdone: n, qlast: lastNow });
      });
    }, 3000);
  }).current;
  const refreshPendingRef = useRef(refreshPending);
  refreshPendingRef.current = refreshPending;
  const setPrefsRef = useRef(setPrefs);
  setPrefsRef.current = setPrefs;
  const docRef = useRef(doc);
  docRef.current = doc;
  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    []
  );

  const reciter = RECITERS.find((r) => r.id === prefs.reciter) ?? RECITERS[0];
  const playFrom = (from: number) => {
    if (!info) return;
    const q: Track[] = [];
    for (let a = from; a <= info[5]; a++) {
      q.push({ id: reciter.id + '-' + surah + '-' + a, kind: 'quran', url: audioUrl(reciter.id, surah, a), title: surahName(surah, t.lang) + ' ' + t.n(surah + ':' + a), artist: t(reciter.bn, reciter.en), ref: surah + ':' + a, repeat: prefs.repeat });
    }
    setRate(prefs.speed);
    playQueue(q);
  };
  const playingRef = audio.current?.kind === 'quran' ? audio.current.ref : '';
  const playingAyah = playingRef.startsWith(surah + ':') ? Number(playingRef.split(':')[1]) : 0;
  const thisSurahPlaying = playingAyah > 0;

  // বাজতে থাকা আয়াত পর্দায় আনে
  useEffect(() => {
    if (playingAyah > 0 && rows) list.current?.scrollToIndex({ index: Math.min(rows.length - 1, playingAyah - 1), animated: true, viewPosition: 0.2 });
  }, [playingAyah, rows]);

  const toggleBm = (a: number) => {
    const has = bms.some((b) => b.s === surah && b.a === a);
    const next = has ? bms.filter((b) => !(b.s === surah && b.a === a)) : [{ s: surah, a, at: today }, ...bms].slice(0, 200);
    setPrefs({ qbm: JSON.stringify(next) });
    toast(has ? t('বুকমার্ক সরানো হলো', 'Bookmark removed') : t('বুকমার্ক রাখা হলো', 'Bookmarked'));
  };

  const addToReport = async () => {
    const l = await readLog(today);
    const n = Math.max(0, l.r.length - l.added);
    if (!n) {
      toast(t('যোগ করার মতো নতুন পড়া আয়াত নেই', 'No new ayahs to add'));
      return;
    }
    await addReport('til', n);
    await setAdded(today, l.r.length);
    setPending(0);
    toast(t('আজকের রিপোর্টে ' + t.n(n) + ' আয়াত যোগ হলো', n + ' ayahs added to today’s report'));
  };

  const header = useMemo(
    () => (
      <View style={{ gap: 12, paddingBottom: 4 }}>
        <View style={st.tabs} accessibilityRole="tablist">
          {([['t', t('অনুবাদসহ', 'With translation')], ['a', t('শুধু আরবি', 'Arabic only')], ['b', t('শুধু অনুবাদ', 'Translation')]] as const).map(([id, label]) => (
            <Pressable key={id} onPress={() => setPrefs({ mode: id })} accessibilityRole="tab" accessibilityState={{ selected: prefs.mode === id }} style={[st.tab, prefs.mode === id && st.tabOn]}>
              <Text style={[st.tabText, prefs.mode === id && { color: C.navy, fontFamily: F.b6 }]} numberOfLines={1}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {info ? (
          <View style={st.card}>
            <Pressable onPress={() => setShowInfo((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showInfo }} style={st.infoHead}>
              <Text style={[st.h, { flex: 1 }]}>{t('সূরা পরিচিতি', 'About this surah')}</Text>
              <Icon name={showInfo ? 'up' : 'down'} size={18} color={C.muted} />
            </Pressable>
            <View style={st.infoGrid}>
              {[
                [t.n(info[5]), t('আয়াত', 'Ayahs')],
                [t.n(info[6]), t('রুকু', 'Rukus')],
                [info[4] ? t('মদীনা', 'Madina') : t('মক্কা', 'Makka'), t('নাযিল', 'Revealed')],
                [info[7] === info[8] ? t.n(info[7]) : t.n(info[7]) + '–' + t.n(info[8]), t('পারা', 'Juz')],
              ].map(([v, l]) => (
                <View key={l} style={st.infoCell}>
                  <Text style={st.infoVal}>{v}</Text>
                  <Text style={st.infoLab}>{l}</Text>
                </View>
              ))}
            </View>
            {showInfo ? (
              <Text style={s.muted}>
                {(t.lang === 'en' ? info[1] + ' — ' + info[2] : info[3]) + ' · ' + t('পৃষ্ঠা ', 'page ') + t.n(info[9]) + t(' থেকে', '')}
              </Text>
            ) : null}
          </View>
        ) : null}
        <View style={st.banner}>
          <Svg width={390} height={64} style={StyleSheet.absoluteFill}>
            <Polygon points={pentPoints(40, 34, 22)} fill="none" stroke={C.navy2} strokeWidth={6} />
            <Polygon points={pentPoints(322, 34, 22)} fill="none" stroke={C.navy2} strokeWidth={6} />
          </Svg>
          <Text style={st.bannerAr}>{surah === 1 || surah === 9 ? info?.[0] : BISMILLAH}</Text>
        </View>
        {prefs.mode !== 'a' ? (
          <View style={st.srcRow}>
            <Text style={[s.muted, { flex: 1 }]} numberOfLines={2}>
              {t('অনুবাদ: ', 'Translation: ') + (edition?.author ?? prefs.tr) + ' · fawazahmed0/quran-api'}
            </Text>
            {edition?.ocr ? <OcrBadge /> : null}
          </View>
        ) : null}
      </View>
    ),
    [t, prefs.mode, prefs.tr, info, showInfo, edition, surah, setPrefs]
  );

  const renderItem = ({ item }: { item: Row }) => {
    const playing = playingAyah === item.verse;
    const marked = bms.some((b) => b.s === surah && b.a === item.verse);
    return (
      <View style={[st.ayah, playing && st.ayahOn]}>
        <View style={st.ayahHead}>
          <PentaNum n={t.n(item.verse)} size={34} />
          {playing ? (
            <View style={st.now}>
              <View style={st.nowDot} />
              <Text style={st.nowText}>{t('এখন শুনছেন', 'Now playing')}</Text>
            </View>
          ) : null}
          <View style={{ flex: 1 }} />
          <Text style={st.ref}>{t.n(surah + ':' + item.verse)}</Text>
        </View>
        {prefs.mode !== 'b' ? <Text style={[st.ar, { fontSize: prefs.size, lineHeight: prefs.size * 1.95 }]}>{item.ar}</Text> : null}
        {prefs.mode !== 'a' && item.tr ? <Text style={st.tr}>{item.tr}</Text> : null}
        <View style={st.actions}>
          <Pressable onPress={() => (playing ? toggle() : playFrom(item.verse))} accessibilityRole="button" accessibilityLabel={playing && audio.playing ? t('থামান', 'Pause') : t('এই আয়াত থেকে শুনুন', 'Listen from this ayah')} style={st.act}>
            <Icon name={playing && audio.playing ? 'pause' : 'play'} size={16} color={C.blue} />
          </Pressable>
          <Pressable onPress={() => toggleBm(item.verse)} accessibilityRole="button" accessibilityLabel={marked ? t('বুকমার্ক সরান', 'Remove bookmark') : t('বুকমার্ক', 'Bookmark')} style={[st.act, marked && { backgroundColor: C.sky100 }]}>
            <Icon name="bookmark" size={17} color={marked ? C.blue : C.muted} />
          </Pressable>
          <Pressable
            onPress={async () => {
              await Clipboard.setStringAsync(item.ar + (item.tr ? '\n\n' + item.tr : '') + '\n— ' + surahName(surah, t.lang) + ' ' + surah + ':' + item.verse);
              toast(t('কপি হয়েছে', 'Copied'));
            }}
            accessibilityRole="button"
            accessibilityLabel={t('কপি', 'Copy')}
            style={st.act}
          >
            <Icon name="copy" size={17} color={C.muted} />
          </Pressable>
          <Pressable onPress={() => Share.share({ message: item.ar + (item.tr ? '\n\n' + item.tr : '') + '\n— ' + surahName(surah, t.lang) + ' ' + surah + ':' + item.verse }).catch(() => {})} accessibilityRole="button" accessibilityLabel={t('শেয়ার', 'Share')} style={st.act}>
            <Icon name="share" size={17} color={C.muted} />
          </Pressable>
        </View>
      </View>
    );
  };

  const prevNext = (
    <View style={st.prevNext}>
      {surah > 1 ? <Btn kind="outline" size="sm" icon="left" title={surahName(surah - 1, t.lang)} onPress={() => nav.replace({ name: 'quranRead', surah: surah - 1 })} style={{ flex: 1 }} /> : <View style={{ flex: 1 }} />}
      {surah < 114 ? <Btn kind="outline" size="sm" title={surahName(surah + 1, t.lang)} onPress={() => nav.replace({ name: 'quranRead', surah: surah + 1 })} style={{ flex: 1 }} /> : <View style={{ flex: 1 }} />}
    </View>
  );

  return (
    <View style={s.screen}>
      <Header
        title={surahName(surah, t.lang)}
        subtitle={t('সূরা ', 'Surah ') + t.n(surah) + ' · ' + t.n(info?.[5] ?? 0) + t(' আয়াত · ', ' ayahs · ') + (info?.[4] ? t('মাদানী', 'Madani') : t('মাক্কী', 'Makki')) + ' · ' + t('পারা ', 'Juz ') + t.n(juzOf(surah, current))}
        onBack={nav.back}
        right={<HeaderBtn icon="text" label={t('কুরআনের সেটিং', 'Quran settings')} onPress={() => setSettings(true)} />}
      />
      {err ? (
        <View style={{ padding: 16, gap: 12 }}>
          <Text style={st.tr}>{t('সূরাটি আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন — একবার খুললে (অটো ডাউনলোড চালু থাকলে) পরে ইন্টারনেট ছাড়াই খুলবে।', 'Could not load the surah. Check your connection and try again — once opened (with auto download on) it works offline.')}</Text>
          <Btn title={t('আবার চেষ্টা করুন', 'Try again')} icon="refresh" onPress={load} />
        </View>
      ) : !rows ? (
        <View style={{ padding: 40, alignItems: 'center', gap: 10 }}>
          <ActivityIndicator color={C.blue} />
          <Text style={s.muted}>{t('সূরা খোলা হচ্ছে…', 'Opening surah…')}</Text>
        </View>
      ) : (
        <FlatList
          ref={list}
          data={rows}
          keyExtractor={(r) => String(r.verse)}
          renderItem={renderItem}
          ListHeaderComponent={header}
          ListFooterComponent={prevNext}
          contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 130 + insets.bottom }}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
          onScrollToIndexFailed={(e) => setTimeout(() => list.current?.scrollToIndex({ index: e.index, animated: false }), 250)}
          initialNumToRender={12}
          windowSize={9}
          extraData={[playingAyah, audio.playing, bms.length, prefs.size, prefs.mode]}
        />
      )}
      <View style={[st.player, { bottom: Math.max(insets.bottom, 12) + 10 }]}>
        <View style={st.playerRow}>
          <Pressable onPress={() => (thisSurahPlaying ? toggle() : playFrom(current))} accessibilityRole="button" accessibilityLabel={thisSurahPlaying && audio.playing ? t('থামান', 'Pause') : t('তিলাওয়াত শুনুন', 'Play recitation')} style={st.playBtn}>
            {audio.loading && thisSurahPlaying ? <ActivityIndicator color={C.white} /> : <Icon name={thisSurahPlaying && audio.playing ? 'pause' : 'play'} size={18} color={C.white} />}
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.pTitle} numberOfLines={1}>{t('আয়াত ', 'Ayah ') + t.n(thisSurahPlaying ? playingAyah : current) + ' / ' + t.n(info?.[5] ?? 0)}</Text>
            <Text style={st.pSub} numberOfLines={1}>{t(reciter.bn, reciter.en)}</Text>
          </View>
          <Pressable onPress={() => setPrefs({ repeat: REPEATS[(REPEATS.indexOf(prefs.repeat) + 1) % REPEATS.length] ?? 1 })} accessibilityRole="button" accessibilityLabel={t('প্রতিটি আয়াত কয়বার', 'Repeat each ayah')} style={st.chip}>
            <Icon name="repeat" size={15} color={C.blue} />
            <Text style={st.chipText}>{t.n(prefs.repeat)}×</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              const nextRate = SPEEDS[(SPEEDS.indexOf(prefs.speed) + 1) % SPEEDS.length] ?? 1;
              setPrefs({ speed: nextRate });
              setRate(nextRate);
            }}
            accessibilityRole="button"
            accessibilityLabel={t('গতি', 'Speed')}
            style={st.chip}
          >
            <Text style={st.chipText}>{t.n(prefs.speed)}x</Text>
          </Pressable>
          <Pressable onPress={addToReport} accessibilityRole="button" style={[st.rep, pending === 0 && { backgroundColor: C.navy }]}>
            <Text style={st.repText}>{pending ? t('রিপোর্টে +' + t.n(pending), 'Report +' + pending) : t('রিপোর্টে যোগ', 'Add to report')}</Text>
          </Pressable>
        </View>
        {thisSurahPlaying && audio.duration > 0 ? (
          <View style={st.pTrack}>
            <View style={[st.pFill, { width: ((Math.min(1, audio.time / audio.duration) * 100) + '%') as `${number}%` }]} />
          </View>
        ) : null}
      </View>
      <QuranSettings visible={settings} onClose={() => setSettings(false)} prefs={prefs} setPrefs={setPrefs} />
    </View>
  );
}

const st = StyleSheet.create({
  tabs: { flexDirection: 'row', backgroundColor: C.lineSoft, borderRadius: R.pill, padding: 4 },
  tab: { flex: 1, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  tabOn: { backgroundColor: C.white },
  tabText: { fontFamily: F.b4, fontSize: 13.5, color: C.muted },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 20, padding: 14, gap: 10 },
  infoHead: { flexDirection: 'row', alignItems: 'center', minHeight: 32 },
  h: { fontFamily: F.h6, fontSize: 16, color: C.navy },
  infoGrid: { flexDirection: 'row', gap: 8 },
  infoCell: { flex: 1, backgroundColor: C.ground, borderRadius: 12, padding: 8, alignItems: 'center' },
  infoVal: { fontFamily: F.h7, fontSize: 15, color: C.navy },
  infoLab: { fontFamily: F.b4, fontSize: 11.5, color: C.muted },
  banner: { height: 64, borderRadius: 18, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  bannerAr: { fontFamily: F.ar, fontSize: 24, color: C.white, lineHeight: 44 },
  srcRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ayah: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 20, padding: 14, paddingTop: 10, gap: 10 },
  ayahOn: { backgroundColor: C.infoBg, borderColor: C.infoLine },
  ayahHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  now: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nowDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.sky },
  nowText: { fontFamily: F.b6, fontSize: 12, color: C.blue },
  ref: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  ar: { fontFamily: F.ar, color: C.navy, textAlign: 'right', writingDirection: 'rtl' },
  tr: { fontFamily: F.b4, fontSize: 15.5, lineHeight: 25, color: C.navy2, textAlign: 'left', writingDirection: 'ltr' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 6 },
  act: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  prevNext: { flexDirection: 'row', gap: 10, marginTop: 6 },
  player: { position: 'absolute', left: 12, right: 12, borderRadius: 26, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft, padding: 10, gap: 8, shadowColor: C.navy, shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  playerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  playBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  pTitle: { fontFamily: F.b6, fontSize: 13.5, color: C.navy },
  pSub: { fontFamily: F.b4, fontSize: 11.5, color: C.muted },
  chip: { height: 40, minWidth: 44, paddingHorizontal: 8, borderRadius: 20, backgroundColor: C.ground, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  chipText: { fontFamily: F.b6, fontSize: 12.5, color: C.navy },
  rep: { height: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: C.green, justifyContent: 'center' },
  repText: { fontFamily: F.b6, fontSize: 12.5, color: C.white },
  pTrack: { height: 4, borderRadius: 2, backgroundColor: C.lineSoft, marginHorizontal: 4 },
  pFill: { height: 4, borderRadius: 2, backgroundColor: C.sky },
});
