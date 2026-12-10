import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { bn } from '../../bn';
import { Icon, IconName } from '../../icons';
import { useNav } from '../../nav';
import { C, F } from '../../theme';
import { Btn, Card, useToast } from '../../ui';
import { fajrCheckin } from '../../hero/actions';
import { useHero, useNowMin } from '../../hero/useHero';
import { Bar, H, HeroIcon, hs, PentRing, Pulse } from './parts';

/**
 * হোম পাতার কার্ড: রিজালুল ফজর • ফজরের হিরো — অ্যাপের থিম মেনে (ক্লাসিক / লিকুইড গ্লাস / ডার্ক)।
 * আজকের পয়েন্ট, স্তরের অগ্রগতি, ধারা, সাপ্তাহিক র‍্যাংক আর সফল দিনের তিন শর্ত; ভোরে সরাসরি চেক-ইন।
 * চাপ দিলে পুরো পাতা।
 */
export function HeroCard() {
  const nav = useNav();
  const toast = useToast();
  const now = useNowMin();
  const { calc, extra, me, log, today, win } = useHero();
  const [busy, setBusy] = useState(false);
  const t = calc?.today;
  const pts = extra?.todayTotal ?? 0;
  const lv = extra?.level;
  const checked = log?.fj[today] != null;
  const fajrOpen = !!log && !checked && now >= win[0] && now <= win[1];
  const qMin = Math.min(5, Math.floor((t?.qsec ?? 0) / 60));
  const conds: { icon: IconName; label: string; done: boolean; pct: number }[] = [
    { icon: 'sun', label: 'ফজর', done: !!t?.fajrDone, pct: t?.fajrDone ? 1 : 0 },
    { icon: 'pen', label: 'রিপোর্ট', done: !!t?.written, pct: t?.written ? 1 : 0 },
    { icon: 'quran', label: qMin >= 5 ? 'কুরআন' : 'কুরআন ' + bn(qMin) + '/৫', done: qMin >= 5, pct: qMin / 5 },
  ];
  const done = conds.filter((c) => c.done).length;

  const checkin = async () => {
    setBusy(true);
    const r = await fajrCheckin(win);
    setBusy(false);
    if (r.ok) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    toast(r.msg);
  };

  return (
    <Pressable
      onPress={() => nav.go({ name: 'hero' })}
      accessibilityRole="button"
      accessibilityLabel={'রিজালুল ফজর, ফজরের হিরো। আজ ' + bn(pts) + ' পয়েন্ট, ধারা ' + bn(calc?.streak ?? 0) + ' দিন, সফল দিনের ' + bn(done) + '/৩ শর্ত'}
      style={({ pressed }) => (pressed ? { transform: [{ scale: 0.99 }] } : null)}
    >
      <Card style={{ gap: 12 }}>
        <View style={hs.row}>
          <View style={st.badge}>
            <HeroIcon name="sunrise" size={26} color={H.gold} soft="#FFD58A" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={hs.label}>রিজালুল ফজর</Text>
            <Text style={st.title}>ফজরের হিরো</Text>
          </View>
          {fajrOpen ? (
            <View style={st.open}>
              <Pulse size={6} color={H.dawn1} />
              <Text style={st.openText}>চেক-ইন খোলা</Text>
            </View>
          ) : (
            <Icon name="right" size={18} width={2.2} color={C.muted} />
          )}
        </View>

        <View style={hs.row}>
          <PentRing pct={pts / 100} size={86} stroke={7}>
            <Text style={st.pts}>{bn(pts)}</Text>
            <Text style={st.ptsLabel}>আজ</Text>
          </PentRing>
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ gap: 4 }}>
              <View style={[hs.row, { gap: 6, justifyContent: 'space-between' }]}>
                <Text style={st.level} numberOfLines={1}>
                  {lv?.name ?? 'সূচনা'}
                </Text>
                <Text style={hs.small}>মোট {bn(extra?.total ?? 0)}</Text>
              </View>
              <Bar pct={lv?.pct ?? 0} color={H.dawn1} height={5} />
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Stat icon="fire" tint={C.amberLine} text={bn(calc?.streak ?? 0) + ' দিনের ধারা'} />
              <Stat icon="medal" tint={C.blue} text={me?.week.rank ? 'সপ্তাহে #' + bn(me.week.rank) : 'র‍্যাংক —'} />
            </View>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 6 }}>
          {conds.map((c) => (
            <View key={c.icon} style={[st.cond, c.done && st.condOn]}>
              <View style={[hs.row, { gap: 5 }]}>
                <Icon name={c.done ? 'check' : c.icon} size={13} width={2.6} color={c.done ? C.green : C.muted} />
                <Text style={[st.condText, c.done && { color: C.green }]} numberOfLines={1}>
                  {c.label}
                </Text>
              </View>
              <Bar pct={c.pct} color={c.done ? C.green : H.dawn1} height={3} track={c.done ? C.greenLine : undefined} />
            </View>
          ))}
        </View>

        {fajrOpen ? <Btn title="আমি জেগেছি · চেক-ইন +১৫" icon="sun" onPress={checkin} loading={busy} /> : null}
      </Card>
    </Pressable>
  );
}

function Stat({ icon, text, tint }: { icon: IconName; text: string; tint: string }) {
  return (
    <View style={st.stat}>
      <Icon name={icon} size={14} width={2.2} color={tint} />
      <Text style={st.statText} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  badge: { width: 44, height: 44, borderRadius: 15, backgroundColor: H.goldSoft, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.h6, fontSize: 18, color: C.navy, lineHeight: 25 },
  open: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 30, paddingLeft: 2, paddingRight: 10, borderRadius: 15, backgroundColor: H.goldSoft, borderWidth: 1, borderColor: H.goldLine },
  openText: { fontFamily: F.b6, fontSize: 12, color: H.gold },
  pts: { fontFamily: F.h7, fontSize: 24, color: C.navy, lineHeight: 30 },
  ptsLabel: { fontFamily: F.b4, fontSize: 11, color: C.muted, lineHeight: 14 },
  level: { flex: 1, fontFamily: F.h6, fontSize: 15, color: C.navy, lineHeight: 21 },
  stat: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, paddingHorizontal: 8, borderRadius: 10, backgroundColor: C.ground, borderWidth: 1, borderColor: C.lineSoft },
  statText: { flexShrink: 1, fontFamily: F.b6, fontSize: 12, color: C.navy2 },
  cond: { flex: 1, gap: 6, paddingHorizontal: 9, paddingVertical: 8, borderRadius: 12, backgroundColor: C.ground, borderWidth: 1, borderColor: C.lineSoft },
  condOn: { backgroundColor: H.greenSoft, borderColor: C.greenLine },
  condText: { flexShrink: 1, fontFamily: F.b6, fontSize: 12.5, color: C.navy2 },
});
