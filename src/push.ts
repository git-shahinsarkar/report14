import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { supabase } from './auth';
import type { Route } from './nav';

/**
 * পুশ নোটিফিকেশন: ফোনের অনুমতি নিয়ে Expo টোকেন সার্ভারে (register_push_token) জমা দেয়।
 * চালু/বন্ধ ফোনের নিজের নোটিফিকেশন সেটিং থেকে হয় (অ্যাপের ভেতরে আলাদা ঘর নেই)।
 * নোটিফিকেশনে চাপলে ড্যাশবোর্ডে বাছাই করা জায়গায় নেয় (শপ, পণ্য, ক্যাটাগরি, ওয়েবসাইট, ডোনেশন)।
 */
const PREF = 'push_pref'; // '1' চালু, '0' বন্ধ, না থাকলে এখনো জিজ্ঞেস করা হয়নি
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export type PushState = 'on' | 'off' | 'denied' | 'unsupported' | 'unknown';

function projectId(): string | undefined {
  const c = Constants.expoConfig?.extra?.eas?.projectId ?? (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;
  return typeof c === 'string' && c ? c : undefined;
}

export async function pushPref(): Promise<'1' | '0' | null> {
  const v = await AsyncStorage.getItem(PREF);
  return v === '1' || v === '0' ? v : null;
}

async function token(): Promise<string | null> {
  if (!Device.isDevice || Platform.OS === 'web' || !projectId()) return null;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', { name: 'সাধারণ', importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 200, 120, 200], lightColor: '#F2C96B' });
  }
  const perm = await Notifications.getPermissionsAsync();
  let status = perm.status;
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return null;
  const t = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
  return t.data;
}

/** চালু/বন্ধ করা; ফল হিসেবে এখনকার অবস্থা */
export async function setPush(on: boolean): Promise<PushState> {
  if (!Device.isDevice || Platform.OS === 'web') return 'unsupported';
  if (!projectId()) return 'unsupported';
  await AsyncStorage.setItem(PREF, on ? '1' : '0');
  try {
    const t = on ? await token() : (await Notifications.getExpoPushTokenAsync({ projectId: projectId() }).catch(() => null))?.data ?? null;
    if (on && !t) return 'denied';
    if (t && supabase) {
      const { error } = await supabase.rpc('register_push_token', { p_token: t, p_platform: Platform.OS === 'ios' ? 'ios' : 'android', p_enabled: on });
      if (error) return 'unknown';
    }
    return on ? 'on' : 'off';
  } catch {
    return 'unknown';
  }
}

/**
 * অ্যাপ খোলার পর টোকেন জমা (টোকেন বদলাতে পারে); প্রথমবার হলে একবার অনুমতি চায়।
 * অ্যাপের ভেতরে চালু/বন্ধের ঘর আর নেই; কেউ না চাইলে ফোনের সেটিং → অ্যাপ → নোটিফিকেশন থেকে বন্ধ করেন।
 */
export async function syncPush(): Promise<void> {
  await setPush(true);
}

const todayKey = () => {
  const d = new Date();
  const p2 = (n: number) => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
};

/** নোটিফিকেশনের ভেতরের নির্দেশ → অ্যাপের কোন পাতা (url হলে ব্রাউজারের ঠিকানা) */
export function routeFromData(data: unknown): Route | { url: string } | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const target = typeof d.target === 'string' ? d.target : '';
  switch (d.action) {
    case 'shop':
      return { name: 'shop' };
    case 'donate':
      return { name: 'donate' };
    case 'product':
      return UUID.test(target) ? { name: 'product', id: target } : null;
    case 'category':
      return UUID.test(target) ? { name: 'shopList', cat: target } : null;
    case 'url':
      return /^https:\/\/[^\s"'<>]+$/.test(target) ? { url: target } : null;
    case 'orgmsg':
      return UUID.test(target) ? { name: 'orgMsg', id: target } : null;
    case 'report':
      return UUID.test(target) ? { name: 'review', id: target } : { name: 'inbox' };
    case 'signed':
      return { name: 'inbox' };
    case 'update':
      return { name: 'settings', section: 'update' };
    case 'quran': {
      const m = target.match(/^(\d{1,3}):(\d{1,3})$/);
      const s = m ? Number(m[1]) : 0;
      return s >= 1 && s <= 114 ? { name: 'quranRead', surah: s, ayah: Number(m?.[2]) || 1 } : { name: 'quran' };
    }
    case 'hadith':
      return /^\d{1,8}$/.test(target) ? { name: 'hadithRead', id: target } : { name: 'hadith' };
    case 'hero':
      return { name: 'hero' };
    case 'daily':
      return { name: 'daily', date: /^\d{4}-\d{2}-\d{2}$/.test(target) ? target : todayKey() };
    case 'namaz': {
      const d = new Date();
      const p2 = (n: number) => (n < 10 ? '0' + n : '' + n);
      return { name: 'daily', date: d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) };
    }
    default:
      return null;
  }
}
