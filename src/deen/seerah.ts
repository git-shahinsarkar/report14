import AsyncStorage from '@react-native-async-storage/async-storage';
import { allowOrigin, downloadAudio, localAudio, removeAudio } from './net';
import { SEERAH_EPISODES, SEERAH_SERIES } from './seerahList';

/**
 * সীরাহর অডিও প্লেলিস্ট: ৭০ পর্বের তালিকা অ্যাপের ভেতরেই (seerahList.ts), অডিও GitHub Release-এ।
 * ডাউনলোড করা পর্ব অফলাইনে বাজে।
 */
export type Era = 'intro' | 'makki' | 'madani' | 'other';
export type Episode = { id: string; num: number; title: string; era: Era; url: string; duration: number; size: number };
export type Series = { title: string; credit: string; note: string };

const LISTEN_KEY = 'seerah:listen';

function trust(list: Episode[]) {
  // শুধু নিজেদের তালিকায় থাকা ঠিকানা থেকেই অডিও নামানো যায়
  for (const e of list) {
    const m = e.url.match(/^https:\/\/[^/]+\//);
    if (m) allowOrigin(m[0]);
  }
}
trust(SEERAH_EPISODES);

/** পর্বের তালিকা অ্যাপের ভেতরেই (GitHub Release-এর লিংক) — ইন্টারনেট ছাড়াও দেখা যায় */
export async function cachedEpisodes(): Promise<{ list: Episode[]; series: Series | null }> {
  return { list: SEERAH_EPISODES, series: SEERAH_SERIES };
}

export async function fetchEpisodes(): Promise<{ list: Episode[]; series: Series | null }> {
  return { list: SEERAH_EPISODES, series: SEERAH_SERIES };
}

export const isDownloaded = (e: Episode) => !!localAudio('seerah', e.id + '.mp3');
export const download = (e: Episode) => downloadAudio(e.url, 'seerah', e.id + '.mp3');
export const removeDownload = (e: Episode) => removeAudio('seerah', e.id + '.mp3');

// ---- শোনার হিসাব: কোন পর্ব কোথায় থেমেছে, শেষ হয়েছে কি না, প্রতিদিন কত সেকেন্ড ----
/** at: কোন পর্ব কোন তারিখে শুনে শেষ হলো (ফজরের হিরোর পয়েন্টে লাগে; হাতে "শেষ" চিহ্ন দিলে আসে না) */
export type ListenLog = { pos: Record<string, number>; done: string[]; days: Record<string, number>; total: number; last: string; at: Record<string, string> };
let log: ListenLog | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
/** শোনার হিসাব বদলালে জানায় (কয়েক সেকেন্ড পরপর, জমা হওয়ার সময়) */
export function onListen(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export async function listenLog(): Promise<ListenLog> {
  if (log) return log;
  try {
    const j = JSON.parse((await AsyncStorage.getItem(LISTEN_KEY)) ?? '{}');
    log = { pos: j.pos ?? {}, done: Array.isArray(j.done) ? j.done : [], days: j.days ?? {}, total: Number(j.total) || 0, last: typeof j.last === 'string' ? j.last : '', at: j.at && typeof j.at === 'object' ? j.at : {} };
  } catch {
    log = { pos: {}, done: [], days: {}, total: 0, last: '', at: {} };
  }
  return log;
}

function persist() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (log) AsyncStorage.setItem(LISTEN_KEY, JSON.stringify(log)).catch(() => {});
    listeners.forEach((f) => f());
  }, 4000);
}

/** অডিও প্লেয়ার থেকে প্রতি আধা সেকেন্ডে: কত সেকেন্ড শোনা হলো ও কোথায় আছে */
export async function addListen(id: string, seconds: number, pos: number, duration: number, date: string) {
  const l = await listenLog();
  l.total += seconds;
  l.days[date] = (l.days[date] ?? 0) + seconds;
  l.pos[id] = pos;
  l.last = id;
  if (duration > 0 && pos >= duration - 20 && !l.done.includes(id)) {
    l.done.push(id);
    // শুনে শেষ করার তারিখ (আগে কখনো শেষ না হয়ে থাকলে)
    if (!l.at[id]) l.at[id] = date;
  }
  // পুরনো দিনের হিসাব ছেঁটে রাখা
  const keys = Object.keys(l.days);
  if (keys.length > 120) for (const k of keys.sort().slice(0, keys.length - 120)) delete l.days[k];
  persist();
}

export async function markDone(id: string, done: boolean) {
  const l = await listenLog();
  l.done = done ? [...new Set([...l.done, id])] : l.done.filter((x) => x !== id);
  persist();
}

export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const two = (n: number) => (n < 10 ? '0' + n : '' + n);
  return h ? h + ':' + two(m) + ':' + two(r) : m + ':' + two(r);
}
