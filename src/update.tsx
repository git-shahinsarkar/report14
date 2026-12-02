import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { supabase } from './auth';
import { bn } from './bn';
import { Icon } from './icons';
import { AppUpdate, useRemote } from './remote';
import { C, F } from './theme';

/**
 * অ্যাপ আপডেট।
 * অ্যাডমিন প্যানেলের "অ্যাপ আপডেট" অংশে নতুন সংস্করণ প্রকাশ করলে:
 *  • প্রকাশের দিন (১ম দিন) সার্ভার থেকে পুশ যায়, আর অ্যাডমিনের ঠিক করা দিনগুলোতে (যেমন ১ম ও ৩য় দিন) অ্যাপের ভেতরে
 *    জানালা ওঠে ও ফোনে নোটিফিকেশন আসে — তখন "পরে" চাপা যায়।
 *  • অ্যাডমিনের ঠিক করা শেষ দিন (যেমন ৫ম দিন) থেকে জানালায় "পরে" থাকে না: যতবার অ্যাপ খুলবেন ততবার জানালা,
 *    আপডেট না করা পর্যন্ত অ্যাপ চালানো যায় না। "ন্যূনতম সংস্করণ"-এর চেয়ে পুরনো হলেও একই।
 *  • ফোনের সংস্করণ সার্ভারে জমা হয় (লগইন থাকলে), তাই অ্যাডমিন দেখতে পান কে আপডেট করেছেন।
 */
export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
const SEEN_KEY = 'update_seen';
const SCHED_KEY = 'update_sched';
const PING_KEY = 'version_ping';
const DAY = 864e5;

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

/** বাংলাদেশ সময়ে দিনের শুরু (প্রকাশের দিন = ১ম দিন গোনার জন্য) */
const bdDay = (t: number) => Math.floor((t + 6 * 36e5) / DAY);

export type UpdateInfo = {
  u: AppUpdate | null;
  /** নতুন সংস্করণ আছে আর নামানোর লিংক আছে */
  due: boolean;
  url: string;
  /** প্রকাশের কত নম্বর দিন (১ = প্রকাশের দিন) */
  day: number;
  /** আর "পরে" নেই — আপডেট ছাড়া অ্যাপ চলবে না */
  forced: boolean;
  /** শেষ দিন (force) আসতে আর কত দিন; ০ = আজ থেকেই / নেই */
  daysLeft: number;
};

export function updateInfo(u: AppUpdate | null, now = Date.now()): UpdateInfo {
  const url = u ? (Platform.OS === 'ios' ? u.ios : u.android) : '';
  const due = !!u && !!url && older(APP_VERSION, u.latest);
  const at = u?.at ? Date.parse(u.at) : NaN;
  const day = Number.isFinite(at) ? Math.max(1, bdDay(now) - bdDay(at) + 1) : 1;
  const byMin = !!u && !!u.min && older(APP_VERSION, u.min);
  const byDay = due && !!u && u.force > 0 && Number.isFinite(at) && day >= u.force;
  const daysLeft = due && u && u.force > 0 && Number.isFinite(at) ? Math.max(0, u.force - day) : 0;
  return { u, due, url, day, forced: due && (byMin || byDay), daysLeft };
}

export function useUpdate(): UpdateInfo {
  const remote = useRemote();
  return updateInfo(remote.update);
}

export function openStore(url: string) {
  if (url) Linking.openURL(url).catch(() => {});
}

/**
 * ফোনের নিজের নির্ধারিত নোটিফিকেশন: মনে করানোর দিনগুলো ও শেষ দিনের সকাল ১০টায়।
 * অ্যাপ বন্ধ থাকলেও আসে; আপডেট হয়ে গেলে বা অ্যাডমিন বদলালে পুরনোগুলো মুছে নতুন করে বসে।
 */
async function scheduleReminders(info: UpdateInfo): Promise<void> {
  if (Platform.OS === 'web') return;
  const u = info.u;
  const sig = info.due && u ? [u.latest, u.at, u.remind.join(','), u.force].join('|') : '';
  const prev = await AsyncStorage.getItem(SCHED_KEY).catch(() => null);
  if (prev === sig) return;
  const old = prev ? (JSON.parse((await AsyncStorage.getItem(SCHED_KEY + ':ids').catch(() => null)) ?? '[]') as string[]) : [];
  await Promise.all(old.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})));
  const ids: string[] = [];
  const at = u?.at ? Date.parse(u.at) : NaN;
  if (sig && u && Number.isFinite(at)) {
    const start = (bdDay(at) * DAY) - 6 * 36e5; // প্রকাশের দিনের রাত ১২টা (বাংলাদেশ সময়)
    const days = [...u.remind, ...(u.force > 0 ? [u.force] : [])];
    for (const d of [...new Set(days)]) {
      const when = start + (d - 1) * DAY + 10 * 36e5; // সেই দিনের সকাল ১০টা
      if (when <= Date.now() + 60_000) continue;
      const last = u.force > 0 && d >= u.force;
      try {
        const id = await Notifications.scheduleNotificationAsync({
          content: {
            title: last ? 'আজ থেকে আপডেট জরুরি' : 'নতুন সংস্করণ ' + u.latest + ' এসেছে',
            body: last ? 'আপডেট না করলে অ্যাপ চালানো যাবে না। এখনই আপডেট করুন — আপনার রিপোর্ট ফোনেই থাকবে।' : 'নতুন সুবিধা পেতে অ্যাপটি আপডেট করে নিন।',
            data: { action: 'update' },
            sound: 'default',
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(when), channelId: 'default' },
        });
        ids.push(id);
      } catch {
        /* অনুমতি না থাকলে বাদ */
      }
    }
  }
  await AsyncStorage.multiSet([[SCHED_KEY, sig], [SCHED_KEY + ':ids', JSON.stringify(ids)]]).catch(() => {});
}

/** এই ফোনের সংস্করণ সার্ভারে জানায় (দিনে একবার; লগইন থাকলে) — অ্যাডমিন দেখেন কে আপডেট করেছেন */
export async function pingVersion(): Promise<void> {
  if (!supabase || Platform.OS === 'web') return;
  const today = String(bdDay(Date.now())) + ':' + APP_VERSION;
  if ((await AsyncStorage.getItem(PING_KEY).catch(() => null)) === today) return;
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  const { error } = await supabase.rpc('app_seen_ping', { p_version: APP_VERSION, p_platform: Platform.OS === 'ios' ? 'ios' : 'android' });
  if (!error) await AsyncStorage.setItem(PING_KEY, today).catch(() => {});
}

export function UpdatePrompt() {
  const info = useUpdate();
  const { u, due, forced, day } = info;
  const [show, setShow] = useState(false);
  useEffect(() => {
    scheduleReminders(info).catch(() => {});
    if (!due || !u) return setShow(false);
    if (forced) return setShow(true);
    // প্রথমবার জানার দিন, আর অ্যাডমিনের ঠিক করা মনে করানোর দিনে (দিনে একবার)
    AsyncStorage.getItem(SEEN_KEY)
      .then((raw) => {
        const j = raw ? JSON.parse(raw) : null;
        const first = !j || j.v !== u.latest;
        const remindToday = u.remind.includes(day) && (!j || j.d !== day);
        setShow(first || remindToday);
      })
      .catch(() => setShow(true));
  }, [due, forced, u, day]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!show || !u) return null;
  const later = () => {
    setShow(false);
    AsyncStorage.setItem(SEEN_KEY, JSON.stringify({ v: u.latest, d: day })).catch(() => {});
  };
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={forced ? () => {} : later}>
      <View style={st.back}>
        <View style={st.box} accessibilityViewIsModal>
          <UpdateBody info={info} onLater={forced ? undefined : later} />
        </View>
      </View>
    </Modal>
  );
}

/** ইনবক্স ও হোমের ছোট কার্ড: নতুন সংস্করণ থাকলে, চাপলে সরাসরি নামানোর পাতা */
export function UpdateCard({ compact }: { compact?: boolean }) {
  const info = useUpdate();
  if (!info.due || !info.u) return null;
  const sub = info.forced ? 'আপডেট না করলে অ্যাপ চলবে না' : info.daysLeft > 0 ? bn(info.daysLeft) + ' দিনের মধ্যে আপডেট করুন' : 'চাপ দিয়ে এখনই আপডেট করুন';
  return (
    <Pressable onPress={() => openStore(info.url)} accessibilityRole="button" accessibilityLabel={'নতুন সংস্করণ ' + info.u.latest + '। ' + sub} style={({ pressed }) => [st.card, info.forced && { borderColor: '#F87171' }, pressed && { opacity: 0.9 }]}>
      <View style={[st.cardIcon, info.forced && { backgroundColor: '#B91C1C' }]}>
        <Icon name="refresh" size={20} width={2.2} color="#FFFFFF" />
        <View style={st.cardDot} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.cardTitle} numberOfLines={1}>নতুন সংস্করণ {info.u.latest} এসেছে</Text>
        <Text style={[st.cardSub, info.forced && { color: C.red }]} numberOfLines={compact ? 1 : 2}>{sub}</Text>
      </View>
      <View style={st.cardBtn}>
        <Text style={st.cardBtnText}>আপডেট</Text>
      </View>
    </Pressable>
  );
}

/** জানালা ও সেটিংয়ের "অ্যাপ আপডেট" পাতার একই ভেতরের অংশ */
export function UpdateBody({ info, onLater }: { info: UpdateInfo; onLater?: () => void }) {
  const { u, forced, url, daysLeft } = info;
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(spin, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(spin, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [spin]);
  if (!u) return null;
  return (
    <>
      <View style={st.glow} />
      <Animated.View style={[st.icon, forced && { backgroundColor: '#B91C1C' }, { transform: [{ scale: spin.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] }]}>
        <Icon name={forced ? 'lock' : 'sparkle'} size={30} width={2} color="#FFFFFF" />
      </Animated.View>
      <Text style={st.title}>{forced ? 'আপডেট করা জরুরি' : 'নতুন সংস্করণ এসেছে'}</Text>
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
      {forced ? (
        <Text style={st.force}>এই সংস্করণটি আর চালানো যাবে না। চালিয়ে যেতে আপডেট করুন — আপনার রিপোর্ট ফোনেই থাকবে।</Text>
      ) : daysLeft > 0 ? (
        <Text style={st.soon}>{bn(daysLeft)} দিন পর থেকে আপডেট ছাড়া অ্যাপ চালানো যাবে না</Text>
      ) : null}
      <Pressable onPress={() => openStore(url)} accessibilityRole="button" style={({ pressed }) => [st.primary, pressed && { opacity: 0.9 }]}>
        <Icon name="refresh" size={18} width={2.4} color="#FFFFFF" />
        <Text style={st.primaryText}>এখনই আপডেট করুন</Text>
      </Pressable>
      {onLater ? (
        <Pressable onPress={onLater} accessibilityRole="button" style={st.later}>
          <Text style={st.laterText}>পরে</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const st = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: C.white, borderWidth: 1.5, borderColor: C.infoLine },
  cardIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#0A6A94', alignItems: 'center', justifyContent: 'center' },
  cardDot: { position: 'absolute', top: -3, right: -3, width: 12, height: 12, borderRadius: 6, backgroundColor: '#E11D2E', borderWidth: 2, borderColor: C.white },
  cardTitle: { fontFamily: F.h6, fontSize: 15, color: C.navy },
  cardSub: { fontFamily: F.b4, fontSize: 13, color: C.muted },
  cardBtn: { paddingHorizontal: 14, height: 36, borderRadius: 12, backgroundColor: C.sky100, justifyContent: 'center' },
  cardBtnText: { fontFamily: F.b6, fontSize: 13, color: C.blue },
  back: { flex: 1, backgroundColor: 'rgba(11,36,52,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  box: { width: '100%', maxWidth: 420, borderRadius: 26, backgroundColor: C.white, padding: 22, alignItems: 'center', gap: 10, overflow: 'hidden' },
  glow: { position: 'absolute', top: -120, width: 300, height: 220, borderRadius: 150, backgroundColor: C.sky100 },
  icon: { width: 70, height: 70, borderRadius: 35, backgroundColor: '#0A6A94', alignItems: 'center', justifyContent: 'center', marginTop: 6, shadowColor: '#0A6A94', shadowOpacity: 0.4, shadowRadius: 14, elevation: 6 },
  title: { fontFamily: F.h7, fontSize: 22, color: C.navy, textAlign: 'center' },
  ver: { fontFamily: F.b5, fontSize: 14, color: C.muted },
  notes: { alignSelf: 'stretch', gap: 6, padding: 12, borderRadius: 14, backgroundColor: C.ground },
  bullet: { fontFamily: F.h6, color: C.blue },
  note: { flex: 1, fontFamily: F.b4, fontSize: 14, lineHeight: 21, color: C.navy },
  force: { fontFamily: F.b5, fontSize: 13, lineHeight: 20, color: C.red, textAlign: 'center' },
  soon: { fontFamily: F.b5, fontSize: 13, lineHeight: 20, color: C.amberText, textAlign: 'center' },
  primary: { alignSelf: 'stretch', flexDirection: 'row', gap: 8, height: 52, borderRadius: 16, backgroundColor: '#0B2434', alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  primaryText: { fontFamily: F.b6, fontSize: 16, color: '#FFFFFF' },
  later: { height: 44, paddingHorizontal: 20, justifyContent: 'center' },
  laterText: { fontFamily: F.b6, fontSize: 15, color: C.muted },
});
