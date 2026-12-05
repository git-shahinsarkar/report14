import { useMemo } from 'react';
import { bn, DAYS, MONTHS, parseDate } from './bn';
import { useDoc, useStore } from './store';

/**
 * অ্যাপের ভাষা: ডিফল্ট বাংলা, সেটিং থেকে ইংরেজি।
 * ধাপে ধাপে অনুবাদ হচ্ছে — যে পাতায় t('বাংলা', 'English') ব্যবহার হয়েছে সেটিই বদলায়।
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

export function useT(): T {
  const l = useLang();
  return useMemo(() => makeT(l), [l]);
}

export function useSetLang(): (l: Lang) => Promise<void> {
  const { saveDoc } = useStore();
  return (l) => saveDoc(LANG_KEY, { v: l });
}
