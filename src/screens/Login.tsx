import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authConfigured, googleLogin } from '../auth';
import { phoneIsEmpty, restoreNow } from '../drive';
import { Icon } from '../icons';
import { keep } from '../palette';
import { BRAND, PentagonBackdrop } from '../pentagon';
import { Logo } from '../logo';
import { useStore } from '../store';
import { C, F } from '../theme';
import { Btn, Notice } from '../ui';
import { Dots } from './Onboarding';

/** Google-এর চার রঙের "G" চিহ্ন (রং বদলায় না — ডার্ক মোডেও একই) */
function GoogleG({ size = 22 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path fill={keep('#FFC107')} d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <Path fill={keep('#FF3D00')} d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <Path fill={keep('#4CAF50')} d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <Path fill={keep('#1976D2')} d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </Svg>
  );
}

/** লোগো আলতো করে ভেসে ওঠে, তারপর ধীরে ওঠানামা করে */
function useEnter(delay: number) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 650, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [a, delay]);
  return { opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] };
}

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

  const float = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(float, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(float, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [float]);
  const e1 = useEnter(80);
  const e2 = useEnter(260);
  const e3 = useEnter(420);

  return (
    <View style={{ flex: 1, backgroundColor: BRAND.navy }}>
      <PentagonBackdrop strength={0.9} />
      <ScrollView contentContainerStyle={[st.body, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 26 }]} bounces={false}>
        <Animated.View style={[st.top, e1]}>
          <Animated.View style={[st.logoRing, { transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) }] }]}>
            <Logo size={96} radius={28} />
          </Animated.View>
          <Text style={st.appName}>ব্যক্তিগত রিপোর্ট</Text>
          <Text style={st.tagline}>প্রতিদিনের আমল ও কাজের হিসাব — এক জায়গায়</Text>
        </Animated.View>

        <Animated.View style={[{ gap: 14 }, e2]}>
          <Text style={st.welcome}>স্বাগতম</Text>
          <Text style={st.lead}>চালিয়ে যেতে আপনার Google অ্যাকাউন্ট বেছে নিন। নতুন হলে নিজে থেকেই অ্যাকাউন্ট খুলে যাবে।</Text>
          {message ? <Notice text={message} /> : null}
          <Pressable
            onPress={login}
            disabled={busy !== '' || !authConfigured}
            accessibilityRole="button"
            accessibilityLabel="Google দিয়ে চালিয়ে যান"
            style={({ pressed }) => [st.google, pressed && { transform: [{ scale: 0.98 }] }, busy !== '' && { opacity: 0.9 }, !authConfigured && { opacity: 0.45 }]}
          >
            <View style={st.gIcon}>{busy !== '' ? <ActivityIndicator color={keep('#1976D2')} /> : <GoogleG size={24} />}</View>
            <Text style={st.googleText} numberOfLines={1}>
              {busy === 'login' ? 'Google খোলা হচ্ছে…' : busy === 'restore' ? 'আগের রিপোর্ট ফিরিয়ে আনা হচ্ছে…' : 'Google দিয়ে চালিয়ে যান'}
            </Text>
          </Pressable>
          {!authConfigured ? (
            <View style={st.notice}>
              <Text style={st.noticeText}>সার্ভারের ঠিকানা এখনো বসানো হয়নি (src/config.ts-এর SUPABASE_URL), তাই লগইন এখন বন্ধ।</Text>
              <Btn kind="outline" title="লগইন ছাড়া চালিয়ে যান" onPress={onGuest} />
            </View>
          ) : null}
        </Animated.View>

        <Animated.View style={[{ gap: 14, alignItems: 'center' }, e3]}>
          <View style={st.safe}>
            <Icon name="shield" size={15} width={2.2} color={BRAND.sky} />
            <Text style={st.small}>অ্যাপ আপনার Google পাসওয়ার্ড দেখতে পায় না</Text>
          </View>
          {firstRun ? <Dots on={2} /> : null}
        </Animated.View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  body: { flexGrow: 1, paddingHorizontal: 24, gap: 28, justifyContent: 'space-between' },
  top: { alignItems: 'center', gap: 10, marginTop: 28 },
  logoRing: { padding: 10, borderRadius: 38, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' },
  appName: { fontFamily: F.h7, fontSize: 30, color: BRAND.ink, lineHeight: 40, marginTop: 10 },
  tagline: { fontFamily: F.b4, fontSize: 15, color: BRAND.sub, lineHeight: 23, textAlign: 'center' },
  welcome: { fontFamily: F.h7, fontSize: 24, color: BRAND.ink, lineHeight: 32 },
  lead: { fontFamily: F.b4, fontSize: 15, color: BRAND.sub, lineHeight: 23, marginTop: -6 },
  google: { height: 60, borderRadius: 20, backgroundColor: keep('#FFFFFF'), flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 12, marginTop: 4, elevation: 8, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  gIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: keep('#F1F5F9'), alignItems: 'center', justifyContent: 'center' },
  googleText: { flex: 1, fontFamily: F.b6, fontSize: 16.5, color: keep('#1F2937'), textAlign: 'center', marginRight: 52 },
  safe: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  small: { fontFamily: F.b5, fontSize: 12.5, color: BRAND.soft },
  notice: { gap: 10, backgroundColor: C.white, borderRadius: 18, padding: 14 },
  noticeText: { fontFamily: F.b4, fontSize: 14, color: C.navy, lineHeight: 22 },
});
