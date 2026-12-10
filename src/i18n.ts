import { useMemo } from 'react';
import { bn, DAYS, MONTHS, parseDate } from './bn';
import { useDoc, useStore } from './store';

/**
 * অ্যাপের ভাষা: ডিফল্ট বাংলা, সেটিং থেকে ইংরেজি।
 * ইংরেজি বেছে নিলেও শুধু নিচের মেনু আর সেটিংয়ের নেভিগেশনের শিরোনাম ইংরেজি হয় (useNavT);
 * বাকি সব লেখা — হেডার, কুরআন, হাদীস, সীরাহ, রিপোর্ট — বাংলাই থাকে (useT সবসময় বাংলা)।
 */
export type Lang = 'bn' | 'en';
export const LANG_KEY = 'lang';

const EN_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

let current: Lang = 'bn';
/** হুকের বাইরে (সাধারণ ফাংশনে) এখনকার ভাষা */
export const langNow = (): Lang => current;

export function useLang(): Lang {
  const doc = useDoc(LANG_KEY);
  const l: Lang = doc?.v === 'en' ? 'en' : 'bn';
  current = l;
  return l;
}

export type T = ((bnText: string, enText: string) => string) & {
  lang: Lang;
  /** সংখ্যা: বাংলায় বাংলা অঙ্ক */
  n: (x: number | string) => string;
  /** 'YYYY-MM-DD' → "শনিবার, ৫ ডিসেম্বর ২০২৬" / "Saturday, 5 December 2026" */
  date: (key: string) => string;
};

export function makeT(l: Lang): T {
  const t = ((b: string, e: string) => (l === 'en' ? e : b)) as T;
  t.lang = l;
  t.n = (x) => (l === 'en' ? String(x) : bn(x));
  t.date = (key) => {
    const d = parseDate(key);
    return l === 'en'
      ? EN_DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + EN_MONTHS[d.getMonth()] + ' ' + d.getFullYear()
      : DAYS[d.getDay()] + ', ' + bn(d.getDate()) + ' ' + MONTHS[d.getMonth()] + ' ' + bn(d.getFullYear());
  };
  return t;
}

const BN_T = makeT('bn');

/** পাতার সাধারণ লেখা: ভাষা যা-ই হোক, বাংলা */
export function useT(): T {
  return BN_T;
}

/** শুধু মেনুর নাম ও সেটিংয়ের নেভিগেশনের শিরোনাম: বেছে নেওয়া ভাষায় */
export function useNavT(): T {
  const l = useLang();
  return useMemo(() => makeT(l), [l]);
}

export function useSetLang(): (l: Lang) => Promise<void> {
  const { saveDoc } = useStore();
  return (l) => saveDoc(LANG_KEY, { v: l });
}
