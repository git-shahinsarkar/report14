import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { bn } from '../../bn';
import { Icon, IconName } from '../../icons';
import { useNav } from '../../nav';
import { C, F } from '../../theme';
import { useToast } from '../../ui';
import { fajrCheckin } from '../../hero/actions';
import { useHero, useNowMin } from '../../hero/useHero';
import { CountUp, GlowBar, H, HeroIcon, hs, PentRing, Pulse, sk, SKY, SkyCard, SkyPill } from './parts';

/**
 * হোম পাতার কার্ড: রিজালুল ফজর • ফজরের হিরো — অ্যাপের রঙে ভোরের আকাশ (তারা ঝিকিমিকি, মাঝে মাঝে উল্কা)।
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
      style={({ pressed }) => (pressed ? { transform: [{ scale: 0.985 }] } : null)}
    >
      <SkyCard glow={Math.min(1, pts / 100)} moon={[302, 30]} halo={0.7}>
        <View style={hs.row}>
          <View style={st.badge}>
            <HeroIcon name="sunrise" size={25} color={SKY.ink} soft={SKY.glow} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={sk.kicker}>রিজালুল ফজর</Text>
            <Text style={sk.title}>ফজরের হিরো</Text>
          </View>
          <SkyPill style={st.go}>
            <Icon name="right" size={16} width={2.4} color={SKY.ink} />
          </SkyPill>
        </View>

        <View style={[hs.row, { gap: 14 }]}>
          <PentRing pct={pts / 100} size={96} stroke={7} dark>
            <CountUp n={pts} style={st.pts} />
            <Text style={st.ptsLabel}>আজ</Text>
          </PentRing>
          <View style={{ flex: 1, gap: 9 }}>
            <View style={{ gap: 5 }}>
              <View style={[hs.row, { gap: 6, justifyContent: 'space-between' }]}>
                <Text style={sk.h2} numberOfLines={1}>
                  {lv?.name ?? 'সূচনা'}
                </Text>
                <Text style={sk.small}>মোট {bn(extra?.total ?? 0)}</Text>
              </View>
              <GlowBar pct={lv?.pct ?? 0} height={5} />
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <SkyPill style={st.stat}>
                <Icon name="fire" size={14} width={2.2} color={SKY.flame} />
                <Text style={st.statText} numberOfLines={1}>
                  {bn(calc?.streak ?? 0)} দিনের ধারা
                </Text>
              </SkyPill>
              <SkyPill style={st.stat}>
                <Icon name="medal" size={14} width={2.2} color={SKY.glow} />
                <Text style={st.statText} numberOfLines={1}>
                  {me?.week.rank ? 'সপ্তাহে #' + bn(me.week.rank) : 'র‍্যাংক —'}
                </Text>
              </SkyPill>
            </View>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 6 }}>
          {conds.map((c) => (
            <SkyPill key={c.icon} on={c.done} style={st.cond}>
              <View style={[hs.row, { gap: 5 }]}>
                <Icon name={c.done ? 'check' : c.icon} size={13} width={2.6} color={c.done ? SKY.green : SKY.sub} />
                <Text style={[st.condText, c.done && { color: SKY.green }]} numberOfLines={1}>
                  {c.label}
                </Text>
              </View>
              {!c.done ? <GlowBar pct={c.pct} height={3} /> : <View style={st.doneLine} />}
            </SkyPill>
          ))}
        </View>

        {fajrOpen ? (
          <Pressable onPress={checkin} disabled={busy} accessibilityRole="button" style={({ pressed }) => [st.cta, (pressed || busy) && { opacity: 0.85 }]}>
            <Pulse size={6} color={H.sky} />
            <Text style={st.ctaText}>{busy ? 'চেক-ইন হচ্ছে…' : 'ফজরের সময় · আমি জেগেছি +১৫'}</Text>
          </Pressable>
        ) : null}
      </SkyCard>
    </Pressable>
  );
}

const st = StyleSheet.create({
  badge: { width: 46, height: 46, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  go: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  pts: { fontFamily: F.h7, fontSize: 26, color: SKY.ink, lineHeight: 31 },
  ptsLabel: { fontFamily: F.b4, fontSize: 11, color: SKY.sub, lineHeight: 14 },
  stat: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, height: 31, paddingHorizontal: 8, borderRadius: 11 },
  statText: { flexShrink: 1, fontFamily: F.b6, fontSize: 12, color: SKY.ink },
  cond: { flex: 1, gap: 6, paddingHorizontal: 9, paddingVertical: 8, borderRadius: 12 },
  condText: { flexShrink: 1, fontFamily: F.b6, fontSize: 12.5, color: SKY.ink },
  doneLine: { height: 3, borderRadius: 2, backgroundColor: SKY.green },
  cta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 16, backgroundColor: SKY.ink },
  ctaText: { fontFamily: F.h6, fontSize: 15, color: C.navy },
});
