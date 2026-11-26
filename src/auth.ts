import './secure';
import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import * as WebBrowser from 'expo-web-browser';
import { DRIVE_BACKUP, SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import * as BackgroundTask from 'expo-background-task';
import { Platform } from 'react-native';
import { secureDelete, secureSet, secureStorage } from './secure';

/** config.ts-এ Supabase-এর মান বসানো আছে কি না (ঠিকানা অবশ্যই https) */
export const authConfigured = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(SUPABASE_URL) && SUPABASE_ANON_KEY.length > 0;

export const supabase = authConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        // লগইনের টোকেন ফোনের সুরক্ষিত ভাণ্ডারে (Keystore / Keychain) থাকে
        storage: secureStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        // PKCE: ব্রাউজার থেকে অ্যাপে শুধু একবার-ব্যবহারযোগ্য একটি কোড ফেরে, টোকেন নয়।
        // অন্য কোনো অ্যাপ সেই কোড ধরে ফেললেও এই ফোনে রাখা গোপন মান ছাড়া তা কাজে লাগাতে পারে না।
        flowType: 'pkce',
      },
    })
  : null;

/** app.json-এর "scheme"-এর সঙ্গে মিলতে হবে; Supabase-এর Redirect URLs-এও এটি যোগ করতে হয় */
const REDIRECT = 'reportapp://auth';

/** Google Drive-এর টোকেন সুরক্ষিত ভাণ্ডারে এই নামে থাকে: { t: টোকেন, at: কখন পাওয়া } — প্রায় এক ঘণ্টা চলে */
export const DRIVE_TOKEN_KEY = 'drive_token';
/**
 * Drive-এর দীর্ঘমেয়াদি refresh token (শুধু এই ফোনের সুরক্ষিত ভাণ্ডারে)।
 * এটি দিয়ে নিজের সার্ভারের drive-token ফাংশন নতুন টোকেন আনে, তাই প্রতিদিনের ব্যাকআপে আবার লগইন লাগে না।
 * Google-এর গোপন চাবি (client secret) কখনো অ্যাপে থাকে না, শুধু সেই ফাংশনে।
 */
export const DRIVE_REFRESH_KEY = 'drive_refresh';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

/** Google দিয়ে লগইন (নতুন হলে একই ধাপে অ্যাকাউন্ট খোলে): ব্রাউজারে খুলে অ্যাপে ফিরে আসে। সফল হলে null */
export async function googleLogin(): Promise<string | null> {
  if (!supabase) return 'লগইনের সার্ভার এখনো যুক্ত করা হয়নি।';
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: REDIRECT,
      skipBrowserRedirect: true,
      scopes: DRIVE_BACKUP ? DRIVE_SCOPE : undefined,
      // offline + consent: Google একবার refresh token দেয়, যাতে রাতের ব্যাকআপ নিজে থেকে চলে
      queryParams: DRIVE_BACKUP ? { access_type: 'offline', prompt: 'consent' } : undefined,
    },
  });
  // লগইনের পাতা অবশ্যই আমাদের নিজের সার্ভারের হতে হবে
  if (error || !data.url || !data.url.startsWith(SUPABASE_URL + '/')) return 'লগইন শুরু করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।';
  const result = await WebBrowser.openAuthSessionAsync(data.url, REDIRECT);
  if (result.type !== 'success' || !result.url.startsWith(REDIRECT)) return 'লগইন বাতিল হয়েছে।';
  const code = /[?&]code=([^&#]+)/.exec(result.url)?.[1];
  if (!code) return 'লগইন সম্পূর্ণ হয়নি।';
  const done = await supabase.auth.exchangeCodeForSession(decodeURIComponent(code));
  if (done.error || !done.data.session) return 'লগইন সম্পূর্ণ হয়নি।';
  const driveToken = done.data.session.provider_token;
  if (DRIVE_BACKUP && driveToken) {
    await secureSet(DRIVE_TOKEN_KEY, JSON.stringify({ t: driveToken, at: Date.now() })).catch(() => {});
  }
  const refresh = done.data.session.provider_refresh_token;
  if (DRIVE_BACKUP && typeof refresh === 'string' && refresh.length >= 20 && refresh.length <= 512) {
    await secureSet(DRIVE_REFRESH_KEY, refresh).catch(() => {});
  }
  return null;
}

export async function hasSession(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.getSession();
  return data.session != null;
}

/** লগইন করা অ্যাকাউন্টের ই-মেইল ও id; লগইন না থাকলে null */
export async function currentUser(): Promise<{ id: string; email: string } | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const u = data.session?.user;
  return u ? { id: u.id, email: u.email ?? '' } : null;
}

/** লগআউট: এই অ্যাকাউন্টের সব ফোনের সেশন সার্ভারে বাতিল হয়, আর এই ফোনের টোকেন মুছে যায় */
export async function signOut(): Promise<void> {
  await secureDelete(DRIVE_TOKEN_KEY);
  await secureDelete(DRIVE_REFRESH_KEY);
  // দৈনিক ব্যাকআপের পেছনের কাজ বন্ধ (drive.ts-এর BACKUP_TASK)
  if (Platform.OS !== 'web') await BackgroundTask.unregisterTaskAsync('drive-daily-backup').catch(() => {});
  await supabase?.auth.signOut();
}
