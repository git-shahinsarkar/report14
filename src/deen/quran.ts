import AsyncStorage from '@react-native-async-storage/async-storage';
import { getJson, isCached, peekJson } from './net';
import { JUZ_START, SURAHS } from './quranMeta';
import { RECITERS } from './prefs';

/**
 * কুরআনের লেখা ও অনুবাদ: fawazahmed0/quran-api (jsDelivr CDN; না পেলে GitHub)।
 * তিলাওয়াতের অডিও: Islamic Network CDN (আয়াতভিত্তিক)।
 */
const CDN = 'https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/';
const RAW = 'https://raw.githubusercontent.com/fawazahmed0/quran-api/1/';

export type Edition = { name: string; author: string; language: string; direction: 'ltr' | 'rtl'; source: string; comments: string; ocr: boolean };
export type Verse = { chapter: number; verse: number; text: string };

async function withFallback<T>(path: string, sub: string, name: string, keep: boolean, maxAgeMs?: number): Promise<T> {
  try {
    return await getJson<T>(CDN + path, sub, name, { keep, maxAgeMs });
  } catch {
    return await getJson<T>(RAW + path, sub, name, { keep, maxAgeMs });
  }
}

/** সব অনুবাদ ও আরবি সংস্করণ (একবার নামিয়ে ফোনে রাখা হয়, সপ্তাহে একবার টাটকা) */
export async function loadEditions(): Promise<Edition[]> {
  const raw = await withFallback<Record<string, Partial<Edition>>>('editions.min.json', 'quran', 'editions.json', true, 7 * 86400000);
  const out: Edition[] = [];
  for (const v of Object.values(raw)) {
    if (!v || typeof v.name !== 'string' || !/^[a-z]{3}-[a-z0-9]+$/.test(v.name)) continue;
    // -la / -lad = ল্যাটিন হরফে লেখা রূপ, অনুবাদ নয়
    if (/-la\d*$|-lad\d*$/.test(v.name)) continue;
    const comments = String(v.comments ?? '');
    out.push({
      name: v.name,
      author: String(v.author ?? v.name),
      language: String(v.language ?? ''),
      direction: v.direction === 'rtl' ? 'rtl' : 'ltr',
      source: String(v.source ?? ''),
      comments,
      ocr: /ocr/i.test(comments),
    });
  }
  return out;
}

/** একটি সূরার একটি সংস্করণ (আরবি বা অনুবাদ) */
export async function loadChapter(edition: string, surah: number, keep: boolean): Promise<Verse[]> {
  if (!/^[a-z]{3}-[a-z0-9]+$/.test(edition) || surah < 1 || surah > 114) throw new Error('bad');
  const data = await withFallback<{ chapter?: Verse[] }>('editions/' + edition + '/' + surah + '.min.json', 'quran-' + edition, surah + '.json', keep);
  const list = Array.isArray(data.chapter) ? data.chapter : [];
  return list.filter((v) => typeof v?.text === 'string' && Number.isInteger(v.verse)).map((v) => ({ chapter: surah, verse: v.verse, text: v.text }));
}

export const chapterCached = (edition: string, surah: number) => isCached('quran-' + edition, surah + '.json');

export async function peekChapter(edition: string, surah: number): Promise<Verse[] | null> {
  const d = await peekJson<{ chapter?: Verse[] }>('quran-' + edition, surah + '.json');
  return d?.chapter ?? null;
}

/** পুরো কুরআনের ক্রমিক আয়াত নম্বর (১–৬২৩৬) — অডিওর জন্য */
const OFFSETS: number[] = (() => {
  const o: number[] = [0];
  for (let i = 0; i < SURAHS.length; i++) o.push(o[i] + SURAHS[i][5]);
  return o;
})();
export const globalAyah = (surah: number, ayah: number) => OFFSETS[surah - 1] + ayah;
export function fromGlobal(n: number): [number, number] {
  let s = 1;
  while (s < 114 && OFFSETS[s] < n) s++;
  return [s, n - OFFSETS[s - 1]];
}

export function audioUrl(reciter: string, surah: number, ayah: number): string {
  const r = RECITERS.find((x) => x.id === reciter) ?? RECITERS[0];
  return 'https://cdn.islamic.network/quran/audio/' + r.rate + '/' + r.id + '/' + globalAyah(surah, ayah) + '.mp3';
}

/** কোন পারার কোন সূরা থেকে শুরু */
export function juzOf(surah: number, ayah: number): number {
  let j = 1;
  for (let i = 0; i < JUZ_START.length; i++) {
    const [s, a] = JUZ_START[i];
    if (surah > s || (surah === s && ayah >= a)) j = i + 1;
  }
  return j;
}

/** আজকের আয়াত: তারিখ দেখে প্রতিদিন একটি (সবার জন্য একই) */
export function ayahOfDay(dateKey: string): [number, number] {
  let h = 0;
  for (const ch of dateKey) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return fromGlobal((h % 6236) + 1);
}

// ---- আজ কোন কোন আয়াত পড়া হলো (রিপোর্টে যোগ করার জন্য) ----
const readKey = (date: string) => 'qread:' + date;
type ReadLog = { r: number[]; added: number };

export async function readLog(date: string): Promise<ReadLog> {
  try {
    const j = JSON.parse((await AsyncStorage.getItem(readKey(date))) ?? '{}');
    return { r: Array.isArray(j.r) ? j.r.filter((x: unknown) => Number.isInteger(x)) : [], added: Number.isInteger(j.added) ? j.added : 0 };
  } catch {
    return { r: [], added: 0 };
  }
}

/** পড়া আয়াত জমা করে; ফেরত দেয় আজ মোট কয়টি */
export async function markRead(date: string, ids: number[]): Promise<number> {
  const log = await readLog(date);
  const set = new Set(log.r);
  let changed = false;
  for (const id of ids) {
    if (id >= 1 && id <= 6236 && !set.has(id)) {
      set.add(id);
      changed = true;
    }
  }
  if (changed) await AsyncStorage.setItem(readKey(date), JSON.stringify({ r: [...set], added: log.added }));
  return set.size;
}

export async function setAdded(date: string, added: number) {
  const log = await readLog(date);
  await AsyncStorage.setItem(readKey(date), JSON.stringify({ r: log.r, added }));
}

// ---- খতম: কখনো পড়া হয়েছে এমন আয়াত (৬২৩৬ ঘরের একটি লেখা, '1' = পড়া) ----
const EVER_KEY = 'qever';
export async function markEver(ids: number[]): Promise<number> {
  let bits = (await AsyncStorage.getItem(EVER_KEY)) ?? '';
  if (bits.length !== 6236) bits = '0'.repeat(6236);
  const arr = bits.split('');
  let changed = false;
  for (const id of ids) {
    if (id >= 1 && id <= 6236 && arr[id - 1] !== '1') {
      arr[id - 1] = '1';
      changed = true;
    }
  }
  const next = arr.join('');
  if (changed) await AsyncStorage.setItem(EVER_KEY, next);
  let n = 0;
  for (let i = 0; i < next.length; i++) if (next.charCodeAt(i) === 49) n++;
  return n;
}
