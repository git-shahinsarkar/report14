import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Track } from '../audio';
import { getJson, isCached, peekJson } from './net';
import { JUZ_START, SURAHS } from './quranMeta';
import { RECITERS } from './prefs';
import { pronounce } from './translit';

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

/** সহজ আরবি সংস্করণে প্রথম আয়াতের শুরুতে বিসমিল্লাহ জোড়া থাকে (ফাতিহা ছাড়া) — আলাদা করা */
function stripBismillah(text: string, surah: number, verse: number): string {
  if (surah === 1 || verse !== 1) return text;
  const words = text.trim().split(/\s+/);
  if (words.length > 4 && words[0].replace(/[\u064B-\u0655\u0670\u06DF-\u06ED]/g, '') === 'بسم') return words.slice(4).join(' ');
  return text;
}
/** অনুবাদের শুরুর আয়াত-নম্বর ("১. ") আর পাদটীকার চিহ্ন ("[১]") বাদ */
function cleanTr(text: string, verse: number): string {
  const num = String(verse);
  const bnNum = num.replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
  let t = text.replace(/\s*\[[০-৯0-9]{1,3}\]/g, '');
  const m = t.match(/^\s*([০-৯0-9]+)\s*[.)।]\s*/);
  if (m && (m[1] === num || m[1] === bnNum)) t = t.slice(m[0].length);
  return t.trim();
}

/** একটি সূরার একটি সংস্করণ (আরবি বা অনুবাদ) */
export async function loadChapter(edition: string, surah: number, keep: boolean): Promise<Verse[]> {
  if (!/^[a-z]{3}-[a-z0-9]+$/.test(edition) || surah < 1 || surah > 114) throw new Error('bad');
  const data = await withFallback<{ chapter?: Verse[] }>('editions/' + edition + '/' + surah + '.min.json', 'quran-' + edition, surah + '.json', keep);
  const list = Array.isArray(data.chapter) ? data.chapter : [];
  const arabic = edition.startsWith('ara-');
  return list
    .filter((v) => typeof v?.text === 'string' && Number.isInteger(v.verse))
    .map((v) => ({ chapter: surah, verse: v.verse, text: arabic ? stripBismillah(v.text, surah, v.verse) : cleanTr(v.text, v.verse) }));
}

/** উচ্চারণের উৎস: হরকতসহ সহজ আরবি */
export const PRON_SOURCE = 'ara-quransimple';
/** একটি সূরার উচ্চারণ (বাংলা বা ইংরেজি হরফে) — আয়াত → লেখা */
export async function loadPron(surah: number, lang: 'bn' | 'en', keep: boolean): Promise<Map<number, string>> {
  const ar = await loadChapter(PRON_SOURCE, surah, keep);
  return new Map(ar.map((v) => [v.verse, pronounce(v.text, v.verse, lang)]));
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

/** তিলাওয়াতের অডিওর ঠিকানা; প্রথমটি না চললে পরেরগুলো (অন্য বিটরেট) */
export function audioUrls(reciter: string, surah: number, ayah: number): string[] {
  const r = RECITERS.find((x) => x.id === reciter) ?? RECITERS[0];
  return r.rates.map((rate) => 'https://cdn.islamic.network/quran/audio/' + rate + '/' + r.id + '/' + globalAyah(surah, ayah) + '.mp3');
}
export const audioUrl = (reciter: string, surah: number, ayah: number) => audioUrls(reciter, surah, ayah)[0];

/** পারার শুরু ও শেষ: [শুরুর সূরা, আয়াত, শেষের সূরা, আয়াত] */
export function juzRange(juz: number): [number, number, number, number] {
  const j = Math.min(30, Math.max(1, Math.round(juz)));
  const [s1, a1] = JUZ_START[j - 1];
  if (j === 30) return [s1, a1, 114, SURAHS[113][5]];
  const [s2, a2] = JUZ_START[j];
  return a2 > 1 ? [s1, a1, s2, a2 - 1] : [s1, a1, s2 - 1, SURAHS[s2 - 2][5]];
}
/** একটি পারার ভেতরের অংশগুলো: প্রতিটি সূরার কোন আয়াত থেকে কোন আয়াত */
export function juzParts(juz: number): { s: number; from: number; to: number }[] {
  const [s1, a1, s2, a2] = juzRange(juz);
  const out: { s: number; from: number; to: number }[] = [];
  for (let s = s1; s <= s2; s++) out.push({ s, from: s === s1 ? a1 : 1, to: s === s2 ? a2 : SURAHS[s - 1][5] });
  return out;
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

/** এক আয়াতের তিলাওয়াতের ট্র্যাক (প্লেয়ারের জন্য) */
export function ayahTrack(reciterId: string, s: number, a: number, title: string, artist: string): Track {
  const urls = audioUrls(reciterId, s, a);
  return { id: reciterId + '-' + s + '-' + a, kind: 'quran', url: urls[0], alt: urls.slice(1), title, artist, ref: s + ':' + a };
}
