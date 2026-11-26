import { useCallback, useEffect, useMemo } from 'react';
import { cleanDoc, CODE, DATE, text, YM } from './safe';
import { randomBytes } from './secure';
import { Doc, useDoc, useStore } from './store';

/** সিগনেচারের জন্য ১০টি হাতের লেখার ফন্ট (App.tsx-এ লোড হয়) */
export const SIGN_FONTS: { id: string; name: string }[] = [
  { id: 'DancingScript_400Regular', name: 'Dancing Script' },
  { id: 'GreatVibes_400Regular', name: 'Great Vibes' },
  { id: 'Pacifico_400Regular', name: 'Pacifico' },
  { id: 'Sacramento_400Regular', name: 'Sacramento' },
  { id: 'Satisfy_400Regular', name: 'Satisfy' },
  { id: 'Caveat_400Regular', name: 'Caveat' },
  { id: 'KaushanScript_400Regular', name: 'Kaushan Script' },
  { id: 'Allura_400Regular', name: 'Allura' },
  { id: 'Parisienne_400Regular', name: 'Parisienne' },
  { id: 'Yellowtail_400Regular', name: 'Yellowtail' },
];

/** কোন জায়গায় সিগনেচার: মাসিক ছক, নাকি একনজরে রিপোর্ট */
export type SignKind = 'table' | 'summary';

/** জনশক্তির ফোনে দেখানো QR: "আমার এই রিপোর্টে সিগনেচার দিন" */
export type SignRequest = { t: 'rq'; c: string; n: string; k: SignKind; ym: string };

/** দায়িত্বশীলের ফোনে দেখানো QR: সিগনেচার ও তাঁর প্রোফাইল */
export type SignResponse = {
  t: 'sg';
  to: string;
  k: SignKind;
  ym: string;
  /** সিগনেচারের তারিখ 'YYYY-MM-DD' */
  d: string;
  /** দায়িত্বশীলের প্রোফাইল (code-সহ) */
  s: Doc;
  text: string;
  font: string;
  adv?: string;
  /** শুধু সার্ভার থেকে আনা সিগনেচারে বসে; QR থেকে এলে সবসময় বাদ যায় */
  via?: 'server';
};

/** via 'server': দূর থেকে সার্ভারের মাধ্যমে দেওয়া (সার্ভার সিগনেচারদাতার অ্যাকাউন্ট যাচাই করেছে); না থাকলে QR দিয়ে নেওয়া */
export type Sign = { id: string; k: SignKind; ym: string; date: string; signer: string; text: string; font: string; advice?: string; via?: 'server' };

// ---- QR-এর লেখা: JSON → UTF-8 → base64 (বাংলা অক্ষর নিরাপদে রাখতে নিজস্ব এনকোডার) ----
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const PREFIX = 'RPT1:';

function utf8Bytes(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      c = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(++i) - 0xdc00);
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

function utf8String(b: number[]): string {
  let s = '';
  for (let i = 0; i < b.length; ) {
    const c = b[i++];
    let cp = c;
    if (c >= 0xf0) cp = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else if (c >= 0xe0) cp = ((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else if (c >= 0xc0) cp = ((c & 31) << 6) | (b[i++] & 63);
    if (cp > 0xffff) {
      cp -= 0x10000;
      s += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
    } else s += String.fromCharCode(cp);
  }
  return s;
}

export function encodePayload(o: SignRequest | SignResponse): string {
  const b = utf8Bytes(JSON.stringify(o));
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[n >> 18] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=');
  }
  return PREFIX + out;
}

const KINDS: SignKind[] = ['table', 'summary'];
const fontOr = (f: unknown) => (SIGN_FONTS.some((x) => x.id === f) ? (f as string) : SIGN_FONTS[0].id);

/** QR বা অন্য জায়গা থেকে আসা অনুরোধ যাচাই করে; কোনো ঘর ভুল হলে null */
function cleanRequest(o: Record<string, unknown>): SignRequest | null {
  const c = text(o.c, 24);
  const ym = text(o.ym, 7);
  if (!CODE.test(c) || !YM.test(ym) || !KINDS.includes(o.k as SignKind)) return null;
  return { t: 'rq', c, n: text(o.n, 80), k: o.k as SignKind, ym };
}

/** QR থেকে আসা সিগনেচার যাচাই করে; কোনো ঘর ভুল হলে null. via কখনো QR থেকে নেওয়া হয় না */
function cleanResponse(o: Record<string, unknown>): SignResponse | null {
  const to = text(o.to, 24);
  const ym = text(o.ym, 7);
  const d = text(o.d, 10);
  const sign = text(o.text, 60).trim();
  const s = cleanDoc(o.s, 12, 120);
  if (!CODE.test(to) || !YM.test(ym) || !DATE.test(d) || !KINDS.includes(o.k as SignKind) || sign === '' || !CODE.test(s.code ?? '')) return null;
  delete s.photo;
  const adv = text(o.adv, 200).trim();
  return { t: 'sg', to, k: o.k as SignKind, ym, d, s, text: sign, font: fontOr(o.font), adv: adv || undefined };
}

/** এই অ্যাপের QR না হলে, নষ্ট হলে বা কোনো ঘর ভুল হলে null */
export function decodePayload(text: string): SignRequest | SignResponse | null {
  if (typeof text !== 'string' || text.length > 4000 || !text.startsWith(PREFIX)) return null;
  try {
    const raw = text.slice(PREFIX.length).replace(/=+$/, '');
    const b: number[] = [];
    for (let i = 0; i < raw.length; i += 4) {
      const q = [0, 1, 2, 3].map((j) => (i + j < raw.length ? B64.indexOf(raw[i + j]) : 0));
      if (q.some((x) => x < 0)) return null;
      const n = (q[0] << 18) | (q[1] << 12) | (q[2] << 6) | q[3];
      b.push(n >> 16);
      if (i + 2 < raw.length) b.push((n >> 8) & 255);
      if (i + 3 < raw.length) b.push(n & 255);
    }
    const o = JSON.parse(utf8String(b));
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    if (o.t === 'rq') return cleanRequest(o);
    if (o.t === 'sg') return cleanResponse(o);
    return null;
  } catch {
    return null;
  }
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode(): string {
  let s = '';
  const bytes = randomBytes(10);
  for (let i = 0; i < 10; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return s.slice(0, 5) + '-' + s.slice(5);
}

/**
 * পরিচয় কোড। লগইন থাকলে সার্ভারের স্থায়ী কোড (cloud.ts-এর ensureProfile) এখানে বসে;
 * লগইন ছাড়া চললে ফোনে একটি অস্থায়ী কোড তৈরি হয়।
 */
export function useIdentity(): string | undefined {
  const { saveDoc } = useStore();
  const doc = useDoc('identity');
  useEffect(() => {
    if (doc && !doc.code) saveDoc('identity', { code: newCode() });
  }, [doc, saveDoc]);
  return doc?.code || undefined;
}

/** আমার নিজের সিগনেচার: লেখা ও ফন্ট */
export function useMySign(): { text: string; font: string } {
  const doc = useDoc('mysign');
  return { text: doc?.text ?? '', font: doc?.font || SIGN_FONTS[0].id };
}

function parse<T>(json: string | undefined, fallback: T): T {
  try {
    return json ? (JSON.parse(json) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** আমার রিপোর্টে পাওয়া সিগনেচার ও যাঁরা দিয়েছেন তাঁদের প্রোফাইল */
export function useSigns() {
  const { saveDoc } = useStore();
  const signDoc = useDoc('signs');
  const signerDoc = useDoc('signers');
  const signs = useMemo(() => parse<Sign[]>(signDoc?.json, []), [signDoc]);
  const signers = useMemo(() => parse<Record<string, Doc>>(signerDoc?.json, {}), [signerDoc]);

  /** এক বা একাধিক সিগনেচার বসায়; একই সিগনেচার দুবার এলে একবারই থাকে */
  const addMany = useCallback(
    async (list: SignResponse[]) => {
      if (list.length === 0) return;
      const nextSigns = [...signs];
      const nextSigners = { ...signers };
      for (const r of list) {
        const code = r.s.code || 'unknown';
        if (nextSigns.some((x) => x.k === r.k && x.ym === r.ym && x.date === r.d && x.signer === code)) continue;
        nextSigns.push({ id: Date.now() + '-' + nextSigns.length, k: r.k, ym: r.ym, date: r.d, signer: code, text: r.text, font: r.font, advice: r.adv, via: r.via });
        // দায়িত্বশীলের প্রোফাইল শুধু প্রথমবারই রাখা হয়
        if (!nextSigners[code]) nextSigners[code] = r.s;
      }
      await saveDoc('signs', { json: JSON.stringify(nextSigns) });
      await saveDoc('signers', { json: JSON.stringify(nextSigners) });
    },
    [signs, signers, saveDoc]
  );
  const add = useCallback((r: SignResponse) => addMany([r]), [addMany]);

  return { signs, signers, add, addMany, ready: signDoc != null && signerDoc != null };
}
