import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, FlatList, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { dateKey } from '../../bn';
import { playQueue, setAutoDownload } from '../../audio';
import { Icon } from '../../icons';
import { useT } from '../../i18n';
import { MainHeader } from '../../mainHeader';
import { useNav } from '../../nav';
import { C, F, R } from '../../theme';
import { Rise, s, SectionHead, useTabSpace, useToast } from '../../ui';
import { useArabicFont } from '../../deen/fonts';
import { readList, RECITERS, useDeenPrefs } from '../../deen/prefs';
import { ayahOfDay, ayahTrack, chapterCached, juzRange, loadChapter } from '../../deen/quran';
import { SURAHS } from '../../deen/quranMeta';
import { MiniPlayer, PentaNum, RoundBtn, DeenTitle, useMiniBottom } from './parts';
import { QuranSettings } from './QuranSettings';
import { useCardTimer } from '../../hero/timer';

type Bm = { s: number; a: number; at: string };
type Tab = 's' | 'p' | 'b';
type Item = { k: string; kind: Tab; n: number; bm?: Bm };
const DEFAULT_FAV = [36, 67, 18, 55, 56];

export function surahName(i: number, lang: 'bn' | 'en') {
  const r = SURAHS[i - 1];
  return r ? (lang === 'en' ? r[1] : r[3]) : '';
}

/** কুরআনের মূল পাতা ("আরো" মেনু থেকে) — লম্বা তালিকা FlatList-এ, তাই খুলতে দেরি হয় না */
export default function Quran() {
  const nav = useNav();
  const t = useT();
  const toast = useToast();
  const tabSpace = useTabSpace();
  const miniBottom = useMiniBottom();
  const [prefs, setPrefs, doc] = useDeenPrefs();
  const font = useArabicFont(prefs.font);
  const today = dateKey(new Date());
  const [settings, setSettings] = useState(false);
  const [tab, setTab] = useState<Tab>('s');
  const [q, setQ] = useState('');
  const [aod, setAod] = useState<{ ar: string; tr: string } | null>(null);
  // আজকের আয়াত পর্দায় থাকলে কুরআন পড়ার সময় (ফজরের হিরো)
  const aodTimer = useCardTimer('q', !!aod, 16);
  const reciter = RECITERS.find((r) => r.id === prefs.reciter) ?? RECITERS[0];

  useEffect(() => setAutoDownload(prefs.auto), [prefs.auto]);

  const [as, aa] = ayahOfDay(today);
  useEffect(() => {
    let off = false;
    Promise.all([loadChapter(prefs.ar, as, prefs.auto), loadChapter(prefs.tr, as, prefs.auto)])
      .then(([ar, tr]) => !off && setAod({ ar: ar.find((v) => v.verse === aa)?.text ?? '', tr: tr.find((v) => v.verse === aa)?.text ?? '' }))
      .catch(() => !off && setAod(null));
    return () => {
      off = true;
    };
  }, [as, aa, prefs.ar, prefs.tr, prefs.auto]);

  const favs = readList<number>(doc, 'qfav').filter((n) => n >= 1 && n <= 114);
  const favList = favs.length ? favs : DEFAULT_FAV;
  const bms = readList<Bm>(doc, 'qbm');

  const toggleFav = (n: number) => {
    const next = favs.includes(n) ? favs.filter((x) => x !== n) : [...favs, n].slice(-12);
    setPrefs({ qfav: JSON.stringify(next) });
  };

  const filtered = useMemo(() => {
    const x = q.trim().toLowerCase();
    if (!x) return SURAHS.map((_, i) => i + 1);
    const asciiNum = x.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
    return SURAHS.map((r, i) => i + 1).filter((n) => {
      const r = SURAHS[n - 1];
      return String(n) === asciiNum || r[3].includes(q.trim()) || r[1].toLowerCase().includes(x) || r[2].toLowerCase().includes(x);
    });
  }, [q]);
  // "২:২৫৫" লিখলে সরাসরি সেই আয়াতে
  const jump = (() => {
    const m = q.trim().replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).match(/^(\d{1,3})\s*[:.]\s*(\d{1,3})$/);
    if (!m) return null;
    const sNum = Number(m[1]);
    const aNum = Number(m[2]);
    return SURAHS[sNum - 1] && aNum >= 1 && aNum <= SURAHS[sNum - 1][5] ? [sNum, aNum] : null;
  })();

  const items: Item[] = useMemo(
    () =>
      tab === 's'
        ? filtered.map((n) => ({ k: 's' + n, kind: 's' as const, n }))
        : tab === 'p'
          ? Array.from({ length: 30 }, (_, i) => ({ k: 'p' + (i + 1), kind: 'p' as const, n: i + 1 }))
          : bms.map((b) => ({ k: 'b' + b.s + ':' + b.a, kind: 'b' as const, n: b.s, bm: b })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab, filtered, doc?.qbm]
  );

  // ট্যাব বদলালে তালিকা আলতো করে ভেসে ওঠে
  const fade = useRef(new Animated.Value(1)).current;
  const pick = (id: Tab) => {
    if (id !== tab) setTab(id);
  };
  const firstTab = useRef(true);
  // নতুন সারিগুলো পর্দায় বসার পরে (আঁকার আগেই) অ্যানিমেশন শুরু
  useLayoutEffect(() => {
    if (firstTab.current) {
      firstTab.current = false;
      return;
    }
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [tab, fade]);
  const rowAnim = { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] };

  const header = (
    <View style={{ gap: 14, paddingBottom: 4 }}>
      <DeenTitle
        kind="quran"
        title={t('আল-কুরআন', 'Al-Quran')}
        sub={t('পড়ুন · শুনুন · বুঝুন', 'Read · Listen · Understand')}
        right={
          <>
            <RoundBtn icon="bookmark" label={t('বুকমার্ক', 'Bookmarks')} onPress={() => pick('b')} />
            <RoundBtn icon="gear" label={t('কুরআনের সেটিং', 'Quran settings')} onPress={() => setSettings(true)} />
          </>
        }
      />

      <View style={st.search}>
        <Icon name="search" size={20} color={C.muted} />
        <TextInput value={q} onChangeText={(v) => { setQ(v); if (v && tab !== 's') pick('s'); }} placeholder={t('সূরার নাম, নম্বর বা ২:২৫৫', 'Surah name, number or 2:255')} placeholderTextColor={C.faint} style={st.searchInput} accessibilityLabel={t('কুরআনে খুঁজুন', 'Search the Quran')} returnKeyType="search" />
        {jump ? (
          <Pressable onPress={() => nav.go({ name: 'quranRead', surah: jump[0], ayah: jump[1] })} accessibilityRole="button" style={st.jump}>
            <Text style={st.jumpText}>{t('যান', 'Go')}</Text>
          </Pressable>
        ) : null}
      </View>

      <SectionHead title={t('আজকের আয়াত', 'Ayah of the day')} />
      {/* এই কার্ড পর্দায় থাকলে কুরআন পড়ার সময় গোনা হয় (ফজরের হিরো) */}
      <View style={[st.card, { gap: 10 }]} onLayout={aodTimer.card} onTouchStart={aodTimer.poke}>
        {aod ? (
          <>
            <Text style={[st.ar, { fontFamily: font.family, textAlign: 'center', fontSize: (prefs.size + 2) * font.scale, lineHeight: (prefs.size + 2) * font.scale * 1.9 }]}>{aod.ar}</Text>
            <Text style={st.aodTr}>{aod.tr}</Text>
          </>
        ) : (
          <Text style={s.muted}>{t('ইন্টারনেট সংযোগ পেলে আজকের আয়াত দেখাবে।', "Today's ayah will appear when you're online.")}</Text>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Pressable onPress={() => nav.go({ name: 'quranRead', surah: as, ayah: aa })} accessibilityRole="link" style={{ flex: 1 }}>
            <Text style={[s.muted, { color: C.blue }]}>{t('সূরা ', 'Surah ') + surahName(as, t.lang) + ' · ' + t.n(as + ':' + aa)}</Text>
          </Pressable>
          <RoundBtn icon="play" label={t('শুনুন', 'Listen')} onPress={() => playQueue([ayahTrack(reciter.id, as, aa, surahName(as, t.lang) + ' ' + t.n(as + ':' + aa), t(reciter.bn, reciter.en))])} tint={C.blue} bg={C.ground} />
          <RoundBtn icon="copy" label={t('কপি', 'Copy')} tint={C.blue} bg={C.ground} onPress={async () => { if (aod) { await Clipboard.setStringAsync(aod.ar + '\n\n' + aod.tr + '\n— ' + surahName(as, t.lang) + ' ' + as + ':' + aa); toast(t('কপি হয়েছে', 'Copied')); } }} />
          <RoundBtn icon="share" label={t('শেয়ার', 'Share')} tint={C.blue} bg={C.ground} onPress={() => aod && Share.share({ message: aod.ar + '\n\n' + aod.tr + '\n— ' + surahName(as, t.lang) + ' ' + as + ':' + aa }).catch(() => {})} />
        </View>
      </View>

      <SectionHead title={favs.length ? t('প্রিয় সূরা', 'Favourite surahs') : t('বেশি পড়া সূরা', 'Popular surahs')} sub={favs.length ? undefined : t('তালিকায় ☆ চাপ দিয়ে নিজের প্রিয় সূরা রাখুন', 'Tap ☆ in the list to add your own')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {favList.map((n) => (
          <Pressable key={n} onPress={() => nav.go({ name: 'quranRead', surah: n })} accessibilityRole="button" style={st.fav}>
            <Icon name="star" size={14} color={C.amberLine} />
            <Text style={st.favText}>{surahName(n, t.lang)}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={st.tabs} accessibilityRole="tablist">
        {([['s', t('সূরা', 'Surah')], ['p', t('পারা', 'Juz')], ['b', t('বুকমার্ক', 'Bookmarks')]] as const).map(([id, label]) => (
          <Pressable key={id} onPress={() => pick(id)} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} style={[st.tab, tab === id && st.tabOn]}>
            <Text style={[st.tabText, tab === id && { color: C.navy, fontFamily: F.b6 }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  const renderItem = ({ item }: { item: Item }) => {
    if (item.kind === 's') {
      const n = item.n;
      const r = SURAHS[n - 1];
      const star = favs.includes(n);
      return (
        <Animated.View style={rowAnim}>
          <Pressable onPress={() => nav.go({ name: 'quranRead', surah: n })} accessibilityRole="button" style={({ pressed }) => [st.row, pressed && { opacity: 0.85 }]}>
            <PentaNum n={t.n(n)} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.rowTitle} numberOfLines={1}>{t.lang === 'en' ? r[1] : r[3]}</Text>
              <Text style={st.rowSub} numberOfLines={1}>
                {(t.lang === 'en' ? r[2] + ' · ' : '') + t.n(r[5]) + t(' আয়াত · ', ' ayahs · ') + (r[4] ? t('মাদানী', 'Madani') : t('মাক্কী', 'Makki'))}
                {chapterCached(prefs.tr, n) ? t(' · ফোনে আছে', ' · offline') : ''}
              </Text>
            </View>
            <Text style={[st.rowAr, { fontFamily: font.family }]}>{r[0].replace(/^سُوْرَةُ\s*/, '')}</Text>
            <Pressable onPress={() => toggleFav(n)} hitSlop={8} accessibilityRole="button" accessibilityLabel={star ? t('প্রিয় থেকে সরান', 'Remove favourite') : t('প্রিয় তালিকায় রাখুন', 'Add favourite')} style={st.star}>
              <Icon name="star" size={18} color={star ? C.amberLine : '#9FB4C2'} />
            </Pressable>
          </Pressable>
        </Animated.View>
      );
    }
    if (item.kind === 'p') {
      const j = item.n;
      const [s1, a1, s2, a2] = juzRange(j);
      return (
        <Animated.View style={rowAnim}>
          <Pressable onPress={() => nav.go({ name: 'quranRead', surah: s1, juz: j })} accessibilityRole="button" style={({ pressed }) => [st.row, pressed && { opacity: 0.85 }]}>
            <PentaNum n={t.n(j)} fill={C.navy} stroke={C.navy} ink={C.white} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.rowTitle}>{t('পারা ', 'Juz ') + t.n(j)}</Text>
              <Text style={st.rowSub} numberOfLines={1}>{surahName(s1, t.lang) + ' ' + t.n(a1) + ' – ' + surahName(s2, t.lang) + ' ' + t.n(a2)}</Text>
            </View>
            <Icon name="right" size={18} color={C.muted} />
          </Pressable>
        </Animated.View>
      );
    }
    const b = item.bm as Bm;
    return (
      <Animated.View style={rowAnim}>
        <Pressable onPress={() => nav.go({ name: 'quranRead', surah: b.s, ayah: b.a })} accessibilityRole="button" style={({ pressed }) => [st.row, pressed && { opacity: 0.85 }]}>
          <PentaNum n={t.n(b.s)} />
          <View style={{ flex: 1 }}>
            <Text style={st.rowTitle}>{surahName(b.s, t.lang) + ' · ' + t('আয়াত ', 'Ayah ') + t.n(b.a)}</Text>
            <Text style={st.rowSub}>{t('সংরক্ষণ: ', 'Saved: ') + t.date(b.at)}</Text>
          </View>
          <Icon name="bookmark" size={18} color={C.blue} />
        </Pressable>
      </Animated.View>
    );
  };

  return (
    <View style={s.screen}>
      <MainHeader />
      <Rise>
        <FlatList
          data={items}
          keyExtractor={(x) => x.k}
          renderItem={renderItem}
          ListHeaderComponent={header}
          onLayout={aodTimer.list}
          onScroll={aodTimer.onScroll}
          scrollEventThrottle={200}
          ListEmptyComponent={
            <Animated.View style={rowAnim}>
              <Text style={[s.muted, { padding: 18, textAlign: 'center' }]}>
                {tab === 'b' ? t('আয়াতের পাশে বুকমার্ক চাপলে এখানে জমা হবে।', 'Tap the bookmark next to an ayah to save it here.') : t('কিছু পাওয়া যায়নি', 'Nothing found')}
              </Text>
            </Animated.View>
          }
          contentContainerStyle={[s.body, { gap: 8, paddingBottom: tabSpace + 90 }]}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={10}
          maxToRenderPerBatch={12}
          windowSize={7}
          removeClippedSubviews
          extraData={[favs.join(','), prefs.tr, font.family, t.lang]}
        />
      </Rise>
      <MiniPlayer kind="quran" bottom={miniBottom} />
      <QuranSettings visible={settings} onClose={() => setSettings(false)} prefs={prefs} setPrefs={setPrefs} />
    </View>
  );
}

export const st = StyleSheet.create({
  search: { height: 48, borderRadius: 24, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 6 },
  searchInput: { flex: 1, fontFamily: F.b4, fontSize: 14.5, color: C.navy, paddingVertical: 0 },
  jump: { height: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: C.blue, justifyContent: 'center' },
  jumpText: { fontFamily: F.b6, color: C.white, fontSize: 14 },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 22, padding: 16 },
  ar: { color: C.navy, writingDirection: 'rtl' },
  aodTr: { fontFamily: F.h6, fontSize: 16.5, lineHeight: 26, color: C.navy2, textAlign: 'center' },
  fav: { height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 6 },
  favText: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  tabs: { flexDirection: 'row', backgroundColor: C.lineSoft, borderRadius: R.pill, padding: 4 },
  tab: { flex: 1, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: C.white },
  tabText: { fontFamily: F.b4, fontSize: 14, color: C.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, minHeight: 64, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft, borderRadius: 18 },
  rowTitle: { fontFamily: F.h6, fontSize: 16, color: C.navy, lineHeight: 22 },
  rowSub: { fontFamily: F.b4, fontSize: 12.5, color: C.muted, lineHeight: 18 },
  rowAr: { fontSize: 20, color: C.blue },
  star: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
});
