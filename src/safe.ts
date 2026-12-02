import type { Day, DayMap, Doc, Waqt } from './store';

/**
 * বাইরে থেকে আসা তথ্য (QR কোড, সার্ভার থেকে আসা অন্যের রিপোর্ট ও প্রোফাইল, Drive-এর ব্যাকআপ)
 * কখনো সরাসরি ব্যবহার হয় না। এই ফাংশনগুলো সেগুলোকে চেনা আকারে ছেঁটে নেয়:
 * ভুল ধরন বাদ, লম্বা লেখা কাটা, অজানা ঘর বাদ। এতে বানানো তথ্য দিয়ে অ্যাপ বন্ধ করা বা ভুল তথ্য ঢোকানো যায় না।
 */

export const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
export const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const CODE = /^[A-Z0-9-]{4,24}$/;

/** যেকোনো মানকে সীমিত দৈর্ঘ্যের লেখায় বদলায়; লেখা বা সংখ্যা না হলে ফাঁকা */
export function text(v: unknown, max = 200): string {
  if (typeof v === 'string') return v.slice(0, max);
  if (typeof v === 'number' && Number.isFinite(v)) return String(v).slice(0, max);
  return '';
}

/** সমতল লেখার তালিকা: শুধু লেখার মান, সীমিত সংখ্যক ঘর */
export function cleanDoc(raw: unknown, maxKeys = 30, maxLen = 300): Doc {
  const out: Doc = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let n = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= maxKeys) break;
    if (k.length > 40 || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    const t = text(v, maxLen);
    if (t === '' && typeof v !== 'string') continue;
    out[k] = t;
    n++;
  }
  return out;
}

function num(v: unknown, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(v, 0), max) : 0;
}

function cleanDay(raw: unknown): Day | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  const v: Record<string, number> = {};
  if (d.v && typeof d.v === 'object' && !Array.isArray(d.v)) {
    let n = 0;
    for (const [k, x] of Object.entries(d.v as Record<string, unknown>)) {
      if (n >= 60) break;
      if (k.length > 20 || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      v[k] = num(x, 100000);
      n++;
    }
  }
  const src = Array.isArray(d.namaz) ? d.namaz : [];
  const namaz = [0, 1, 2, 3, 4].map((i) => (src[i] === 1 || src[i] === 2 || src[i] === 3 ? src[i] : 0)) as Waqt[];
  const day: Day = { v, namaz, paper: d.paper === true, body: d.body === true, self: d.self === true };
  const soc = d.soc as { total?: unknown } | undefined;
  // অন্যের রিপোর্টে শুধু মোট সময়; কোন অ্যাপে কত তা কখনো রাখা হয় না
  if (soc && typeof soc === 'object') day.soc = { total: num(soc.total, 24 * 60), apps: {} };
  // কবে পূরণ হয়েছে ও সেদিনের নামাজ-সেটিং (দায়িত্বশীল দেরিতে পূরণ চিনতে পারেন); কারণগুলো যায় না
  if (typeof d.fd === 'string' && DATE.test(d.fd)) day.fd = d.fd;
  const ns = d.ns as { on?: unknown; free?: unknown } | undefined;
  if (ns && typeof ns === 'object') day.ns = { on: ns.on === 1 ? 1 : 0, free: ns.free === 1 ? 1 : 0 };
  return day;
}

/** অন্যের পাঠানো এক মাসের দৈনিক রিপোর্ট: শুধু সেই মাসের তারিখ, চেনা ঘর, সীমার মধ্যে সংখ্যা */
export function cleanDays(raw: unknown, ym?: string): DayMap {
  const out: DayMap = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let n = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= 31) break;
    if (!DATE.test(k) || (ym && !k.startsWith(ym + '-'))) continue;
    const day = cleanDay(v);
    if (!day) continue;
    out[k] = day;
    n++;
  }
  return out;
}

/**
 * নিজের রিপোর্ট পাঠানোর আগে ব্যক্তিগত অংশ বাদ দেয়:
 * কোন অ্যাপে কত সময় (শুধু মোট যায়) এবং জামায়াত ছুটে যাওয়ার কারণ।
 */
export function minimizeDays(days: DayMap, ym: string): DayMap {
  return cleanDays(days, ym);
}

/** ব্যাকআপ থেকে ফেরানোর সময় যে চাবিগুলো নেওয়া হয়; এর বাইরে কিছু ফোনে বসে না (A থেকে Z: রিপোর্ট, পরিকল্পনা, প্রোফাইল,
 * সিগনেচার ও সিগনেচারদাতা, নামাজ, সাংগঠনিক কাঠামো ও তার ছবি, সাংগঠনিক বার্তা, পরিচিতজন, থিম, লোগো, শপের ঠিকানা) */
const RESTORE_KEYS = [
  /^d:\d{4}-(0[1-9]|1[0-2])$/, /^plan:\d{4}-(0[1-9]|1[0-2])$/, /^extra:\d{4}-(0[1-9]|1[0-2])$/, /^yplan:\d{4}$/,
  /^(profile|mysign|signs|signers|namaz|contacts|logo|theme|orgmember|reports_seen)$/,
  /^org:v2$/, /^orgp:[A-Za-z0-9_-]{6,60}$/,
  /^orgmsg:(inbox|pidx)$/, /^orgmsg:p:[A-Za-z0-9_-]{6,60}$/,
  /^(shop_ship|shop_recent|push_pref)$/,
];
/** বড় হতে পারে এমন চাবি (অনেক মানুষ, অনেক সিগনেচার, ছবি) */
const BIG = /^(org:v2|signs|signers|orgmsg:inbox)$/;

/** ব্যাকআপের তথ্য যাচাই করে শুধু চেনা চাবি ও সঠিক JSON রাখে */
export function cleanBackup(raw: unknown): [string, string][] {
  const out: [string, string][] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (out.length >= 8000) break;
    // সাংগঠনিক কাঠামোর মূল ফাইল বড় হতে পারে (অনেক মানুষ), বাকিগুলো ছোট
    const max = BIG.test(k) ? 4_000_000 : 600_000;
    if (typeof v !== 'string' || v.length > max || !RESTORE_KEYS.some((r) => r.test(k))) continue;
    // কিছু চাবি সাদা লেখা (যেমন push_pref = '1'); বাকিগুলো JSON
    if (k !== 'push_pref') {
      try {
        const parsed = JSON.parse(v);
        if (!parsed || typeof parsed !== 'object' || (Array.isArray(parsed) && !/^orgmsg:(inbox|pidx)$/.test(k))) continue;
      } catch {
        continue;
      }
    } else if (v !== '0' && v !== '1') continue;
    out.push([k, v]);
  }
  return out;
}
