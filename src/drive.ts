import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { DRIVE_REFRESH_KEY, DRIVE_TOKEN_KEY, supabase } from './auth';
import { reloadOrg } from './org';
import { cleanBackup } from './safe';
import { secureDelete, secureGet, secureSet } from './secure';
import { holdHero, reloadHero } from './hero/store';

/**
 * Google Drive ব্যাকআপ: ব্যবহারকারীর নিজের Drive-এর লুকানো "অ্যাপের ফোল্ডারে" একটিই ফাইল।
 * ফাইলটি অন্য কোনো অ্যাপ বা Drive-এর সাধারণ তালিকায় দেখা যায় না।
 * টোকেন প্রায় এক ঘণ্টা চলে; শেষ হলে refresh token দিয়ে নিজের সার্ভারের drive-token ফাংশন নতুন টোকেন আনে
 * (Google-এর গোপন চাবি শুধু সেখানে)। তাই ব্যবহারকারীর বেছে নেওয়া সময়ের দৈনিক ব্যাকআপ আবার লগইন ছাড়াই চলে।
 */
const FILE_NAME = 'report-backup.json';
const LAST_KEY = 'drive:last';
const TOKEN_LIFE = 55 * 60 * 1000;
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

/** ব্যাকআপে যা যায় না: লগইনের টোকেন ও Drive-এর নিজের তথ্য */
const skip = (key: string) => key.startsWith('sb-') || key.startsWith('drive:') || key.startsWith('supabase') || key === 'identity' || key === 'onboarded';

export class DriveError extends Error {
  /** 'token' হলে আবার Google দিয়ে ঢুকতে হবে */
  constructor(message: string, public kind: 'token' | 'other' = 'other') {
    super(message);
  }
}

/** ফোনে জমা টোকেন এখনো চলবে কি না; না চললে null */
async function savedToken(): Promise<string | null> {
  const raw = await secureGet(DRIVE_TOKEN_KEY);
  let saved: { t?: unknown; at?: unknown; life?: unknown } | null = null;
  try {
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    saved = null;
  }
  if (!saved || typeof saved.t !== 'string' || typeof saved.at !== 'number') return null;
  const life = typeof saved.life === 'number' && saved.life > 0 ? Math.min(saved.life, TOKEN_LIFE) : TOKEN_LIFE;
  return Date.now() - saved.at < life ? saved.t : null;
}

/** refresh token দিয়ে নতুন টোকেন (নিজের সার্ভারের drive-token ফাংশনের মাধ্যমে) */
async function renew(): Promise<string> {
  const refresh = await secureGet(DRIVE_REFRESH_KEY);
  if (!refresh || !supabase) throw new DriveError('Drive একবার সংযুক্ত করুন (Google দিয়ে)। এরপর আর লাগবে না।', 'token');
  // পেছনে চলার সময় লগইনের টোকেন পুরনো থাকতে পারে, তাই আগে নবায়ন
  await supabase.auth.getSession().catch(() => null);
  const { data, error } = await supabase.functions.invoke('drive-token', { body: { refresh_token: refresh } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 410) {
      // ব্যবহারকারী অনুমতি তুলে নিয়েছেন, অথবা Google Cloud-এ অ্যাপটি এখনো "Testing" অবস্থায় (৭ দিনে মেয়াদ শেষ)
      await secureDelete(DRIVE_REFRESH_KEY);
      throw new DriveError('Google-এর অনুমতির মেয়াদ শেষ বা বাতিল হয়েছে। আবার সংযুক্ত করুন। (বারবার হলে Google Cloud-এ OAuth অ্যাপটি "In production" করুন।)', 'token');
    }
    if (status === 401) throw new DriveError('লগইনের মেয়াদ শেষ। আবার লগইন করুন।', 'token');
    if (status === 404) throw new DriveError('সার্ভারে "drive-token" ফাংশন বসানো হয়নি। README-র ধাপ মেনে বসান।');
    if (status === 503) throw new DriveError('সার্ভারে Google-এর চাবি বসানো হয়নি: Supabase → Edge Functions → Secrets-এ GOOGLE_CLIENT_ID ও GOOGLE_CLIENT_SECRET দিন (README → Drive ব্যাকআপ)।');
    if (status === 429) throw new DriveError('আজ অনেকবার চেষ্টা হয়েছে। কাল আবার চেষ্টা হবে।');
    throw new DriveError('Drive-এর সংযোগ নবায়ন করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।');
  }
  const t = (data as { access_token?: unknown } | null)?.access_token;
  const sec = Number((data as { expires_in?: unknown } | null)?.expires_in);
  if (typeof t !== 'string' || t.length < 20 || t.length > 4096) throw new DriveError('Drive-এর সংযোগ নবায়ন করা যায়নি।');
  const life = (Number.isFinite(sec) && sec > 0 ? Math.min(sec, 3600) : 3600) * 1000 - 5 * 60 * 1000;
  await secureSet(DRIVE_TOKEN_KEY, JSON.stringify({ t, at: Date.now(), life })).catch(() => {});
  return t;
}

/** সংযোগ পরীক্ষা: সার্ভার থেকে নতুন টোকেন আনা যায় কি না (দৈনিক ব্যাকআপ এর ওপরই চলে) */
export async function testDrive(): Promise<void> {
  await renew();
}

async function token(fresh = false): Promise<string> {
  if (!fresh) {
    const t = await savedToken();
    if (t) return t;
  }
  return renew();
}

/** এখন ব্যাকআপ বা রিস্টোর করা যাবে কি না (চালু টোকেন, বা নবায়নের ব্যবস্থা আছে) */
export async function driveReady(): Promise<boolean> {
  if (await savedToken()) return true;
  return !!(await secureGet(DRIVE_REFRESH_KEY));
}

async function call(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const t = await token();
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), Authorization: 'Bearer ' + t } });
  } catch {
    throw new DriveError('ইন্টারনেট সংযোগ নেই।');
  }
  if (res.status === 401) {
    await secureDelete(DRIVE_TOKEN_KEY);
    // টোকেন আগেভাগে বাতিল হলে একবার নতুন টোকেন নিয়ে আবার চেষ্টা
    if (retry && (await secureGet(DRIVE_REFRESH_KEY))) return call(url, init, false);
    throw new DriveError('Drive-এর সংযোগের মেয়াদ শেষ। আবার সংযুক্ত করুন।', 'token');
  }
  if (res.status === 403) throw new DriveError('Drive ব্যবহারের অনুমতি পাওয়া যায়নি। লগইনের সময় Drive-এর অনুমতিতে টিক দিন; Google Cloud-এ Drive API চালু আছে কি না দেখুন।');
  if (!res.ok) throw new DriveError('Drive-এ কাজটি হয়নি (' + res.status + ')।');
  return res;
}

async function findFile(): Promise<{ id: string; modifiedTime: string } | null> {
  const q = encodeURIComponent("name='" + FILE_NAME + "'");
  const res = await call(`${API}?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime%20desc&pageSize=1`);
  const json = (await res.json()) as { files?: { id: string; modifiedTime: string }[] };
  return json.files?.[0] ?? null;
}

/**
 * ফোনে ফাইল হিসেবে থাকা ছবি (প্রোফাইলের ছবি) — ব্যাকআপের ভেতরে base64 হয়ে যায়, ফেরানোর সময় নতুন ফাইল হয়ে বসে।
 * নতুন ফোনে পুরনো ফাইলের ঠিকানা কাজ করে না, তাই শুধু ঠিকানা রাখলে ছবি হারায়।
 */
async function photoOf(uri: string | undefined): Promise<string | null> {
  if (!uri || !/^file:\/\//.test(uri) || Platform.OS === 'web') return null;
  try {
    const f = new File(uri);
    if (!f.exists || (f.size ?? 0) > 1_500_000) return null;
    return await f.base64();
  } catch {
    return null;
  }
}

/** ফোনের সব তথ্য (A থেকে Z) Drive-এ তোলে। সময় (ms) ফেরত দেয় */
export async function backupNow(): Promise<number> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => !skip(k));
  const data: Record<string, string> = {};
  // অনেক চাবি একসাথে পড়লে কিছু ফোনে আটকে যায় — ২০০টি করে
  for (let i = 0; i < keys.length; i += 200) {
    const pairs = await AsyncStorage.multiGet(keys.slice(i, i + 200));
    for (const [k, v] of pairs) if (v != null) data[k] = v;
  }
  const files: Record<string, string> = {};
  try {
    const profile = data.profile ? (JSON.parse(data.profile) as Record<string, string>) : null;
    const b64 = await photoOf(profile?.photo);
    if (b64) files.profile_photo = b64;
  } catch {
    /* ছবি ছাড়াই */
  }
  const body = JSON.stringify({ v: 2, at: Date.now(), app: 'report', data, files });

  const existing = await findFile();
  if (existing) {
    await call(`${UPLOAD}/${encodeURIComponent(existing.id)}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
  } else {
    const boundary = 'rpt' + Date.now();
    const multipart =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'] }) +
      `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
    await call(`${UPLOAD}?uploadType=multipart`, { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body: multipart });
  }
  const now = Date.now();
  await AsyncStorage.setItem(LAST_KEY, String(now));
  return now;
}

/** Drive-এ ব্যাকআপ আছে কি না; থাকলে তার সময় (ms) */
export async function backupTime(): Promise<number | null> {
  const f = await findFile();
  return f ? new Date(f.modifiedTime).getTime() : null;
}

/** Drive-এর ব্যাকআপ ফোনে বসায় (একই চাবির পুরনো তথ্য বদলে যায়)। ব্যাকআপ না থাকলে false */
export async function restoreNow(): Promise<boolean> {
  const f = await findFile();
  if (!f) return false;
  const res = await call(`${API}/${encodeURIComponent(f.id)}?alt=media`);
  // ব্যাকআপের ফাইল যাচাই ছাড়া ফোনে বসে না: শুধু চেনা চাবি ও সঠিক JSON
  let json: { data?: unknown } = {};
  try {
    json = (await res.json()) as { data?: unknown };
  } catch {
    throw new DriveError('ব্যাকআপের ফাইলটি পড়া যায়নি।');
  }
  const entries = cleanBackup(json.data).filter(([k]) => !skip(k));
  if (entries.length === 0) return false;
  // প্রোফাইলের ছবি: ব্যাকআপে থাকলে নতুন ফাইল বানিয়ে প্রোফাইলে সেই ঠিকানা বসে
  const files = (json as { files?: Record<string, unknown> }).files ?? {};
  const pb = typeof files.profile_photo === 'string' && /^[A-Za-z0-9+/=\s]{100,2100000}$/.test(files.profile_photo) ? files.profile_photo : null;
  for (let i = 0; i < entries.length; i++) {
    if (entries[i][0] !== 'profile') continue;
    try {
      const prof = JSON.parse(entries[i][1]) as Record<string, string>;
      if (pb && Platform.OS !== 'web') {
        const f = new File(Paths.document, 'profile-' + Date.now() + '.jpg');
        f.create({ overwrite: true });
        await f.write(pb, { encoding: 'base64' });
        prof.photo = f.uri;
      } else if (prof.photo && /^file:\/\//.test(prof.photo) && !new File(prof.photo).exists) {
        delete prof.photo;
      }
      entries[i] = ['profile', JSON.stringify(prof)];
    } catch {
      /* ছবি ছাড়াই */
    }
  }
  // ফজরের হিরোর ফোনে-রাখা হিসাব যেন রিস্টোরের ওপর পুরনোটা লিখে না ফেলে
  holdHero();
  try {
    for (let i = 0; i < entries.length; i += 200) await AsyncStorage.multiSet(entries.slice(i, i + 200));
  } finally {
    await reloadHero().catch(() => {});
  }
  await AsyncStorage.setItem(LAST_KEY, String(Date.now()));
  // সার্ভার থেকে সব সিগনেচার আবার মিলিয়ে নেওয়ার চিহ্ন (লগইন থাকলে পরের মিলে সব সিগনেচার ও সিগনেচারদাতা ফেরে)
  await AsyncStorage.setItem(RESYNC_SIGNS, '1').catch(() => {});
  await reloadOrg().catch(() => {});
  return true;
}

/** ফেরানোর পরে সার্ভার থেকে সব পুরনো সিগনেচার আবার আনার চিহ্ন */
export const RESYNC_SIGNS = 'signs_resync';

/** এই ফোন থেকে শেষ ব্যাকআপের সময় (ms); কখনো না হলে null */
export async function lastBackup(): Promise<number | null> {
  const raw = await AsyncStorage.getItem(LAST_KEY);
  return raw ? Number(raw) : null;
}

/** ফোনে এখনো কোনো রিপোর্ট বা প্রোফাইল নেই (নতুন ইনস্টল) */
export async function phoneIsEmpty(): Promise<boolean> {
  const keys = await AsyncStorage.getAllKeys();
  return !keys.some((k) => k.startsWith('d:') || k === 'profile');
}

/** সংযোগ থাকলে ও শেষ ব্যাকআপ ৬ ঘণ্টার বেশি পুরনো হলে নীরবে ব্যাকআপ নেয় */
export async function autoBackup(): Promise<void> {
  try {
    if (!(await driveReady())) return;
    const last = await lastBackup();
    if (last && Date.now() - last < 6 * 60 * 60 * 1000) return;
    await backupNow();
  } catch {
    // নীরব চেষ্টা; ব্যর্থ হলে সেটিং পাতায় অবস্থা দেখা যায়
  }
}

// ---------- প্রতিদিন নির্দিষ্ট সময়ে স্বয়ংক্রিয় ব্যাকআপ (WhatsApp-এর মতো) ----------
// ফোনের নিজস্ব ব্যবস্থা (Android-এ WorkManager, iPhone-এ BGTaskScheduler) প্রতি ১৫ মিনিট–১ ঘণ্টায় অ্যাপকে পেছনে জাগায়।
// জাগলে দেখা হয়: বেছে নেওয়া সময় পেরিয়েছে কি না আর তারপর ব্যাকআপ হয়েছে কি না। ফোন বন্ধ থাকলে চালু হওয়ার পর, আর
// অ্যাপ খুললেও সঙ্গে সঙ্গে বাকি ব্যাকআপটা হয়ে যায়। কোনো বিশেষ অনুমতি বা অ্যালার্ম লাগে না।
export const BACKUP_TASK = 'drive-daily-backup';
const AUTO_KEY = 'drive:auto';
const AUTO_LAST = 'drive:autoLast';
const TIME_KEY = 'drive:time';
export const DEFAULT_TIME = 23 * 60 + 55;

export type AutoState = {
  /** চালু আছে ও ব্যবস্থা প্রস্তুত */
  on: boolean;
  /** ব্যবহারকারী বন্ধ করেননি */
  wanted: boolean;
  /** refresh token আছে (Drive একবার সংযুক্ত হয়েছে) */
  linked: boolean;
  /** ফোন পেছনের কাজ চালাতে দেয় (ব্যাটারি সেভার বা ব্যাকগ্রাউন্ড রিফ্রেশ বন্ধ থাকলে false) */
  background: boolean;
  /** দিনের কোন মিনিটে (০–১৪৩৯) */
  time: number;
  /** পরের ব্যাকআপ (ms) */
  next: number;
  /** শেষ স্বয়ংক্রিয় চেষ্টা */
  last: { at: number; ok: boolean; msg?: string } | null;
};

export async function backupMinute(): Promise<number> {
  const raw = await AsyncStorage.getItem(TIME_KEY);
  // Number(null) = 0 (রাত ১২টা) হয়ে যায় — তাই ফাঁকা হলে ডিফল্ট সময়
  const n = raw == null || raw.trim() === '' ? NaN : Number(raw);
  return Number.isInteger(n) && n >= 0 && n < 1440 ? n : DEFAULT_TIME;
}
export async function setBackupMinute(min: number): Promise<void> {
  await AsyncStorage.setItem(TIME_KEY, String(Math.max(0, Math.min(1439, Math.round(min)))));
}
/** এখন পর্যন্ত সবচেয়ে সাম্প্রতিক নির্ধারিত সময় (আজকের, না পেরোলে গতকালের) */
function lastSlot(min: number, now = new Date()): number {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(min / 60), min % 60, 0, 0).getTime();
  return t <= now.getTime() ? t : t - 864e5;
}

async function backgroundOk(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return (await BackgroundTask.getStatusAsync()) === BackgroundTask.BackgroundTaskStatus.Available;
  } catch {
    return false;
  }
}

export async function autoState(): Promise<AutoState> {
  const wanted = (await AsyncStorage.getItem(AUTO_KEY)) !== '0';
  const linked = !!(await secureGet(DRIVE_REFRESH_KEY));
  const time = await backupMinute();
  let last: AutoState['last'] = null;
  try {
    const raw = await AsyncStorage.getItem(AUTO_LAST);
    const j = raw ? JSON.parse(raw) : null;
    if (j && typeof j.at === 'number' && typeof j.ok === 'boolean') last = { at: j.at, ok: j.ok, msg: typeof j.msg === 'string' ? j.msg.slice(0, 200) : undefined };
  } catch {
    last = null;
  }
  const background = await backgroundOk();
  return { on: wanted && linked, wanted, linked, background, time, next: lastSlot(time) + 864e5, last };
}

/** অবস্থা অনুযায়ী পেছনের কাজ বসায় বা তোলে, আর বাকি থাকা ব্যাকআপ সেরে ফেলে (অ্যাপ খোলার সময় ও সেটিং বদলালে) */
export async function syncAutoBackup(): Promise<void> {
  const s = await autoState();
  if (Platform.OS !== 'web') {
    try {
      const has = await TaskManager.isTaskRegisteredAsync(BACKUP_TASK);
      if (s.on && !has) await BackgroundTask.registerTaskAsync(BACKUP_TASK, { minimumInterval: 15 });
      if (!s.on && has) await BackgroundTask.unregisterTaskAsync(BACKUP_TASK);
    } catch {
      // পেছনের কাজ বসানো না গেলে অ্যাপ খোলার সময়ের ব্যাকআপ তো আছেই
    }
  }
  if (s.on) runDueBackup().catch(() => {});
}

export async function setAuto(on: boolean): Promise<void> {
  await AsyncStorage.setItem(AUTO_KEY, on ? '1' : '0');
  await syncAutoBackup();
}

let running = false;
/** নির্ধারিত সময় পেরিয়ে গেলে আর তারপর ব্যাকআপ না হয়ে থাকলে ব্যাকআপ নেয়; ফল লিখে রাখে। পেছনে ও অ্যাপ খুলে দুভাবেই চলে */
export async function runDueBackup(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const s = await autoState();
    if (!s.on) return;
    const slot = lastSlot(s.time);
    const last = await lastBackup();
    if (last && last >= slot) return;
    // একই নির্ধারিত সময়ের জন্য ব্যর্থ চেষ্টা হলে ১৫ মিনিট পরে আবার
    if (s.last && !s.last.ok && s.last.at >= slot && Date.now() - s.last.at < 15 * 60 * 1000) return;
    try {
      await backupNow();
      await AsyncStorage.setItem(AUTO_LAST, JSON.stringify({ at: Date.now(), ok: true }));
    } catch (e) {
      await AsyncStorage.setItem(AUTO_LAST, JSON.stringify({ at: Date.now(), ok: false, msg: e instanceof Error ? e.message : 'ব্যাকআপ হয়নি' })).catch(() => {});
    }
  } finally {
    running = false;
  }
}

/** আগের সংস্করণের নাম (index.ts থেকে ডাকা হতো) */
export const runDailyBackup = runDueBackup;
