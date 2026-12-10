import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, ListViewToken, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { dateKey } from '../../bn';
import { Icon } from '../../icons';
import { useT } from '../../i18n';
import { useNav } from '../../nav';
import { C, F, R } from '../../theme';
import { Btn, Header, s, useToast } from '../../ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDeenPrefs } from '../../deen/prefs';
import { BookHadith, bookRead, bookSection, markBookRead } from '../../deen/hadith';
import { BOOKS } from '../../deen/hadithBooks';
import { GradeBadge } from './Hadith';
import { useHadithActions } from './HadithPages';
import { PentaNum } from './parts';
import { useReadTimer } from '../../hero/timer';

type Row = BookHadith & { arText: string };

/**
 * পূর্ণ কিতাব (fawazahmed0/hadith-api): অধ্যায়ের তালিকা → অধ্যায়ের হাদীস।
 * বাংলা না থাকলে (যেমন হাদীসে কুদসী) ইংরেজি অনুবাদ দেখায়। আরবি চালু/বন্ধ করা যায়।
 */
export default function HadithBook({ book, section }: { book: string; section?: number }) {
  const nav = useNav();
  const t = useT();
  const b = BOOKS.find((x) => x.id === book) ?? BOOKS[0];
  const [read, setRead] = useState<Set<string>>(new Set());
  const insets = useSafeAreaInsets();

  useEffect(() => {
    bookRead(b.id).then(setRead);
  }, [b.id, section]);

  if (section === undefined) {
    return (
      <View style={s.screen}>
        <Header title={t(b.bn, b.en)} subtitle={t(b.by[0], b.by[1]) + ' · ' + t.n(b.total) + t(' হাদীস', ' hadith')} onBack={nav.back} />
        {/* কিতাবের সারি: নিজের উচ্চতা নিয়ে বসে, তাই লেখা নিচে কাটে না */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipRow} style={st.chipScroll}>
          {BOOKS.map((x) => (
            <Pressable key={x.id} onPress={() => nav.replace({ name: 'hadithBook', book: x.id })} accessibilityRole="tab" accessibilityState={{ selected: x.id === b.id }} style={[st.bookChip, x.id === b.id && st.bookChipOn]}>
              <Text style={[st.bookChipText, x.id === b.id && { color: C.white }]} numberOfLines={1}>{t(x.bn, x.en)}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <FlatList
          data={b.sections}
          keyExtractor={(x) => String(x[0])}
          contentContainerStyle={{ padding: 14, paddingTop: 4, gap: 8, paddingBottom: 32 + insets.bottom }}
          ListHeaderComponent={
            <View style={st.progress}>
              <Text style={st.h}>{t('আপনার অগ্রগতি', 'Your progress')}</Text>
              <Text style={s.muted}>{t.n(read.size) + ' / ' + t.n(b.total) + t(' হাদীস পড়েছেন', ' hadith read')}</Text>
              <View style={st.track}><View style={[st.fill, { width: ((Math.min(1, read.size / b.total) * 100) + '%') as `${number}%` }]} /></View>
              {!b.bnText && t.lang === 'bn' ? <Text style={[s.muted, { color: C.amberText }]}>এই কিতাবের বাংলা অনুবাদ উৎসে নেই — ইংরেজি অনুবাদ দেখানো হবে।</Text> : null}
            </View>
          }
          renderItem={({ item }) => {
            const [num, name, count, first, last] = item;
            return (
              <Pressable onPress={() => nav.go({ name: 'hadithBook', book: b.id, section: num })} accessibilityRole="button" style={({ pressed }) => [st.sec, pressed && { opacity: 0.85 }]}>
                <PentaNum n={t.n(num)} size={38} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.secTitle} numberOfLines={2}>{name || t('ভূমিকা', 'Introduction')}</Text>
                  <Text style={s.muted}>{t.n(count) + t(' হাদীস · ', ' hadith · ') + t.n(first) + '–' + t.n(last)}</Text>
                </View>
                <Icon name="right" size={16} color={C.muted} />
              </Pressable>
            );
          }}
        />
      </View>
    );
  }
  return <Section bookId={b.id} section={section} />;
}

function Section({ bookId, section }: { bookId: string; section: number }) {
  const nav = useNav();
  const t = useT();
  const toast = useToast();
  const [prefs] = useDeenPrefs();
  const { isSaved, toggleSave, addToReport } = useHadithActions();
  const b = BOOKS.find((x) => x.id === bookId) ?? BOOKS[0];
  const info = b.sections.find((x) => x[0] === section);
  const idx = b.sections.findIndex((x) => x[0] === section);
  const trEd = (b.bnText && t.lang === 'bn' ? 'ben-' : 'eng-') + b.id;
  const [rows, setRows] = useState<Row[] | null>(null);
  // অধ্যায়ের হাদীস পড়ার সময় (ফজরের হিরো)
  const readPoke = useReadTimer('h', !!rows);
  const [err, setErr] = useState(false);
  const [showAr, setShowAr] = useState(true);
  const insets = useSafeAreaInsets();

  const load = useCallback(() => {
    setErr(false);
    setRows(null);
    Promise.all([bookSection(trEd, section, prefs.auto), bookSection('ara-' + b.id, section, prefs.auto).catch(() => [] as BookHadith[])])
      .then(([tr, ar]) => {
        const arMap = new Map(ar.map((h) => [h.n, h.text]));
        setRows(tr.map((h) => ({ ...h, arText: arMap.get(h.n) ?? '' })));
      })
      .catch(() => setErr(true));
  }, [trEd, b.id, section, prefs.auto]);
  useEffect(load, [load]);

  // পর্দায় আসা হাদীস "পড়া" হিসেবে
  const onViewable = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const nums = viewableItems.map((v) => (v.item as Row | undefined)?.n).filter((x): x is number => typeof x === 'number');
    if (nums.length) markBookRead(bookId, nums).catch(() => {});
  }).current;

  const title = useMemo(() => (info?.[1] ? info[1] : t('ভূমিকা', 'Introduction')), [info, t]);

  return (
    <View style={s.screen}>
      <Header title={t(b.bn, b.en)} subtitle={t('অধ্যায় ', 'Chapter ') + t.n(section) + ' · ' + title} onBack={nav.back} />
      {err ? (
        <View style={{ padding: 16, gap: 12 }}>
          <Text style={st.p}>{t('অধ্যায়টি আনা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।', 'Could not load this chapter. Check your connection and retry.')}</Text>
          <Btn title={t('আবার চেষ্টা করুন', 'Try again')} icon="refresh" onPress={load} />
        </View>
      ) : !rows ? (
        <View style={{ padding: 40, alignItems: 'center' }}>
          <ActivityIndicator color={C.blue} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(h) => String(h.n)}
          contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 28 + insets.bottom }}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 50, minimumViewTime: 2500 }}
          onScroll={readPoke}
          onTouchStart={readPoke}
          scrollEventThrottle={300}
          extraData={showAr}
          ListHeaderComponent={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[s.muted, { flex: 1 }]}>{t.n(rows.length) + t('টি হাদীস · অনুবাদ: ', ' hadith · translation: ') + (trEd.startsWith('ben') ? t('বাংলা', 'Bengali') : t('ইংরেজি', 'English'))}</Text>
              <Pressable onPress={() => setShowAr((v) => !v)} accessibilityRole="switch" accessibilityState={{ checked: showAr }} style={[st.toggle, showAr && st.toggleOn]}>
                <Text style={[st.toggleText, showAr && { color: C.white }]}>{t('আরবি', 'Arabic')}</Text>
              </Pressable>
            </View>
          }
          renderItem={({ item }) => {
            const key = b.id + ':' + section + ':' + item.n;
            const saved = isSaved('b', key);
            const ref = t(b.bn, b.en) + ' ' + t.n(item.n);
            return (
              <View style={st.card}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <View style={st.num}><Text style={st.numText}>{t.n(item.n)}</Text></View>
                  {item.grades.slice(0, 2).map((g, i) => (
                    <GradeBadge key={i} grade={g.grade + (g.name ? ' · ' + g.name : '')} />
                  ))}
                </View>
                {showAr && item.arText ? <Text style={st.ar}>{item.arText}</Text> : null}
                <Text style={st.p}>{item.text}</Text>
                <View style={st.actions}>
                  <Pressable
                    onPress={() => toggleSave({ k: 'b', id: key, title: ref, ar: item.arText.slice(0, 600), text: item.text.slice(0, 900), ref, at: dateKey(new Date()) })}
                    accessibilityRole="button"
                    accessibilityLabel={saved ? t('সংরক্ষণ থেকে সরান', 'Unsave') : t('সংরক্ষণ', 'Save')}
                    style={[st.act, saved && { backgroundColor: C.sky100 }]}
                  >
                    <Icon name="bookmark" size={17} color={saved ? C.blue : C.muted} />
                  </Pressable>
                  <Pressable
                    onPress={async () => {
                      await Clipboard.setStringAsync((item.arText ? item.arText + '\n\n' : '') + item.text + '\n— ' + ref);
                      toast(t('কপি হয়েছে', 'Copied'));
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t('কপি', 'Copy')}
                    style={st.act}
                  >
                    <Icon name="copy" size={17} color={C.muted} />
                  </Pressable>
                  <Pressable onPress={() => Share.share({ message: item.text + '\n— ' + ref }).catch(() => {})} accessibilityRole="button" accessibilityLabel={t('শেয়ার', 'Share')} style={st.act}>
                    <Icon name="share" size={17} color={C.muted} />
                  </Pressable>
                  <Pressable onPress={() => addToReport('b' + key)} accessibilityRole="button" style={st.rep}>
                    <Text style={st.repText}>{t('রিপোর্টে যোগ', 'Add to report')}</Text>
                  </Pressable>
                </View>
              </View>
            );
          }}
          ListFooterComponent={
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {idx > 0 ? <Btn kind="outline" size="sm" icon="left" title={t('আগের অধ্যায়', 'Previous')} onPress={() => nav.replace({ name: 'hadithBook', book: b.id, section: b.sections[idx - 1][0] })} style={{ flex: 1 }} /> : <View style={{ flex: 1 }} />}
              {idx >= 0 && idx < b.sections.length - 1 ? <Btn kind="outline" size="sm" title={t('পরের অধ্যায়', 'Next')} onPress={() => nav.replace({ name: 'hadithBook', book: b.id, section: b.sections[idx + 1][0] })} style={{ flex: 1 }} /> : <View style={{ flex: 1 }} />}
            </View>
          }
        />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  chipRow: { gap: 8, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, alignItems: 'center' },
  bookChip: { minHeight: 40, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, justifyContent: 'center' },
  bookChipOn: { backgroundColor: C.navy, borderColor: C.navy },
  bookChipText: { fontFamily: F.b6, fontSize: 13.5, lineHeight: 20, color: C.navy },
  progress: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 20, padding: 14, gap: 6, marginBottom: 4 },
  h: { fontFamily: F.h6, fontSize: 16, color: C.navy },
  track: { height: 6, borderRadius: 3, backgroundColor: C.lineSoft, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: C.blue },
  sec: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 18, padding: 12 },
  secTitle: { fontFamily: F.b6, fontSize: 14.5, color: C.navy, lineHeight: 21 },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 20, padding: 14, gap: 10 },
  num: { minWidth: 34, height: 28, paddingHorizontal: 8, borderRadius: 14, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: F.b6, fontSize: 12.5, color: C.white },
  ar: { fontFamily: F.ar, fontSize: 21, lineHeight: 40, color: C.navy, textAlign: 'right', writingDirection: 'rtl' },
  p: { fontFamily: F.b4, fontSize: 15, lineHeight: 25, color: C.navy, textAlign: 'left', writingDirection: 'ltr' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'flex-end' },
  act: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  rep: { height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: C.blue, justifyContent: 'center' },
  repText: { fontFamily: F.b6, fontSize: 13, color: C.white },
  toggle: { height: 34, paddingHorizontal: 14, borderRadius: R.pill, borderWidth: 1.5, borderColor: '#9DBDCD', justifyContent: 'center' },
  toggleOn: { backgroundColor: C.blue, borderColor: C.blue },
  toggleText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
});
