import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { bn } from '../../bn';
import { Icon, IconName } from '../../icons';
import { useNav } from '../../nav';
import { PTS } from '../../hero/engine';
import { useHero, useNowMin } from '../../hero/useHero';
import { D, DawnSky, hs, Pulse, Twinkles } from './parts';

const CARD_H = 206;

/** হোম পাতার ওপরের কার্ড: রিজালুল ফজর • ফজরের হিরো — চাপ দিলে পুরো পাতা */
export function HeroCard() {
  const nav = useNav();
  const now = useNowMin();
  const { calc, extra, me, log, today, win } = useHero();
  const t = calc?.today;
  const pts = extra?.todayTotal ?? 0;
  const checked = log?.fj[today] != null;
  const fajrOpen = !checked && now >= win[0] && now <= win[1];
  const qMin = Math.floor((t?.qsec ?? 0) / 60);
  const chips: { icon: IconName; label: string; done: boolean }[] = [
    { icon: 'sun', label: 'ফজর', done: !!t?.fajrDone },
    { icon: 'pen', label: 'রিপোর্ট', done: !!t?.written },
    { icon: 'quran', label: t && t.qsec >= PTS.minQuranSec ? 'কুরআন' : 'কুরআন ' + bn(Math.min(5, qMin)) + '/৫', done: !!t && t.qsec >= PTS.minQuranSec },
  ];
  return (
    <Pressable
      onPress={() => nav.go({ name: 'hero' })}
      accessibilityRole="button"
      accessibilityLabel={'রিজালুল ফজর, ফজরের হিরো। আজ ' + bn(pts) + ' পয়েন্ট, ধারা ' + bn(calc?.streak ?? 0) + ' দিন'}
      style={({ pressed }) => [st.card, pressed && { transform: [{ scale: 0.985 }] }]}
    >
      <DawnSky height={CARD_H} glow={Math.min(1, pts / 100)} stars={30} seed={21} moonX={250} moonY={40} />
      <Twinkles height={CARD_H} count={4} seed={5} />
      <View style={st.body}>
        <View style={hs.row}>
          <View style={{ flex: 1 }}>
            <Text style={hs.label}>রিজালুল ফজর</Text>
            <Text style={st.title}>ফজরের হিরো</Text>
          </View>
          {fajrOpen ? (
            <View style={st.openChip}>
              <Pulse size={7} color={D.gold} />
              <Text style={st.openText}>চেক-ইন খোলা</Text>
            </View>
          ) : (
            <View style={st.go}>
              <Icon name="right" size={18} width={2.4} color={D.ink} />
            </View>
          )}
        </View>
        <View style={[hs.row, { alignItems: 'flex-end' }]}>
          <View style={{ flex: 1 }}>
            <Text style={st.pts}>{bn(pts)}</Text>
            <Text style={st.ptsLabel}>আজকের পয়েন্ট</Text>
          </View>
          <View style={{ gap: 6, alignItems: 'flex-end' }}>
            <Mini icon="fire" text={bn(calc?.streak ?? 0) + ' দিনের ধারা'} />
            <Mini icon="medal" text={me?.week.rank ? 'সপ্তাহে #' + bn(me.week.rank) : (extra?.level.name ?? 'সূচনা')} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {chips.map((c) => (
            <View key={c.icon} style={[st.chip, c.done && st.chipOn]}>
              <Icon name={c.done ? 'check' : c.icon} size={13} width={2.6} color={c.done ? D.night : D.sub} />
              <Text style={[st.chipText, c.done && { color: D.night }]} numberOfLines={1}>{c.label}</Text>
            </View>
          ))}
        </View>
      </View>
    </Pressable>
  );
}

function Mini({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={st.mini}>
      <Icon name={icon} size={14} width={2.2} color={D.gold} />
      <Text style={st.miniText} numberOfLines={1}>{text}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  card: { height: CARD_H, borderRadius: 26, overflow: 'hidden', backgroundColor: D.night },
  body: { flex: 1, padding: 16, justifyContent: 'space-between' },
  title: { fontFamily: hs.h1.fontFamily, fontSize: 20, color: D.ink, lineHeight: 27 },
  go: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  openChip: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingRight: 12, paddingLeft: 4, height: 32, borderRadius: 16, backgroundColor: 'rgba(244,201,93,0.18)', borderWidth: 1, borderColor: 'rgba(244,201,93,0.45)' },
  openText: { fontFamily: hs.h3.fontFamily, fontSize: 12.5, color: D.gold },
  pts: { fontFamily: hs.big.fontFamily, fontSize: 40, color: D.ink, lineHeight: 46 },
  ptsLabel: { fontFamily: hs.small.fontFamily, fontSize: 12.5, color: D.sub },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(6,10,31,0.5)', paddingHorizontal: 9, height: 26, borderRadius: 13 },
  miniText: { fontFamily: hs.h3.fontFamily, fontSize: 12, color: D.ink },
  chip: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, height: 30, borderRadius: 15, backgroundColor: 'rgba(6,10,31,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 6 },
  chipOn: { backgroundColor: D.green, borderColor: D.green },
  chipText: { fontFamily: hs.h3.fontFamily, fontSize: 12, color: D.sub },
});
