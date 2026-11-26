import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** নামাজের এক ওয়াক্তের অবস্থা: 0 বাকি, 1 জামায়াত, 2 একাকী, 3 কাজা */
export type Waqt = 0 | 1 | 2 | 3;

export type SocialUsage = {
  /** মোট মিনিট */
  total: number;
  /** প্যাকেজ → মিনিট */
  apps: Record<string, number>;
};

export type Day = {
  /** সংখ্যার ঘরগুলো (forms.ts-এর DAILY_GROUPS-এর key) */
  v: Record<string, number>;
  namaz: Waqt[];
  paper: boolean;
  body: boolean;
  self: boolean;
  /**
   * জোরপূর্বক জামায়াত (নির্ধারিত সময়ের বাইরে জামায়াত টিক): ওয়াক্তের ক্রম (0–4) → কারণ।
   * চাবি থাকলেই জোরপূর্বক; কারণ না লিখলে মান ফাঁকা।
   */
  why?: Record<string, string>;
  /** কাজার কারণ: ওয়াক্তের ক্রম (0–4) → কারণ (ঐচ্ছিক) */
  kz?: Record<string, string>;
  /** একাকী নামাজের কারণ (জামায়াত ছুটে যাওয়ার কারণ): ওয়াক্তের ক্রম → কারণ */
  al?: Record<string, string>;
  /** সংরক্ষণের সময় নামাজের সেটিং: মসজিদের সময় চালু (on), সময়ের হিসাব ছাড়া (free) — ১/০ */
  ns?: { on: 0 | 1; free: 0 | 1 };
  /** প্রথম কোন তারিখে এই দিনের রিপোর্ট পূরণ হয়েছে (YYYY-MM-DD) */
  fd?: string;
  /** ফোনের স্ক্রিন টাইম থেকে নিজে নিজে আসা সোশ্যাল মিডিয়ার সময় */
  soc?: SocialUsage;
};

export type DayMap = Record<string, Day>;
export type Doc = Record<string, string>;

export function emptyDay(): Day {
  return { v: {}, namaz: [0, 0, 0, 0, 0], paper: false, body: false, self: false };
}

type StoreValue = {
  months: Record<string, DayMap>;
  docs: Record<string, Doc>;
  loadMonth: (ym: string) => void;
  loadDoc: (key: string) => void;
  saveDay: (date: string, day: Day) => Promise<void>;
  saveDoc: (key: string, doc: Doc) => Promise<void>;
  /** ফোনের সংরক্ষিত তথ্য বাইরে থেকে বদলালে (যেমন ব্যাকআপ রিস্টোর) খোলা সব তথ্য আবার পড়ে */
  reload: () => Promise<void>;
};

const Ctx = createContext<StoreValue | null>(null);

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [months, setMonths] = useState<Record<string, DayMap>>({});
  const [docs, setDocs] = useState<Record<string, Doc>>({});
  const monthsRef = useRef(months);
  monthsRef.current = months;
  const loading = useRef<Record<string, boolean>>({});

  const loadMonth = useCallback((ym: string) => {
    const id = 'd:' + ym;
    if (loading.current[id]) return;
    loading.current[id] = true;
    readJson<DayMap>(id, {}).then((data) => setMonths((m) => ({ ...m, [ym]: data })));
  }, []);

  const loadDoc = useCallback((key: string) => {
    if (loading.current[key]) return;
    loading.current[key] = true;
    readJson<Doc>(key, {}).then((data) => setDocs((d) => ({ ...d, [key]: data })));
  }, []);

  const saveDay = useCallback(async (date: string, day: Day) => {
    const ym = date.slice(0, 7);
    const id = 'd:' + ym;
    loading.current[id] = true;
    const current = monthsRef.current[ym] ?? (await readJson<DayMap>(id, {}));
    const next = { ...current, [date]: day };
    setMonths((m) => ({ ...m, [ym]: next }));
    await AsyncStorage.setItem(id, JSON.stringify(next));
  }, []);

  const saveDoc = useCallback(async (key: string, doc: Doc) => {
    loading.current[key] = true;
    setDocs((d) => ({ ...d, [key]: doc }));
    await AsyncStorage.setItem(key, JSON.stringify(doc));
  }, []);

  const reload = useCallback(async () => {
    const keys = Object.keys(loading.current);
    const nextMonths: Record<string, DayMap> = {};
    const nextDocs: Record<string, Doc> = {};
    for (const key of keys) {
      if (key.startsWith('d:')) nextMonths[key.slice(2)] = await readJson<DayMap>(key, {});
      else nextDocs[key] = await readJson<Doc>(key, {});
    }
    setMonths(nextMonths);
    setDocs(nextDocs);
  }, []);

  return <Ctx.Provider value={{ months, docs, loadMonth, loadDoc, saveDay, saveDoc, reload }}>{children}</Ctx.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('StoreProvider নেই');
  return v;
}

/** একটি মাসের সব দিনের রিপোর্ট; লোড না হওয়া পর্যন্ত undefined */
export function useMonth(ym: string): DayMap | undefined {
  const { months, loadMonth } = useStore();
  useEffect(() => {
    loadMonth(ym);
  }, [ym, loadMonth]);
  return months[ym];
}

/** পরিকল্পনা, প্রোফাইল ইত্যাদির একটি নথি; লোড না হওয়া পর্যন্ত undefined */
export function useDoc(key: string): Doc | undefined {
  const { docs, loadDoc } = useStore();
  useEffect(() => {
    loadDoc(key);
  }, [key, loadDoc]);
  return docs[key];
}

export const planKey = (ym: string) => 'plan:' + ym;
export const extraKey = (ym: string) => 'extra:' + ym;
export const yearKey = (y: number | string) => 'yplan:' + y;
export const PROFILE_KEY = 'profile';
