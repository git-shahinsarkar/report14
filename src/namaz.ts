import type { Day, Doc } from './store';

/** নামাজের সেটিং এই নামে থাকে: on, free, s0–s4 (শুরু), e0–e4 (শেষ), fmt */
export const NAMAZ_KEY = 'namaz';

/** জোরপূর্বক জামায়াত ও কাজার চিহ্নের রং */
export const FORCED = '#F59E0B';
export const KAZA = '#E11D48';
export const ALONE = '#6366F1';

/** নতুন করে চালু করলে প্রথমে এই সময়গুলো বসে থাকে (দিনের মিনিট); পরে চাকা ঘুরিয়ে বদলানো যায় */
export const DEFAULT_TIMES: [number, number][] = [
  [5 * 60, 5 * 60 + 30], // ফজর ৫:০০–৫:৩০ AM
  [13 * 60 + 15, 13 * 60 + 45], // যোহর ১:১৫–১:৪৫ PM
  [16 * 60 + 15, 16 * 60 + 45], // আসর ৪:১৫–৪:৪৫ PM
  [17 * 60 + 30, 17 * 60 + 50], // মাগরিব ৫:৩০–৫:৫০ PM
  [19 * 60 + 45, 20 * 60 + 15], // এশা ৭:৪৫–৮:১৫ PM
];

const DIGITS = '০১২৩৪৫৬৭৮৯';
const ascii = (t: string) => t.replace(/[০-৯]/g, (d) => String(DIGITS.indexOf(d)));
const bn = (t: string | number) => String(t).replace(/[0-9]/g, (d) => DIGITS[Number(d)]);
const p2 = (n: number) => (n < 10 ? '0' + n : '' + n);

/**
 * রাখা সময় → দিনের মিনিট (০–১৪৩৯)। ভুল হলে null।
 * নতুন সেটিং (fmt = '24') সবসময় ২৪ ঘণ্টার "HH:MM"। আগের সংস্করণে হাতে লেখা "৪:৩০"-এ
 * AM/PM ছিল না, তাই সেখানে ওয়াক্ত দেখে ধরা হয় (ফজর সকাল; যোহর থেকে এশা দুপুরের পর)।
 */
export function readTime(doc: Doc, key: string, waqt: number): number | null {
  const raw = doc[key];
  if (!raw) return null;
  const m = ascii(raw).match(/^\s*(\d{1,2})\s*[:.]\s*(\d{1,2})\s*$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  if (doc.fmt !== '24' && waqt > 0 && h < 12 && !(waqt === 1 && h >= 11)) h += 12;
  return h * 60 + min;
}

/** দিনের মিনিট → রাখার আকার "HH:MM" (২৪ ঘণ্টা) */
export function writeTime(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return p2(Math.floor(m / 60)) + ':' + p2(m % 60);
}

/** দিনের মিনিট → "৪:৩০ PM" */
export function timeText(min: number): string {
  const h24 = Math.floor(min / 60) % 24;
  const h = h24 % 12 || 12;
  return bn(h) + ':' + bn(p2(min % 60)) + (h24 >= 12 ? ' PM' : ' AM');
}

/** সেটিংয়ে কোনো ওয়াক্তের শুরু-শেষ; না থাকলে ডিফল্ট */
export function waqtRange(doc: Doc, i: number): [number, number] {
  return [readTime(doc, 's' + i, i) ?? DEFAULT_TIMES[i][0], readTime(doc, 'e' + i, i) ?? DEFAULT_TIMES[i][1]];
}

/**
 * এখন জামায়াতে টিক দিলে কি তা "জোরপূর্বক" (নির্ধারিত সময়ের বাইরে)?
 * সময় চালু না থাকলে বা "সময়ের হিসাব ছাড়া" চালু থাকলে কখনো নয়। আগের দিনের রিপোর্ট পরে লিখলে সময় মেলানো যায় না, তাই সেটিও বাইরে ধরা হয়।
 */
export function outsideTime(doc: Doc, i: number, date: string, today: string, now: Date): boolean {
  // "সময়ের হিসাব ছাড়া" অপশন আর নেই; পুরনো সেটিংয়ে থাকলেও গণ্য হয় না
  if (doc.on !== '1') return false;
  const start = readTime(doc, 's' + i, i);
  const end = readTime(doc, 'e' + i, i);
  if (start == null || end == null) return false;
  if (date !== today) return true;
  const minute = now.getHours() * 60 + now.getMinutes();
  // শেষ সময় শুরুর আগে হলে (মাঝরাত পেরোনো) দুই ভাগে দেখা হয়
  return end >= start ? minute < start || minute > end : minute < start && minute > end;
}

/** কোন কোন ওয়াক্তে জোরপূর্বক জামায়াত দেওয়া (জামায়াত + why-তে চাবি আছে) */
export function forcedList(day: Day | undefined): number[] {
  if (!day?.why) return [];
  return [0, 1, 2, 3, 4].filter((i) => day.namaz[i] === 1 && day.why![i] != null);
}

/** কোন কোন ওয়াক্ত কাজা */
export function kazaList(day: Day | undefined): number[] {
  if (!day) return [];
  return [0, 1, 2, 3, 4].filter((i) => day.namaz[i] === 3);
}

/** কোন কোন ওয়াক্ত একাকী */
export function aloneList(day: Day | undefined): number[] {
  if (!day) return [];
  return [0, 1, 2, 3, 4].filter((i) => day.namaz[i] === 2);
}

/** কারণ লাগে এমন প্রতিটি ঘর: জোরপূর্বক জামায়াত (why), একাকী (al), কাযা (kz) */
export type ReasonKind = 'why' | 'al' | 'kz';
export const REASON_LOOK: Record<ReasonKind, { name: string; color: string; ink: string; hint: string }> = {
  why: { name: 'জোরপূর্বক জামায়াত', color: FORCED, ink: '#92400E', hint: 'যেমন: অন্য মসজিদে জামায়াতে পড়েছি' },
  al: { name: 'একাকী', color: ALONE, ink: '#4338CA', hint: 'যেমন: অফিসে ছিলাম, জামায়াত ধরতে পারিনি' },
  kz: { name: 'কাযা', color: KAZA, ink: '#BE123C', hint: 'যেমন: সফরে ছিলাম' },
};
export type ReasonItem = { kind: ReasonKind; i: number; text: string };
export function reasonItems(day: Day | undefined): ReasonItem[] {
  if (!day) return [];
  const out: ReasonItem[] = [];
  for (const i of forcedList(day)) out.push({ kind: 'why', i, text: day.why?.[i] ?? '' });
  for (const i of aloneList(day)) out.push({ kind: 'al', i, text: day.al?.[i] ?? '' });
  for (const i of kazaList(day)) out.push({ kind: 'kz', i, text: day.kz?.[i] ?? '' });
  return out.sort((a, b) => a.i - b.i);
}
