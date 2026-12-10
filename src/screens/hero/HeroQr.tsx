import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { GlowBar, H, hs, sk, SKY, SkyCard } from './parts';
import { C } from '../../theme';
import { Btn, Card, Header, s } from '../../ui';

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

  return (
    <View style={{ flex: 1 }}>
      <Header title="আমার ভোরের QR" subtitle="ফজর সাথী" onBack={nav.back} />
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 30, gap: 14 }]}>
        {!open ? (
          <SkyCard moon={[200, 46]} halo={1.1} glow={0} pad={22}>
            <View style={{ alignItems: 'center', gap: 6, paddingTop: 96, paddingBottom: 40 }}>
              <Text style={sk.title}>QR খোলে শুধু ভোরে</Text>
              <Text style={[sk.body, { textAlign: 'center' }]}>প্রতিদিন ভোর ৩:৩০ থেকে সকাল ৭:৩০ পর্যন্ত এখানে আপনার QR দেখাবে। ফজরে উঠে সাথীর সাথে স্ক্যান করুন।</Text>
            </View>
          </SkyCard>
        ) : happy ? (
          <Animated.View style={{ transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }], opacity: pop }}>
            <Card style={{ alignItems: 'center', paddingVertical: 30, borderColor: C.greenLine, borderWidth: 1.5 }}>
              <View style={st.okCircle}>
                <Icon name="check" size={44} width={3} color={C.white} />
              </View>
              <Text style={hs.h1}>+১০ পয়েন্ট!</Text>
              <Text style={[hs.p, { textAlign: 'center' }]}>আপনার সাথী QR স্ক্যান করেছেন। জাযাকাল্লাহ — একসাথে ফজরে জাগা হলো।</Text>
              <Btn title="সাথীর QR স্ক্যান করে +৪ নিন" icon="scan" onPress={() => nav.replace({ name: 'scan' })} style={{ alignSelf: 'stretch' }} />
            </Card>
          </Animated.View>
        ) : got ? (
          <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
            <Icon name="check" size={40} width={2.6} color={C.green} />
            <Text style={hs.h2}>আজকের ১০ পয়েন্ট নেওয়া হয়েছে</Text>
            <Text style={[hs.p, { textAlign: 'center' }]}>যিনি একবার ১০ পেয়েছেন, সেদিন তাঁর QR আর স্ক্যান করা যায় না। এখন নতুন সাথীদের QR স্ক্যান করুন — প্রতিজনে আপনি +৪, তাঁরা +১০।</Text>
            <Btn title="সাথীর QR স্ক্যান করুন" icon="scan" onPress={() => nav.replace({ name: 'scan' })} style={{ alignSelf: 'stretch' }} />
          </Card>
        ) : err ? (
          <Card>
            <Text style={hs.h3}>QR আনা যায়নি</Text>
            <Text style={hs.small}>{err}</Text>
          </Card>
        ) : (
          <SkyCard moon={[350, 30]} halo={0.6} glow={0.6} pad={20}>
            <View style={{ alignItems: 'center', gap: 2 }}>
              <Text style={sk.kicker}>ফজর সাথী · ভোরের QR</Text>
              <Text style={sk.title}>{me ? me.alias : 'সাথীকে দেখান'}</Text>
            </View>
            <View style={st.card} accessible accessibilityLabel="সাথীকে দেখানোর QR কোড, প্রতি ৩০ সেকেন্ডে বদলায়">
              {code ? <QRCode value={code.text} size={228} color={keep('#0B2434')} backgroundColor={keep('#FFFFFF')} quietZone={12} /> : <ActivityIndicator color={C.blue} style={{ height: 252 }} />}
            </View>
            <View style={{ gap: 6, paddingHorizontal: 10, marginBottom: 10 }}>
              <GlowBar pct={(code?.left ?? WINDOW_SEC) / WINDOW_SEC} height={5} />
              <Text style={[sk.small, { textAlign: 'center', color: SKY.sub }]}>নতুন কোড {bn(code?.left ?? WINDOW_SEC)} সেকেন্ডে</Text>
            </View>
          </SkyCard>
        )}

        {open && !got && !happy ? (
          <Card>
            <Text style={hs.h3}>কীভাবে</Text>
            <Text style={hs.p}>১. সাথী তাঁর অ্যাপের “স্ক্যান” থেকে এই QR স্ক্যান করবেন।</Text>
            <Text style={hs.p}>২. দুজনের আজকের প্রথম স্ক্যান হলে দুজনেই +১০।</Text>
            <Text style={hs.p}>৩. আপনার QR একবার স্ক্যান হলে আজ আর চলবে না; তখন আপনি নতুনদের QR স্ক্যান করে +৪ পাবেন।</Text>
            <Btn kind="soft" title="বরং আমিই স্ক্যান করব" icon="scan" onPress={() => nav.replace({ name: 'scan' })} />
          </Card>
        ) : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  card: { alignSelf: 'center', alignItems: 'center', backgroundColor: keep('#FFFFFF'), borderRadius: 26, padding: 12, shadowColor: keep('#000000'), shadowOpacity: 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  okCircle: { width: 84, height: 84, borderRadius: 42, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' },
});
