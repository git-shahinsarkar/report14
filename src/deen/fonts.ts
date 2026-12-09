import { useEffect, useState } from 'react';
import * as Font from 'expo-font';
import { F } from '../theme';

/**
 * কুরআনের আরবি ফন্ট (সব Google Fonts, OFL লাইসেন্স)। অ্যাপ খোলার সময় সব লোড না করে,
 * যেটি বেছে নেওয়া হয় শুধু সেটিই প্রথমবার লাগলে লোড হয় — তাই অ্যাপ খুলতে দেরি হয় না।
 */
export type ArabicFont = { id: string; family: string; bn: string; en: string; scale: number; load?: () => number };

export const ARABIC_FONTS: ArabicFont[] = [
  { id: 'amiri', family: F.ar, bn: 'আমিরি (নাসখ)', en: 'Amiri (Naskh)', scale: 1 },
  {
    id: 'amiri-quran',
    family: 'AmiriQuran_400Regular',
    bn: 'আমিরি কুরআন (মুসহাফের মতো)',
    en: 'Amiri Quran (Mushaf style)',
    scale: 1,
    load: () => require('@expo-google-fonts/amiri-quran/400Regular/AmiriQuran_400Regular.ttf'),
  },
  {
    id: 'scheherazade',
    family: 'ScheherazadeNew_400Regular',
    bn: 'শেহেরজাদ (বড় ও স্পষ্ট)',
    en: 'Scheherazade (large & clear)',
    scale: 1.08,
    load: () => require('@expo-google-fonts/scheherazade-new/400Regular/ScheherazadeNew_400Regular.ttf'),
  },
  {
    id: 'noto-naskh',
    family: 'NotoNaskhArabic_400Regular',
    bn: 'নোটো নাসখ (সাধারণ ছাপা)',
    en: 'Noto Naskh (print style)',
    scale: 0.92,
    load: () => require('@expo-google-fonts/noto-naskh-arabic/400Regular/NotoNaskhArabic_400Regular.ttf'),
  },
  {
    id: 'lateef',
    family: 'Lateef_400Regular',
    bn: 'লতিফ (ইন্দো-পাক ধাঁচ)',
    en: 'Lateef (Indo-Pak style)',
    scale: 1.15,
    load: () => require('@expo-google-fonts/lateef/400Regular/Lateef_400Regular.ttf'),
  },
];

const ready = new Set<string>(['amiri']);
const pending = new Map<string, Promise<void>>();

export const fontInfo = (id: string) => ARABIC_FONTS.find((f) => f.id === id) ?? ARABIC_FONTS[0];

export function loadArabicFont(id: string): Promise<void> {
  const f = fontInfo(id);
  if (ready.has(f.id) || !f.load) return Promise.resolve();
  const running = pending.get(f.id);
  if (running) return running;
  const job = Font.loadAsync({ [f.family]: f.load() })
    .then(() => {
      ready.add(f.id);
    })
    .catch(() => {})
    .finally(() => pending.delete(f.id));
  pending.set(f.id, job);
  return job;
}

/** বেছে নেওয়া ফন্টের নাম ও মাপের অনুপাত; লোড না হওয়া পর্যন্ত আমিরি */
export function useArabicFont(id: string): { family: string; scale: number } {
  const f = fontInfo(id);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (ready.has(f.id)) return;
    let on = true;
    loadArabicFont(f.id).then(() => on && setTick((n) => n + 1));
    return () => {
      on = false;
    };
  }, [f.id]);
  return ready.has(f.id) ? { family: f.family, scale: f.scale } : { family: F.ar, scale: 1 };
}
