import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { dateKey } from '../bn';

/**
 * রিজালুল ফজর • ফজরের হিরো — ফোনে রাখা হিসাব (অফলাইনেও চলে; Drive ব্যাকআপে সাথে যায়)।
 * পড়ার সময়, ফজরের চেক-ইন, ৪০ দিনের চ্যালেঞ্জ, লক্ষ্য ও মনে করানোর সেটিং এখানে।
 * পয়েন্ট এখানে জমা থাকে না — প্রতিবার রিপোর্ট, সিগনেচার আর এই হিসাব থেকে নতুন করে গোনা হয় (engine.ts),
 * তাই আগের দিনের রিপোর্ট পরে লিখলে বা সিগনেচার এলে পয়েন্ট নিজে থেকেই ঠিক হয়ে যায়।
 */
export type HeroLog = {
  v: 1;
  /** যেদিন থেকে হিসাব শুরু */
  start: string;
  /** তারিখ → [কুরআন পড়ার সেকেন্ড, হাদীস পড়ার সেকেন্ড] */
  r: Record<string, [number, number]>;
  /** তারিখ → ফজরের চেক-ইনের সময় (দিনের মিনিট) */
  fj: Record<string, number>;
  /** সার্ভার যে চেক-ইনগুলো সময় মিলিয়ে নিয়েছে */
  fv: Record<string, 1>;
  /** কুরআন পড়ার দৈনিক লক্ষ্য (মিনিট); ০ = বন্ধ */
  goal: number;
  /** লক্ষ্য বদলের ইতিহাস: যেদিন থেকে → মিনিট (পুরনো দিনের বোনাস আগের লক্ষ্যেই থাকে) */
  gh: Record<string, number>;
  /** ৪০ দিনের ফজর চ্যালেঞ্জ শুরুর দিন */
  c40: string;
  /** কতবার ৪০ দিন পূরণ হয়েছে (শেষের তারিখ) */
  c40done: string[];
  /** ঘুমের আগে মনে করানো: চালু, সময় (দিনের মিনিট) */
  bedOn: boolean;
  bedAt: number;
  /** ফজরের সময় জাগানোর নোটিফিকেশন */
  wakeOn: boolean;
  /** লিডারবোর্ড: কোন কাঠামো (একাধিক থাকলে) */
  owner: string;
};

const KEY = 'hero:v1';

const fresh = (): HeroLog => ({
  v: 1,
  start: dateKey(new Date()),
  r: {},
  fj: {},
  fv: {},
  goal: 15,
  gh: {},
  c40: '',
  c40done: [],
  bedOn: false,
  bedAt: 22 * 60 + 30,
  wakeOn: true,
  owner: '',
});

const isDate = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
const clampNum = (x: unknown, lo: number, hi: number, d: number) => {
  const n = Number(x);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : d;
};

/** ব্যাকআপ থেকে আসা বা পুরনো তথ্যও নিরাপদে পড়া */
function clean(j: unknown): HeroLog {
  const b = fresh();
  if (!j || typeof j !== 'object') return b;
  const o = j as Record<string, unknown>;
  const out: HeroLog = { ...b };
  if (isDate(o.start)) out.start = o.start;
  if (o.r && typeof o.r === 'object') {
    for (const [d, v] of Object.entries(o.r as Record<string, unknown>)) {
      if (isDate(d) && Array.isArray(v)) out.r[d] = [clampNum(v[0], 0, MAX_DAY, 0), clampNum(v[1], 0, MAX_DAY, 0)];
    }
  }
  if (o.fj && typeof o.fj === 'object') for (const [d, v] of Object.entries(o.fj as Record<string, unknown>)) if (isDate(d)) out.fj[d] = clampNum(v, 0, 1439, 0);
  if (o.fv && typeof o.fv === 'object') for (const d of Object.keys(o.fv as object)) if (isDate(d)) out.fv[d] = 1;
  out.goal = clampNum(o.goal, 0, 180, b.goal);
  if (o.gh && typeof o.gh === 'object') for (const [d, v] of Object.entries(o.gh as Record<string, unknown>)) if (isDate(d)) out.gh[d] = clampNum(v, 0, 180, 15);
  out.c40 = isDate(o.c40) ? o.c40 : '';
  out.c40done = Array.isArray(o.c40done) ? (o.c40done as unknown[]).filter(isDate).slice(-50) : [];
  out.bedOn = o.bedOn === true;
  out.bedAt = clampNum(o.bedAt, 0, 1439, b.bedAt);
  out.wakeOn = o.wakeOn !== false;
  out.owner = typeof o.owner === 'string' && /^[0-9a-f-]{36}$/.test(o.owner) ? o.owner : '';
  return out;
}

/** একদিনে সর্বোচ্চ যত সেকেন্ড গোনা হয় (৬ ঘণ্টা) */
const MAX_DAY = 6 * 3600;

let state: HeroLog | null = null;
let loading: Promise<HeroLog> | null = null;
const subs = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  subs.forEach((f) => f());
}

export function loadHero(): Promise<HeroLog> {
  if (state) return Promise.resolve(state);
  if (!loading) {
    loading = AsyncStorage.getItem(KEY)
      .then((raw) => {
        const had = !!raw;
        state = raw ? clean(safeJson(raw)) : fresh();
        if (!had) AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
        emit();
        return state;
      })
      .catch(() => {
        state = fresh();
        emit();
        return state;
      });
  }
  return loading;
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

let held = false;
/** ব্যাকআপ রিস্টোরের আগে: জমা থাকা লেখা বাতিল, রিস্টোর শেষ না হওয়া পর্যন্ত কিছু লেখা হবে না */
export function holdHero() {
  held = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
}

/** ব্যাকআপ রিস্টোরের পর আবার পড়া */
export async function reloadHero() {
  held = false;
  state = null;
  loading = null;
  await loadHero();
}

function persist(now = false) {
  if (held) return;
  if (saveTimer) clearTimeout(saveTimer);
  const write = () => {
    saveTimer = null;
    if (state) AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  };
  if (now) write();
  else saveTimer = setTimeout(write, 3000);
}

// অ্যাপ পেছনে গেলে সঙ্গে সঙ্গে জমা
AppState.addEventListener('change', (s) => {
  if (s !== 'active' && saveTimer) persist(true);
});

export function updateHero(fn: (h: HeroLog) => HeroLog | void, opts: { now?: boolean; quiet?: boolean } = {}) {
  if (!state) return;
  // খসড়া কপিতে বদল করে সেটিকেই নতুন অবস্থা ধরা (আগে ফেরত না দিলে বদল হারিয়ে যেত — অভ্যাসের সেটিং, চেক-ইন কাজ করত না)
  const draft: HeroLog = { ...state, r: { ...state.r }, fj: { ...state.fj }, fv: { ...state.fv }, gh: { ...state.gh }, c40done: [...state.c40done] };
  const next = fn(draft);
  state = next ?? draft;
  persist(opts.now);
  if (!opts.quiet) emit();
}

const subscribe = (cb: () => void) => {
  subs.add(cb);
  loadHero();
  return () => {
    subs.delete(cb);
  };
};
const snap = () => state;
/** এই মুহূর্তের হিসাব (হুক ছাড়া) */
export const heroNow = () => state;

/** ফোনে রাখা হিসাব; প্রথমবার পড়া শেষ না হওয়া পর্যন্ত null */
export function useHeroLog(): HeroLog | null {
  return useSyncExternalStore(subscribe, snap, snap);
}

// ---- পড়ার সেকেন্ড (timer.ts থেকে প্রতি সেকেন্ডে) ----
let quietTicks = 0;
export function addRead(kind: 'q' | 'h', sec: number) {
  if (!state) {
    loadHero();
    return;
  }
  const d = dateKey(new Date());
  const cur = state.r[d] ?? [0, 0];
  const next: [number, number] = kind === 'q' ? [Math.min(MAX_DAY, cur[0] + sec), cur[1]] : [cur[0], Math.min(MAX_DAY, cur[1] + sec)];
  state = { ...state, r: { ...state.r, [d]: next } };
  persist();
  // প্রতি সেকেন্ডে সব পাতা আবার আঁকার দরকার নেই — ১৫ সেকেন্ডে একবার জানায়
  quietTicks += sec;
  if (quietTicks >= 15) {
    quietTicks = 0;
    emit();
  }
}
