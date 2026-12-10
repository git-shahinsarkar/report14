import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dateKey } from '../../bn';
import { Icon } from '../../icons';
import { useT } from '../../i18n';
import { useNav } from '../../nav';
import { C, F, R } from '../../theme';
import { Btn, Empty, Header, HeaderBtn, s, useToast } from '../../ui';
import { readList, useDeenPrefs } from '../../deen/prefs';
import { EncHadith, EncItem, encList, encOne, markAdded, SavedHadith } from '../../deen/hadith';
import { GradeBadge } from './Hadith';
import { useReportAdd } from './parts';
import { useReadTimer } from '../../hero/timer';

/** সংরক্ষণ ও রিপোর্টের সাধারণ কাজ */
export function useHadithActions() {
  const t = useT();
  const toast = useToast();
  const [, setPrefs, doc] = useDeenPrefs();
  const addReport = useReportAdd();
  const saved = readList<SavedHadith>(doc, 'hsaved');
  const isSaved = (k: 'e' | 'b', id: string) => saved.some((h) => h.k === k && h.id === id);
  const toggleSave = (h: SavedHadith) => {
    const has = isSaved(h.k, h.id);
    const next = has ? saved.filter((x) => !(x.k === h.k && x.id === h.id)) : [h, ...saved].slice(0, 300);
    setPrefs({ hsaved: JSON.stringify(next) });
    toast(has ? t('সংরক্ষণ থেকে সরানো হলো', 'Removed from saved') : t('সংরক্ষণ করা হলো', 'Saved'));
  };
  const addToReport = async (key: string) => {
    const ok = await markAdded(dateKey(new Date()), key);
    if (!ok) {
      toast(t('এই হাদীস আজ আগেই রিপোর্টে যোগ হয়েছে', 'Already added to today’s report'));
      return false;
    }
    await addReport('had', 1);
    toast(t('আজকের রিপোর্টে ১টি হাদীস যোগ হলো', '1 hadith added to today’s report'));
    return true;
  };
  return { saved, isSaved, toggleSave, addToReport, setPrefs, doc };
}

/** HadeethEnc-এর একটি হাদীস: মান, আরবি, অনুবাদ, ব্যাখ্যা, শিক্ষা, সম্পর্কিত, অঙ্গীকার ও নোট */
export function HadithRead({ id }: { id: string }) {
  const nav = useNav();
  const t = useT();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [prefs] = useDeenPrefs();
  const { isSaved, toggleSave, addToReport, setPrefs, doc } = useHadithActions();
  const [h, setH] = useState<EncHadith | null>(null);
  // হাদীস পড়ার সময় (ফজরের হিরো)
  const readPoke = useReadTimer('h', !!h);
  const [err, setErr] = useState(false);
  const [tab, setTab] = useState<'e' | 'l' | 'a' | 'r'>('e');
  const [related, setRelated] = useState<EncItem[] | null>(null);
  const [added, setAdded] = useState(false);
  const notes = (() => {
    try {
      return JSON.parse(doc?.hnote ?? '{}') as Record<string, string>;
    } catch {
      return {} as Record<string, string>;
    }
  })();
  const pledges = readList<string>(doc, 'hpledge');
  const [note, setNote] = useState(notes[id] ?? '');
  const pledged = pledges.includes(id);

  const load = useCallback(() => {
    setErr(false);
    encOne(t.lang, id, prefs.auto).then(setH).catch(() => setErr(true));
  }, [t.lang, id, prefs.auto]);
  useEffect(load, [load]);
  useEffect(() => {
    if (tab !== 'r' || !h?.categories[0] || related) return;
    encList(t.lang, h.categories[0], 1, prefs.auto)
      .then((p) => setRelated(p.items.filter((x) => x.id !== id).slice(0, 8)))
      .catch(() => setRelated([]));
  }, [tab, h, related, t.lang, id, prefs.auto]);

  const saveNote = () => {
    const next = { ...notes };
    if (note.trim()) next[id] = note.trim().slice(0, 1000);
    else delete next[id];
    const keys = Object.keys(next);
    if (keys.length > 200) delete next[keys[0]];
    setPrefs({ hnote: JSON.stringify(next) });
    toast(t('নোট সংরক্ষণ হলো', 'Note saved'));
  };
  const text = h ? h.hadeeth + (h.attribution ? '\n\n' + h.attribution : '') + '\n— HadeethEnc.com' : '';

  return (
    <View style={s.screen}>
      <Header
        title={h?.title ? (h.title.length > 34 ? h.title.slice(0, 33) + '…' : h.title) : t('হাদীস', 'Hadith')}
        subtitle={t('হাদীস বিশ্বকোষ · HadeethEnc', 'Hadith encyclopedia · HadeethEnc')}
        onBack={nav.back}
        right={
          h ? (
            <View style={{ flexDirection: 'row' }}>
              <HeaderBtn icon="bookmark" label={isSaved('e', id) ? t('সংরক্ষণ থেকে সরান', 'Unsave') : t('সংরক্ষণ', 'Save')} onPress={() => toggleSave({ k: 'e', id, title: h.title, ar: h.ar.slice(0, 600), text: h.hadeeth.slice(0, 900), ref: h.attribution, at: dateKey(new Date()) })} />
              <HeaderBtn icon="share" label={t('শেয়ার', 'Share')} onPress={() => Share.share({ message: text }).catch(() => {})} />
            </View>
          ) : undefined
        }
      />
      {err ? (
        <View style={{ padding: 16, gap: 12 }}>
          <Text style={st.p}>{t('হাদীসটি আনা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।', 'Could not load this hadith. Check your connection and try again.')}</Text>
          <Btn title={t('আবার চেষ্টা করুন', 'Try again')} icon="refresh" onPress={load} />
        </View>
      ) : !h ? (
        <View style={{ padding: 40, alignItems: 'center' }}>
          <ActivityIndicator color={C.blue} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 120 + insets.bottom }} keyboardShouldPersistTaps="handled" onScroll={readPoke} onTouchStart={readPoke} scrollEventThrottle={300}>
          <View style={st.card}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <GradeBadge grade={h.grade} />
            </View>
            {h.ar ? <Text style={st.ar}>{h.ar}</Text> : null}
            {h.intro ? <Text style={[st.p, { color: C.muted }]}>{h.intro}</Text> : null}
            <Text style={st.quote}>{h.hadeeth}</Text>
            {h.attribution ? (
              <View style={st.meta}>
                <Text style={st.metaLab}>{t('সূত্র', 'Reference')}</Text>
                <Text style={st.metaVal}>{h.attribution}</Text>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Pressable
                onPress={async () => {
                  await Clipboard.setStringAsync((h.ar ? h.ar + '\n\n' : '') + text);
                  toast(t('কপি হয়েছে', 'Copied'));
                }}
                accessibilityRole="button"
                style={st.chip}
              >
                <Icon name="copy" size={15} color={C.navy} />
                <Text style={st.chipText}>{t('কপি', 'Copy')}</Text>
              </Pressable>
              <Pressable onPress={() => Share.share({ message: text }).catch(() => {})} accessibilityRole="button" style={st.chip}>
                <Icon name="share" size={15} color={C.navy} />
                <Text style={st.chipText}>{t('শেয়ার', 'Share')}</Text>
              </Pressable>
            </View>
          </View>

          <View style={st.tabs} accessibilityRole="tablist">
            {([['e', t('ব্যাখ্যা', 'Explanation')], ['l', t('শিক্ষা', 'Lessons')], ['a', t('আরবি', 'Arabic')], ['r', t('সম্পর্কিত', 'Related')]] as const).map(([k, label]) => (
              <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} style={[st.tab, tab === k && st.tabOn]}>
                <Text style={[st.tabText, tab === k && { color: C.navy, fontFamily: F.b6 }]} numberOfLines={1}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={st.card}>
            {tab === 'e' ? (
              <>
                <Text style={st.p}>{h.explanation || t('এই ভাষায় ব্যাখ্যা নেই।', 'No explanation in this language.')}</Text>
                <Text style={s.muted}>{t('ব্যাখ্যার উৎস: HadeethEnc.com', 'Explanation source: HadeethEnc.com')}</Text>
              </>
            ) : tab === 'l' ? (
              h.hints.length ? (
                h.hints.map((x, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                    <View style={st.tick}><Icon name="check" size={14} color={C.blue} width={2.4} /></View>
                    <Text style={[st.p, { flex: 1 }]}>{x}</Text>
                  </View>
                ))
              ) : (
                <Text style={s.muted}>{t('এই হাদীসের শিক্ষা এখনো অনুবাদ হয়নি।', 'Lessons not yet translated for this hadith.')}</Text>
              )
            ) : tab === 'a' ? (
              <>
                {h.arIntro ? <Text style={[st.ar, { fontSize: 18, lineHeight: 34, color: C.muted }]}>{h.arIntro}</Text> : null}
                <Text style={st.ar}>{h.ar || '—'}</Text>
                {h.arAttribution ? <Text style={[st.ar, { fontSize: 16, lineHeight: 30, color: C.muted }]}>{h.arAttribution + (h.arGrade ? ' — ' + h.arGrade : '')}</Text> : null}
              </>
            ) : related === null ? (
              <ActivityIndicator color={C.blue} />
            ) : related.length === 0 ? (
              <Text style={s.muted}>{t('সম্পর্কিত হাদীস পাওয়া যায়নি।', 'No related hadith found.')}</Text>
            ) : (
              related.map((r) => (
                <Pressable key={r.id} onPress={() => nav.go({ name: 'hadithRead', id: r.id })} accessibilityRole="button" style={st.rel}>
                  <Text style={[st.p, { flex: 1 }]} numberOfLines={3}>{r.title}</Text>
                  <Icon name="right" size={16} color={C.muted} />
                </Pressable>
              ))
            )}
          </View>

          <View style={st.card}>
            <Text style={st.h}>{t('আমলের অঙ্গীকার', 'My commitment')}</Text>
            <Pressable
              onPress={() => setPrefs({ hpledge: JSON.stringify(pledged ? pledges.filter((x) => x !== id) : [id, ...pledges].slice(0, 300)) })}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: pledged }}
              style={[st.pledge, pledged && { backgroundColor: C.greenBg, borderColor: C.greenLine }]}
            >
              <View style={[st.box, pledged && { backgroundColor: C.green, borderColor: C.green }]}>{pledged ? <Icon name="check" size={15} color={C.white} width={2.6} /> : null}</View>
              <Text style={[st.p, { flex: 1 }]}>{t('আজ থেকে এই হাদীস অনুযায়ী আমল করার চেষ্টা করব', 'I will try to act on this hadith from today')}</Text>
            </Pressable>
            <Text style={st.metaLab}>{t('আমার নোট', 'My note')}</Text>
            <TextInput value={note} onChangeText={setNote} onBlur={saveNote} multiline placeholder={t('এই হাদীস থেকে আজ যা শিখলাম…', 'What I learned from this hadith today…')} placeholderTextColor={C.faint} style={st.input} maxLength={1000} accessibilityLabel={t('আমার নোট', 'My note')} />
          </View>
        </ScrollView>
      )}
      {h ? (
        <View style={[st.bar, { bottom: Math.max(insets.bottom, 12) + 10 }]}>
          <Text style={[s.muted, { flex: 1, paddingLeft: 8 }]} numberOfLines={2}>{t('পড়া শেষে রিপোর্টে যোগ করুন', 'Add to your report when done')}</Text>
          <Pressable
            onPress={async () => {
              if (await addToReport('e' + id)) setAdded(true);
            }}
            accessibilityRole="button"
            style={[st.rep, added && { backgroundColor: C.green }]}
          >
            {added ? <Icon name="check" size={16} color={C.white} width={2.4} /> : null}
            <Text style={st.repText}>{added ? t('রিপোর্টে যোগ হলো', 'Added to report') : t('হাদীস পাঠ রিপোর্টে যোগ', 'Add to report')}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** একটি বিষয়ের হাদীসের তালিকা (পাতায় পাতায়) */
export function HadithTopic({ id, title }: { id: string; title: string }) {
  const nav = useNav();
  const t = useT();
  const [prefs] = useDeenPrefs();
  const [items, setItems] = useState<EncItem[]>([]);
  const [page, setPage] = useState(1);
  const [last, setLast] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(false);

  const load = useCallback(
    (p: number) => {
      setLoading(true);
      setErr(false);
      encList(t.lang, id, p, prefs.auto)
        .then((r) => {
          setItems((old) => (p === 1 ? r.items : [...old, ...r.items.filter((x) => !old.some((o) => o.id === x.id))]));
          setLast(r.last);
          setTotal(r.total);
          setPage(p);
        })
        .catch(() => setErr(true))
        .finally(() => setLoading(false));
    },
    [t.lang, id, prefs.auto]
  );
  useEffect(() => load(1), [load]);
  const insets = useSafeAreaInsets();

  return (
    <View style={s.screen}>
      <Header title={title} subtitle={total ? t.n(total) + t('টি হাদীস · HadeethEnc', ' hadith · HadeethEnc') : undefined} onBack={nav.back} />
      <FlatList
        data={items}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 32 + insets.bottom }}
        renderItem={({ item, index }) => (
          <Pressable onPress={() => nav.go({ name: 'hadithRead', id: item.id })} accessibilityRole="button" style={({ pressed }) => [st.item, pressed && { opacity: 0.85 }]}>
            <View style={st.num}><Text style={st.numText}>{t.n(index + 1)}</Text></View>
            <Text style={[st.p, { flex: 1 }]} numberOfLines={4}>{item.title}</Text>
            <Icon name="right" size={16} color={C.muted} />
          </Pressable>
        )}
        ListEmptyComponent={
          loading ? <ActivityIndicator color={C.blue} style={{ marginTop: 30 }} /> : err ? <Empty icon="cloud" title={t('আনা যায়নি', 'Could not load')} sub={t('ইন্টারনেট দেখে আবার চেষ্টা করুন', 'Check your connection and retry')} action={{ title: t('আবার চেষ্টা', 'Retry'), onPress: () => load(1) }} /> : undefined
        }
        ListFooterComponent={items.length && page < last ? <Btn kind="outline" title={t('আরও দেখুন', 'Load more')} loading={loading} onPress={() => load(page + 1)} /> : undefined}
      />
    </View>
  );
}

/** সংরক্ষিত হাদীস */
export function HadithSaved() {
  const nav = useNav();
  const t = useT();
  const { saved, toggleSave } = useHadithActions();
  const insets = useSafeAreaInsets();
  return (
    <View style={s.screen}>
      <Header title={t('সংরক্ষিত হাদীস', 'Saved hadith')} subtitle={t.n(saved.length) + t('টি', '')} onBack={nav.back} />
      <FlatList
        data={saved}
        keyExtractor={(x) => x.k + x.id}
        contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 32 + insets.bottom }}
        ListEmptyComponent={<Empty icon="bookmark" title={t('এখনো কিছু সংরক্ষণ করা হয়নি', 'Nothing saved yet')} sub={t('হাদীস পড়ার সময় বুকমার্ক চাপুন', 'Tap the bookmark while reading')} />}
        renderItem={({ item }) => {
          const go = () => {
            if (item.k === 'e') nav.go({ name: 'hadithRead', id: item.id });
            else {
              const [book, sec] = item.id.split(':');
              nav.go({ name: 'hadithBook', book, section: Number(sec) || undefined });
            }
          };
          return (
            <Pressable onPress={go} accessibilityRole="button" style={[st.card, { gap: 6 }]}>
              <Text style={st.h} numberOfLines={2}>{item.title}</Text>
              {item.text ? <Text style={st.p} numberOfLines={3}>{item.text}</Text> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={[s.muted, { flex: 1 }]} numberOfLines={1}>{item.ref ?? ''}</Text>
                <Pressable onPress={() => toggleSave(item)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('সংরক্ষণ থেকে সরান', 'Unsave')} style={{ padding: 6 }}>
                  <Icon name="trash" size={18} color={C.muted} />
                </Pressable>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

export const st = StyleSheet.create({
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 22, padding: 16, gap: 12 },
  ar: { fontFamily: F.ar, fontSize: 24, lineHeight: 46, color: C.navy, textAlign: 'right', writingDirection: 'rtl' },
  quote: { fontFamily: F.h6, fontSize: 17, lineHeight: 27, color: C.navy2, textAlign: 'left', writingDirection: 'ltr' },
  p: { fontFamily: F.b4, fontSize: 15, lineHeight: 24, color: C.navy, textAlign: 'left', writingDirection: 'ltr' },
  h: { fontFamily: F.h6, fontSize: 16, color: C.navy, lineHeight: 23 },
  meta: { backgroundColor: C.ground, borderRadius: 14, padding: 10, gap: 2 },
  metaLab: { fontFamily: F.b6, fontSize: 12.5, color: C.muted },
  metaVal: { fontFamily: F.b6, fontSize: 14, color: C.navy, lineHeight: 21 },
  chip: { height: 38, paddingHorizontal: 12, borderRadius: 19, backgroundColor: C.ground, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  tabs: { flexDirection: 'row', backgroundColor: C.lineSoft, borderRadius: R.pill, padding: 4 },
  tab: { flex: 1, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: C.white },
  tabText: { fontFamily: F.b4, fontSize: 13.5, color: C.muted },
  tick: { width: 24, height: 24, borderRadius: 12, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  rel: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.ground, borderRadius: 14, padding: 12 },
  pledge: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: C.line, borderRadius: 16, padding: 12 },
  box: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: '#9FB4C2', alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 80, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, fontFamily: F.b4, fontSize: 14.5, color: C.navy, textAlignVertical: 'top' },
  bar: { position: 'absolute', left: 14, right: 14, minHeight: 64, borderRadius: 32, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 7, shadowColor: C.navy, shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  rep: { height: 48, paddingHorizontal: 16, borderRadius: 24, backgroundColor: C.blue, flexDirection: 'row', alignItems: 'center', gap: 6 },
  repText: { fontFamily: F.b6, fontSize: 13.5, color: C.white },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 18, padding: 12 },
  num: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: F.b6, fontSize: 12.5, color: C.blue },
});
