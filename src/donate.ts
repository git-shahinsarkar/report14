import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './auth';
import { safeUrl } from './remote';
import { text } from './safe';

/**
 * ডোনেশন পাতা: সব লেখা ও পেমেন্ট মাধ্যম ড্যাশবোর্ড (shahinsarkar.com/admin → ব্যক্তিগত রিপোর্ট → ডোনেশন) থেকে আসে।
 * শেষবার পাওয়া তথ্য ফোনে থাকে, তাই ইন্টারনেট না থাকলেও পাতাটি খোলে। সব মান যাচাই করে নেওয়া হয়।
 */
export type MethodType = 'bank' | 'bkash_merchant' | 'bkash_personal' | 'nagad' | 'rocket';
export type Method = { id: string; type: MethodType; number: string; name: string; bank: string; branch: string; routing: string; note: string };
export type Donation = { enabled: boolean; title: string; body: string; button: string; thanks: string; image: string; methods: Method[] };

export const METHOD_LOOK: Record<MethodType, { name: string; short: string; color: string }> = {
  bkash_merchant: { name: 'বিকাশ পেমেন্ট', short: 'বিকাশ', color: '#E2136E' },
  bkash_personal: { name: 'বিকাশ পার্সোনাল', short: 'বিকাশ', color: '#E2136E' },
  nagad: { name: 'নগদ', short: 'নগদ', color: '#F15A22' },
  rocket: { name: 'রকেট', short: 'রকেট', color: '#8C3494' },
  bank: { name: 'ব্যাংক', short: 'ব্যাংক', color: '#0B2434' },
};
const TYPES = Object.keys(METHOD_LOOK) as MethodType[];
const KEY = 'donation_cache';
const EMPTY: Donation = { enabled: false, title: '', body: '', button: 'ডোনেট করুন', thanks: '', image: '', methods: [] };

function clean(raw: unknown): Donation {
  if (!raw || typeof raw !== 'object') return EMPTY;
  const r = raw as Record<string, unknown>;
  const methods = (Array.isArray(r.methods) ? r.methods : [])
    .slice(0, 12)
    .map((m, i): Method | null => {
      if (!m || typeof m !== 'object') return null;
      const x = m as Record<string, unknown>;
      const type = TYPES.find((t) => t === x.type);
      if (!type || x.enabled === false) return null;
      return {
        id: text(x.id, 20) || String(i),
        type,
        number: text(x.number, 40).replace(/[^\w\s.-]/g, ''),
        name: text(x.name, 100),
        bank: text(x.bank, 100),
        branch: text(x.branch, 100),
        routing: text(x.routing, 30),
        note: text(x.note, 200),
      };
    })
    .filter((m): m is Method => !!m && !!m.number);
  return {
    enabled: r.enabled === true,
    title: text(r.title, 120),
    body: text(r.body, 4000),
    button: text(r.button, 30) || 'ডোনেট করুন',
    thanks: text(r.thanks, 300),
    image: safeUrl(r.image_url ?? r.image),
    methods,
  };
}

let current: Donation = EMPTY;
let loaded = false;
let fetchedAt = 0;
const listeners = new Set<() => void>();
const set = (d: Donation) => {
  current = d;
  listeners.forEach((l) => l());
};

export async function refreshDonation(force = false) {
  if (!loaded) {
    loaded = true;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) set(clean(JSON.parse(raw)));
    } catch {
      /* ignore */
    }
  }
  if (!supabase || (!force && Date.now() - fetchedAt < 10 * 60 * 1000)) return;
  fetchedAt = Date.now();
  try {
    const { data, error } = await supabase.from('donation').select('*').eq('id', 1).maybeSingle();
    if (error || !data) return;
    const d = clean(data);
    set(d);
    await AsyncStorage.setItem(KEY, JSON.stringify({ ...d, image_url: d.image }));
  } catch {
    /* ইন্টারনেট না থাকলে আগেরটা */
  }
}

export function useDonation(): Donation {
  useEffect(() => {
    refreshDonation();
  }, []);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current
  );
}
