import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../auth';
import { allowOrigin, downloadAudio, localAudio, removeAudio } from './net';

/**
 * সীরাহর অডিও প্লেলিস্ট: পর্বগুলো ড্যাশবোর্ড থেকে যোগ হয় (Supabase: seerah_episodes)।
 * তালিকা ফোনে রাখা থাকে, তাই ইন্টারনেট ছাড়াও দেখা যায়; ডাউনলোড করা পর্ব অফলাইনে বাজে।
 */
export type Era = 'intro' | 'makki' | 'madani' | 'other';
export type Episode = { id: string; num: number; title: string; era: Era; url: string; duration: number; size: number };
export type Series = { title: string; credit: string; note: string };

const LIST_KEY = 'seerah:list';
const SERIES_KEY = 'seerah:series';
const LISTEN_KEY = 'seerah:listen';

const clean = (r: Record<string, unknown>): Episode | null => {
  const url = typeof r.audio_url === 'string' ? r.audio_url : '';
  if (!/^https:\/\/[^\s]+$/.test(url)) return null;
  const era = (['intro', 'makki', 'madani', 'other'] as const).includes(r.era as Era) ? (r.era as Era) : 'other';
  return { id: String(r.id), num: Number(r.num) || 0, title: String(r.title ?? '').slice(0, 160), era, url, duration: Number(r.duration_sec) || 0, size: Number(r.size_bytes) || 0 };
};

function trust(list: Episode[]) {
  // শুধু নিজেদের তালিকায় থাকা ঠিকানা থেকেই অডিও নামানো যায়
  for (const e of list) {
    const m = e.url.match(/^https:\/\/[^/]+\//);
    if (m) allowOrigin(m[0]);
  }
}

export async function cachedEpisodes(): Promise<{ list: Episode[]; series: Series | null }> {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(LIST_KEY)) ?? '[]') as Episode[];
    const series = JSON.parse((await AsyncStorage.getItem(SERIES_KEY)) ?? 'null') as Series | null;
    const ok = Array.isArray(list) ? list : [];
    trust(ok);
    return { list: ok, series };
  } catch {
    return { list: [], series: null };
  }
}

export async function fetchEpisodes(): Promise<{ list: Episode[]; series: Series | null }> {
  if (!supabase) return cachedEpisodes();
  const [eps, cfg] = await Promise.all([
    supabase.from('seerah_episodes').select('id,num,title,era,audio_url,duration_sec,size_bytes').eq('published', true).order('num', { ascending: true }).limit(500),
    supabase.from('app_config').select('seerah').eq('id', 1).maybeSingle(),
  ]);
  if (eps.error) throw eps.error;
  const list = (eps.data ?? []).map((r) => clean(r as Record<string, unknown>)).filter((x): x is Episode => !!x);
  const raw = (cfg.data as { seerah?: Record<string, unknown> } | null)?.seerah ?? {};
  const series: Series = { title: String(raw.title ?? '').slice(0, 80), credit: String(raw.credit ?? '').slice(0, 120), note: String(raw.note ?? '').slice(0, 300) };
  trust(list);
  await AsyncStorage.setItem(LIST_KEY, JSON.stringify(list));
  await AsyncStorage.setItem(SERIES_KEY, JSON.stringify(series));
  return { list, series };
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
