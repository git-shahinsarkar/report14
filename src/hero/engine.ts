import { addDays } from '../bn';
import { reportWritten } from '../deen/notify';
import type { Sign } from '../sign';
import type { Day, DayMap } from '../store';
import type { HeroLog } from './store';

/**
 * ফজরের হিরো — পয়েন্টের হিসাব (ফোনেই, প্রতিবার নতুন করে)।
 *
 * প্রতিদিন:
 *  রিপোর্ট সেদিনই লেখা ২০ · পরদিন লেখা ১০ · আরও পরে ০
 *  ফজরের চেক-ইন ১৫ · পাঁচ ওয়াক্ত পূর্ণ ১০
 *  কুরআন প্রতি ৫ মিনিটে ২ (দিনে সর্বোচ্চ ২০) · হাদীস প্রতি ৫ মিনিটে ২ (সর্বোচ্চ ১০)
 *  সীরাহ প্রতি ১০ মিনিটে ২ (সর্বোচ্চ ২০) + প্রতিটি পর্ব শুনে শেষ করলে ৫ (দিনে ৪টি পর্যন্ত)
 *  কুরআনের নিজের লক্ষ্য পূরণ +৫
 *  দায়িত্বশীলের সিগনেচার পাওয়া মাসের দিনগুলো ×১.২
 *  সফল দিনে ধারা ৭+ হলে ×১.১০, ৩০+ হলে ×১.২৫
 * সফল দিন = ফজর (চেক-ইন বা ফজরের নামাজ) + সেদিনের রিপোর্ট (পরদিনের মধ্যে) + অন্তত ৫ মিনিট কুরআন।
 * ধারা: প্রতি ৭টি সফল দিনে ১টি "ফ্রিজ" (সর্বোচ্চ ২টি) — একটি দিন ছুটে গেলেও ধারা ভাঙে না।
 * ফিরে আসা: ধারা ভাঙার ১৪ দিনের মধ্যে টানা ৩টি সফল দিন হলে আগের ধারার অর্ধেক ফেরত।
 * ফজর সাথী, মসজিদের QR আর দাওয়াতের পয়েন্ট সার্ভার দেয় (এখানে নয়)।
 */

export const PTS = {
  report: 20,
  reportLate: 10,
  fajr: 15,
  five: 10,
  quranPer5: 2,
  quranMax: 20,
  hadithPer5: 2,
  hadithMax: 10,
  seerahPer10: 2,
  seerahMax: 20,
  episode: 5,
  episodeMax: 4,
  goal: 5,
  sign: 1.2,
  streak7: 1.1,
  streak30: 1.25,
  minQuranSec: 5 * 60,
  freezeEvery: 7,
  freezeMax: 2,
  comebackDays: 3,
  comebackWithin: 14,
} as const;

export type DayCalc = {
  d: string;
  /** রিপোর্টের পয়েন্ট (২০/১০/০) */
  report: number;
  written: boolean;
  /** রিপোর্ট পরে লেখা (পরদিন) */
  late: boolean;
  checkin: boolean;
  fajr: number;
  fajrDone: boolean;
  five: number;
  qsec: number;
  q: number;
  hsec: number;
  h: number;
  ssec: number;
  eps: number;
  s: number;
  goalMin: number;
  goal: number;
  base: number;
  signed: boolean;
  mult: number;
  streak: number;
  frozen: boolean;
  pts: number;
  ok: boolean;
};

export type Badge = { id: string; name: string; sub: string; got: boolean; pct: number; icon: string };

export type HeroCalc = {
  days: DayCalc[];
  by: Record<string, DayCalc>;
  today: DayCalc;
  total: number;
  streak: number;
  best: number;
  freezes: number;
  /** পরের ফ্রিজ পেতে আর কত সফল দিন */
  toFreeze: number;
  comeback: { lost: number; run: number; left: number } | null;
  okDays: number;
  fajrDays: number;
  c40: { start: string; count: number; failed: string; done: string } | null;
  week: { d: string; pts: number; ok: boolean }[];
  totals: { qsec: number; hsec: number; sameDay: number; five: number };
};

export type EngineIn = {
  log: HeroLog;
  today: string;
  months: Record<string, DayMap | undefined>;
  signs: Sign[];
  seerahDays: Record<string, number>;
  /** পর্ব → যে তারিখে শুনে শেষ হলো */
  seerahAt: Record<string, string>;
};

const goodNamaz = (x: number) => x === 1 || x === 2;

function goalOn(log: HeroLog, d: string): number {
  let best = '';
  for (const k of Object.keys(log.gh)) if (k <= d && k > best) best = k;
  return best ? log.gh[best] : log.goal;
}

export function monthsBetween(a: string, b: string): string[] {
  const out: string[] = [];
  let y = Number(a.slice(0, 4));
  let m = Number(a.slice(5, 7));
  const end = b.slice(0, 7);
  for (let i = 0; i < 240; i++) {
    const ym = y + '-' + (m < 10 ? '0' + m : m);
    out.push(ym);
    if (ym >= end) break;
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

export function computeHero(inp: EngineIn): HeroCalc {
  const { log, today, months, signs } = inp;
  const start = log.start <= today ? log.start : today;
  const epsByDay: Record<string, number> = {};
  for (const d of Object.values(inp.seerahAt)) epsByDay[d] = (epsByDay[d] ?? 0) + 1;
  // সিগনেচার: মাস → সবচেয়ে শেষের সিগনেচারের তারিখ (সেই তারিখ পর্যন্ত মাসের দিনগুলো ×১.২)
  const signUpTo: Record<string, string> = {};
  for (const sg of signs) {
    if (!sg?.ym) continue;
    const upto = /^\d{4}-\d{2}-\d{2}$/.test(sg.date ?? '') ? sg.date : sg.ym + '-31';
    if (!signUpTo[sg.ym] || upto > signUpTo[sg.ym]) signUpTo[sg.ym] = upto;
  }

  const days: DayCalc[] = [];
  const by: Record<string, DayCalc> = {};
  let streak = 0;
  let best = 0;
  let freezes = 0;
  let earn = 0;
  let run = 0;
  let lost = 0;
  let lostAt = '';
  let total = 0;
  let okDays = 0;
  let fajrDays = 0;
  const totals = { qsec: 0, hsec: 0, sameDay: 0, five: 0 };

  for (let d = start, guard = 0; d <= today && guard < 4000; d = addDays(d, 1), guard++) {
    const day: Day | undefined = months[d.slice(0, 7)]?.[d];
    const written = reportWritten(day);
    const fd = day?.fd ?? '';
    const sameDay = written && !!fd && fd <= d;
    const late = written && !sameDay && fd === addDays(d, 1);
    const report = sameDay ? PTS.report : late ? PTS.reportLate : 0;
    const checkin = log.fj[d] != null;
    const fajrDone = checkin || goodNamaz(day?.namaz?.[0] ?? 0);
    const fiveOk = Array.isArray(day?.namaz) && day!.namaz.length >= 5 && day!.namaz.slice(0, 5).every(goodNamaz);
    const [qsec, hsec] = log.r[d] ?? [0, 0];
    const ssec = Math.round(inp.seerahDays[d] ?? 0);
    const eps = Math.min(PTS.episodeMax, epsByDay[d] ?? 0);
    const q = Math.min(PTS.quranMax, Math.floor(qsec / 300) * PTS.quranPer5);
    const h = Math.min(PTS.hadithMax, Math.floor(hsec / 300) * PTS.hadithPer5);
    const s = Math.min(PTS.seerahMax, Math.floor(ssec / 600) * PTS.seerahPer10) + eps * PTS.episode;
    const goalMin = goalOn(log, d);
    const goal = goalMin > 0 && qsec >= goalMin * 60 ? PTS.goal : 0;
    const fajr = checkin ? PTS.fajr : 0;
    const five = fiveOk ? PTS.five : 0;
    const base = report + fajr + five + q + h + s + goal;
    const signed = !!signUpTo[d.slice(0, 7)] && d <= signUpTo[d.slice(0, 7)];
    // দুই দিন পর্যন্ত রিপোর্ট লেখার সুযোগ: সফল দিনে রিপোর্ট সেদিন বা পরদিন লেখা
    const ok = fajrDone && (sameDay || late) && qsec >= PTS.minQuranSec;

    let frozen = false;
    if (ok) {
      streak++;
      run++;
      earn++;
      if (earn >= PTS.freezeEvery) {
        earn = 0;
        freezes = Math.min(PTS.freezeMax, freezes + 1);
      }
      if (lost > 0 && run >= PTS.comebackDays) {
        streak += Math.floor(lost / 2);
        lost = 0;
      }
      okDays++;
    } else if (d !== today) {
      // আজকের দিন এখনো শেষ হয়নি, তাই আজ ছুটে যাওয়া ধরা হয় না
      if (streak > 0 && freezes > 0) {
        freezes--;
        frozen = true;
      } else {
        if (streak >= 3) {
          lost = streak;
          lostAt = d;
        }
        streak = 0;
        run = 0;
        earn = 0;
      }
    }
    if (lost > 0 && lostAt && addDays(lostAt, PTS.comebackWithin) < d) lost = 0;
    if (fajrDone) fajrDays++;
    best = Math.max(best, streak);
    const mult = ok ? (streak >= 30 ? PTS.streak30 : streak >= 7 ? PTS.streak7 : 1) : 1;
    const pts = Math.round(base * (signed ? PTS.sign : 1) * mult);
    total += pts;
    totals.qsec += qsec;
    totals.hsec += hsec;
    if (sameDay) totals.sameDay++;
    if (fiveOk) totals.five++;
    const c: DayCalc = { d, report, written, late, checkin, fajr, fajrDone, five, qsec, q, hsec, h, ssec, eps, s, goalMin, goal, base, signed, mult, streak, frozen, pts, ok };
    days.push(c);
    by[d] = c;
  }

  const todayCalc = by[today] ?? days[days.length - 1];

  // ৪০ দিনের ফজর চ্যালেঞ্জ: শুরু থেকে টানা প্রতিদিন ফজর; একদিন ছুটলে আবার শুরু করতে হয়
  let c40: HeroCalc['c40'] = null;
  if (log.c40) {
    let count = 0;
    let failed = '';
    let done = '';
    for (let d = log.c40, g = 0; d <= today && g < 400; d = addDays(d, 1), g++) {
      const c = by[d];
      const fj = c ? c.fajrDone : log.fj[d] != null;
      if (fj) {
        count++;
        if (count >= 40) {
          done = d;
          break;
        }
      } else if (d !== today) {
        failed = d;
        break;
      }
    }
    c40 = { start: log.c40, count, failed, done };
  }

  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((d) => ({ d, pts: by[d]?.pts ?? 0, ok: !!by[d]?.ok }));
  return {
    days,
    by,
    today: todayCalc,
    total,
    streak,
    best,
    freezes,
    toFreeze: freezes >= PTS.freezeMax ? 0 : PTS.freezeEvery - earn,
    comeback: lost > 0 ? { lost, run, left: Math.max(0, PTS.comebackDays - run) } : null,
    okDays,
    fajrDays,
    c40,
    week,
    totals,
  };
}

/** সার্ভারে পাঠানোর জন্য শেষ ১০ দিনের সারাংশ (শুধু পয়েন্ট, সফল দিন, ফজর — রিপোর্টের লেখা নয়) */
export function submitDays(c: HeroCalc): { d: string; p: number; ok: boolean; f: boolean }[] {
  return c.days.slice(-10).map((x) => ({ d: x.d, p: Math.max(0, Math.min(200, x.pts)), ok: x.ok, f: x.fajrDone }));
}

// ---- স্তর ----
export const LEVELS = [
  { min: 0, name: 'সূচনা', sub: 'প্রথম পদক্ষেপ' },
  { min: 300, name: 'পথিক', sub: 'পথে নেমেছেন' },
  { min: 1000, name: 'নিয়মিত', sub: 'অভ্যাস গড়ে উঠছে' },
  { min: 2500, name: 'অবিচল', sub: 'ধারাবাহিকতার মানুষ' },
  { min: 5000, name: 'অগ্রগামী', sub: 'অন্যদের প্রেরণা' },
  { min: 10000, name: 'ফজরের হিরো', sub: 'রিজালুল ফজর' },
];

export function levelOf(points: number) {
  let i = 0;
  for (let k = 0; k < LEVELS.length; k++) if (points >= LEVELS[k].min) i = k;
  const next = LEVELS[i + 1];
  const pct = next ? (points - LEVELS[i].min) / (next.min - LEVELS[i].min) : 1;
  return { i, ...LEVELS[i], next: next ?? null, pct: Math.max(0, Math.min(1, pct)), left: next ? next.min - points : 0 };
}

// ---- ব্যাজ ----
export function badgesOf(c: HeroCalc, extra: { pals: number; refs: number; seerahDone: number; c40done: number; signedMonths: number; checkins: number }): Badge[] {
  const pct = (a: number, b: number) => Math.max(0, Math.min(1, a / b));
  const list: Omit<Badge, 'got'>[] = [
    { id: 'dawn', name: 'প্রথম ভোর', sub: 'প্রথম ফজর চেক-ইন', pct: pct(extra.checkins, 1), icon: 'sun' },
    { id: 's7', name: 'সাত দিনের ধারা', sub: 'টানা ৭টি সফল দিন', pct: pct(c.best, 7), icon: 'fire' },
    { id: 's30', name: 'মাসজুড়ে অবিচল', sub: 'টানা ৩০টি সফল দিন', pct: pct(c.best, 30), icon: 'fire' },
    { id: 'c40', name: 'চল্লিশের বিজয়ী', sub: '৪০ দিন টানা ফজর', pct: extra.c40done ? 1 : pct(c.c40?.count ?? 0, 40), icon: 'crescent' },
    { id: 's100', name: 'শততম ভোর', sub: 'টানা ১০০টি সফল দিন', pct: pct(c.best, 100), icon: 'crown' },
    { id: 'quran', name: 'কুরআনের সাথী', sub: 'মোট ১০ ঘণ্টা কুরআন পড়া', pct: pct(c.totals.qsec, 36000), icon: 'quran' },
    { id: 'hadith', name: 'হাদীসপ্রেমী', sub: 'মোট ৫ ঘণ্টা হাদীস পড়া', pct: pct(c.totals.hsec, 18000), icon: 'hadis' },
    { id: 'seerah', name: 'সীরাহর শ্রোতা', sub: '১০টি পর্ব শুনে শেষ', pct: pct(extra.seerahDone, 10), icon: 'headphones' },
    { id: 'writer', name: 'নিয়মিত লেখক', sub: '৩০ দিন সেদিনই রিপোর্ট', pct: pct(c.totals.sameDay, 30), icon: 'pen' },
    { id: 'five', name: 'নামাজে অটল', sub: '৩০ দিন পাঁচ ওয়াক্ত পূর্ণ', pct: pct(c.totals.five, 30), icon: 'namaz' },
    { id: 'pal', name: 'ফজরের বন্ধু', sub: '৫ বার ফজর সাথীর QR', pct: pct(extra.pals, 5), icon: 'users' },
    { id: 'signed', name: 'স্বীকৃত মাস', sub: 'দায়িত্বশীলের সিগনেচার', pct: pct(extra.signedMonths, 1), icon: 'shieldCheck' },
    { id: 'dawah', name: 'দাওয়াতি', sub: '১ জনকে হিরো বানানো', pct: pct(extra.refs, 1), icon: 'heart' },
  ];
  return list.map((b) => ({ ...b, got: b.pct >= 1 }));
}
