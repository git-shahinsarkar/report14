import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authConfigured, googleLogin } from '../auth';
import { phoneIsEmpty, restoreNow } from '../drive';
import { Icon, IconName } from '../icons';
import { Logo } from '../logo';
import { useStore } from '../store';
import { C, F } from '../theme';
import { Btn, Notice, Rise } from '../ui';
import { Dots } from './Onboarding';

const POINTS: { icon: IconName; title: string; sub: string }[] = [
  { icon: 'shield', title: 'স্থায়ী পরিচয় কোড', sub: 'ফোন বদলালেও আপনার কোড একই থাকে' },
  { icon: 'cloud', title: 'নিজের Google Drive-এ ব্যাকআপ', sub: 'নতুন ফোনে লগইন করলেই রিপোর্ট ফিরে আসে' },
  { icon: 'send', title: 'দায়িত্বশীলকে রিপোর্ট পাঠান', sub: 'দূর থেকেই সিগনেচার ও পরামর্শ পান' },
];

/**
 * লগইন ও সাইন আপ একই বোতামে: Google অ্যাকাউন্ট নতুন হলে অ্যাকাউন্ট খুলে যায়।
 * onDone: সফল লগইনের পর। onGuest: সার্ভার যুক্ত না থাকলে লগইন ছাড়া ঢোকার পথ।
 */
export default function Login({ onDone, onGuest, firstRun }: { onDone: () => void; onGuest: () => void; firstRun: boolean }) {
  const insets = useSafeAreaInsets();
  const { reload } = useStore();
  const [busy, setBusy] = useState<'' | 'login' | 'restore'>('');
  const [message, setMessage] = useState('');

  const login = async () => {
    setBusy('login');
    setMessage('');
    const error = await googleLogin();
    if (error) {
      setBusy('');
      setMessage(error);
      return;
    }
    // নতুন ফোনে আগের ব্যাকআপ থাকলে নিজে থেকেই ফিরিয়ে আনে
    try {
      if (await phoneIsEmpty()) {
        setBusy('restore');
        if (await restoreNow()) await reload();
      }
    } catch {
      // ব্যাকআপ না পেলেও লগইন চলবে; সেটিং থেকে পরে ফেরানো যায়
    }
    setBusy('');
    onDone();
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.navy }}>
      {/* পেছনের নরম আলো */}
      <View pointerEvents="none" style={[st.glow, { top: -120, right: -90, backgroundColor: C.blue }]} />
      <View pointerEvents="none" style={[st.glow, { bottom: -150, left: -110, backgroundColor: C.sky, opacity: 0.1 }]} />
      <Rise>
        <ScrollView contentContainerStyle={[st.body, { paddingTop: insets.top + 36, paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
          <View style={st.top}>
            <View style={st.logoRing}>
              <Logo size={92} radius={26} />
            </View>
            <Text style={st.appName}>ব্যক্তিগত রিপোর্ট</Text>
            <Text style={st.tagline}>এক ধাপে ঢুকুন। পাসওয়ার্ড মনে রাখতে হবে না।</Text>
          </View>

          <View style={st.points}>
            {POINTS.map((p) => (
              <View key={p.title} style={st.point}>
                <View style={st.pointIcon}>
                  <Icon name={p.icon} size={20} width={2} color={C.sky} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={st.pointTitle}>{p.title}</Text>
                  <Text style={st.pointSub}>{p.sub}</Text>
                </View>
              </View>
            ))}
          </View>

          <View style={{ gap: 12 }}>
            {message ? <Notice text={message} /> : null}
            <Pressable
              onPress={login}
              disabled={busy !== '' || !authConfigured}
              accessibilityRole="button"
              accessibilityLabel="Google দিয়ে চালিয়ে যান"
              style={({ pressed }) => [st.google, (pressed || busy !== '') && { opacity: 0.85 }, !authConfigured && { opacity: 0.45 }]}
            >
              {busy !== '' ? <ActivityIndicator color={C.blue} /> : <Icon name="user" size={22} width={2} color={C.blue} />}
              <Text style={st.googleText}>
                {busy === 'login' ? 'Google খোলা হচ্ছে…' : busy === 'restore' ? 'আগের রিপোর্ট ফিরিয়ে আনা হচ্ছে…' : 'Google দিয়ে চালিয়ে যান'}
              </Text>
            </Pressable>
            <Text style={st.small}>নতুন হলে এই বোতামেই অ্যাকাউন্ট খুলে যাবে। অ্যাপ আপনার Google পাসওয়ার্ড দেখতে পায় না।</Text>

            {!authConfigured ? (
              <View style={st.notice}>
                <Text style={st.noticeText}>সার্ভারের ঠিকানা এখনো বসানো হয়নি (src/config.ts-এর SUPABASE_URL), তাই লগইন এখন বন্ধ।</Text>
                <Btn kind="outline" title="লগইন ছাড়া চালিয়ে যান" onPress={onGuest} />
              </View>
            ) : null}
          </View>

          {firstRun ? <Dots on={2} /> : null}
        </ScrollView>
      </Rise>
    </View>
  );
}

const st = StyleSheet.create({
  glow: { position: 'absolute', width: 340, height: 340, borderRadius: 170, opacity: 0.22 },
  body: { flexGrow: 1, paddingHorizontal: 22, gap: 26, justifyContent: 'space-between' },
  top: { alignItems: 'center', gap: 10 },
  logoRing: { padding: 8, borderRadius: 34, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  appName: { fontFamily: F.h7, fontSize: 28, color: C.white, lineHeight: 38, marginTop: 6 },
  tagline: { fontFamily: F.b4, fontSize: 15, color: C.onNavy, lineHeight: 23, textAlign: 'center' },
  points: { backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', borderRadius: 24, padding: 16, gap: 16 },
  point: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pointIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: 'rgba(0,181,241,0.14)', alignItems: 'center', justifyContent: 'center' },
  pointTitle: { fontFamily: F.b6, fontSize: 15, color: C.white, lineHeight: 22 },
  pointSub: { fontFamily: F.b4, fontSize: 13, color: C.onNavy, lineHeight: 19 },
  google: { height: 58, borderRadius: 18, backgroundColor: C.white, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  googleText: { fontFamily: F.b6, fontSize: 16, color: C.navy },
  small: { fontFamily: F.b4, fontSize: 13, color: C.onNavy, lineHeight: 20, textAlign: 'center' },
  notice: { gap: 10, backgroundColor: C.white, borderRadius: 18, padding: 14 },
  noticeText: { fontFamily: F.b4, fontSize: 14, color: C.navy, lineHeight: 22 },
});
