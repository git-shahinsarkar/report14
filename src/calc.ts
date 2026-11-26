import { bn, round1 } from './bn';
import { CONTACT_FIELDS, DIST_FIELDS, EXTRA_FIELDS, Field } from './forms';
import type { IconName } from './icons';
import type { Day, DayMap, Doc } from './store';

/** দৈনিক রিপোর্টে মোট কয়টি "ঘর" গোনা হয় */
export const SLOT_COUNT = 14;
/** এতগুলো ঘর পূরণ হলে দিনটি "পূর্ণ" ধরা হয় */
export const FULL_AT = 10;

const g = (d: Day, k: string) => d.v[k] || 0;
const any = (d: Day, keys: string[]) => keys.some((k) => g(d, k) > 0);

/** সোশ্যাল মিডিয়ার সময়, মিনিটে (স্বয়ংক্রিয় থাকলে সেটি, নইলে হাতে লেখা ঘণ্টা) */
export function socialMinutes(d: Day): number {
  if (d.soc) return d.soc.total;
  return g(d, 'soc') * 60;
}

/** ১৪টির মধ্যে কয়টি ঘর পূরণ হয়েছে */
export function filledCount(d: Day | undefined): number {
  if (!d) return 0;
  const slots = [
    d.namaz.some((w) => w > 0),
    any(d, ['til', 'taf']),
    g(d, 'had') > 0,
    any(d, ['syl', 'oth']),
    g(d, 'txt') > 0,
    any(d, ['cls', 'att']),
    any(d, CONTACT_FIELDS.map((f) => f.k)),
    any(d, DIST_FIELDS.map((f) => f.k)),
    any(d, ['daw', 'org']),
    d.soc != null || g(d, 'soc') > 0,
    d.paper,
    d.body,
    d.self,
    g(d, 'slp') > 0,
  ];
  return slots.filter(Boolean).length;
}

export type DayStatus = 'none' | 'partial' | 'full';

export function dayStatus(d: Day | undefined): DayStatus {
  const n = filledCount(d);
  if (n === 0) return 'none';
  return n >= FULL_AT ? 'full' : 'partial';
}

export type Sum = {
  reported: number; full: number; partial: number;
  qDays: number; tilAvg: number; tafAvg: number;
  hDays: number; hAvg: number;
  litTotal: number; litSyl: number; litOth: number;
  tDays: number; tAvg: number; clsTotal: number; attTotal: number;
  jamaat: number; alone: number; kaza: number; namazAvg: number;
  contacts: Record<string, number>; contactTotal: number;
  dist: Record<string, number>; distTotal: number;
  oDays: number; oAvg: number; dDays: number; dAvg: number; xDays: number; xAvg: number;
  sDays: number; sAvg: number; slDays: number; slAvg: number;
  selfDays: number; bodyDays: number; paperDays: number;
};

/** যে দিনগুলোতে মান শূন্যের বেশি, সেগুলোর সংখ্যা ও গড় */
function daysAvg(values: number[]): [number, number] {
  const used = values.filter((x) => x > 0);
  if (used.length === 0) return [0, 0];
  return [used.length, round1(used.reduce((a, b) => a + b, 0) / used.length)];
}

const total = (values: number[]) => round1(values.reduce((a, b) => a + b, 0));

/** এক মাসের দৈনিক রিপোর্ট থেকে "একনজরে মাসিক রিপোর্ট"-এর সব হিসাব */
export function summarize(days: DayMap): Sum {
  const list = Object.values(days).filter((d) => filledCount(d) > 0);
  const col = (k: string) => list.map((d) => g(d, k));
  const [qDays, tilAvg] = daysAvg(col('til'));
  const [, tafAvg] = daysAvg(col('taf'));
  const [hDays, hAvg] = daysAvg(col('had'));
  const [tDays, tAvg] = daysAvg(col('txt'));
  const [oDays, oAvg] = daysAvg(list.map((d) => g(d, 'daw') + g(d, 'org')));
  const [dDays, dAvg] = daysAvg(col('daw'));
  const [xDays, xAvg] = daysAvg(col('org'));
  const [sDays, sMin] = daysAvg(list.map(socialMinutes));
  const [slDays, slAvg] = daysAvg(col('slp'));

  let jamaat = 0, alone = 0, kaza = 0, namazDays = 0;
  for (const d of list) {
    if (d.namaz.some((w) => w > 0)) namazDays++;
    for (const w of d.namaz) {
      if (w === 1) jamaat++;
      else if (w === 2) alone++;
      else if (w === 3) kaza++;
    }
  }

  const contacts: Record<string, number> = {};
  for (const f of CONTACT_FIELDS) contacts[f.k] = total(col(f.k));
  const dist: Record<string, number> = {};
  for (const f of DIST_FIELDS) dist[f.k] = total(col(f.k));

  const litSyl = total(col('syl'));
  const litOth = total(col('oth'));
  const full = list.filter((d) => dayStatus(d) === 'full').length;

  return {
    reported: list.length, full, partial: list.length - full,
    qDays, tilAvg, tafAvg, hDays, hAvg,
    litTotal: round1(litSyl + litOth), litSyl, litOth,
    tDays, tAvg, clsTotal: total(col('cls')), attTotal: total(col('att')),
    jamaat, alone, kaza, namazAvg: namazDays ? round1(jamaat / namazDays) : 0,
    contacts, contactTotal: total(Object.values(contacts)),
    dist, distTotal: total(Object.values(dist)),
    oDays, oAvg, dDays, dAvg, xDays, xAvg,
    sDays, sAvg: round1(sMin / 60), slDays, slAvg,
    selfDays: list.filter((d) => d.self).length,
    bodyDays: list.filter((d) => d.body).length,
    paperDays: list.filter((d) => d.paper).length,
  };
}

export type Stat = { label: string; value: string; warn?: boolean };
export type SummarySection = { id: string; title: string; icon: IconName; headline: string; stats: Stat[]; fields: Field[] };

const st = (label: string, n: number, warn?: boolean): Stat => ({ label, value: bn(n), warn });

/** একনজরে রিপোর্টের অংশগুলো: নিজে হিসাব হওয়া সংখ্যা + হাতে লেখার ঘর */
export function summarySections(s: Sum): SummarySection[] {
  const ex = (id: string) => EXTRA_FIELDS[id] ?? [];
  return [
    {
      id: 'quran', title: 'কুরআন অধ্যয়ন', icon: 'quran', headline: 'গড় ' + bn(s.tilAvg) + ' আয়াত তিলাওয়াত',
      stats: [st('মোট দিন', s.qDays), st('গড় আয়াত তিলাওয়াত', s.tilAvg), st('গড় আয়াত তাফসির', s.tafAvg)], fields: ex('quran'),
    },
    {
      id: 'hadis', title: 'হাদিস অধ্যয়ন', icon: 'hadis', headline: 'গড় ' + bn(s.hAvg) + 'টি হাদিস',
      stats: [st('মোট দিন', s.hDays), st('গড় হাদিস', s.hAvg)], fields: ex('hadis'),
    },
    {
      id: 'namaz', title: 'নামাজ', icon: 'namaz', headline: bn(s.jamaat) + ' ওয়াক্ত জামায়াত',
      stats: [st('ওয়াক্ত জামায়াত', s.jamaat), st('দৈনিক গড়', s.namazAvg), st('ওয়াক্ত কাজা', s.kaza, s.kaza > 0)], fields: [],
    },
    {
      id: 'lit', title: 'সাহিত্য অধ্যয়ন', icon: 'pen', headline: 'মোট ' + bn(s.litTotal) + ' পৃষ্ঠা',
      stats: [st('মোট পৃষ্ঠা', s.litTotal), st('সিলেবাস', s.litSyl), st('অন্যান্য', s.litOth)], fields: ex('lit'),
    },
    {
      id: 'text', title: 'পাঠ্যপুস্তক ও ক্লাস', icon: 'cap', headline: 'গড় ' + bn(s.tAvg) + ' ঘণ্টা',
      stats: [st('মোট দিন', s.tDays), st('গড় ঘণ্টা', s.tAvg), st('মোট ক্লাস', s.clsTotal), st('উপস্থিতি', s.attTotal)], fields: [],
    },
    {
      id: 'contact', title: 'যোগাযোগ', icon: 'users', headline: 'মোট ' + bn(s.contactTotal) + ' জন',
      stats: CONTACT_FIELDS.map((f) => st(f.label, s.contacts[f.k])), fields: ex('contact'),
    },
    {
      id: 'org', title: 'সাংগঠনিক দায়িত্ব পালন', icon: 'flag', headline: 'গড় ' + bn(s.oAvg) + ' ঘণ্টা',
      stats: [st('মোট দিন', s.oDays), st('গড় ঘণ্টা', s.oAvg), st('দাওয়াতি কাজ: দিন', s.dDays), st('দাওয়াতি: গড় ঘণ্টা', s.dAvg), st('অন্যান্য কাজ: দিন', s.xDays), st('অন্যান্য: গড় ঘণ্টা', s.xAvg)], fields: [],
    },
    {
      id: 'time', title: 'সোশ্যাল মিডিয়া ও ঘুম', icon: 'clock', headline: 'সোশ্যাল মিডিয়া গড় ' + bn(s.sAvg) + ' ঘণ্টা',
      stats: [st('সোশ্যাল মিডিয়া: দিন', s.sDays), st('সোশ্যাল: গড় ঘণ্টা', s.sAvg), st('ঘুম: দিন', s.slDays), st('ঘুম: গড় ঘণ্টা', s.slAvg)], fields: [],
    },
    {
      id: 'dist', title: 'বিতরণ', icon: 'send', headline: 'দৈনিক রিপোর্টে মোট ' + bn(s.distTotal) + 'টি',
      stats: DIST_FIELDS.map((f) => st(f.label, s.dist[f.k])), fields: ex('dist'),
    },
    { id: 'growth', title: 'বৃদ্ধি', icon: 'trend', headline: 'মাস শেষে হাতে লিখুন', stats: [], fields: ex('growth') },
    { id: 'bait', title: 'বায়তুলমাল', icon: 'wallet', headline: 'পরিশোধের তারিখ ও পরিমাণ', stats: [], fields: ex('bait') },
    {
      id: 'misc', title: 'বিবিধ', icon: 'list', headline: 'আত্মসমালোচনা ' + bn(s.selfDays) + ' দিন',
      stats: [st('আত্মসমালোচনা: দিন', s.selfDays), st('শরীরচর্চা: দিন', s.bodyDays), st('পত্রিকা পাঠ: দিন', s.paperDays)], fields: ex('misc'),
    },
  ];
}
