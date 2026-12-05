import { useCallback } from 'react';
import { useLang } from '../i18n';
import { Doc, useDoc, useStore } from '../store';

/**
 * কুরআন, হাদীস ও সীরাহর পছন্দ (ফোনে থাকে, ব্যাকআপে যায়)।
 * auto: '1' হলে যা পড়া/শোনা হয় তা নিজে থেকে ডাউনলোড হয়ে ফোনে থাকে (অফলাইনে চলে)।
 */
export const DEEN_KEY = 'deen';

export type DeenPrefs = {
  auto: boolean;
  /** অনুবাদ (fawazahmed0 edition নাম) */
  tr: string;
  /** আরবি লিপি */
  ar: string;
  /** 't' অনুবাদসহ, 'a' শুধু আরবি, 'b' শুধু অনুবাদ */
  mode: 't' | 'a' | 'b';
  size: number;
  goal: number;
  repeat: number;
  reciter: string;
  speed: number;
};

export const DEFAULT_TR: Record<'bn' | 'en', string> = { bn: 'ben-abubakrzakaria', en: 'eng-mustafakhattaba' };
export const AR_EDITIONS: { id: string; bn: string; en: string }[] = [
  { id: 'ara-quransimple', bn: 'সহজ আরবি (সব ফোনে পরিষ্কার)', en: 'Simple Arabic (clear on all phones)' },
  { id: 'ara-quranuthmanihaf', bn: 'উসমানী (হাফস)', en: 'Uthmani (Hafs)' },
  { id: 'ara-quranindopak', bn: 'ইন্দো-পাক লিপি', en: 'Indo-Pak script' },
];
export const RECITERS: { id: string; bn: string; en: string; rate: number }[] = [{ id: 'ar.alafasy', bn: 'মিশারি রাশিদ আল-আফাসি', en: 'Mishary Rashid Alafasy', rate: 128 }];

export function readPrefs(doc: Doc | undefined, lang: 'bn' | 'en'): DeenPrefs {
  const d = doc ?? {};
  const n = (k: string, def: number, lo: number, hi: number) => {
    const x = Number(d[k]);
    return Number.isFinite(x) && x >= lo && x <= hi ? x : def;
  };
  return {
    auto: d.auto !== '0',
    tr: /^[a-z]{3}-[a-z0-9]+$/.test(d.tr ?? '') ? (d.tr as string) : DEFAULT_TR[lang],
    ar: AR_EDITIONS.some((e) => e.id === d.ar) ? (d.ar as string) : AR_EDITIONS[0].id,
    mode: d.mode === 'a' || d.mode === 'b' ? d.mode : 't',
    size: n('size', 26, 18, 44),
    goal: n('goal', 20, 1, 1000),
    repeat: n('repeat', 1, 1, 10),
    reciter: RECITERS.some((r) => r.id === d.reciter) ? (d.reciter as string) : RECITERS[0].id,
    speed: n('speed', 1, 0.5, 2),
  };
}

export type PrefPatch = Record<string, string | number | boolean>;
export function useDeenPrefs(): [DeenPrefs, (patch: PrefPatch) => Promise<void>, Doc | undefined] {
  const doc = useDoc(DEEN_KEY);
  const lang = useLang();
  const { saveDoc, docs } = useStore();
  const set = useCallback(
    async (patch: PrefPatch) => {
      const cur = { ...(docs[DEEN_KEY] ?? {}) };
      for (const [k, v] of Object.entries(patch)) cur[k] = typeof v === 'boolean' ? (v ? '1' : '0') : String(v);
      await saveDoc(DEEN_KEY, cur);
    },
    [docs, saveDoc]
  );
  return [readPrefs(doc, lang), set, doc];
}

/** ছোট তালিকা (বুকমার্ক, প্রিয়, নোট) একই নথিতে JSON হিসেবে */
export function readList<T>(doc: Doc | undefined, key: string): T[] {
  try {
    const v = JSON.parse(doc?.[key] ?? '[]');
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}
