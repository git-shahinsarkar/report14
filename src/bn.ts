const DIGITS = '০১২৩৪৫৬৭৮৯';

/** ইংরেজি অঙ্ককে বাংলা অঙ্কে বদলায় */
export function bn(n: number | string): string {
  return String(n).replace(/[0-9]/g, (d) => DIGITS[Number(d)]);
}

/** বাংলা অঙ্ক লেখা সংখ্যা পড়ে; ফাঁকা বা ভুল হলে 0 */
export function num(s: string | undefined): number {
  if (!s) return 0;
  const ascii = s.replace(/[০-৯]/g, (d) => String(DIGITS.indexOf(d)));
  const x = parseFloat(ascii);
  return isNaN(x) ? 0 : x;
}

/** এক ঘর দশমিক পর্যন্ত, শেষে .0 থাকলে বাদ */
export function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

export const MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
export const MONTHS_SHORT = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
export const DAYS = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
/** সপ্তাহ শনিবার থেকে শুরু */
export const WEEK_SHORT = ['শনি', 'রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র'];

function p2(n: number) {
  return n < 10 ? '0' + n : '' + n;
}

/** 'YYYY-MM-DD' */
export function dateKey(d: Date): string {
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
}

/** 'YYYY-MM' */
export function monthKey(d: Date): string {
  return d.getFullYear() + '-' + p2(d.getMonth() + 1);
}

export function parseDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d || 1);
}

export function addDays(key: string, n: number): string {
  const d = parseDate(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

export function addMonths(ym: string, n: number): string {
  const d = parseDate(ym + '-01');
  d.setMonth(d.getMonth() + n);
  return monthKey(d);
}

export function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** শনিবার = 0 … শুক্রবার = 6 */
export function weekCol(d: Date): number {
  return (d.getDay() + 1) % 7;
}

/** "বুধবার, ১১ নভেম্বর ২০২৬" */
export function longDate(key: string): string {
  const d = parseDate(key);
  return DAYS[d.getDay()] + ', ' + bn(d.getDate()) + ' ' + MONTHS[d.getMonth()] + ' ' + bn(d.getFullYear());
}

/** "নভেম্বর ২০২৬" */
export function monthTitle(ym: string): string {
  const d = parseDate(ym + '-01');
  return MONTHS[d.getMonth()] + ' ' + bn(d.getFullYear());
}

/** মিনিটকে "১ ঘণ্টা ২৫ মিনিট" আকারে */
export function minutesText(min: number): string {
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return bn(r) + ' মিনিট';
  if (r === 0) return bn(h) + ' ঘণ্টা';
  return bn(h) + ' ঘণ্টা ' + bn(r) + ' মিনিট';
}
