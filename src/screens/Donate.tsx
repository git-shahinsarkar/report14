import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image as RNImage, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { loggedIn } from '../cloud';
import { refreshDonation, useDonation } from '../donate';
import { Icon } from '../icons';
import { useNav } from '../nav';
import { payDonation, PayResult } from '../pay';
import { taka } from '../shop';
import { useRemote } from '../remote';
import { PROFILE_KEY, useDoc } from '../store';
import { C, F, SH } from '../theme';
import { BottomBar, Btn, Header, Notice, Rise, s } from '../ui';

const EPS_FOOTER = require('../../assets/eps-footer.png');
const PRESETS = [100, 500, 1000, 2000, 5000];
const DIGITS = '০১২৩৪৫৬৭৮৯';
const toNum = (t: string) => Number(t.replace(/[০-৯]/g, (d) => String(DIGITS.indexOf(d))).replace(/[^0-9]/g, '')) || 0;

/** ডোনেশন: কেন সহযোগিতা দরকার, পরিমাণ বেছে EPS-এর নিরাপদ পাতায় বিকাশ/নগদ/কার্ডে পরিশোধ */
export default function Donate() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const d = useDonation();
  const remote = useRemote();
  const profile = useDoc(PROFILE_KEY);
  const [amount, setAmount] = useState(500);
  const [custom, setCustom] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [anon, setAnon] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PayResult | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const beat = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    refreshDonation(true);
    loggedIn().then(setOnline);
    const l = Animated.loop(Animated.sequence([Animated.timing(beat, { toValue: 1, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: true }), Animated.timing(beat, { toValue: 0, duration: 520, useNativeDriver: true }), Animated.delay(900)]));
    l.start();
    return () => l.stop();
  }, [beat]);
  useEffect(() => {
    if (profile?.name && !name) setName(profile.name);
  }, [profile?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = custom ? toNum(custom) : amount;
  const valid = value >= 10 && value <= 500000;
  const pay = async () => {
    setError('');
    if (!valid || busy) return;
    setBusy(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const r = await payDonation(value, { name: anon ? '' : name, phone, message });
      setResult(r);
      if (r.status === 'paid') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (result?.status === 'paid') {
    return (
      <View style={[s.screen, { paddingTop: insets.top + 40, paddingHorizontal: 24, alignItems: 'center', gap: 16 }]}>
        <View style={st.heartBig}>
          <Icon name="heart" size={52} width={2.4} color={C.white} />
        </View>
        <Text style={st.thanksTitle}>জাযাকাল্লাহু খাইরান!</Text>
        <Text style={[s.muted, { textAlign: 'center', fontSize: 15, lineHeight: 24 }]}>{d.thanks || 'আপনার সহযোগিতা আমাদের পথচলায় শক্তি যোগাবে।'}</Text>
        <View style={st.receipt}>
          <Text style={st.receiptAmt}>{taka(Number(result.amount || value))}</Text>
          <Text style={s.muted}>{result.method ? result.method + ' · ' : ''}লেনদেন: {result.tx}</Text>
        </View>
        <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 'auto', paddingBottom: insets.bottom + 16 }}>
          <Btn title="ঠিক আছে" onPress={nav.back} />
        </View>
      </View>
    );
  }

  return (
    <View style={s.screen}>
      <Header title="ডোনেশন" subtitle="EPS-এর নিরাপদ অনলাইন পেমেন্ট" onBack={nav.back} />
      <Rise>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          <View style={st.hero}>
            {d.image ? <Image source={{ uri: d.image }} style={st.heroImg} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
            <View style={{ padding: 16, gap: 8 }}>
              <Animated.View style={[st.heart, { transform: [{ scale: beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] }]}>
                <Icon name="heart" size={22} width={2.4} color={C.white} />
              </Animated.View>
              <Text style={st.title}>{d.title || 'আমাদের পাশে থাকুন'}</Text>
              {d.body ? <Text style={st.body}>{d.body}</Text> : null}
            </View>
          </View>

          {!remote.donateEps ? <Notice tone="info" text="অনলাইন ডোনেশন এখন বন্ধ আছে। কিছুক্ষণ পরে আবার দেখুন।" /> : null}
          {online === false ? <Notice tone="info" icon="lock" text="ডোনেশন করতে আগে Google দিয়ে লগইন করুন (সেটিং → অ্যাকাউন্ট)।" /> : null}

          <View style={st.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={st.label}>পরিমাণ বেছে নিন</Text>
              {valid ? <Text style={st.chosen}>{taka(Number(value))}</Text> : null}
            </View>
            <View style={st.presets}>
              {PRESETS.map((p) => {
                const on = !custom && amount === p;
                return (
                  <Pressable key={p} onPress={() => { setAmount(p); setCustom(''); }} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[st.preset, on && st.presetOn]}>
                    <Text style={[st.presetText, on && { color: C.white }]}>{taka(Number(p))}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={[st.customBox, !!custom && { borderColor: C.blue }]}>
              <Text style={st.taka}>৳</Text>
              <TextInput value={custom} onChangeText={(t) => setCustom(t.replace(/[^0-9০-৯]/g, '').slice(0, 7))} placeholder="অন্য পরিমাণ লিখুন" placeholderTextColor="#8AA3B2" keyboardType="number-pad" style={st.customInput} accessibilityLabel="অন্য পরিমাণ" />
            </View>
            {custom && !valid ? <Text style={st.err}>১০ থেকে ৫,০০,০০০ টাকার মধ্যে লিখুন</Text> : null}
          </View>

          <View style={st.card}>
            <Text style={st.label}>আপনার তথ্য (ঐচ্ছিক)</Text>
            {!anon ? <TextInput value={name} onChangeText={(t) => setName(t.slice(0, 80))} placeholder="নাম" placeholderTextColor="#8AA3B2" style={s.input} /> : null}
            <TextInput value={phone} onChangeText={(t) => setPhone(t.slice(0, 16))} placeholder="মোবাইল নম্বর" placeholderTextColor="#8AA3B2" keyboardType="phone-pad" style={s.input} />
            <TextInput value={message} onChangeText={(t) => setMessage(t.slice(0, 200))} placeholder="শুভেচ্ছা বা দোয়ার কথা" placeholderTextColor="#8AA3B2" multiline style={[s.input, { height: 72, textAlignVertical: 'top', paddingTop: 10 }]} />
            <Pressable onPress={() => setAnon((x) => !x)} accessibilityRole="checkbox" accessibilityState={{ checked: anon }} style={st.anonRow}>
              <View style={[st.check, anon && st.checkOn]}>{anon ? <Icon name="check" size={13} width={3} color={C.white} /> : null}</View>
              <Text style={st.anonText}>নাম গোপন রাখুন</Text>
            </Pressable>
          </View>

          <RNImage source={EPS_FOOTER} resizeMode="contain" style={st.footer} accessibilityLabel="EPS দিয়ে বিকাশ, নগদ, রকেট, কার্ডসহ নানা মাধ্যমে পেমেন্ট" />
          <View style={st.secure}>
            <Icon name="lock" size={14} width={2} color="#15803D" />
            <Text style={st.secureText}>পেমেন্ট হয় EPS-এর নিরাপদ পাতায়। আপনার কার্ড, পিন বা OTP অ্যাপ কখনো দেখে না; টাকার অঙ্ক সার্ভারে যাচাই হয়।</Text>
          </View>
          {result ? (
            <Notice
              tone={result.status === 'failed' ? 'error' : result.status === 'cancelled' ? 'info' : 'warn'}
              text={result.status === 'cancelled' ? 'পেমেন্ট বাতিল করা হয়েছে। চাইলে আবার চেষ্টা করুন।' : result.status === 'failed' ? 'পেমেন্ট সফল হয়নি। আবার চেষ্টা করুন।' : 'পেমেন্টের ফল এখনো আসেনি। কিছুক্ষণ পরে আবার দেখুন।'}
            />
          ) : null}
          {error ? <Notice tone="error" text={error} /> : null}
        </ScrollView>
      </Rise>
      <BottomBar>
        <Btn
          icon="heart"
          loading={busy}
          title={busy ? 'পেমেন্ট পাতা খোলা হচ্ছে…' : (d.button || 'ডোনেট করুন') + (valid ? ' · ' + taka(Number(value)) : '')}
          disabled={!valid || !remote.donateEps || online === false}
          onPress={pay}
          style={{ backgroundColor: '#E11D48' }}
        />
      </BottomBar>
    </View>
  );
}

const st = StyleSheet.create({
  hero: { borderRadius: 22, backgroundColor: C.navy, overflow: 'hidden' },
  heroImg: { width: '100%', height: 170 },
  heart: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#E11D48', alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.h7, fontSize: 22, color: C.white, lineHeight: 30 },
  body: { fontFamily: F.b4, fontSize: 15, color: C.onNavy, lineHeight: 24 },
  card: { gap: 12, padding: 16, borderRadius: 20, backgroundColor: C.white, borderWidth: 1, borderColor: 'rgba(11,36,52,0.06)', ...SH.card },
  label: { fontFamily: F.h6, fontSize: 15, color: C.navy },
  chosen: { fontFamily: F.h7, fontSize: 16, color: '#E11D48' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: { flexGrow: 1, minWidth: '30%', height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.white },
  presetOn: { backgroundColor: '#E11D48', borderColor: '#E11D48' },
  presetText: { fontFamily: F.h6, fontSize: 17, color: C.navy },
  customBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, borderWidth: 1.5, borderColor: C.line, paddingHorizontal: 14 },
  taka: { fontFamily: F.h7, fontSize: 20, color: C.muted },
  customInput: { flex: 1, height: 50, fontFamily: F.h6, fontSize: 18, color: C.navy },
  err: { fontFamily: F.b5, fontSize: 12, color: '#DC2626' },
  anonRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36 },
  check: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: C.blue, borderColor: C.blue },
  anonText: { fontFamily: F.b5, fontSize: 14, color: C.navy },
  footer: { width: '100%', height: 64 },
  secure: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 14, backgroundColor: '#F0FDF4' },
  secureText: { flex: 1, fontFamily: F.b4, fontSize: 12.5, lineHeight: 19, color: '#166534' },
  heartBig: { width: 110, height: 110, borderRadius: 55, backgroundColor: '#E11D48', alignItems: 'center', justifyContent: 'center', marginTop: 30 },
  thanksTitle: { fontFamily: F.h7, fontSize: 26, color: C.navy },
  receipt: { alignItems: 'center', gap: 4, padding: 16, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.line, backgroundColor: C.white, alignSelf: 'stretch' },
  receiptAmt: { fontFamily: F.h7, fontSize: 30, color: C.navy },
});
