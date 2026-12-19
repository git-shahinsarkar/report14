import { useCallback } from 'react';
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
  /** আরবি ফন্ট */
  font: string;
  /** পড়ার পাতায় কী কী দেখাবে: আরবি, অনুবাদ, উচ্চারণ (যেকোনো কয়টি একসাথে) */
  showAr: boolean;
  showTr: boolean;
  showPr: boolean;
  size: number;
  goal: number;
  reciter: string;
  speed: number;
  /** প্রতিদিনের নোটিফিকেশন: আজকের কুরআন, আজকের হাদীস, এশার পরে রিপোর্টের কথা মনে করানো */
  nq: boolean;
  nh: boolean;
  nr: boolean;
};

export const DEFAULT_TR: Record<'bn' | 'en', string> = { bn: 'ben-abubakrzakaria', en: 'eng-mustafakhattaba' };
export const AR_EDITIONS: { id: string; bn: string; en: string }[] = [
  { id: 'ara-quransimple', bn: 'সহজ আরবি (সব ফোনে পরিষ্কার)', en: 'Simple Arabic (clear on all phones)' },
  { id: 'ara-quranuthmanihaf', bn: 'উসমানী (হাফস)', en: 'Uthmani (Hafs)' },
  { id: 'ara-quranindopak', bn: 'ইন্দো-পাক লিপি', en: 'Indo-Pak script' },
];

/**
 * তিলাওয়াতকারী (Islamic Network CDN, EveryAyah-এর আয়াতভিত্তিক অডিও)।
 * rates: কোন বিটরেটে আছে — প্রথমটি না পেলে পরেরটি চেষ্টা হয়।
 */
export const RECITERS: { id: string; bn: string; en: string; rates: number[] }[] = [
  { id: 'ar.alafasy', bn: 'মিশারি রাশিদ আল-আফাসি', en: 'Mishary Rashid Alafasy', rates: [128, 64] },
  { id: 'ar.abdulbasitmurattal', bn: 'আব্দুল বাসিত আব্দুস সামাদ', en: 'Abdul Basit Abdus Samad', rates: [192, 64] },
  { id: 'ar.abdurrahmaansudais', bn: 'আব্দুর রহমান আস-সুদাইস', en: 'Abdur-Rahman As-Sudais', rates: [192, 64] },
  { id: 'ar.husary', bn: 'মাহমুদ খলিল আল-হুসারি', en: 'Mahmoud Khalil Al-Husary', rates: [128, 64] },
  { id: 'ar.minshawi', bn: 'মুহাম্মাদ সিদ্দিক আল-মিনশাবি', en: 'Muhammad Siddiq Al-Minshawi', rates: [128, 64] },
  { id: 'ar.mahermuaiqly', bn: 'মাহের আল-মুআইকলি', en: 'Maher Al-Muaiqly', rates: [128, 64] },
  { id: 'ar.saoodshuraym', bn: 'সাউদ আশ-শুরাইম', en: 'Saud Ash-Shuraim', rates: [64, 128] },
  { id: 'ar.shaatree', bn: 'আবু বকর আশ-শাতেরি', en: 'Abu Bakr Ash-Shatri', rates: [128, 64] },
  { id: 'ar.hudhaify', bn: 'আলী আল-হুযাইফি', en: 'Ali Al-Hudhaifi', rates: [128, 64] },
  { id: 'ar.ahmedajamy', bn: 'আহমাদ আল-আজামি', en: 'Ahmed Al-Ajamy', rates: [128, 64] },
];

/** অ্যাপের ভাষা অনুযায়ী আলাদা অনুবাদ মনে রাখা হয়: বাংলায় 'tr', ইংরেজিতে 'tr_en' */
export const trKey = (lang: 'bn' | 'en') => (lang === 'en' ? 'tr_en' : 'tr');

export function readPrefs(doc: Doc | undefined, lang: 'bn' | 'en'): DeenPrefs {
  const d = doc ?? {};
  const n = (k: string, def: number, lo: number, hi: number) => {
    const x = Number(d[k]);
    return Number.isFinite(x) && x >= lo && x <= hi ? x : def;
  };
  // আগের "পড়ার ধরন" (mode) থেকে নতুন তিনটি টিকের শুরুর অবস্থা
  const mode = d.mode === 'a' || d.mode === 'b' ? d.mode : 't';
  const flag = (k: string, def: boolean) => (d[k] === '1' ? true : d[k] === '0' ? false : def);
  let showAr = flag('sar', mode !== 'b');
  let showTr = flag('str', mode !== 'a');
  const showPr = flag('spr', false);
  if (!showAr && !showTr && !showPr) {
    showAr = true;
    showTr = true;
  }
  return {
    auto: d.auto !== '0',
    tr: /^[a-z]{3}-[a-z0-9]+$/.test(d[trKey(lang)] ?? '') ? (d[trKey(lang)] as string) : DEFAULT_TR[lang],
    ar: AR_EDITIONS.some((e) => e.id === d.ar) ? (d.ar as string) : AR_EDITIONS[0].id,
    font: typeof d.font === 'string' && /^[a-z0-9-]{2,30}$/.test(d.font) ? d.font : 'amiri',
    showAr,
    showTr,
    showPr,
    size: n('size', 26, 18, 44),
    goal: n('goal', 20, 1, 1000),
    reciter: RECITERS.some((r) => r.id === d.reciter) ? (d.reciter as string) : RECITERS[0].id,
    speed: n('speed', 1, 0.5, 2),
    nq: d.nq !== '0',
    nh: d.nh !== '0',
    nr: d.nr !== '0',
  };
}

export type PrefPatch = Record<string, string | number | boolean>;
export function useDeenPrefs(): [DeenPrefs, (patch: PrefPatch) => Promise<void>, Doc | undefined] {
  const doc = useDoc(DEEN_KEY);
  // কুরআন, হাদীস, সীরাহ সবসময় বাংলায় (অ্যাপের ভাষা ইংরেজি হলেও)
  const lang = 'bn' as const;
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
