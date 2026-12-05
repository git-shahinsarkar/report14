import AsyncStorage from '@react-native-async-storage/async-storage';
import { getJson } from './net';

/**
 * হাদীস দুই উৎস থেকে:
 *  • HadeethEnc.com — ব্যাখ্যা, শিক্ষা ও মান সহ বাছাই করা সহীহ হাদীস (আজকের হাদীস, বিষয় অনুযায়ী)
 *  • fawazahmed0/hadith-api — বুখারী, মুসলিমসহ পূর্ণ কিতাব (অধ্যায় অনুযায়ী)
 */
const ENC = 'https://hadeethenc.com/api/v1/';
const HCDN = 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/';
const HRAW = 'https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/';

export type EncCat = { id: string; title: string; count: number; parent: string | null };
export type EncItem = { id: string; title: string };
export type EncHadith = {
  id: string;
  title: string;
  hadeeth: string;
  attribution: string;
  grade: string;
  explanation: string;
  hints: string[];
  categories: string[];
  intro: string;
  ar: string;
  arIntro: string;
  arAttribution: string;
  arGrade: string;
};

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const idOk = (id: string) => /^\d{1,8}$/.test(id);

export async function encRoots(lang: 'bn' | 'en'): Promise<EncCat[]> {
  const raw = await getJson<unknown[]>(ENC + 'categories/roots/?language=' + lang, 'hadith-enc', 'roots-' + lang + '.json', { keep: true, maxAgeMs: 7 * 86400000 });
  return (Array.isArray(raw) ? raw : []).map((r) => {
    const o = r as Record<string, unknown>;
    return { id: str(o.id), title: str(o.title), count: Number(o.hadeeths_count) || 0, parent: o.parent_id ? str(o.parent_id) : null };
  }).filter((c) => idOk(c.id) && c.title);
}

export async function encList(lang: 'bn' | 'en', cat: string, page: number, keep: boolean): Promise<{ items: EncItem[]; last: number; total: number }> {
  if (!idOk(cat)) throw new Error('bad');
  const raw = await getJson<{ data?: unknown[]; meta?: Record<string, unknown> }>(
    ENC + 'hadeeths/list/?language=' + lang + '&category_id=' + cat + '&page=' + page + '&per_page=20',
    'hadith-enc',
    'list-' + lang + '-' + cat + '-' + page + '.json',
    { keep, maxAgeMs: 14 * 86400000 }
  );
  const items = (raw.data ?? []).map((r) => {
    const o = r as Record<string, unknown>;
    return { id: str(o.id), title: str(o.title) };
  }).filter((x) => idOk(x.id));
  return { items, last: Number(raw.meta?.last_page) || 1, total: Number(raw.meta?.total_items) || items.length };
}

export async function encOne(lang: 'bn' | 'en', id: string, keep: boolean): Promise<EncHadith> {
  if (!idOk(id)) throw new Error('bad');
  const raw = await getJson<unknown>(ENC + 'hadeeths/multiple/?language=' + lang + '&ids=' + id, 'hadith-enc', 'h-' + lang + '-' + id + '.json', { keep });
  const o = ((Array.isArray(raw) ? raw[0] : raw) ?? {}) as Record<string, unknown>;
  if (!str(o.hadeeth)) throw new Error('empty');
  return {
    id,
    title: str(o.title),
    hadeeth: str(o.hadeeth),
    attribution: str(o.attribution),
    grade: str(o.grade),
    explanation: str(o.explanation),
    hints: Array.isArray(o.hints) ? (o.hints as unknown[]).map(str).filter(Boolean) : [],
    categories: Array.isArray(o.categories) ? (o.categories as unknown[]).map((x) => String(x)) : [],
    intro: str(o.hadeeth_intro),
    ar: str(o.hadeeth_ar),
    arIntro: str(o.hadeeth_intro_ar),
    arAttribution: str(o.attribution_ar),
    arGrade: str(o.grade_ar),
  };
}

/** আজকের হাদীস: তারিখ দেখে একটি বিষয় ও তার একটি হাদীস (সবার জন্য একই) */
export async function encToday(lang: 'bn' | 'en', dateKey: string, keep: boolean): Promise<EncItem> {
  const roots = (await encRoots(lang)).filter((c) => c.count > 0);
  if (!roots.length) throw new Error('none');
  let h = 0;
  for (const ch of dateKey) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  const cat = roots[h % roots.length];
  const page = await encList(lang, cat.id, 1, keep);
  if (!page.items.length) throw new Error('none');
  return page.items[(h >>> 4) % page.items.length];
}

// ---- পূর্ণ কিতাব ----
export type BookHadith = { n: number; ar: number; text: string; grades: { name: string; grade: string }[]; book: number; idx: number };

async function hget<T>(path: string, sub: string, name: string, keep: boolean): Promise<T> {
  try {
    return await getJson<T>(HCDN + path, sub, name, { keep });
  } catch {
    return await getJson<T>(HRAW + path, sub, name, { keep });
  }
}

export async function bookSection(edition: string, section: number, keep: boolean): Promise<BookHadith[]> {
  if (!/^[a-z]{3}-[a-z]+$/.test(edition) || !Number.isInteger(section) || section < 0 || section > 200) throw new Error('bad');
  const raw = await hget<{ hadiths?: unknown[] }>('editions/' + edition + '/sections/' + section + '.min.json', 'hadith-' + edition, section + '.json', keep);
  return (raw.hadiths ?? []).map((r) => {
    const o = r as Record<string, unknown>;
    const ref = (o.reference ?? {}) as Record<string, unknown>;
    const grades = Array.isArray(o.grades) ? (o.grades as Record<string, unknown>[]).map((g) => ({ name: str(g.name), grade: str(g.grade) })).filter((g) => g.grade) : [];
    return { n: Number(o.hadithnumber) || 0, ar: Number(o.arabicnumber) || 0, text: str(o.text), grades, book: Number(ref.book) || section, idx: Number(ref.hadith) || 0 };
  }).filter((h) => h.text);
}

// ---- পড়ার হিসাব ----
const bookKey = (book: string) => 'hbook:' + book;
export async function bookRead(book: string): Promise<Set<string>> {
  try {
    const arr = JSON.parse((await AsyncStorage.getItem(bookKey(book))) ?? '[]');
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}
export async function markBookRead(book: string, nums: number[]): Promise<number> {
  const set = await bookRead(book);
  const before = set.size;
  for (const n of nums) set.add(String(n));
  if (set.size !== before) await AsyncStorage.setItem(bookKey(book), JSON.stringify([...set]));
  return set.size;
}

/** আজ রিপোর্টে যোগ হওয়া হাদীস (একই হাদীস দুবার যোগ না হয়) */
const dayKey = (date: string) => 'hadd:' + date;
export async function addedToday(date: string): Promise<string[]> {
  try {
    const arr = JSON.parse((await AsyncStorage.getItem(dayKey(date))) ?? '[]');
    return Array.isArray(arr) ? arr.map(String) : [];
  } catch {
    return [];
  }
}
export async function markAdded(date: string, key: string): Promise<boolean> {
  const list = await addedToday(date);
  if (list.includes(key)) return false;
  await AsyncStorage.setItem(dayKey(date), JSON.stringify([...list, key].slice(-200)));
  return true;
}

/** সংরক্ষিত হাদীস: k = 'e' (HadeethEnc) বা 'b' (কিতাব) */
export type SavedHadith = { k: 'e' | 'b'; id: string; title: string; ar?: string; text?: string; ref?: string; at: string };
