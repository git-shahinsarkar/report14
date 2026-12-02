import { StyleSheet } from 'react-native';
import { C } from './theme';

/**
 * ডার্ক মোড।
 * অ্যাপের প্রায় সব রং theme.ts-এর C থেকে আসে, আর স্টাইলগুলো StyleSheet.create দিয়ে শুরুতেই তৈরি হয়ে যায়।
 * তাই এখানে StyleSheet.create-কে একটু মুড়ে রাখা হয়: যত স্টাইল তৈরি হয় সব মনে রাখা হয়, আর ডার্ক মোড চালু/বন্ধ হলে
 * সেগুলোর রং (এবং C) এক সাথে উল্টে দেওয়া হয়। জোড়া রং (যেমন নেভির ওপর সাদা লেখা) একসাথে উল্টায় বলে লেখা সবসময় পড়া যায়।
 * এই ফাইল index.ts-এ সবার আগে (crash-init-এর পরেই) import হয়, যাতে বাকি সব স্টাইল তৈরির আগেই মোড়ক বসে।
 */

/** হালকা রং → গাঢ় রং (কোনো গাঢ় রং যেন কোনো হালকা রঙের সমান না হয়) */
const PAIRS: [keyof typeof C, string][] = [
  ['blue', '#4FB6E3'],
  ['navy', '#E6EFF4'],
  ['navy2', '#C9DAE4'],
  ['sky100', '#123446'],
  ['ground', '#0B151C'],
  ['white', '#15232D'],
  ['line', '#2A3E4B'],
  ['lineSoft', '#1F313C'],
  ['muted', '#9FB4C2'],
  ['onNavy', '#3B5566'],
  ['amberBg', '#3A2A10'],
  ['amberLine', '#E0A050'],
  ['amberText', '#F3C98A'],
  ['green', '#4ADE80'],
  ['greenBg', '#0F2A1C'],
  ['greenLine', '#1F5236'],
  ['red', '#F87171'],
  ['redBg', '#3A1414'],
  ['redLine', '#6B2525'],
  ['infoBg', '#102A38'],
  ['infoLine', '#1E4A60'],
  ['purple', '#A78BFA'],
  ['faint', '#6F8796'],
];

const LIGHT: Record<string, string> = Object.fromEntries(PAIRS.map(([k]) => [k, C[k]]));
const norm = (v: string) => {
  const x = v.trim().toLowerCase();
  if (x === 'white' || x === '#fff') return '#ffffff';
  return x;
};
const toDark = new Map<string, string>(PAIRS.map(([k, d]) => [norm(LIGHT[k]), d]));
const toLight = new Map<string, string>(PAIRS.map(([k, d]) => [norm(d), LIGHT[k]]));

const COLOR_KEYS = new Set([
  'color', 'backgroundColor', 'borderColor', 'borderTopColor', 'borderBottomColor', 'borderLeftColor', 'borderRightColor',
  'borderStartColor', 'borderEndColor', 'tintColor', 'textDecorationColor', 'overlayColor', 'textShadowColor',
]);

const sheets: Record<string, Record<string, unknown>>[] = [];
const original = StyleSheet.create;
// ডেভেলপমেন্টে আসল create স্টাইল জমিয়ে (freeze) দেয়; তাই নিজের মোড়কে শুধু মনে রেখে বস্তুটিই ফেরত দেওয়া হয়
(StyleSheet as { create: typeof StyleSheet.create }).create = ((obj: Record<string, Record<string, unknown>>) => {
  if (obj && typeof obj === 'object') sheets.push(obj);
  return obj;
}) as typeof StyleSheet.create;
void original;

/** StyleSheet-এর বাইরের রঙের বস্তু (যেমন সতর্কবার্তার রঙের তালিকা) — এদের সব লেখা-মানই রং ধরে উল্টানো হয় */
const loose: Record<string, unknown>[] = [];
export function trackColors<T extends object>(o: T): T {
  loose.push(o as Record<string, unknown>);
  return o;
}
function flip(o: Record<string, unknown>, map: Map<string, string>, depth: number) {
  for (const key in o) {
    const v = o[key];
    if (typeof v === 'string') {
      const m = map.get(norm(v));
      if (m) o[key] = m;
    } else if (v && typeof v === 'object' && depth < 2) flip(v as Record<string, unknown>, map, depth + 1);
  }
}

let dark = false;
const listeners = new Set<() => void>();

export const isDark = () => dark;

/** সব রং হালকা/গাঢ়-তে বদলায়; বদলালে শ্রোতাদের জানায় (অ্যাপ নতুন রঙে আবার আঁকা হয়) */
export function applyPalette(on: boolean, notify = true): void {
  if (on === dark) return;
  const map = on ? toDark : toLight;
  for (const [k, d] of PAIRS) (C as Record<string, string>)[k] = on ? d : LIGHT[k];
  for (const sheet of sheets) {
    for (const name in sheet) {
      const style = sheet[name];
      if (!style || typeof style !== 'object') continue;
      for (const key in style) {
        if (!COLOR_KEYS.has(key)) continue;
        const v = style[key];
        if (typeof v !== 'string') continue;
        const m = map.get(norm(v));
        if (m) style[key] = m;
      }
    }
  }
  for (const o of loose) flip(o, map, 0);
  dark = on;
  if (notify) listeners.forEach((f) => f());
}

export function onPalette(f: () => void): () => void {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
