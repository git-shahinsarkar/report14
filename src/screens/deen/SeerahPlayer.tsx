import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dateKey } from '../../bn';
import { next, playQueue, prev, seekBy, seekTo, setRate, setSleep, toggle, useAudioWhen } from '../../audio';
import { Icon } from '../../icons';
import { useT } from '../../i18n';
import { C, F, R } from '../../theme';
import { useToast } from '../../ui';
import { FlyingArt, PlayerFade, usePlayerCtl } from '../../playerCtl';
import { readList, useDeenPrefs } from '../../deen/prefs';
import { cachedEpisodes, download, Episode, fmtTime, isDownloaded, listenLog, Series } from '../../deen/seerah';
import { PentaMark } from './parts';
import { epTrack, SNote } from './Seerah';

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
const SLEEPS = [0, 15, 30, -1];
type Moment = { id: string; t: number; at: string };

function SkipIcon({ back, label }: { back: boolean; label: string }) {
  return (
    <View style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={42} height={42} viewBox="0 0 24 24" fill="none">
        <Path d={back ? 'M5 12a7 7 0 1 0 2.2-5.1M5 4v4h4' : 'M19 12a7 7 0 1 1-2.2-5.1M19 4v4h-4'} stroke="#DCEFF8" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      <Text style={{ position: 'absolute', fontFamily: F.b6, fontSize: 11, color: C.white, paddingTop: 3 }}>{label}</Text>
    </View>
  );
}

const ART = 250;

/** সীরাহর পূর্ণ প্লেয়ার (PlayerHost-এর ভেতরে সবসময় তৈরি থাকে; active = পর্দায় আছে) */
export default function SeerahPlayer({ active = true }: { active?: boolean }) {
  const ctl = usePlayerCtl();
  const close = ctl?.close ?? (() => {});
  const { width: W } = useWindowDimensions();
  const [barH, setBarH] = useState(72);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const t = useT();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const a = useAudioWhen(active);
  const [prefs, setPrefs, doc] = useDeenPrefs();
  const [list, setList] = useState<Episode[]>([]);
  const [series, setSeries] = useState<Series | null>(null);
  const [tab, setTab] = useState<'n' | 'o' | 'm'>('n');
  const [noteText, setNoteText] = useState('');
  const [width, setWidth] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const [dl, setDl] = useState(false);
  const [doneIds, setDoneIds] = useState<string[]>([]);
  const favs = readList<string>(doc, 'sfav');
  const notes = readList<SNote>(doc, 'snotes');
  const moments = readList<Moment>(doc, 'smom');

  useEffect(() => {
    cachedEpisodes().then((c) => {
      setList(c.list);
      setSeries(c.series);
    });
  }, []);
  useEffect(() => {
    listenLog().then((l) => setDoneIds([...l.done]));
  }, [a.index]);

  const cur = a.current?.kind === 'seerah' ? list.find((e) => e.id === a.current?.id) ?? null : null;
  const idx = cur ? list.indexOf(cur) : -1;
  const breathe = useRef(new Animated.Value(0)).current;
  // খোলার সময় সবসময় ওপর থেকে (ছবি যেন ঠিক জায়গায় উড়ে আসে)
  useEffect(() => {
    if (active) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [active]);
  useEffect(() => {
    if (!a.playing || !active) return;
    const loop = Animated.loop(Animated.sequence([Animated.timing(breathe, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }), Animated.timing(breathe, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true })]));
    loop.start();
    return () => loop.stop();
  }, [a.playing, active, breathe]);

  const dur = a.duration || cur?.duration || 0;
  const shownTime = drag !== null ? drag * dur : a.time;
  const pct = dur > 0 ? Math.min(1, shownTime / dur) : 0;
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => setDrag(Math.max(0, Math.min(1, e.nativeEvent.locationX / widthRef.current))),
      onPanResponderMove: (e) => setDrag(Math.max(0, Math.min(1, e.nativeEvent.locationX / widthRef.current))),
      onPanResponderRelease: (e) => {
        const p = Math.max(0, Math.min(1, e.nativeEvent.locationX / widthRef.current));
        seekTo(p * (durRef.current || 0));
        setDrag(null);
      },
      onPanResponderTerminate: () => setDrag(null),
    })
  ).current;
  const widthRef = useRef(1);
  widthRef.current = width;
  const durRef = useRef(0);
  durRef.current = dur;

  const sleepIdx = a.sleepAt === -1 ? 3 : a.sleepAt > 0 ? (a.sleepAt - Date.now() > 20 * 60000 ? 2 : 1) : 0;
  const sleepLabel = sleepIdx === 0 ? '' : sleepIdx === 3 ? t('পর্ব শেষে', 'End') : t.n(Math.max(1, Math.round((a.sleepAt - Date.now()) / 60000))) + t(' মি.', 'm');
  const fav = cur ? favs.includes(cur.id) : false;
  const downloaded = cur ? isDownloaded(cur) : false;

  const addNote = () => {
    if (!cur || !noteText.trim()) return;
    const n: SNote = { id: cur.id, t: Math.floor(a.time), text: noteText.trim().slice(0, 500), at: dateKey(new Date()) };
    setPrefs({ snotes: JSON.stringify([n, ...notes].slice(0, 300)) });
    setNoteText('');
    toast(t('নোট রাখা হলো', 'Note saved'));
  };
  const keepMoment = () => {
    if (!cur) return;
    setPrefs({ smom: JSON.stringify([{ id: cur.id, t: Math.floor(a.time), at: dateKey(new Date()) }, ...moments].slice(0, 200)) });
    toast(t('এই মুহূর্ত রাখা হলো', 'Moment saved'));
  };
  const jump = (id: string, at: number) => {
    const i = list.findIndex((e) => e.id === id);
    if (i < 0) return;
    if (cur?.id === id) seekTo(at);
    else playQueue(list.map((x) => epTrack(x, series, t, t.n)), i, at);
  };

  const upNext = idx >= 0 ? list.slice(idx + 1, idx + 6) : list.slice(0, 5);
  const myNotes = notes.filter((n) => !cur || n.id === cur.id);
  const myMoments = moments.filter((m) => !cur || m.id === cur.id);

  return (
    // স্তরের ভেতরে থাকলে পেছনের নেভি রং স্তরই দেয় (ছোট বার থেকে রং বদলের অ্যানিমেশন)
    <View style={[st.screen, ctl && { backgroundColor: 'transparent' }, { paddingTop: insets.top + 4 }]}>
      {/* ওপরের বার: তীরে চাপলে বা ধরে নিচে টানলে প্লেয়ার ছোট প্লেয়ারে ফিরে যায় */}
      <PlayerFade from={-12} start={0.5}>
        <View {...(ctl?.drag ?? {})} style={st.topBar} onLayout={(e) => setBarH(e.nativeEvent.layout.height)}>
          <View style={st.grab} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="প্লেলিস্টে ফিরুন" style={st.topBtn} hitSlop={6}>
              <Icon name="down" size={24} color={C.white} width={2} />
            </Pressable>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={st.small}>এখন বাজছে</Text>
              <Text style={st.topTitle} numberOfLines={1}>{series?.title || 'সীরাহ'}</Text>
            </View>
            <View style={{ width: 46 }} />
          </View>
        </View>
      </PlayerFade>
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, gap: 16, paddingBottom: insets.bottom + 30 }}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={64}
        onScroll={(e) => ctl?.setScrolled(e.nativeEvent.contentOffset.y > 20)}
      >
        <FlyingArt size={ART} center={{ x: W / 2, y: insets.top + 4 + barH + 8 + ART / 2 }}>
          <Animated.View style={{ alignSelf: 'center', transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }] }}>
            <PentaMark size={ART} radius={36}><Icon name="headphones" size={64} color={C.white} width={1.5} /></PentaMark>
          </Animated.View>
        </FlyingArt>

        <PlayerFade>
        <View style={{ gap: 16 }}>
        {!cur ? (
          <View style={{ alignItems: 'center', gap: 10 }}>
            <Text style={st.title}>{t('কোনো পর্ব বাজছে না', 'Nothing is playing')}</Text>
            <Pressable onPress={close} accessibilityRole="button" style={st.pill}>
              <Text style={st.pillText}>{t('প্লেলিস্ট খুলুন', 'Open playlist')}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={st.era}>
                  <Text style={st.eraText}>{cur.era === 'madani' ? t('মাদানী জীবন', 'Madinan life') : cur.era === 'makki' ? t('মক্কী জীবন', 'Makkan life') : cur.era === 'intro' ? t('ভূমিকা', 'Introduction') : t('সীরাহ', 'Seerah')}</Text>
                </View>
                <Text style={st.title}>{t('পর্ব ', 'Episode ') + t.n(cur.num) + ' · ' + cur.title}</Text>
                {series?.credit ? <Text style={st.small}>{t('সৌজন্যে: ', 'Courtesy: ') + series.credit}</Text> : null}
              </View>
              <Pressable onPress={() => setPrefs({ sfav: JSON.stringify(fav ? favs.filter((x) => x !== cur.id) : [cur.id, ...favs].slice(0, 200)) })} accessibilityRole="button" accessibilityState={{ selected: fav }} accessibilityLabel={t('প্রিয় তালিকায় রাখুন', 'Favourite')} style={st.topBtnRound}>
                <Icon name="heart" size={22} color={fav ? '#F5B65C' : C.white} />
              </Pressable>
            </View>

            <View>
              <View style={st.seekArea} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} {...pan.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={t('অবস্থান', 'Position')} accessibilityValue={{ text: fmtTime(shownTime) }} onAccessibilityAction={(e) => seekBy(e.nativeEvent.actionName === 'increment' ? 30 : -15)} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}>
                <View style={st.seekTrack}>
                  <View style={[st.seekFill, { width: ((pct * 100) + '%') as `${number}%` }]} />
                </View>
                {myMoments.map((m, i) => (dur > 0 ? <View key={i} style={[st.mark, { left: ((Math.min(1, m.t / dur) * 100) + '%') as `${number}%` }]} /> : null))}
                <View style={[st.knob, { left: ((pct * 100) + '%') as `${number}%` }]} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={st.small}>{t.n(fmtTime(shownTime))}</Text>
                <Text style={st.small}>{dur ? t.n(fmtTime(dur)) : '—'}</Text>
              </View>
            </View>

            <View style={st.controls}>
              <Pressable
                onPress={() => {
                  const r = SPEEDS[(SPEEDS.indexOf(prefs.speed) + 1) % SPEEDS.length] ?? 1;
                  setPrefs({ speed: r });
                  setRate(r);
                }}
                accessibilityRole="button"
                accessibilityLabel={t('শোনার গতি', 'Playback speed')}
                style={st.side}
              >
                <Text style={st.sideText}>{t.n(prefs.speed)}x</Text>
              </Pressable>
              <Pressable onPress={() => seekBy(-15)} onLongPress={prev} accessibilityRole="button" accessibilityLabel={t('১৫ সেকেন্ড পিছনে (চেপে ধরলে আগের পর্ব)', 'Back 15 seconds (hold for previous)')}>
                <SkipIcon back label={t.n(15)} />
              </Pressable>
              <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={a.playing ? t('থামান', 'Pause') : t('চালান', 'Play')} style={st.play}>
                {a.loading && !a.playing ? <ActivityIndicator color={C.navy} /> : <Icon name={a.playing ? 'pause' : 'play'} size={28} color={C.navy} />}
              </Pressable>
              <Pressable onPress={() => seekBy(30)} onLongPress={next} accessibilityRole="button" accessibilityLabel={t('৩০ সেকেন্ড সামনে (চেপে ধরলে পরের পর্ব)', 'Forward 30 seconds (hold for next)')}>
                <SkipIcon back={false} label={t.n(30)} />
              </Pressable>
              <Pressable onPress={() => setSleep(SLEEPS[(sleepIdx + 1) % SLEEPS.length])} accessibilityRole="button" accessibilityLabel={t('ঘুমের টাইমার', 'Sleep timer')} style={[st.side, sleepIdx > 0 && { backgroundColor: C.blue }]}>
                <Icon name="moon" size={18} color={C.white} />
                {sleepLabel ? <Text style={[st.sideText, { fontSize: 11 }]}>{sleepLabel}</Text> : null}
              </Pressable>
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                disabled={downloaded || dl}
                onPress={async () => {
                  setDl(true);
                  const ok = await download(cur);
                  setDl(false);
                  toast(ok ? t('ডাউনলোড হলো — অফলাইনে শোনা যাবে', 'Downloaded — available offline') : t('ডাউনলোড হয়নি', 'Download failed'));
                }}
                accessibilityRole="button"
                style={st.half}
              >
                {dl ? <ActivityIndicator color="#DCEFF8" /> : <Icon name={downloaded ? 'check' : 'download'} size={16} color={downloaded ? '#5EE7A0' : '#DCEFF8'} width={2.2} />}
                <Text style={st.halfText}>{downloaded ? t('ফোনে আছে', 'Downloaded') : t('ডাউনলোড', 'Download')}</Text>
              </Pressable>
              <Pressable onPress={keepMoment} accessibilityRole="button" style={st.half}>
                <Icon name="bookmark" size={16} color="#F5B65C" />
                <Text style={st.halfText}>{t('এই মুহূর্ত রাখুন', 'Keep this moment')}</Text>
              </Pressable>
            </View>
          </>
        )}

        <View style={st.tabs} accessibilityRole="tablist">
          {([['n', t('পরের পর্ব', 'Up next')], ['o', t('নোট', 'Notes')], ['m', t('রাখা মুহূর্ত', 'Moments')]] as const).map(([k, label]) => (
            <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} style={[st.tab, tab === k && st.tabOn]}>
              <Text style={[st.tabText, tab === k && { color: C.navy }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={st.box}>
          {tab === 'n' ? (
            upNext.length ? (
              upNext.map((e) => (
                <Pressable key={e.id} onPress={() => jump(e.id, 0)} accessibilityRole="button" style={st.row}>
                  <View style={st.rowNum}><Text style={st.rowNumText}>{t.n(e.num)}</Text></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.rowTitle} numberOfLines={1}>{e.title}</Text>
                    <Text style={st.small}>{(e.duration ? t.n(fmtTime(e.duration)) : '') + (doneIds.includes(e.id) ? t(' · শোনা হয়েছে', ' · heard') : '') + (isDownloaded(e) ? t(' · ফোনে আছে', ' · offline') : '')}</Text>
                  </View>
                </Pressable>
              ))
            ) : (
              <Text style={st.small}>{list.length ? t('এটিই শেষ পর্ব', 'This is the last episode') : t('এখনো কোনো পর্ব যোগ হয়নি', 'No episodes yet')}</Text>
            )
          ) : tab === 'o' ? (
            <>
              {cur ? (
                <View style={{ gap: 8 }}>
                  <TextInput value={noteText} onChangeText={setNoteText} placeholder={t('এই মুহূর্তে (' + fmtTime(a.time) + ') যা শিখলাম…', 'What I learned at ' + fmtTime(a.time) + '…')} placeholderTextColor="#7F98A8" style={st.input} multiline maxLength={500} accessibilityLabel={t('নোট', 'Note')} />
                  <Pressable onPress={addNote} disabled={!noteText.trim()} accessibilityRole="button" style={[st.pill, !noteText.trim() && { opacity: 0.5 }]}>
                    <Text style={st.pillText}>{t('নোট রাখুন', 'Save note')}</Text>
                  </Pressable>
                </View>
              ) : null}
              {myNotes.map((n, i) => (
                <Pressable key={i} onPress={() => jump(n.id, n.t)} accessibilityRole="button" style={st.row}>
                  <View style={st.rowNum}><Text style={[st.rowNumText, { color: '#5EE7FF' }]}>{t.n(fmtTime(n.t))}</Text></View>
                  <Text style={[st.rowTitle, { flex: 1, fontFamily: F.b4 }]} numberOfLines={3}>{n.text}</Text>
                </Pressable>
              ))}
              {!myNotes.length ? <Text style={st.small}>{t('এই পর্বে এখনো নোট নেই', 'No notes for this episode yet')}</Text> : null}
            </>
          ) : myMoments.length ? (
            myMoments.map((m, i) => (
              <Pressable key={i} onPress={() => jump(m.id, m.t)} accessibilityRole="button" style={st.row}>
                <View style={st.rowNum}><Text style={[st.rowNumText, { color: '#F5B65C' }]}>{t.n(fmtTime(m.t))}</Text></View>
                <Text style={[st.rowTitle, { flex: 1 }]}>{t('রাখা মুহূর্ত · ', 'Saved moment · ') + t.date(m.at)}</Text>
              </Pressable>
            ))
          ) : (
            <Text style={st.small}>{t('"এই মুহূর্ত রাখুন" চাপলে এখানে জমা হবে', 'Tap "Keep this moment" to save one here')}</Text>
          )}
        </View>
        </View>
        </PlayerFade>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.navy },
  topBar: { paddingHorizontal: 20, paddingBottom: 6, gap: 6 },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.28)' },
  topBtn: { width: 46, height: 46, borderRadius: 16, backgroundColor: C.navy2, borderWidth: 1, borderColor: '#2C5D7A', alignItems: 'center', justifyContent: 'center' },
  topBtnRound: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.navy2, alignItems: 'center', justifyContent: 'center' },
  small: { fontFamily: F.b4, fontSize: 12.5, color: C.onNavy, lineHeight: 18 },
  topTitle: { fontFamily: F.b6, fontSize: 14, color: C.white },
  title: { fontFamily: F.h7, fontSize: 21, lineHeight: 29, color: C.white },
  era: { alignSelf: 'flex-start', backgroundColor: '#BFE6F7', borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 2 },
  eraText: { fontFamily: F.b6, fontSize: 11.5, color: C.navy },
  seekArea: { height: 30, justifyContent: 'center' },
  seekTrack: { height: 6, borderRadius: 3, backgroundColor: C.navy2, overflow: 'hidden' },
  seekFill: { height: 6, backgroundColor: C.sky },
  mark: { position: 'absolute', top: 9, width: 4, height: 12, marginLeft: -2, borderRadius: 2, backgroundColor: '#F5B65C' },
  knob: { position: 'absolute', top: 6, width: 18, height: 18, marginLeft: -9, borderRadius: 9, backgroundColor: C.white },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  side: { minWidth: 58, height: 46, borderRadius: 23, backgroundColor: C.navy2, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4, paddingHorizontal: 10 },
  sideText: { fontFamily: F.b6, fontSize: 14, color: C.white },
  play: { width: 78, height: 78, borderRadius: 39, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  half: { flex: 1, height: 44, borderRadius: 22, backgroundColor: C.navy2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  halfText: { fontFamily: F.b6, fontSize: 13, color: '#DCEFF8' },
  tabs: { flexDirection: 'row', backgroundColor: C.navy2, borderRadius: 22, padding: 4 },
  tab: { flex: 1, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: C.white },
  tabText: { fontFamily: F.b6, fontSize: 13.5, color: '#DCEFF8' },
  box: { backgroundColor: C.navy2, borderRadius: 22, padding: 12, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#2C5068' },
  rowNum: { minWidth: 44, height: 40, paddingHorizontal: 6, borderRadius: 20, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' },
  rowNumText: { fontFamily: F.b6, fontSize: 12.5, color: C.white },
  rowTitle: { fontFamily: F.b6, fontSize: 14.5, color: C.white, lineHeight: 21 },
  input: { minHeight: 70, borderRadius: 14, borderWidth: 1, borderColor: '#2C5068', backgroundColor: C.navy, padding: 12, fontFamily: F.b4, fontSize: 14.5, color: C.white, textAlignVertical: 'top' },
  pill: { alignSelf: 'flex-start', height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: C.white, justifyContent: 'center' },
  pillText: { fontFamily: F.b6, fontSize: 13.5, color: C.navy },
});
