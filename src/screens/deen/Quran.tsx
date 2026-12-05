import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Svg, { Circle, Polygon } from 'react-native-svg';
import { dateKey } from '../../bn';
import { playQueue, setAutoDownload } from '../../audio';
import { DeenIcon, Icon, IconName } from '../../icons';
import { useT } from '../../i18n';
import { MainHeader } from '../../mainHeader';
import { useNav } from '../../nav';
import { useStore } from '../../store';
import { C, F, R } from '../../theme';
import { Rise, s, SectionHead, useTabSpace, useToast } from '../../ui';
import { readList, useDeenPrefs } from '../../deen/prefs';
import { ayahOfDay, audioUrl, chapterCached, loadChapter, readLog } from '../../deen/quran';
import { JUZ_START, SURAHS } from '../../deen/quranMeta';
import { MiniPlayer, MiniStat, PentaNum, pentPoints, RoundBtn, DeenTitle, useStreak } from './parts';
import { QuranSettings } from './QuranSettings';

type Bm = { s: number; a: number; at: string };
const DEFAULT_FAV = [36, 67, 18, 55, 56];

export function surahName(i: number, lang: 'bn' | 'en') {
  const r = SURAHS[i - 1];
  return r ? (lang === 'en' ? r[1] : r[3]) : '';
}

/** কুরআনের মূল পাতা ("আরো" মেনু থেকে) */
export default function Quran() {
  const nav = useNav();
  const t = useT();
  const toast = useToast();
  const tabSpace = useTabSpace();
  const [prefs, setPrefs, doc] = useDeenPrefs();
  const { months } = useStore();
  const today = dateKey(new Date());
  const [settings, setSettings] = useState(false);
  const [tab, setTab] = useState<'s' | 'p' | 'b'>('s');
  const [q, setQ] = useState('');
  const [readToday, setReadToday] = useState(0);
  const [aod, setAod] = useState<{ ar: string; tr: string } | null>(null);
  const streak = useStreak('til');

  useEffect(() => setAutoDownload(prefs.auto), [prefs.auto]);
  useEffect(() => {
    readLog(today).then((l) => setReadToday(l.r.length));
  }, [today, doc]);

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

  const last = (doc?.qlast ?? '1:1').split(':').map(Number);
  const lastS = SURAHS[last[0] - 1] ? last[0] : 1;
  const lastA = last[1] >= 1 ? last[1] : 1;
  const favs = readList<number>(doc, 'qfav').filter((n) => n >= 1 && n <= 114);
  const favList = favs.length ? favs : DEFAULT_FAV;
  const bms = readList<Bm>(doc, 'qbm');
  const monthAyahs = Object.values(months[today.slice(0, 7)] ?? {}).reduce((n, d) => n + (Number(d?.v?.til) || 0), 0);
  const goalPct = Math.min(1, readToday / prefs.goal);
  const khatm = Math.round(((Number(doc?.qdone) || 0) / 6236) * 100);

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

  const listen = (sNum: number, from: number) => {
    const total = SURAHS[sNum - 1][5];
    const queue = [];
    for (let a = from; a <= total; a++) {
      queue.push({ id: prefs.reciter + '-' + sNum + '-' + a, kind: 'quran' as const, url: audioUrl(prefs.reciter, sNum, a), title: surahName(sNum, t.lang) + ' ' + t.n(sNum + ':' + a), artist: t('মিশারি রাশিদ আল-আফাসি', 'Mishary Rashid Alafasy'), ref: sNum + ':' + a, repeat: prefs.repeat });
    }
    playQueue(queue);
  };

  const helpers: { icon: IconName | 'quranD'; title: string; sub: string; onPress: () => void }[] = [
    { icon: 'headphones', title: t('তিলাওয়াত', 'Recitation'), sub: t('যেখানে থেমেছেন সেখান থেকে', 'From where you stopped'), onPress: () => listen(lastS, lastA) },
    { icon: 'bookmark', title: t('বুকমার্ক', 'Bookmarks'), sub: t.n(bms.length) + t('টি সংরক্ষিত', ' saved'), onPress: () => setTab('b') },
    { icon: 'target', title: t('খতম পরিকল্পনা', 'Khatm plan'), sub: t('দিনে ', 'Daily ') + t.n(prefs.goal) + t(' আয়াত', ' ayahs'), onPress: () => setSettings(true) },
    { icon: 'globe', title: t('ভাষা ও অনুবাদ', 'Language'), sub: t('অনুবাদক বাছাই', 'Pick translator'), onPress: () => setSettings(true) },
    { icon: 'download', title: t('অফলাইন', 'Offline'), sub: prefs.auto ? t('অটো ডাউনলোড চালু', 'Auto download on') : t('অটো ডাউনলোড বন্ধ', 'Auto download off'), onPress: () => setSettings(true) },
    { icon: 'quranD', title: t('পারা', 'Juz'), sub: t('৩০ পারা', '30 juz'), onPress: () => setTab('p') },
  ];

  return (
    <View style={s.screen}>
      <MainHeader />
      <Rise>
        <ScrollView contentContainerStyle={[s.body, { gap: 14, paddingBottom: tabSpace + 80 }]} keyboardShouldPersistTaps="handled">
          <DeenTitle
            kind="quran"
            title={t('আল-কুরআন', 'Al-Quran')}
            sub={t('পড়ুন · শুনুন · বুঝুন', 'Read · Listen · Understand')}
            right={
              <>
                <RoundBtn icon="bookmark" label={t('বুকমার্ক', 'Bookmarks')} onPress={() => setTab('b')} />
                <RoundBtn icon="gear" label={t('কুরআনের সেটিং', 'Quran settings')} onPress={() => setSettings(true)} />
              </>
            }
          />

          <View style={st.search}>
            <Icon name="search" size={20} color={C.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={t('সূরার নাম, নম্বর বা ২:২৫৫', 'Surah name, number or 2:255')} placeholderTextColor={C.faint} style={st.searchInput} accessibilityLabel={t('কুরআনে খুঁজুন', 'Search the Quran')} returnKeyType="search" />
            {jump ? (
              <Pressable onPress={() => nav.go({ name: 'quranRead', surah: jump[0], ayah: jump[1] })} accessibilityRole="button" style={st.jump}>
                <Text style={st.jumpText}>{t('যান', 'Go')}</Text>
              </Pressable>
            ) : null}
          </View>

          <Pressable onPress={() => nav.go({ name: 'quranRead', surah: lastS, ayah: lastA })} accessibilityRole="button" style={st.hero}>
            <Svg width={170} height={170} style={st.heroArt}>
              <Polygon points={pentPoints(85, 92, 78)} fill="none" stroke={C.navy2} strokeWidth={16} />
            </Svg>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={st.heroLabel}>{t('পড়া চালিয়ে যান', 'Continue reading')}</Text>
              <Text style={st.heroTitle} numberOfLines={1}>{t('সূরা ', 'Surah ') + surahName(lastS, t.lang)}</Text>
              <Text style={st.heroLabel}>{t('আয়াত ', 'Ayah ') + t.n(lastA) + t(' থেকে', '')}</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <View style={st.heroBtn}><Text style={st.heroBtnText}>{t('পড়ুন', 'Read')}</Text></View>
                <Pressable onPress={() => listen(lastS, lastA)} accessibilityRole="button" style={st.heroBtn2}>
                  <Icon name="play" size={14} color="#DCEFF8" />
                  <Text style={[st.heroBtnText, { color: '#DCEFF8' }]}>{t('শুনুন', 'Listen')}</Text>
                </Pressable>
              </View>
            </View>
            <View style={{ width: 84, height: 84 }} accessible accessibilityLabel={t('আজকের লক্ষ্য: ', "Today's goal: ") + t.n(readToday) + '/' + t.n(prefs.goal)}>
              <Svg width={84} height={84}>
                <Circle cx={42} cy={42} r={35} stroke={C.navy2} strokeWidth={8} fill="none" />
                <Circle cx={42} cy={42} r={35} stroke={C.sky} strokeWidth={8} fill="none" strokeLinecap="round" strokeDasharray={`${2 * Math.PI * 35 * goalPct} ${2 * Math.PI * 35}`} transform="rotate(-90 42 42)" />
              </Svg>
              <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                <Text style={st.ringNum}>{t.n(readToday)}/{t.n(prefs.goal)}</Text>
                <Text style={st.ringLab}>{t('আজকের লক্ষ্য', "Today's goal")}</Text>
              </View>
            </View>
          </Pressable>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <MiniStat icon={<Icon name="fire" size={20} color={C.blue} />} value={t('টানা ', '') + t.n(streak) + t(' দিন', ' days')} label={t('প্রতিদিন পড়া', 'Daily streak')} />
            <MiniStat icon={<DeenIcon kind="quran" size={20} color={C.blue} />} value={t.n(monthAyahs) + t(' আয়াত', ' ayahs')} label={t('এ মাসে (রিপোর্টে)', 'This month (report)')} />
            <MiniStat icon={<Icon name="target" size={20} color={C.blue} />} value={t.n(khatm) + '%'} label={t('খতম এগিয়েছে', 'Khatm progress')} />
          </View>

          <SectionHead title={t('আজকের আয়াত', 'Ayah of the day')} />
          <View style={[st.card, { gap: 10 }]}>
            {aod ? (
              <>
                <Text style={[st.ar, { textAlign: 'center', fontSize: prefs.size + 2, lineHeight: (prefs.size + 2) * 1.9 }]}>{aod.ar}</Text>
                <Text style={st.aodTr}>{aod.tr}</Text>
              </>
            ) : (
              <Text style={s.muted}>{t('ইন্টারনেট সংযোগ পেলে আজকের আয়াত দেখাবে।', "Today's ayah will appear when you're online.")}</Text>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[s.muted, { flex: 1 }]}>{t('সূরা ', 'Surah ') + surahName(as, t.lang) + ' · ' + t.n(as + ':' + aa)}</Text>
              <RoundBtn icon="play" label={t('শুনুন', 'Listen')} onPress={() => playQueue([{ id: prefs.reciter + '-' + as + '-' + aa, kind: 'quran', url: audioUrl(prefs.reciter, as, aa), title: surahName(as, t.lang) + ' ' + t.n(as + ':' + aa), artist: t('মিশারি রাশিদ আল-আফাসি', 'Mishary Rashid Alafasy'), ref: as + ':' + aa }])} tint={C.blue} bg={C.ground} />
              <RoundBtn icon="copy" label={t('কপি', 'Copy')} tint={C.blue} bg={C.ground} onPress={async () => { if (aod) { await Clipboard.setStringAsync(aod.ar + '\n\n' + aod.tr + '\n— ' + surahName(as, t.lang) + ' ' + as + ':' + aa); toast(t('কপি হয়েছে', 'Copied')); } }} />
              <RoundBtn icon="share" label={t('শেয়ার', 'Share')} tint={C.blue} bg={C.ground} onPress={() => aod && Share.share({ message: aod.ar + '\n\n' + aod.tr + '\n— ' + surahName(as, t.lang) + ' ' + as + ':' + aa }).catch(() => {})} />
            </View>
          </View>

          <SectionHead title={t('পড়ার সহায়ক', 'Reading tools')} />
          <View style={st.grid}>
            {helpers.map((h) => (
              <Pressable key={h.title} onPress={h.onPress} accessibilityRole="button" style={({ pressed }) => [st.helper, pressed && { opacity: 0.85 }]}>
                <View style={st.helperIcon}>{h.icon === 'quranD' ? <DeenIcon kind="quran" size={20} color={C.blue} /> : <Icon name={h.icon} size={20} color={C.blue} />}</View>
                <Text style={st.helperTitle} numberOfLines={1}>{h.title}</Text>
                <Text style={st.helperSub} numberOfLines={2}>{h.sub}</Text>
              </Pressable>
            ))}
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
              <Pressable key={id} onPress={() => setTab(id)} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} style={[st.tab, tab === id && st.tabOn]}>
                <Text style={[st.tabText, tab === id && { color: C.navy, fontFamily: F.b6 }]}>{label}</Text>
              </Pressable>
            ))}
          </View>

          <View style={[st.card, { paddingVertical: 2, paddingHorizontal: 12, gap: 0 }]}>
            {tab === 's'
              ? filtered.map((n, i) => {
                  const r = SURAHS[n - 1];
                  const star = favs.includes(n);
                  return (
                    <Pressable key={n} onPress={() => nav.go({ name: 'quranRead', surah: n })} accessibilityRole="button" style={[st.row, i === filtered.length - 1 && { borderBottomWidth: 0 }]}>
                      <PentaNum n={t.n(n)} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={st.rowTitle} numberOfLines={1}>{t.lang === 'en' ? r[1] : r[3]}</Text>
                        <Text style={st.rowSub} numberOfLines={1}>
                          {(t.lang === 'en' ? r[2] + ' · ' : '') + t.n(r[5]) + t(' আয়াত · ', ' ayahs · ') + (r[4] ? t('মাদানী', 'Madani') : t('মাক্কী', 'Makki'))}
                          {chapterCached(prefs.tr, n) ? t(' · ফোনে আছে', ' · offline') : ''}
                        </Text>
                      </View>
                      <Text style={st.rowAr}>{r[0].replace(/^سُوْرَةُ\s*/, '')}</Text>
                      <Pressable onPress={() => toggleFav(n)} hitSlop={8} accessibilityRole="button" accessibilityLabel={star ? t('প্রিয় থেকে সরান', 'Remove favourite') : t('প্রিয় তালিকায় রাখুন', 'Add favourite')} style={st.star}>
                        <Icon name="star" size={18} color={star ? C.amberLine : '#9FB4C2'} />
                      </Pressable>
                    </Pressable>
                  );
                })
              : tab === 'p'
                ? JUZ_START.map(([sNum, aNum], i) => (
                    <Pressable key={i} onPress={() => nav.go({ name: 'quranRead', surah: sNum, ayah: aNum })} accessibilityRole="button" style={[st.row, i === 29 && { borderBottomWidth: 0 }]}>
                      <PentaNum n={t.n(i + 1)} fill={C.navy} stroke={C.navy} ink={C.white} />
                      <View style={{ flex: 1 }}>
                        <Text style={st.rowTitle}>{t('পারা ', 'Juz ') + t.n(i + 1)}</Text>
                        <Text style={st.rowSub}>{t('শুরু: ', 'Starts: ') + surahName(sNum, t.lang) + ' ' + t.n(aNum)}</Text>
                      </View>
                      <Icon name="right" size={18} color={C.muted} />
                    </Pressable>
                  ))
                : bms.length === 0
                  ? <Text style={[s.muted, { padding: 14, textAlign: 'center' }]}>{t('আয়াতের পাশে বুকমার্ক চাপলে এখানে জমা হবে।', 'Tap the bookmark next to an ayah to save it here.')}</Text>
                  : bms.map((b, i) => (
                      <Pressable key={b.s + ':' + b.a} onPress={() => nav.go({ name: 'quranRead', surah: b.s, ayah: b.a })} accessibilityRole="button" style={[st.row, i === bms.length - 1 && { borderBottomWidth: 0 }]}>
                        <PentaNum n={t.n(b.s)} />
                        <View style={{ flex: 1 }}>
                          <Text style={st.rowTitle}>{surahName(b.s, t.lang) + ' · ' + t('আয়াত ', 'Ayah ') + t.n(b.a)}</Text>
                          <Text style={st.rowSub}>{t('সংরক্ষণ: ', 'Saved: ') + t.date(b.at)}</Text>
                        </View>
                        <Icon name="bookmark" size={18} color={C.blue} />
                      </Pressable>
                    ))}
            {tab === 's' && filtered.length === 0 ? <Text style={[s.muted, { padding: 14, textAlign: 'center' }]}>{t('কিছু পাওয়া যায়নি', 'Nothing found')}</Text> : null}
          </View>
        </ScrollView>
      </Rise>
      <MiniPlayer kind="quran" bottom={tabSpace + 6} />
      <QuranSettings visible={settings} onClose={() => setSettings(false)} prefs={prefs} setPrefs={setPrefs} />
    </View>
  );
}

export const st = StyleSheet.create({
  search: { height: 48, borderRadius: 24, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 6 },
  searchInput: { flex: 1, fontFamily: F.b4, fontSize: 14.5, color: C.navy, paddingVertical: 0 },
  jump: { height: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: C.blue, justifyContent: 'center' },
  jumpText: { fontFamily: F.b6, color: C.white, fontSize: 14 },
  hero: { backgroundColor: C.navy, borderRadius: 24, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14, overflow: 'hidden' },
  heroArt: { position: 'absolute', right: -50, top: -40 },
  heroLabel: { fontFamily: F.b4, fontSize: 12.5, color: C.onNavy },
  heroTitle: { fontFamily: F.h7, fontSize: 21, lineHeight: 29, color: C.white },
  heroBtn: { height: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: C.white, justifyContent: 'center' },
  heroBtn2: { height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: '#2C5D7A', flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroBtnText: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  ringNum: { fontFamily: F.h7, fontSize: 16, color: C.white, lineHeight: 20 },
  ringLab: { fontFamily: F.b4, fontSize: 10, color: C.onNavy },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 22, padding: 16 },
  ar: { fontFamily: F.ar, color: C.navy, writingDirection: 'rtl' },
  aodTr: { fontFamily: F.h6, fontSize: 16.5, lineHeight: 26, color: C.navy2, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  helper: { width: '31%', flexGrow: 1, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 18, padding: 12, gap: 6 },
  helperIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  helperTitle: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  helperSub: { fontFamily: F.b4, fontSize: 11.5, color: C.muted, lineHeight: 16 },
  fav: { height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 6 },
  favText: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  tabs: { flexDirection: 'row', backgroundColor: C.lineSoft, borderRadius: R.pill, padding: 4 },
  tab: { flex: 1, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: C.white },
  tabText: { fontFamily: F.b4, fontSize: 14, color: C.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.lineSoft, minHeight: 60 },
  rowTitle: { fontFamily: F.h6, fontSize: 16, color: C.navy, lineHeight: 22 },
  rowSub: { fontFamily: F.b4, fontSize: 12.5, color: C.muted, lineHeight: 18 },
  rowAr: { fontFamily: F.ar, fontSize: 20, color: C.blue },
  star: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
});
