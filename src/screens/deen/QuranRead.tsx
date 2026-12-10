import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, ListViewToken, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Svg, { Polygon } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dateKey } from '../../bn';
import { audioNow, playQueue, setAutoDownload, setLoop, setRate, toggle, useAudio, Track } from '../../audio';
import { Icon } from '../../icons';
import { useT } from '../../i18n';
import { useNav } from '../../nav';
import { C, F, R } from '../../theme';
import { Btn, Header, HeaderBtn, s, useToast } from '../../ui';
import { readList, RECITERS, useDeenPrefs } from '../../deen/prefs';
import { useArabicFont } from '../../deen/fonts';
import { ayahTrack, Edition, globalAyah, juzOf, juzParts, loadChapter, loadEditions, loadPron, markEver, markRead, readLog, setAdded, Verse } from '../../deen/quran';
import { SURAHS } from '../../deen/quranMeta';
import { OcrBadge, PentaNum, pentPoints, useReportAdd } from './parts';
import { QuranSettings, LANG_BN } from './QuranSettings';
import { DownloadDialog, PronBadge, RepeatDialog, RepeatMode } from './QuranTools';
import { surahName } from './Quran';
import { useReadTimer } from '../../hero/timer';

type Bm = { s: number; a: number; at: string };
type Ayah = { k: string; s: number; v: number; ar: string; tr: string; pr: string };
type Head = { k: string; head: number; from: number };
type Row = Ayah | Head;
const isHead = (r: Row): r is Head => 'head' in r;
const BISMILLAH = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ';
const SPEEDS = [1, 1.25, 1.5, 0.75];

/**
 * কুরআন পড়ার পাতা — একটি সূরা, অথবা একটি পুরো পারা (পারার শুরু থেকে শেষ, সূরা পেরিয়ে)।
 * ওপরে আরবি / অনুবাদ / উচ্চারণ — যেকোনো কয়টি টিক দেওয়া যায়। ওপরের ডাউনলোড বোতামে সূরা ফোনে রাখা যায়।
 * নিচের প্লেয়ারে তিলাওয়াত, রিপিট (আয়াত / রেঞ্জ / সূরা), গতি আর রিপোর্টে যোগ।
 */
export default function QuranRead({ surah, ayah, juz }: { surah: number; ayah?: number; juz?: number }) {
  const nav = useNav();
  const t = useT();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [prefs, setPrefs, doc] = useDeenPrefs();
  const audio = useAudio();
  const addReport = useReportAdd();
  const font = useArabicFont(prefs.font);
  const parts = useMemo(() => (juz ? juzParts(juz) : [{ s: surah, from: 1, to: SURAHS[surah - 1]?.[5] ?? 1 }]), [juz, surah]);
  const info = SURAHS[surah - 1];
  const [rows, setRows] = useState<Row[] | null>(null);
  // সূরা/পারার ভেতরে পড়ার সময় (ফজরের হিরো): স্ক্রল বা ছোঁয়া না থাকলে ৪৫ সেকেন্ড পর থামে
  const readPoke = useReadTimer('q', !!rows);
  const [err, setErr] = useState(false);
  const [settings, setSettings] = useState(false);
  const [dl, setDl] = useState(false);
  const [rep, setRep] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [edition, setEdition] = useState<Edition | null>(null);
  const [current, setCurrent] = useState<{ s: number; a: number }>({ s: parts[0].s, a: ayah ?? parts[0].from });
  const [pending, setPending] = useState(0);
  const list = useRef<FlatList<Row>>(null);
  const today = dateKey(new Date());
  const bms = readList<Bm>(doc, 'qbm');
  const reciter = RECITERS.find((r) => r.id === prefs.reciter) ?? RECITERS[0];

  useEffect(() => setAutoDownload(prefs.auto), [prefs.auto]);

  const load = useCallback(() => {
    setErr(false);
    setRows(null);
    const none = () => Promise.resolve([] as Verse[]);
    Promise.all(
      parts.map((p) =>
        Promise.all([
          prefs.showAr ? loadChapter(prefs.ar, p.s, prefs.auto) : none(),
          prefs.showTr ? loadChapter(prefs.tr, p.s, prefs.auto).catch(() => [] as Verse[]) : none(),
          prefs.showPr ? loadPron(p.s, t.lang, prefs.auto).catch(() => new Map<number, string>()) : Promise.resolve(new Map<number, string>()),
        ]).then(([ar, tr, pr]) => {
          const arMap = new Map(ar.map((v) => [v.verse, v.text]));
          const trMap = new Map(tr.map((v) => [v.verse, v.text]));
          const out: Row[] = [];
          if (juz) out.push({ k: 'h' + p.s, head: p.s, from: p.from });
          for (let v = p.from; v <= p.to; v++) out.push({ k: p.s + ':' + v, s: p.s, v, ar: arMap.get(v) ?? '', tr: trMap.get(v) ?? '', pr: pr.get(v) ?? '' });
          return out;
        })
      )
    )
      .then((chunks) => {
        const all = chunks.flat();
        // কিছুই আনা না গেলে (অফলাইন) ভুল দেখায়
        if (!all.some((r) => !isHead(r) && (r.ar || r.tr || r.pr))) throw new Error('empty');
        setRows(all);
      })
      .catch(() => setErr(true));
  }, [parts, juz, prefs.showAr, prefs.showTr, prefs.showPr, prefs.ar, prefs.tr, prefs.auto, t.lang]);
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

  const indexOf = useCallback((s: number, a: number) => (rows ? rows.findIndex((r) => !isHead(r) && r.s === s && r.v === a) : -1), [rows]);

  // শুরুতে নির্দিষ্ট আয়াতে যাওয়া
  const jumped = useRef(false);
  useEffect(() => {
    if (!rows || jumped.current || !ayah || ayah <= 1 || juz) return;
    jumped.current = true;
    const idx = indexOf(surah, ayah);
    if (idx > 0) setTimeout(() => list.current?.scrollToIndex({ index: idx, animated: false, viewPosition: 0.1 }), 60);
  }, [rows, ayah, juz, surah, indexOf]);

  // স্ক্রিনে আসা আয়াতগুলো "পড়া" হিসেবে জমা (৩ সেকেন্ড দেখা গেলে)
  const seen = useRef(new Map<number, number>());
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshPendingRef = useRef(refreshPending);
  refreshPendingRef.current = refreshPending;
  const setPrefsRef = useRef(setPrefs);
  setPrefsRef.current = setPrefs;
  const docRef = useRef(doc);
  docRef.current = doc;
  const onViewable = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const now = Date.now();
    const vis = viewableItems.map((v) => v.item as Row | undefined).filter((r): r is Ayah => !!r && !isHead(r));
    for (const r of vis) {
      const g = globalAyah(r.s, r.v);
      if (!seen.current.has(g)) seen.current.set(g, now);
    }
    if (vis.length) setCurrent({ s: vis[0].s, a: vis[0].v });
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const ready = [...seen.current.entries()].filter(([, at]) => Date.now() - at > 2500).map(([g]) => g);
      if (!ready.length || !vis.length) return;
      markRead(dateKey(new Date()), ready).then(refreshPendingRef.current);
      const lastNow = vis[0].s + ':' + vis[0].v;
      markEver(ready).then((n) => {
        // একই মান আবার লিখে পুরো অ্যাপ নতুন করে আঁকা এড়াতে
        if (docRef.current?.qlast !== lastNow || Number(docRef.current?.qdone) !== n) setPrefsRef.current({ qdone: n, qlast: lastNow });
      });
    }, 3000);
  }).current;
  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    []
  );

  // এই পাতার সব আয়াত ক্রমে (পারা হলে সূরা পেরিয়ে)
  const track = useCallback((s: number, a: number): Track => ayahTrack(reciter.id, s, a, surahName(s, t.lang) + ' ' + t.n(s + ':' + a), t(reciter.bn, reciter.en)), [reciter, t]);
  const pageQueue = useCallback(() => {
    const q: Track[] = [];
    for (const p of parts) for (let a = p.from; a <= p.to; a++) q.push(track(p.s, a));
    return q;
  }, [parts, track]);
  const playFrom = (s: number, a: number) => {
    const q = pageQueue();
    setRate(prefs.speed);
    playQueue(q, Math.max(0, q.findIndex((x) => x.ref === s + ':' + a)));
  };

  const playingRef = audio.current?.kind === 'quran' ? audio.current.ref : '';
  const [ps, pa] = playingRef ? playingRef.split(':').map(Number) : [0, 0];
  const playingHere = ps > 0 && parts.some((p) => p.s === ps && pa >= p.from && pa <= p.to);

  // বাজতে থাকা আয়াত পর্দায় আনে
  useEffect(() => {
    if (!playingHere || !rows) return;
    const idx = indexOf(ps, pa);
    if (idx >= 0) list.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.2 });
  }, [playingHere, ps, pa, rows, indexOf]);

  const toggleBm = (s0: number, a: number) => {
    const has = bms.some((b) => b.s === s0 && b.a === a);
    const next = has ? bms.filter((b) => !(b.s === s0 && b.a === a)) : [{ s: s0, a, at: today }, ...bms].slice(0, 200);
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

  // ---- রিপিট ----
  const repS = playingHere ? ps : current.s;
  const repA = playingHere ? pa : current.a;
  const repTotal = SURAHS[repS - 1]?.[5] ?? 1;
  const tag = audio.current?.kind === 'quran' ? audio.loopTag : '';
  const repMode: RepeatMode = tag === 'ayah' ? 'one' : tag.startsWith('range:') ? 'range' : tag === 'surah' ? 'surah' : 'off';
  const repRange = tag.startsWith('range:') ? tag.slice(6).split('-').map(Number) : [repA, Math.min(repTotal, repA + 4)];
  const applyRepeat = (mode: RepeatMode, from: number, to: number) => {
    setRate(prefs.speed);
    if (mode === 'off') {
      setLoop('off');
      toast(t('রিপিট বন্ধ', 'Repeat off'));
    } else if (mode === 'one') {
      if (playingHere) setLoop('one', 'ayah');
      else {
        const q = pageQueue();
        playQueue(q, Math.max(0, q.findIndex((x) => x.ref === repS + ':' + repA)), 0, 'one', 'ayah');
      }
      toast(t('আয়াত ' + t.n(repA) + ' বারবার বাজবে', 'Ayah ' + repA + ' will repeat'));
    } else if (mode === 'range') {
      const q: Track[] = [];
      for (let a = from; a <= to; a++) q.push(track(repS, a));
      playQueue(q, 0, 0, 'all', 'range:' + from + '-' + to);
      toast(t('আয়াত ' + t.n(from) + '–' + t.n(to) + ' বারবার বাজবে', 'Ayahs ' + from + '–' + to + ' will repeat'));
    } else {
      const q: Track[] = [];
      for (let a = 1; a <= repTotal; a++) q.push(track(repS, a));
      const keep = playingHere && ps === repS;
      playQueue(q, Math.max(0, repA - 1), keep ? audioNow().time : 0, 'all', 'surah');
      toast(t('সূরা ' + surahName(repS, t.lang) + ' বারবার বাজবে', 'Surah ' + surahName(repS, 'en') + ' will repeat'));
    }
  };
  const repLabel = repMode === 'one' ? t('আয়াত', 'Ayah') : repMode === 'range' ? t.n(repRange[0]) + '–' + t.n(repRange[1]) : repMode === 'surah' ? t('সূরা', 'Surah') : '';

  // ---- ওপরের টিক: আরবি / অনুবাদ / উচ্চারণ ----
  const trLang = edition?.language ?? (t.lang === 'en' ? 'English' : 'Bengali');
  const trLabel = (t.lang === 'bn' ? LANG_BN[trLang] ?? trLang : trLang) + t(' অনুবাদ', ' translation');
  const views: [string, boolean, string][] = [
    ['sar', prefs.showAr, t('আরবি', 'Arabic')],
    ['str', prefs.showTr, trLabel],
    ['spr', prefs.showPr, t('বাংলা উচ্চারণ', 'English transliteration')],
  ];
  const flip = (key: string) => {
    const next = { sar: prefs.showAr, str: prefs.showTr, spr: prefs.showPr };
    (next as Record<string, boolean>)[key] = !(next as Record<string, boolean>)[key];
    if (!next.sar && !next.str && !next.spr) {
      toast(t('অন্তত একটি রাখুন', 'Keep at least one'));
      return;
    }
    setPrefs(next);
  };

  const header = (
    <View style={{ gap: 12, paddingBottom: 4 }}>
      <View style={st.views} accessibilityRole="toolbar">
        {views.map(([key, on, label]) => (
          <Pressable key={key} onPress={() => flip(key)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={[st.view, on && st.viewOn]}>
            <View style={[st.box, on && st.boxOn]}>{on ? <Icon name="check" size={12} color={C.white} width={2.8} /> : null}</View>
            <Text style={[st.viewText, on && { color: C.navy }]} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
          </Pressable>
        ))}
      </View>
      {!juz && info ? (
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
          {showInfo ? <Text style={s.muted}>{(t.lang === 'en' ? info[1] + ' — ' + info[2] : info[3]) + ' · ' + t('পৃষ্ঠা ', 'page ') + t.n(info[9]) + t(' থেকে', '')}</Text> : null}
        </View>
      ) : null}
      {!juz ? <Banner text={surah === 1 || surah === 9 ? info?.[0] ?? '' : BISMILLAH} family={font.family} /> : null}
      {prefs.showTr || prefs.showPr ? (
        <View style={st.srcRow}>
          {prefs.showTr ? <Text style={[s.muted, { flex: 1 }]} numberOfLines={2}>{t('অনুবাদ: ', 'Translation: ') + (edition?.author ?? prefs.tr)}</Text> : <View style={{ flex: 1 }} />}
          {prefs.showTr && edition?.ocr ? <OcrBadge compact /> : null}
          {prefs.showPr ? <PronBadge /> : null}
        </View>
      ) : null}
    </View>
  );

  const renderItem = ({ item }: { item: Row }) => {
    if (isHead(item)) {
      const r = SURAHS[item.head - 1];
      return (
        <View style={{ gap: 8, marginTop: 6 }}>
          <View style={st.surahHead}>
            <PentaNum n={t.n(item.head)} size={36} fill={C.navy} stroke={C.navy} ink={C.white} />
            <View style={{ flex: 1 }}>
              <Text style={st.h}>{t('সূরা ', 'Surah ') + surahName(item.head, t.lang)}</Text>
              <Text style={s.muted}>{item.from > 1 ? t('আয়াত ' + t.n(item.from) + ' থেকে', 'From ayah ' + item.from) : t.n(r?.[5] ?? 0) + t(' আয়াত', ' ayahs')}</Text>
            </View>
            <Text style={[st.surahAr, { fontFamily: font.family }]}>{r?.[0].replace(/^سُوْرَةُ\s*/, '')}</Text>
          </View>
          {item.from === 1 && item.head !== 1 && item.head !== 9 ? <Banner text={BISMILLAH} family={font.family} /> : null}
        </View>
      );
    }
    const playing = playingHere && ps === item.s && pa === item.v;
    const marked = bms.some((b) => b.s === item.s && b.a === item.v);
    const ref = surahName(item.s, t.lang) + ' ' + item.s + ':' + item.v;
    const shareText = [item.ar, item.pr, item.tr].filter(Boolean).join('\n\n') + '\n— ' + ref;
    return (
      <View style={[st.ayah, playing && st.ayahOn]}>
        <View style={st.ayahHead}>
          <PentaNum n={t.n(item.v)} size={34} />
          {playing ? (
            <View style={st.now}>
              <View style={st.nowDot} />
              <Text style={st.nowText}>{t('এখন শুনছেন', 'Now playing')}</Text>
            </View>
          ) : null}
          <View style={{ flex: 1 }} />
          <Text style={st.ref}>{t.n(item.s + ':' + item.v)}</Text>
        </View>
        {prefs.showAr && item.ar ? <Text style={[st.ar, { fontFamily: font.family, fontSize: prefs.size * font.scale, lineHeight: prefs.size * font.scale * 1.95 }]}>{item.ar}</Text> : null}
        {prefs.showPr && item.pr ? <Text style={st.pr}>{item.pr}</Text> : null}
        {prefs.showTr && item.tr ? <Text style={st.tr}>{item.tr}</Text> : null}
        <View style={st.actions}>
          <Pressable onPress={() => (playing ? toggle() : playFrom(item.s, item.v))} accessibilityRole="button" accessibilityLabel={playing && audio.playing ? t('থামান', 'Pause') : t('এই আয়াত থেকে শুনুন', 'Listen from this ayah')} style={st.act}>
            <Icon name={playing && audio.playing ? 'pause' : 'play'} size={16} color={C.blue} />
          </Pressable>
          <Pressable onPress={() => toggleBm(item.s, item.v)} accessibilityRole="button" accessibilityLabel={marked ? t('বুকমার্ক সরান', 'Remove bookmark') : t('বুকমার্ক', 'Bookmark')} style={[st.act, marked && { backgroundColor: C.sky100 }]}>
            <Icon name="bookmark" size={17} color={marked ? C.blue : C.muted} />
          </Pressable>
          <Pressable
            onPress={async () => {
              await Clipboard.setStringAsync(shareText);
              toast(t('কপি হয়েছে', 'Copied'));
            }}
            accessibilityRole="button"
            accessibilityLabel={t('কপি', 'Copy')}
            style={st.act}
          >
            <Icon name="copy" size={17} color={C.muted} />
          </Pressable>
          <Pressable onPress={() => Share.share({ message: shareText }).catch(() => {})} accessibilityRole="button" accessibilityLabel={t('শেয়ার', 'Share')} style={st.act}>
            <Icon name="share" size={17} color={C.muted} />
          </Pressable>
        </View>
      </View>
    );
  };

  const prevNext = juz ? (
    <View style={st.prevNext}>
      {juz > 1 ? <Btn kind="outline" size="sm" icon="left" title={t('পারা ', 'Juz ') + t.n(juz - 1)} onPress={() => nav.replace({ name: 'quranRead', surah: juzParts(juz - 1)[0].s, juz: juz - 1 })} style={{ flex: 1 }} /> : <View style={{ flex: 1 }} />}
      {juz < 30 ? <Btn kind="outline" size="sm" title={t('পারা ', 'Juz ') + t.n(juz + 1)} onPress={() => nav.replace({ name: 'quranRead', surah: juzParts(juz + 1)[0].s, juz: juz + 1 })} style={{ flex: 1 }} /> : <View style={{ flex: 1 }} />}
    </View>
  ) : (
    <View style={st.prevNext}>
      {surah > 1 ? <Btn kind="outline" size="sm" icon="left" title={surahName(surah - 1, t.lang)} onPress={() => nav.replace({ name: 'quranRead', surah: surah - 1 })} style={{ flex: 1 }} /> : <View style={{ flex: 1 }} />}
      {surah < 114 ? <Btn kind="outline" size="sm" title={surahName(surah + 1, t.lang)} onPress={() => nav.replace({ name: 'quranRead', surah: surah + 1 })} style={{ flex: 1 }} /> : <View style={{ flex: 1 }} />}
    </View>
  );

  const last = parts[parts.length - 1];
  const title = juz ? t('পারা ', 'Juz ') + t.n(juz) : surahName(surah, t.lang);
  const subtitle = juz
    ? surahName(parts[0].s, t.lang) + ' ' + t.n(parts[0].from) + ' – ' + surahName(last.s, t.lang) + ' ' + t.n(last.to)
    : t('সূরা ', 'Surah ') + t.n(surah) + ' · ' + t.n(info?.[5] ?? 0) + t(' আয়াত · ', ' ayahs · ') + (info?.[4] ? t('মাদানী', 'Madani') : t('মাক্কী', 'Makki')) + ' · ' + t('পারা ', 'Juz ') + t.n(juzOf(current.s, current.a));
  const shownS = playingHere ? ps : current.s;
  const shownA = playingHere ? pa : current.a;

  return (
    <View style={s.screen}>
      <Header
        title={title}
        subtitle={subtitle}
        onBack={nav.back}
        right={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <HeaderBtn icon="download" label={t('এই ' + (juz ? 'পারা' : 'সূরা') + ' ডাউনলোড', 'Download this ' + (juz ? 'juz' : 'surah'))} onPress={() => setDl(true)} />
            <HeaderBtn icon="text" label={t('কুরআনের সেটিং', 'Quran settings')} onPress={() => setSettings(true)} />
          </View>
        }
      />
      {err ? (
        <View style={{ padding: 16, gap: 12 }}>
          <Text style={st.tr}>{t('আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন — একবার খুললে বা ডাউনলোড করলে পরে ইন্টারনেট ছাড়াই খুলবে।', 'Could not load. Check your connection and try again — once opened or downloaded it works offline.')}</Text>
          <Btn title={t('আবার চেষ্টা করুন', 'Try again')} icon="refresh" onPress={load} />
        </View>
      ) : !rows ? (
        <View style={{ padding: 40, alignItems: 'center', gap: 10 }}>
          <ActivityIndicator color={C.blue} />
          <Text style={s.muted}>{juz ? t('পারা খোলা হচ্ছে…', 'Opening juz…') : t('সূরা খোলা হচ্ছে…', 'Opening surah…')}</Text>
        </View>
      ) : (
        <FlatList
          ref={list}
          data={rows}
          keyExtractor={(r) => r.k}
          renderItem={renderItem}
          ListHeaderComponent={header}
          ListFooterComponent={prevNext}
          contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 140 + insets.bottom }}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
          onScroll={readPoke}
          onTouchStart={readPoke}
          scrollEventThrottle={300}
          onScrollToIndexFailed={(e) => setTimeout(() => list.current?.scrollToIndex({ index: e.index, animated: false }), 250)}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={9}
          extraData={[ps, pa, audio.playing, bms.length, prefs.size, font.family]}
        />
      )}
      <View style={[st.player, { bottom: Math.max(insets.bottom, 12) + 10 }]}>
        <View style={st.playerRow}>
          <Pressable onPress={() => (playingHere ? toggle() : playFrom(current.s, current.a))} accessibilityRole="button" accessibilityLabel={playingHere && audio.playing ? t('থামান', 'Pause') : t('তিলাওয়াত শুনুন', 'Play recitation')} style={st.playBtn}>
            {audio.loading && playingHere ? <ActivityIndicator color={C.white} /> : <Icon name={playingHere && audio.playing ? 'pause' : 'play'} size={18} color={C.white} />}
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.pTitle} numberOfLines={1}>{juz ? surahName(shownS, t.lang) + ' ' + t.n(shownS + ':' + shownA) : t('আয়াত ', 'Ayah ') + t.n(shownA) + ' / ' + t.n(info?.[5] ?? 0)}</Text>
            <Text style={st.pSub} numberOfLines={1}>{t(reciter.bn, reciter.en)}</Text>
          </View>
          <Pressable onPress={() => setRep(true)} accessibilityRole="button" accessibilityLabel={t('রিপিট', 'Repeat') + (repLabel ? ': ' + repLabel : '')} style={[st.chip, repMode !== 'off' && st.chipOn]}>
            <Icon name="repeat" size={15} color={repMode !== 'off' ? C.white : C.blue} />
            {repLabel ? <Text style={[st.chipText, { color: C.white }]} numberOfLines={1}>{repLabel}</Text> : null}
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
            <Text style={st.repText}>{pending ? t('রিপোর্টে +' + t.n(pending), 'Report +' + pending) : t('রিপোর্টে', 'Report')}</Text>
          </Pressable>
        </View>
        {playingHere && audio.duration > 0 ? (
          <View style={st.pTrack}>
            <View style={[st.pFill, { width: ((Math.min(1, audio.time / audio.duration) * 100) + '%') as `${number}%` }]} />
          </View>
        ) : null}
      </View>
      <QuranSettings visible={settings} onClose={() => setSettings(false)} prefs={prefs} setPrefs={setPrefs} />
      <DownloadDialog visible={dl} onClose={() => setDl(false)} parts={parts} title={title} prefs={prefs} />
      <RepeatDialog
        visible={rep}
        onClose={() => setRep(false)}
        total={repTotal}
        surahLabel={t('সূরা ', 'Surah ') + surahName(repS, t.lang) + ' · ' + t('আয়াত ', 'ayah ') + t.n(repA)}
        initial={{ mode: repMode, from: repRange[0] || 1, to: repRange[1] || repTotal }}
        onApply={applyRepeat}
      />
    </View>
  );
}

function Banner({ text, family }: { text: string; family: string }) {
  return (
    <View style={st.banner}>
      <Svg width={390} height={64} style={StyleSheet.absoluteFill}>
        <Polygon points={pentPoints(40, 34, 22)} fill="none" stroke={C.navy2} strokeWidth={6} />
        <Polygon points={pentPoints(322, 34, 22)} fill="none" stroke={C.navy2} strokeWidth={6} />
      </Svg>
      <Text style={[st.bannerAr, { fontFamily: family }]}>{text}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  views: { flexDirection: 'row', gap: 6 },
  view: { flex: 1, minHeight: 42, borderRadius: R.pill, borderWidth: 1.2, borderColor: C.line, backgroundColor: C.white, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 },
  viewOn: { borderColor: C.blue, backgroundColor: C.infoBg },
  viewText: { fontFamily: F.b6, fontSize: 12.5, color: C.muted, flexShrink: 1 },
  box: { width: 18, height: 18, borderRadius: 5, borderWidth: 1.6, borderColor: '#9FB4C2', alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: C.blue, borderColor: C.blue },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 20, padding: 14, gap: 10 },
  infoHead: { flexDirection: 'row', alignItems: 'center', minHeight: 32 },
  h: { fontFamily: F.h6, fontSize: 16, color: C.navy },
  infoGrid: { flexDirection: 'row', gap: 8 },
  infoCell: { flex: 1, backgroundColor: C.ground, borderRadius: 12, padding: 8, alignItems: 'center' },
  infoVal: { fontFamily: F.h7, fontSize: 15, color: C.navy },
  infoLab: { fontFamily: F.b4, fontSize: 11.5, color: C.muted },
  banner: { height: 64, borderRadius: 18, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  bannerAr: { fontSize: 24, color: C.white, lineHeight: 44 },
  srcRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  surahHead: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 18, padding: 12 },
  surahAr: { fontSize: 20, color: C.blue },
  ayah: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 20, padding: 14, paddingTop: 10, gap: 10 },
  ayahOn: { backgroundColor: C.infoBg, borderColor: C.infoLine },
  ayahHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  now: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nowDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.sky },
  nowText: { fontFamily: F.b6, fontSize: 12, color: C.blue },
  ref: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  ar: { color: C.navy, textAlign: 'right', writingDirection: 'rtl' },
  pr: { fontFamily: F.b5, fontSize: 15.5, lineHeight: 25, color: C.blue, textAlign: 'left', writingDirection: 'ltr' },
  tr: { fontFamily: F.b4, fontSize: 15.5, lineHeight: 25, color: C.navy2, textAlign: 'left', writingDirection: 'ltr' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 6 },
  act: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  prevNext: { flexDirection: 'row', gap: 10, marginTop: 6 },
  player: { position: 'absolute', left: 12, right: 12, borderRadius: 26, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft, padding: 10, gap: 8, shadowColor: C.navy, shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  playerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  playBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  pTitle: { fontFamily: F.b6, fontSize: 13.5, color: C.navy },
  pSub: { fontFamily: F.b4, fontSize: 11.5, color: C.muted },
  chip: { height: 40, minWidth: 44, maxWidth: 92, paddingHorizontal: 8, borderRadius: 20, backgroundColor: C.ground, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  chipOn: { backgroundColor: C.blue },
  chipText: { fontFamily: F.b6, fontSize: 12.5, color: C.navy, flexShrink: 1 },
  rep: { height: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: C.green, justifyContent: 'center' },
  repText: { fontFamily: F.b6, fontSize: 12.5, color: C.white },
  pTrack: { height: 4, borderRadius: 2, backgroundColor: C.lineSoft, marginHorizontal: 4 },
  pFill: { height: 4, borderRadius: 2, backgroundColor: C.sky },
});
