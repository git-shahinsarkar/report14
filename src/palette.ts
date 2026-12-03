// react-native-এর ভেতরের মডিউল: প্রতিটি রং নেটিভে যাওয়ার ঠিক আগে এখানে দিয়ে যায়।
// সরাসরি require (import * নয়) — যাতে আসল module.exports-এ মোড়ক বসে, কপিতে নয়।
/* eslint-disable @typescript-eslint/no-require-imports */
declare const require: (id: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const RN = require('react-native') as Record<string, unknown>;
const RNStyleAttributes = (require('react-native/Libraries/Components/View/ReactNativeStyleAttributes') as { default: Record<string, unknown> }).default;
const rawProcessColor = (require('react-native/Libraries/StyleSheet/processColor') as { default: (c: unknown) => unknown }).default;

/**
 * ডার্ক মোড।
 * অ্যাপের রং ছড়িয়ে আছে StyleSheet-এ, সরাসরি লেখা রঙে (style={{ backgroundColor: '#fff' }}), আইকন আর SVG-তে।
 * তাই রং বদলানো হয় একেবারে শেষ ধাপে — প্রতিটি রং নেটিভে পাঠানোর আগে, কোন জায়গার রং সেটা দেখে:
 *  • পটভূমি (backgroundColor): সাদা/হালকা → গাঢ় তল (একই আভা রেখে); গাঢ় ও রঙিন (নেভি, আকাশী বোতাম) যেমন আছে
 *  • লেখা (color, tintColor): কালো/গাঢ় → উজ্জ্বল (একই আভা রেখে); সাদা লেখা সাদাই থাকে
 *  • দাগ (borderColor): হালকা দাগ → গাঢ় দাগ
 *  • SVG (আইকন, চার্ট): গাঢ় রেখা → উজ্জ্বল, প্রায়-সাদা ঘর → গাঢ়
 * ফলে কোনো পর্দায় আর সাদা ঘর বা কালো লেখা থাকে না, যে রঙই লেখা থাকুক।
 * যে রং কখনো বদলানো যাবে না (QR কোড, থিমের নমুনা), সেটি keep() দিয়ে মুড়ে দিন।
 * এই ফাইল index.ts-এ শুরুর দিকেই import হয়।
 */

let dark = false;
const listeners = new Set<() => void>();
export const isDark = () => dark;

/** এই রং কখনো বদলাবে না (শেষে প্রায়-অদৃশ্য আলফা FE বসে) */
export function keep(color: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (m) return '#' + m[1] + 'FE';
  const s = /^#([0-9a-f]{3})$/i.exec(color.trim());
  if (s) return '#' + s[1].split('').map((c) => c + c).join('') + 'FE';
  return color;
}
const KEPT = /^#[0-9a-f]{6}fe$/i;

type RGBA = { r: number; g: number; b: number; a: number };
function parse(v: string): RGBA | null {
  const x = v.trim().toLowerCase();
  if (x === 'white') return { r: 255, g: 255, b: 255, a: 1 };
  if (x === 'black') return { r: 0, g: 0, b: 0, a: 1 };
  let m = /^#([0-9a-f]{3,8})$/.exec(x);
  if (m) {
    const h = m[1];
    if (h.length === 3 || h.length === 4) {
      const n = h.split('').map((c) => parseInt(c + c, 16));
      return { r: n[0], g: n[1], b: n[2], a: h.length === 4 ? n[3] / 255 : 1 };
    }
    if (h.length === 6 || h.length === 8) {
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
    }
    return null;
  }
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(x);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  return null;
}
function toHsl({ r, g, b }: RGBA): [number, number, number] {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const mx = Math.max(R, G, B);
  const mn = Math.min(R, G, B);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === R ? (G - B) / d + (G < B ? 6 : 0) : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
}
function fromHsl(h: number, s: number, l: number, a: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const q = s * Math.min(l, 1 - l);
  const f = (n: number) => l - q * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 255).toString(16).padStart(2, '0');
  return '#' + hex(f(0)) + hex(f(8)) + hex(f(4)) + (a < 1 ? hex(a) : '');
}

/** জানা রংগুলোর জন্য বাছাই করা গাঢ় রং (বাকিগুলো হিসাব করে) */
const BG: Record<string, string> = {
  '#ffffff': '#15232D', '#f3f8fb': '#0B151C', '#e1f4fc': '#123446', '#e4eef3': '#1F313C', '#d5e3eb': '#2A3E4B',
  '#eef8fd': '#102A38', '#ecfdf3': '#0F2A1C', '#fef2f2': '#3A1414', '#fdefd6': '#3A2A10', '#0b2434': '#16354A', '#16384d': '#1E4560',
};
const FG: Record<string, string> = {
  '#0b2434': '#E6EFF4', '#16384d': '#C9DAE4', '#4a6272': '#9FB4C2', '#0a6a94': '#4FB6E3', '#15803d': '#4ADE80', '#b91c1c': '#F87171',
  '#6b3d00': '#F3C98A', '#8aa0ae': '#7D93A2', '#b45309': '#E0A050', '#000000': '#E6EFF4',
};
const BORDER: Record<string, string> = {
  '#d5e3eb': '#2A3E4B', '#e4eef3': '#1F313C', '#bfe3f3': '#1E4A60', '#bbf7d0': '#1F5236', '#fecaca': '#6B2525', '#ffffff': '#22343F', '#b7cfdb': '#34505F',
};
const key6 = (c: RGBA) => '#' + [c.r, c.g, c.b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
const withA = (hex: string, a: number) => (a < 1 ? hex + Math.round(a * 255).toString(16).padStart(2, '0') : hex);

export type Role = 'bg' | 'fg' | 'border' | 'any';
/** একটি রং ডার্ক মোডে কী হবে (role = কোথায় বসছে) */
export function darkColor(v: string, role: Role, force = false): string {
  if ((!dark && !force) || typeof v !== 'string' || KEPT.test(v)) return v;
  const c = parse(v);
  if (!c || c.a === 0) return v;
  if (role === 'bg' && c.a < 0.5) return v; // স্বচ্ছ পরত (যেমন নেভির ওপর হালকা সাদা) যেমন আছে
  const known = (role === 'bg' ? BG : role === 'fg' ? FG : role === 'border' ? BORDER : {})[key6(c)];
  if (known) return withA(known, c.a);
  const [h, s, l] = toHsl(c);
  if (role === 'bg') {
    if (c.a < 0.5 || l < 0.78) return v; // স্বচ্ছ পরত, গাঢ় ও রঙিন তল যেমন আছে
    if (l > 0.995) return withA('#15232D', c.a); // সাদা কার্ড
    if (s < 0.35 && l >= 0.93) return withA(fromHsl(h, Math.min(s, 0.3), 0.085, 1), c.a); // প্রায়-সাদা পটভূমি
    return fromHsl(h, Math.min(s, 0.55), 0.13 + (1 - l) * 0.45, c.a); // হালকা রঙিন আভা → গাঢ় আভা
  }
  if (role === 'fg') {
    if (l >= 0.6) return v; // সাদা/উজ্জ্বল লেখা যেমন আছে
    return fromHsl(h, Math.min(s, 0.75), Math.max(0.72, Math.min(0.92, 0.93 - l * 0.4)), c.a);
  }
  if (role === 'border') {
    if (l < 0.7 || c.a < 0.4) return v;
    return fromHsl(h, Math.min(s, 0.35), 0.18 + (1 - l) * 0.3, c.a);
  }
  // SVG ও অন্যান্য: গাঢ় রেখা উজ্জ্বল, প্রায়-সাদা ঘর গাঢ়
  if (l < 0.3) return fromHsl(h, Math.min(s, 0.75), 0.86 - l * 0.4, c.a);
  if (l > 0.88 && c.a >= 0.5) return fromHsl(h, Math.min(s, 0.4), 0.2, c.a);
  return v;
}

/** আইকনের রেখার রং: লেখার নিয়মে বদলে তারপর আটকে দেয় (SVG-র সাধারণ নিয়ম যেন সাদা আইকন কালো না করে) */
export function iconColor(color: string): string {
  if (!dark) return color;
  const d = darkColor(color, 'fg');
  const c = parse(d);
  return c && c.a === 1 ? key6(c) + 'fe' : d;
}

const process = (role: Role) => (v: unknown) => rawProcessColor(typeof v === 'string' ? darkColor(v, role) : (v as never));

// ---- মোড়ক বসানো: প্রতিটি রঙের জায়গার নিজস্ব প্রক্রিয়া ----
(function install() {
  try {
    const attrs = RNStyleAttributes as unknown as Record<string, unknown>;
    const ROLE: Record<string, Role> = {
      backgroundColor: 'bg', overlayColor: 'bg',
      color: 'fg', tintColor: 'fg', textDecorationColor: 'fg', textShadowColor: 'fg',
      borderColor: 'border', borderTopColor: 'border', borderBottomColor: 'border', borderLeftColor: 'border', borderRightColor: 'border',
      borderStartColor: 'border', borderEndColor: 'border', borderBlockColor: 'border', borderBlockEndColor: 'border', borderBlockStartColor: 'border', outlineColor: 'border',
    };
    let shared: { process?: unknown } | null = null;
    for (const [k, role] of Object.entries(ROLE)) {
      const a = attrs[k] as { process?: unknown } | true | undefined;
      if (a && typeof a === 'object' && typeof a.process === 'function') {
        shared = shared ?? a;
        attrs[k] = { ...a, process: process(role) };
      }
    }
    // বাকি জায়গায় একই রং-বস্তু (যেমন TextInput-এর placeholder) — সাধারণ নিয়ম
    if (shared) shared.process = process('any');
  } catch {
    /* ডার্ক মোড ছাড়াই চলবে */
  }
  try {
    // react-native-svg (আইকন, চার্ট) react-native-এর processColor ব্যবহার করে
    Object.defineProperty(RN, 'processColor', { configurable: true, enumerable: true, get: () => process('any') });
  } catch {
    /* SVG আগের রঙে */
  }
})();

/** ডার্ক মোড চালু/বন্ধ; বদলালে শ্রোতাদের জানায় (পুরো অ্যাপ নতুন করে আঁকা হয়, তখন সব রং নতুন নিয়মে যায়) */
export function applyPalette(on: boolean, notify = true): void {
  if (on === dark) return;
  dark = on;
  if (notify) listeners.forEach((f) => f());
}

export function onPalette(f: () => void): () => void {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

/** আগের সংস্করণের সাথে মিল রাখতে (এখন সব রং নেটিভে যাওয়ার আগেই বদলায়) */
export function trackColors<T extends object>(o: T): T {
  return o;
}
