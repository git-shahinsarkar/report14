import { daysInMonth, num } from './bn';
import { summarize, Sum } from './calc';
import { PLAN_SECTIONS } from './forms';
import type { IconName } from './icons';
import type { DayMap, Doc } from './store';

/**
 * পরিকল্পনা বনাম অর্জন: মাসিক পরিকল্পনার প্রতিটি সংখ্যার সাথে দৈনিক রিপোর্টের হিসাব মিলিয়ে
 * শতাংশ, সময়ের তুলনায় গতি (চলতি মাসে) আর ঘাটতি পূরণে বাকি দিনগুলোতে কত লাগবে — সব এখানে।
 */
export type MetricKind = 'avg' | 'total' | 'days';
export type Metric = {
  id: string;
  group: string;
  icon: IconName;
  label: string;
  unit: string;
  kind: MetricKind;
  got: number;
  goal: number;
  /** কম হলেই ভালো (যেমন সোশ্যাল মিডিয়ার সময়) */
  lower?: boolean;
  /** ০–১০০+ অর্জনের হার (লক্ষ্য না থাকলে null) */
  pct: number | null;
  /** সময়ের হিসেবে এখন পর্যন্ত যতটা হওয়া উচিত ছিল (০–১) */
  pace: number;
  /** পিছিয়ে থাকলে কতটা */
  deficit: number;
  /** লক্ষ্য ছুঁতে বাকি দিনগুলোতে প্রতিদিন কত লাগবে (শুধু চলতি মাসে) */
  needPerDay: number | null;
};
export type Progress = {
  ym: string;
  sum: Sum;
  metrics: Metric[];
  /** লক্ষ্য আছে এমনগুলোর গড় অর্জন (প্রতিটি সর্বোচ্চ ১০০ ধরে) */
  score: number;
  met: number;
  withGoal: number;
  /** মাসের কতটা সময় পেরিয়েছে (০–১) */
  elapsed: number;
  daysLeft: number;
  /** সময়ের তুলনায় সামগ্রিক অবস্থা: + এগিয়ে, − পিছিয়ে (শতাংশ পয়েন্ট) */
  ahead: number;
  hasPlan: boolean;
  jamaatRate: number;
};

const r1 = (x: number) => Math.round(x * 10) / 10;
const sumOf = (plan: Doc, keys: string[]) => keys.reduce((a, k) => a + num(plan[k]), 0);
const keysOf = (id: string) => (PLAN_SECTIONS.find((s) => s.id === id)?.fields ?? []).filter((f) => !f.text && !f.check).map((f) => f.k);

export function progressOf(ym: string, days: DayMap, plan: Doc, today: string): Progress {
  const sum = summarize(days);
  const total = daysInMonth(ym);
  const cur = today.slice(0, 7);
  const past = ym < cur;
  const dayNo = past ? total : ym === cur ? Number(today.slice(8, 10)) : 0;
  const elapsed = Math.min(1, dayNo / total);
  const daysLeft = past ? 0 : Math.max(0, total - dayNo + (ym === cur ? 1 : 0));
  const jamaatRate = sum.reported ? sum.jamaat / (sum.reported * 5) : 0;

  const raw: Omit<Metric, 'pct' | 'pace' | 'deficit' | 'needPerDay'>[] = [
    { id: 'q_days', group: 'কুরআন', icon: 'quran', label: 'কুরআন অধ্যয়নের দিন', unit: 'দিন', kind: 'days', got: sum.qDays, goal: num(plan.q_days) },
    { id: 'q_til', group: 'কুরআন', icon: 'quran', label: 'গড় তিলাওয়াত', unit: 'আয়াত', kind: 'avg', got: sum.tilAvg, goal: num(plan.q_til) },
    { id: 'q_taf', group: 'কুরআন', icon: 'quran', label: 'গড় তাফসির', unit: 'আয়াত', kind: 'avg', got: sum.tafAvg, goal: num(plan.q_taf) },
    { id: 'h_days', group: 'হাদিস', icon: 'hadis', label: 'হাদিস অধ্যয়নের দিন', unit: 'দিন', kind: 'days', got: sum.hDays, goal: num(plan.h_days) },
    { id: 'h_avg', group: 'হাদিস', icon: 'hadis', label: 'গড় হাদিস', unit: 'টি', kind: 'avg', got: sum.hAvg, goal: num(plan.h_avg) },
    { id: 'l_pages', group: 'সাহিত্য', icon: 'pen', label: 'সাহিত্য অধ্যয়ন', unit: 'পৃষ্ঠা', kind: 'total', got: sum.litTotal, goal: num(plan.l_pages) || num(plan.l_syl) + num(plan.l_oth) },
    { id: 'l_syl', group: 'সাহিত্য', icon: 'pen', label: 'সিলেবাসের বই', unit: 'পৃষ্ঠা', kind: 'total', got: sum.litSyl, goal: num(plan.l_syl) },
    { id: 't_days', group: 'পড়াশোনা', icon: 'cap', label: 'পাঠ্যপুস্তকের দিন', unit: 'দিন', kind: 'days', got: sum.tDays, goal: num(plan.t_days) },
    { id: 't_avg', group: 'পড়াশোনা', icon: 'cap', label: 'গড় পড়াশোনা', unit: 'ঘণ্টা', kind: 'avg', got: sum.tAvg, goal: num(plan.t_avg) },
    { id: 't_cls', group: 'পড়াশোনা', icon: 'cap', label: 'ক্লাস', unit: 'টি', kind: 'total', got: sum.clsTotal, goal: num(plan.t_cls) },
    { id: 'contact', group: 'যোগাযোগ', icon: 'users', label: 'মোট যোগাযোগ', unit: 'জন', kind: 'total', got: sum.contactTotal, goal: sumOf(plan, keysOf('contact')) },
    { id: 'o_days', group: 'সাংগঠনিক', icon: 'flag', label: 'সাংগঠনিক কাজের দিন', unit: 'দিন', kind: 'days', got: sum.oDays, goal: num(plan.o_days) },
    { id: 'o_avg', group: 'সাংগঠনিক', icon: 'flag', label: 'গড় সাংগঠনিক সময়', unit: 'ঘণ্টা', kind: 'avg', got: sum.oAvg, goal: num(plan.o_avg) },
    { id: 'o_davg', group: 'সাংগঠনিক', icon: 'flag', label: 'গড় দাওয়াতি কাজ', unit: 'ঘণ্টা', kind: 'avg', got: sum.dAvg, goal: num(plan.o_davg) },
    { id: 'dist', group: 'বিতরণ', icon: 'send', label: 'মোট বিতরণ', unit: 'টি', kind: 'total', got: sum.distTotal, goal: sumOf(plan, keysOf('dist')) },
    { id: 's_avg', group: 'সময়', icon: 'clock', label: 'সোশ্যাল মিডিয়া (সর্বোচ্চ)', unit: 'ঘণ্টা', kind: 'avg', got: sum.sAvg, goal: num(plan.s_avg), lower: true },
    { id: 'sl_avg', group: 'সময়', icon: 'moon', label: 'গড় ঘুম', unit: 'ঘণ্টা', kind: 'avg', got: sum.slAvg, goal: num(plan.sl_avg) },
    { id: 'jamaat', group: 'নামাজ', icon: 'namaz', label: 'জামায়াতে নামাজ', unit: '%', kind: 'avg', got: Math.round(jamaatRate * 100), goal: plan.n_jam === '1' ? 100 : 0 },
  ];

  const metrics: Metric[] = raw.map((m) => {
    if (m.goal <= 0) return { ...m, pct: null, pace: elapsed, deficit: 0, needPerDay: null };
    const pct = m.lower ? (m.got <= m.goal ? 100 : Math.max(0, Math.round((m.goal / Math.max(m.got, 0.01)) * 100))) : Math.round((m.got / m.goal) * 100);
    // গড়ের লক্ষ্য মাসজুড়ে একই; মোট/দিনের লক্ষ্য সময়ের সাথে বাড়ে
    const pace = m.kind === 'avg' ? 1 : elapsed;
    const expected = m.goal * pace;
    const deficit = m.lower ? Math.max(0, m.got - m.goal) : Math.max(0, r1(expected - m.got));
    let needPerDay: number | null = null;
    if (!past && daysLeft > 0 && !m.lower && m.got < m.goal) {
      if (m.kind === 'avg') {
        const n = Math.max(1, sum.reported);
        needPerDay = r1((m.goal * (n + daysLeft) - m.got * n) / daysLeft);
      } else if (m.kind === 'total') needPerDay = r1((m.goal - m.got) / daysLeft);
      else needPerDay = m.goal - m.got > daysLeft ? null : 1;
    }
    return { ...m, pct, pace, deficit, needPerDay };
  });
  const goals = metrics.filter((m) => m.pct != null);
  const score = goals.length ? Math.round(goals.reduce((a, m) => a + Math.min(100, m.pct ?? 0), 0) / goals.length) : 0;
  const expectedScore = goals.length ? Math.round(goals.reduce((a, m) => a + Math.min(100, m.pace * 100), 0) / goals.length) : 0;
  return {
    ym,
    sum,
    metrics,
    score,
    met: goals.filter((m) => (m.pct ?? 0) >= 100).length,
    withGoal: goals.length,
    elapsed,
    daysLeft,
    ahead: score - expectedScore,
    hasPlan: goals.length > 0,
    jamaatRate,
  };
}

/** সবচেয়ে পিছিয়ে থাকা লক্ষ্যগুলো (সময়ের তুলনায়), ঘাটতির ক্রমে */
export function gaps(p: Progress): Metric[] {
  return p.metrics
    .filter((m) => m.pct != null && (m.lower ? m.got > m.goal : (m.pct ?? 0) < Math.round(m.pace * 100)))
    .sort((a, b) => (a.pct ?? 0) - Math.round(a.pace * 100) - ((b.pct ?? 0) - Math.round(b.pace * 100)));
}

// ---------- কোন মাসে তথ্য আছে (বিশ্লেষণের বছর/মাস বাছাইয়ে শুধু এগুলোই দেখায়) ----------
type DayLike = { v?: Record<string, unknown>; namaz?: unknown[]; paper?: boolean; body?: boolean; self?: boolean; soc?: { total?: number } };
const anyNum = (v: unknown) => (typeof v === 'number' ? (Number.isFinite(v) ? v : 0) : typeof v === 'string' ? num(v) : 0);

/** একটি দিনে কোনো কিছু লেখা হয়েছে কি না */
export function dayHasData(d: unknown): boolean {
  if (!d || typeof d !== 'object') return false;
  const x = d as DayLike;
  if (x.paper === true || x.body === true || x.self === true) return true;
  if (Array.isArray(x.namaz) && x.namaz.some((w) => typeof w === 'number' && w > 0)) return true;
  if (x.v && typeof x.v === 'object' && Object.values(x.v).some((n) => anyNum(n) > 0)) return true;
  return typeof x.soc?.total === 'number' && x.soc.total > 0;
}

/** মাসে কত দিনের রিপোর্ট আছে */
export function reportedDays(days: unknown): number {
  if (!days || typeof days !== 'object') return 0;
  return Object.values(days as Record<string, unknown>).filter(dayHasData).length;
}

/** পরিকল্পনায় অন্তত একটি লক্ষ্য দেওয়া আছে কি না */
export function planHasData(plan: unknown): boolean {
  if (!plan || typeof plan !== 'object') return false;
  return Object.values(plan as Record<string, unknown>).some((v) => anyNum(v) > 0);
}

export type MonthInfo = { ym: string; days: number; plan: boolean };
