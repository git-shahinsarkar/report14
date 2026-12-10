import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bn } from '../../bn';
import { Icon } from '../../icons';
import { keep } from '../../palette';
import { useActive, useNav } from '../../nav';
import { errText, fetchMe, QrSeed, qrCode, qrSeed, useHeroMe, WINDOW_SEC } from '../../hero/api';
import { markAwake } from '../../hero/actions';
import { FAJR_OPEN, useNowMin } from '../../hero/useHero';
import { Bar, D, DawnSky, GhostBtn, Glass, GoldBtn, hs, Twinkles } from './parts';

/** সার্ভারের ভোরের সময়সীমা: ৩:৩০–৭:৩০ */
const SERVER_END = 7 * 60 + 30;

/**
 * ফজর সাথীর QR: প্রতি ৩০ সেকেন্ডে নতুন কোড (ছবি তুলে পরে পাঠালে চলে না)।
 * সাথী স্ক্যান করলে এখানেই সঙ্গে সঙ্গে জানায়।
 */
export default function HeroQr() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const active = useActive();
  const me = useHeroMe();
  const now = useNowMin();
  const open = now >= FAJR_OPEN && now <= SERVER_END;
  const [seed, setSeed] = useState<QrSeed | null>(null);
  const [err, setErr] = useState('');
  const [code, setCode] = useState<{ text: string; left: number } | null>(null);
  const [happy, setHappy] = useState(false);
  const pop = useRef(new Animated.Value(0)).current;
  const wasGot = useRef<boolean | null>(null);

  useEffect(() => {
    if (!open) return;
    qrSeed()
      .then(setSeed)
      .catch((e) => setErr(errText(e)));
  }, [open]);

  // প্রতি সেকেন্ডে বাকি সময়, ৩০ সেকেন্ড পরপর নতুন কোড
  useEffect(() => {
    if (!seed || !active) return;
    let alive = true;
    let lastWin = '';
    const tick = async () => {
      const c = await qrCode(seed).catch(() => null);
      if (!alive || !c) return;
      const w = c.text.split(':')[2];
      setCode((old) => (old && w === lastWin ? { ...old, left: c.left } : c));
      lastWin = w;
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [seed, active]);

  // সাথী স্ক্যান করল কি না — কয়েক সেকেন্ড পরপর দেখা
  useEffect(() => {
    if (!open || !active) return;
    const id = setInterval(() => fetchMe().catch(() => {}), 5000);
    return () => clearInterval(id);
  }, [open, active]);
  const got = !!me?.fajr.got10;
  useEffect(() => {
    if (wasGot.current === false && got) {
      setHappy(true);
      markAwake();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Animated.spring(pop, { toValue: 1, useNativeDriver: true, damping: 11, stiffness: 160 }).start();
    }
    if (me) wasGot.current = got;
  }, [got, me, pop]);

  const H = 760;
  return (
    <View style={{ flex: 1, backgroundColor: D.night }}>
      <StatusBar style="light" />
      <View style={StyleSheet.absoluteFill}>
        <DawnSky height={H} glow={happy ? 1 : 0.55} />
        <Twinkles height={H} count={8} seed={11} />
      </View>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 30, paddingHorizontal: 18, gap: 14 }}>
        <View style={st.top}>
          <Pressable onPress={nav.back} accessibilityRole="button" accessibilityLabel="পেছনে যান" style={st.round}>
            <Icon name="left" size={22} width={2.2} color={D.ink} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={hs.label}>ফজর সাথী</Text>
            <Text style={st.title}>আমার ভোরের QR</Text>
          </View>
          <View style={{ width: 44 }} />
        </View>

        {!open ? (
          <Glass style={{ alignItems: 'center', paddingVertical: 28 }}>
            <Icon name="crescent" size={46} width={1.8} color={D.gold} />
            <Text style={hs.h2}>QR খোলে শুধু ভোরে</Text>
            <Text style={[hs.p, { textAlign: 'center' }]}>প্রতিদিন ভোর ৩:৩০ থেকে সকাল ৭:৩০ পর্যন্ত এখানে আপনার QR দেখাবে। ফজরে উঠে সাথীর সাথে স্ক্যান করুন।</Text>
          </Glass>
        ) : happy ? (
          <Animated.View style={{ transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }], opacity: pop }}>
            <Glass glow style={{ alignItems: 'center', paddingVertical: 30 }}>
              <View style={st.okCircle}>
                <Icon name="check" size={44} width={3} color={D.night} />
              </View>
              <Text style={hs.h1}>+১০ পয়েন্ট!</Text>
              <Text style={[hs.p, { textAlign: 'center' }]}>আপনার সাথী QR স্ক্যান করেছেন। জাযাকাল্লাহ — একসাথে ফজরে জাগা হলো।</Text>
              <GoldBtn title="সাথীর QR স্ক্যান করে +৪ নিন" icon="scan" onPress={() => nav.replace({ name: 'scan' })} style={{ alignSelf: 'stretch' }} />
            </Glass>
          </Animated.View>
        ) : got ? (
          <Glass style={{ alignItems: 'center', paddingVertical: 24 }}>
            <Icon name="check" size={40} width={2.6} color={D.green} />
            <Text style={hs.h2}>আজকের ১০ পয়েন্ট নেওয়া হয়েছে</Text>
            <Text style={[hs.p, { textAlign: 'center' }]}>যিনি একবার ১০ পেয়েছেন, সেদিন তাঁর QR আর স্ক্যান করা যায় না। এখন নতুন সাথীদের QR স্ক্যান করুন — প্রতিজনে আপনি +৪, তাঁরা +১০।</Text>
            <GoldBtn title="সাথীর QR স্ক্যান করুন" icon="scan" onPress={() => nav.replace({ name: 'scan' })} style={{ alignSelf: 'stretch' }} />
          </Glass>
        ) : err ? (
          <Glass>
            <Text style={hs.h3}>QR আনা যায়নি</Text>
            <Text style={hs.small}>{err}</Text>
          </Glass>
        ) : (
          <>
            <View style={st.card} accessible accessibilityLabel="সাথীকে দেখানোর QR কোড, প্রতি ৩০ সেকেন্ডে বদলায়">
              {code ? <QRCode value={code.text} size={236} color={keep('#070D24')} backgroundColor={keep('#FFFFFF')} quietZone={12} /> : <ActivityIndicator color={D.night} style={{ height: 260 }} />}
              <View style={{ alignSelf: 'stretch', gap: 6, marginTop: 10 }}>
                <Bar pct={(code?.left ?? WINDOW_SEC) / WINDOW_SEC} color={keep('#C9507A')} track={keep('#EEE7F3')} height={6} />
                <Text style={st.left}>নতুন কোড {bn(code?.left ?? WINDOW_SEC)} সেকেন্ডে</Text>
              </View>
            </View>
            {me ? <Text style={[hs.h2, { textAlign: 'center' }]}>{me.alias}</Text> : null}
          </>
        )}

        {open && !got && !happy ? (
          <Glass>
            <Text style={hs.h3}>কীভাবে</Text>
            <Text style={hs.p}>১. সাথী তাঁর অ্যাপের “স্ক্যান করুন” থেকে এই QR স্ক্যান করবেন।</Text>
            <Text style={hs.p}>২. দুজনের আজকের প্রথম স্ক্যান হলে দুজনেই +১০।</Text>
            <Text style={hs.p}>৩. আপনার QR একবার স্ক্যান হলে আজ আর চলবে না; তখন আপনি নতুনদের QR স্ক্যান করে +৪ পাবেন।</Text>
            <GhostBtn title="বরং আমিই স্ক্যান করব" icon="scan" onPress={() => nav.replace({ name: 'scan' })} />
          </Glass>
        ) : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: hs.h1.fontFamily, fontSize: 21, color: D.ink, lineHeight: 29 },
  card: { alignSelf: 'center', alignItems: 'center', backgroundColor: keep('#FFFFFF'), borderRadius: 28, padding: 18, width: 290, shadowColor: keep('#000000'), shadowOpacity: 0.35, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 10 },
  left: { fontFamily: hs.small.fontFamily, fontSize: 12.5, color: keep('#5A4E78'), textAlign: 'center' },
  okCircle: { width: 84, height: 84, borderRadius: 42, backgroundColor: D.green, alignItems: 'center', justifyContent: 'center' },
});
