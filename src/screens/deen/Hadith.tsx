import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { dateKey } from '../../bn';
import { Icon, IconName } from '../../icons';
import { useT } from '../../i18n';
import { MainHeader } from '../../mainHeader';
import { useNav } from '../../nav';
import { C, F, R } from '../../theme';
import { Rise, s, SectionHead, useTabSpace, useToast } from '../../ui';
import { readList, useDeenPrefs } from '../../deen/prefs';
import { bookRead, EncCat, EncHadith, encOne, encRoots, encToday, SavedHadith } from '../../deen/hadith';
import { BOOKS } from '../../deen/hadithBooks';
import { DeenTitle, PentaNum, pentPoints, RoundBtn, useStreak } from './parts';

const TOPIC_ICONS: IconName[] = ['star', 'namaz', 'heart', 'home', 'megaphone', 'moon', 'book', 'users', 'shield', 'sparkle'];
const SIX = ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'malik'];

export const gradeTone = (g: string) => (/সহীহ|sahih|صحيح/i.test(g) ? 'ok' : /হাসান|hasan|حسن/i.test(g) ? 'mid' : /যঈফ|da'?if|weak|ضعيف/i.test(g) ? 'low' : 'mid');
export function GradeBadge({ grade }: { grade: string }) {
  if (!grade) return null;
  const tone = gradeTone(grade);
  const bg = tone === 'ok' ? C.green : tone === 'low' ? C.amberBg : C.sky100;
  const fg = tone === 'ok' ? C.white : tone === 'low' ? C.amberText : C.blue;
  return (
    <View style={[st.badge, { backgroundColor: bg }]}>
      <Text style={[st.badgeText, { color: fg }]} numberOfLines={1}>{grade}</Text>
    </View>
  );
}

/** হাদীসের মূল পাতা ("আরো" মেনু থেকে) */
export default function Hadith() {
  const nav = useNav();
  const t = useT();
  const toast = useToast();
  const tabSpace = useTabSpace();
  const [prefs, setPrefs, doc] = useDeenPrefs();
  const lang = t.lang;
  const today = dateKey(new Date());
  const [roots, setRoots] = useState<EncCat[] | null>(null);
  const [todayH, setTodayH] = useState<EncHadith | null>(null);
  const [todayErr, setTodayErr] = useState(false);
  const [q, setQ] = useState('');
  const [allTopics, setAllTopics] = useState(false);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [card, setCard] = useState(0);
  const [reveal, setReveal] = useState(false);
  const streak = useStreak('had');
  const saved = readList<SavedHadith>(doc, 'hsaved');

  useEffect(() => {
    encRoots(lang).then(setRoots).catch(() => setRoots([]));
  }, [lang]);
  useEffect(() => {
    setTodayErr(false);
    encToday(lang, today, prefs.auto)
      .then((it) => encOne(lang, it.id, prefs.auto))
      .then(setTodayH)
      .catch(() => setTodayErr(true));
  }, [lang, today, prefs.auto]);
  useEffect(() => {
    Promise.all(BOOKS.map(async (b) => [b.id, (await bookRead(b.id)).size] as const)).then((pairs) => setProgress(Object.fromEntries(pairs)));
  }, [doc]);

  const topics = useMemo(() => {
    const x = q.trim().toLowerCase();
    const list = roots ?? [];
    return x ? list.filter((c) => c.title.toLowerCase().includes(x)) : list;
  }, [roots, q]);
  const isSaved = (id: string) => saved.some((h) => h.k === 'e' && h.id === id);
  const toggleSave = (h: EncHadith) => {
    const next: SavedHadith[] = isSaved(h.id) ? saved.filter((x) => !(x.k === 'e' && x.id === h.id)) : [{ k: 'e' as const, id: h.id, title: h.title, ar: h.ar.slice(0, 600), text: h.hadeeth.slice(0, 900), ref: h.attribution, at: today }, ...saved].slice(0, 300);
    setPrefs({ hsaved: JSON.stringify(next) });
    toast(isSaved(h.id) ? t('সংরক্ষণ থেকে সরানো হলো', 'Removed from saved') : t('সংরক্ষণ করা হলো', 'Saved'));
  };

  const cards = saved.filter((h) => h.ar && h.text);
  const cur = cards.length ? cards[card % cards.length] : null;
  const nawawi = BOOKS.find((b) => b.id === 'nawawi');
  const qudsi = BOOKS.find((b) => b.id === 'qudsi');

  return (
    <View style={s.screen}>
      <MainHeader />
      <Rise>
        <ScrollView contentContainerStyle={[s.body, { gap: 14, paddingBottom: tabSpace + 24 }]} keyboardShouldPersistTaps="handled">
          <DeenTitle kind="hadith" title={t('হাদীস', 'Hadith')} sub={t('নবীজির (সা.) বাণী — প্রতিদিন একটি', 'Sayings of the Prophet (PBUH) — one every day')} right={<RoundBtn icon="bookmark" label={t('সংরক্ষিত হাদীস', 'Saved hadith')} onPress={() => nav.go({ name: 'hadithSaved' })} />} />

          <View style={st.search}>
            <Icon name="search" size={20} color={C.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={t('বিষয় খুঁজুন: নামাজ, আখলাক…', 'Find a topic: prayer, manners…')} placeholderTextColor={C.faint} style={st.searchInput} accessibilityLabel={t('হাদীসের বিষয় খুঁজুন', 'Search hadith topics')} />
          </View>

          {/* আজকের হাদীস */}
          <View style={st.hero}>
            <Svg width={170} height={170} style={st.heroArt}>
              <Polygon points={pentPoints(85, 92, 78)} fill="none" stroke={C.navy2} strokeWidth={16} />
            </Svg>
            <View style={st.heroTop}>
              <Text style={[st.heroLabel, { flex: 1 }]}>{t('আজকের হাদীস', "Today's hadith")}</Text>
              {streak > 0 ? (
                <View style={st.streak}>
                  <Icon name="fire" size={14} color="#F5B65C" />
                  <Text style={st.streakText}>{t('টানা ', '') + t.n(streak) + t(' দিন', ' days')}</Text>
                </View>
              ) : null}
              {todayH?.grade ? <GradeBadge grade={todayH.grade} /> : null}
            </View>
            {todayH ? (
              <>
                {todayH.ar ? <Text style={st.heroAr} numberOfLines={2}>{todayH.ar}</Text> : null}
                <Text style={st.heroQuote} numberOfLines={6}>“{todayH.hadeeth}”</Text>
                {todayH.attribution ? <Text style={st.heroLabel} numberOfLines={2}>{todayH.attribution}</Text> : null}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                  <Pressable onPress={() => nav.go({ name: 'hadithRead', id: todayH.id })} accessibilityRole="button" style={st.heroBtn}>
                    <Text style={st.heroBtnText}>{t('ব্যাখ্যাসহ পড়ুন', 'Read with explanation')}</Text>
                  </Pressable>
                  <RoundBtn icon="bookmark" label={t('সংরক্ষণ', 'Save')} onPress={() => toggleSave(todayH)} tint={isSaved(todayH.id) ? C.sky : '#B9DDEE'} bg="transparent" />
                  <RoundBtn icon="share" label={t('শেয়ার', 'Share')} onPress={() => Share.share({ message: todayH.hadeeth + '\n\n' + todayH.attribution + '\n— HadeethEnc.com' }).catch(() => {})} tint="#B9DDEE" bg="transparent" />
                </View>
              </>
            ) : (
              <Text style={st.heroQuote}>{todayErr ? t('ইন্টারনেট পেলে আজকের হাদীস দেখাবে।', "Today's hadith will appear when you're online.") : t('আনা হচ্ছে…', 'Loading…')}</Text>
            )}
          </View>

          <SectionHead title={t('সংগ্রহ', 'Collections')} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {[
              nawawi ? { id: 'nawawi', title: t('চল্লিশ হাদীস', 'Forty Hadith'), sub: t(nawawi.by[0], nawawi.by[1]), done: progress.nawawi ?? 0, total: nawawi.total, bg: C.navy, fg: C.white, mut: C.onNavy, go: () => nav.go({ name: 'hadithBook', book: 'nawawi', section: nawawi.sections[0]?.[0] ?? 1 }) } : null,
              qudsi ? { id: 'qudsi', title: t('হাদীসে কুদসী', 'Hadith Qudsi'), sub: t('চল্লিশটি (ইংরেজি অনুবাদ)', 'Forty (English translation)'), done: progress.qudsi ?? 0, total: qudsi.total, bg: C.sky100, fg: C.navy, mut: C.muted, go: () => nav.go({ name: 'hadithBook', book: 'qudsi', section: qudsi.sections[0]?.[0] ?? 1 }) } : null,
              { id: 'six', title: t('কুতুবে সিত্তাহ', 'Kutub al-Sittah'), sub: t('ছয়টি মূল কিতাব', 'The six major books'), done: SIX.slice(0, 6).reduce((n, b) => n + (progress[b] ?? 0), 0), total: BOOKS.filter((b) => SIX.slice(0, 6).includes(b.id)).reduce((n, b) => n + b.total, 0), bg: C.amberBg, fg: C.navy, mut: C.amberText, go: () => nav.go({ name: 'hadithBook', book: 'bukhari' }) },
            ]
              .filter((x): x is NonNullable<typeof x> => !!x)
              .map((c) => (
                <Pressable key={c.id} onPress={c.go} accessibilityRole="button" style={[st.col, { backgroundColor: c.bg }]}>
                  <Text style={[st.colTitle, { color: c.fg }]}>{c.title}</Text>
                  <Text style={[st.colSub, { color: c.mut }]} numberOfLines={1}>{c.sub}</Text>
                  <Text style={[st.colSub, { color: c.fg, marginTop: 12, fontFamily: F.b6 }]}>{c.done ? t.n(c.done) + ' / ' + t.n(c.total) : t('শুরু করুন', 'Start')}</Text>
                  <View style={[st.track, { backgroundColor: c.bg === C.navy ? C.navy2 : 'rgba(11,36,52,0.12)' }]}>
                    <View style={[st.fill, { width: ((Math.min(1, c.done / Math.max(1, c.total)) * 100) + '%') as `${number}%` }]} />
                  </View>
                </Pressable>
              ))}
          </ScrollView>

          <SectionHead title={t('বিষয় অনুযায়ী', 'By topic')} sub={t('HadeethEnc.com থেকে, ব্যাখ্যাসহ', 'From HadeethEnc.com, with explanations')} action={topics.length > 6 ? { label: allTopics ? t('কম', 'Less') : t('সব বিষয়', 'All topics'), onPress: () => setAllTopics((v) => !v) } : undefined} />
          {roots && roots.length === 0 ? <Text style={s.muted}>{t('ইন্টারনেট পেলে বিষয়ের তালিকা আসবে।', 'Topics will load when you are online.')}</Text> : null}
          <View style={st.grid}>
            {(allTopics || q ? topics : topics.slice(0, 6)).map((c, i) => (
              <Pressable key={c.id} onPress={() => nav.go({ name: 'hadithTopic', id: c.id, title: c.title })} accessibilityRole="button" style={({ pressed }) => [st.topic, pressed && { opacity: 0.85 }]}>
                <View style={st.topicIcon}><Icon name={TOPIC_ICONS[i % TOPIC_ICONS.length]} size={18} color={C.blue} /></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.topicTitle} numberOfLines={2}>{c.title}</Text>
                  <Text style={st.topicSub}>{t.n(c.count) + t('টি হাদীস', ' hadith')}</Text>
                </View>
              </Pressable>
            ))}
          </View>

          <SectionHead title={t('মুখস্থ করুন', 'Memorise')} sub={t('সংরক্ষিত হাদীস থেকে কার্ড', 'Cards from your saved hadith')} />
          <View style={st.card}>
            {cur ? (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={st.cardChip}><Text style={st.cardChipText}>{t('কার্ড ', 'Card ') + t.n((card % cards.length) + 1) + ' / ' + t.n(cards.length)}</Text></View>
                </View>
                <Text style={st.memAr} numberOfLines={reveal ? undefined : 4}>{cur.ar}</Text>
                {reveal ? (
                  <View style={{ gap: 4 }}>
                    <Text style={st.memTr}>{cur.text}</Text>
                    {cur.ref ? <Text style={s.muted}>{cur.ref}</Text> : null}
                  </View>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {reveal ? (
                    <>
                      <Pressable onPress={() => setReveal(false)} accessibilityRole="button" style={[st.memBtn, { backgroundColor: C.ground, borderWidth: 1, borderColor: C.line }]}>
                        <Text style={[st.memBtnText, { color: C.navy }]}>{t('আবার দেখব', 'Again')}</Text>
                      </Pressable>
                      <Pressable onPress={() => { setReveal(false); setCard((c) => c + 1); }} accessibilityRole="button" style={[st.memBtn, { backgroundColor: C.green }]}>
                        <Text style={st.memBtnText}>{t('মনে আছে', 'I remember')}</Text>
                      </Pressable>
                    </>
                  ) : (
                    <Pressable onPress={() => setReveal(true)} accessibilityRole="button" style={[st.memBtn, { backgroundColor: C.blue }]}>
                      <Text style={st.memBtnText}>{t('অর্থ দেখুন', 'Show meaning')}</Text>
                    </Pressable>
                  )}
                </View>
              </>
            ) : (
              <Text style={s.muted}>{t('হাদীস পড়ার সময় সংরক্ষণ (বুকমার্ক) চাপলে এখানে মুখস্থ করার কার্ড তৈরি হবে।', 'Save hadith while reading and they will become memorisation cards here.')}</Text>
            )}
          </View>

          <SectionHead title={t('কিতাব', 'Books')} sub={t('fawazahmed0/hadith-api থেকে', 'From fawazahmed0/hadith-api')} />
          <View style={[st.card, { paddingVertical: 2, gap: 0 }]}>
            {SIX.map((id, i) => {
              const b = BOOKS.find((x) => x.id === id);
              if (!b) return null;
              const done = progress[id] ?? 0;
              return (
                <Pressable key={id} onPress={() => nav.go({ name: 'hadithBook', book: id })} accessibilityRole="button" style={[st.row, i === SIX.length - 1 && { borderBottomWidth: 0 }]}>
                  <PentaNum n={t.n(i + 1)} size={38} fill={C.navy} stroke={C.navy} ink={C.white} />
                  <View style={{ flex: 1, gap: 5 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <Text style={st.rowTitle} numberOfLines={1}>{t(b.bn, b.en)}</Text>
                      <Text style={st.rowSub}>{done ? t('পড়েছেন ', 'Read ') + t.n(done) : t.n(b.total) + t(' হাদীস', ' hadith')}</Text>
                    </View>
                    <View style={st.rowTrack}><View style={[st.rowFill, { width: ((Math.min(1, done / b.total) * 100) + '%') as `${number}%` }]} /></View>
                  </View>
                  <Icon name="right" size={18} color={C.muted} />
                </Pressable>
              );
            })}
          </View>

          <View style={[st.card, { gap: 10 }]}>
            <Text style={st.h}>{t('হাদীসের মান বোঝার সহায়িকা', 'Understanding hadith grades')}</Text>
            {[
              [t('সহীহ', 'Sahih'), t('সর্বোচ্চ নির্ভরযোগ্য বর্ণনা', 'Most reliable narration'), C.green, C.greenBg],
              [t('হাসান', 'Hasan'), t('গ্রহণযোগ্য, সহীহের কাছাকাছি', 'Acceptable, close to sahih'), C.blue, C.sky100],
              [t('যঈফ', "Da'if"), t('দুর্বল বর্ণনা — আমলে সতর্কতা', 'Weak narration — take care'), C.amberLine, C.amberBg],
            ].map(([g, d, fg, bg]) => (
              <View key={g} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={[st.gradeChip, { backgroundColor: bg }]}><Text style={[st.gradeChipText, { color: fg }]}>{g}</Text></View>
                <Text style={[st.memTr, { flex: 1, fontSize: 13.5 }]}>{d}</Text>
              </View>
            ))}
          </View>
          <Text style={[s.muted, { textAlign: 'center' }]}>{t('উৎস: HadeethEnc.com (ব্যাখ্যাসহ) · fawazahmed0/hadith-api (কিতাব)', 'Sources: HadeethEnc.com (with explanations) · fawazahmed0/hadith-api (books)')}</Text>
        </ScrollView>
      </Rise>
    </View>
  );
}

export const st = StyleSheet.create({
  search: { height: 48, borderRadius: 24, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  searchInput: { flex: 1, fontFamily: F.b4, fontSize: 14.5, color: C.navy, paddingVertical: 0 },
  hero: { backgroundColor: C.navy, borderRadius: 24, padding: 18, gap: 10, overflow: 'hidden' },
  heroArt: { position: 'absolute', right: -50, bottom: -56 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroLabel: { fontFamily: F.b4, fontSize: 12.5, color: C.onNavy, lineHeight: 18 },
  heroAr: { fontFamily: F.ar, fontSize: 21, lineHeight: 40, color: '#DCEFF8', textAlign: 'right', writingDirection: 'rtl' },
  heroQuote: { fontFamily: F.h6, fontSize: 18, lineHeight: 27, color: C.white },
  heroBtn: { height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: C.white, justifyContent: 'center' },
  heroBtnText: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  streakText: { fontFamily: F.b6, fontSize: 12, color: '#FDEFD6' },
  badge: { borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 3, maxWidth: 220 },
  badgeText: { fontFamily: F.b6, fontSize: 12 },
  col: { width: 172, borderRadius: 20, padding: 14, gap: 4 },
  colTitle: { fontFamily: F.h7, fontSize: 17, lineHeight: 24 },
  colSub: { fontFamily: F.b4, fontSize: 12.5 },
  track: { height: 5, borderRadius: 3, marginTop: 6, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3, backgroundColor: C.sky },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  topic: { width: '48%', flexGrow: 1, minHeight: 58, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  topicIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  topicTitle: { fontFamily: F.b6, fontSize: 13.5, color: C.navy, lineHeight: 19 },
  topicSub: { fontFamily: F.b4, fontSize: 11.5, color: C.muted },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 22, padding: 16, gap: 12 },
  cardChip: { backgroundColor: C.sky100, borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 3 },
  cardChipText: { fontFamily: F.b6, fontSize: 12, color: C.blue },
  memAr: { fontFamily: F.ar, fontSize: 24, lineHeight: 46, color: C.navy, textAlign: 'center', writingDirection: 'rtl' },
  memTr: { fontFamily: F.b4, fontSize: 15, lineHeight: 24, color: C.navy2 },
  memBtn: { flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  memBtnText: { fontFamily: F.b6, fontSize: 14, color: C.white },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  rowTitle: { fontFamily: F.h6, fontSize: 15.5, color: C.navy, flexShrink: 1 },
  rowSub: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  rowTrack: { height: 4, borderRadius: 2, backgroundColor: C.lineSoft, overflow: 'hidden' },
  rowFill: { height: 4, borderRadius: 2, backgroundColor: C.blue },
  h: { fontFamily: F.h6, fontSize: 16, color: C.navy },
  gradeChip: { width: 64, borderRadius: R.pill, paddingVertical: 4, alignItems: 'center' },
  gradeChipText: { fontFamily: F.b6, fontSize: 12.5 },
});
