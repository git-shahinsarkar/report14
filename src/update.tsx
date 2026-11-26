import React, { useEffect, useState } from 'react';
import { Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Icon } from './icons';
import { useRemote } from './remote';
import { C, F } from './theme';

/**
 * নতুন সংস্করণের জানালা। অ্যাডমিন প্যানেলের "অ্যাপ আপডেট" অংশে সর্বশেষ সংস্করণ, ন্যূনতম সংস্করণ, ডাউনলোডের ঠিকানা
 * (Play Store / App Store / APK) আর কী নতুন তা লিখলে সব ফোনে এটি ওঠে।
 *  • ফোনের সংস্করণ "সর্বশেষ"-এর চেয়ে পুরনো → "পরে" চাপা যায় (একই সংস্করণের জন্য দিনে একবার মনে করায়)
 *  • "ন্যূনতম"-এর চেয়েও পুরনো → আপডেট না করে অ্যাপ চালানো যায় না (নিরাপত্তার জরুরি আপডেটে কাজে লাগে)
 */
export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
const SNOOZE_KEY = 'update_snooze';

/** "1.2.10" > "1.2.9" — অঙ্ক ধরে তুলনা */
export function older(a: string, b: string): boolean {
  const x = a.split('.').map((n) => parseInt(n, 10) || 0);
  const y = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d < 0;
  }
  return false;
}

export function UpdatePrompt() {
  const remote = useRemote();
  const u = remote.update;
  const url = u ? (Platform.OS === 'ios' ? u.ios : u.android) : '';
  const force = !!u && !!u.min && older(APP_VERSION, u.min);
  const due = !!u && !!url && older(APP_VERSION, u.latest);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!due || !u) return setShow(false);
    if (force) return setShow(true);
    AsyncStorage.getItem(SNOOZE_KEY)
      .then((raw) => {
        const j = raw ? JSON.parse(raw) : null;
        setShow(!(j && j.v === u.latest && Date.now() - Number(j.at) < 864e5));
      })
      .catch(() => setShow(true));
  }, [due, force, u]);
  if (!show || !u) return null;
  const later = () => {
    setShow(false);
    AsyncStorage.setItem(SNOOZE_KEY, JSON.stringify({ v: u.latest, at: Date.now() })).catch(() => {});
  };
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={force ? () => {} : later}>
      <View style={st.back}>
        <View style={st.box} accessibilityViewIsModal>
          <View style={st.glow} />
          <View style={st.icon}>
            <Icon name="sparkle" size={30} width={2} color={C.white} />
          </View>
          <Text style={st.title}>{force ? 'আপডেট করা জরুরি' : 'নতুন সংস্করণ এসেছে'}</Text>
          <Text style={st.ver}>
            {APP_VERSION} → <Text style={{ color: C.blue, fontFamily: F.h6 }}>{u.latest}</Text>
          </Text>
          {u.notes ? (
            <View style={st.notes}>
              {u.notes.split('\n').filter((l) => l.trim()).slice(0, 8).map((l, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
                  <Text style={st.bullet}>•</Text>
                  <Text style={st.note}>{l.replace(/^[-•*]\s*/, '')}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {force ? <Text style={st.force}>এই সংস্করণটি আর চালানো যাবে না। চালিয়ে যেতে আপডেট করুন — আপনার রিপোর্ট ফোনেই থাকবে।</Text> : null}
          <Pressable onPress={() => Linking.openURL(url).catch(() => {})} accessibilityRole="button" style={({ pressed }) => [st.primary, pressed && { opacity: 0.9 }]}>
            <Icon name="refresh" size={18} width={2.4} color={C.white} />
            <Text style={st.primaryText}>এখনই আপডেট করুন</Text>
          </Pressable>
          {!force ? (
            <Pressable onPress={later} accessibilityRole="button" style={st.later}>
              <Text style={st.laterText}>পরে</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(11,36,52,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  box: { width: '100%', maxWidth: 420, borderRadius: 26, backgroundColor: C.white, padding: 22, alignItems: 'center', gap: 10, overflow: 'hidden' },
  glow: { position: 'absolute', top: -120, width: 300, height: 220, borderRadius: 150, backgroundColor: C.sky100 },
  icon: { width: 70, height: 70, borderRadius: 35, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center', marginTop: 6, shadowColor: C.blue, shadowOpacity: 0.4, shadowRadius: 14, elevation: 6 },
  title: { fontFamily: F.h7, fontSize: 22, color: C.navy, textAlign: 'center' },
  ver: { fontFamily: F.b5, fontSize: 14, color: C.muted },
  notes: { alignSelf: 'stretch', gap: 6, padding: 12, borderRadius: 14, backgroundColor: C.ground },
  bullet: { fontFamily: F.h6, color: C.blue },
  note: { flex: 1, fontFamily: F.b4, fontSize: 14, lineHeight: 21, color: C.navy },
  force: { fontFamily: F.b5, fontSize: 13, lineHeight: 20, color: '#B91C1C', textAlign: 'center' },
  primary: { alignSelf: 'stretch', flexDirection: 'row', gap: 8, height: 52, borderRadius: 16, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  primaryText: { fontFamily: F.b6, fontSize: 16, color: C.white },
  later: { height: 42, paddingHorizontal: 20, justifyContent: 'center' },
  laterText: { fontFamily: F.b6, fontSize: 15, color: C.muted },
});
