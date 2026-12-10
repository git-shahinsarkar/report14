import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { currentUser, supabase } from '../auth';

/**
 * ফজরের হিরো — সার্ভারের কাজ (Supabase, schema.sql অংশ ১৬)।
 * সার্ভারে যায় শুধু দিনের মোট পয়েন্ট, সফল দিন কি না, ফজর হয়েছে কি না — রিপোর্টের লেখা কখনো নয়।
 * লিডারবোর্ডে আসল নাম নয়, ছদ্মনাম; চাইলে পুরোপুরি লুকানো।
 */

export type HeroMe = {
  alias: string;
  show: boolean;
  ref_code: string;
  referred: boolean;
  can_claim: boolean;
  refs: number;
  total: number;
  /** সার্ভারের দেওয়া মোট পয়েন্ট (ফজর সাথী, মসজিদ, দাওয়াত) */
  stotal: number;
  streak: number;
  best: number;
  ok_days: number;
  fajr_days: number;
  pals: number;
  /** তারিখ → সার্ভারের দেওয়া পয়েন্ট (শেষ ১৪ দিন) */
  server: Record<string, number>;
  fajr: { ci: boolean; got10: boolean; scans: number; mosque: string | null };
  week: { total: number; days: number; rank: number | null; of: number };
  live: number;
  open: boolean;
  mosque_maker: boolean;
  at?: number;
};

export type BoardRow = { r: number; a: string; pts: number; days: number; me: boolean };
export type Board = {
  scope: 'unit' | 'org' | 'all';
  period: 'week' | 'month' | 'all';
  none?: boolean;
  top: BoardRow[];
  n: number;
  me: { rank: number | null; pts: number; days: number };
  team: { members: number; fajr_today: number; fajr_week: number; days_gone: number; whole: boolean } | null;
};

export type Campaign = {
  id: string;
  title: string;
  body: string;
  kind: 'fajr' | 'days' | 'points';
  target: number;
  starts: string;
  ends: string;
  prize: string;
  image: string | null;
  joined: boolean;
  progress: number;
  members: number;
  top: { a: string; v: number }[];
  winners: string[];
  won: boolean;
};

export type ScanResult = { ok: boolean; why?: 'bad' | 'self' | 'time' | 'old' | 'used' | 'late'; mine?: number; theirs?: number; alias?: string; name?: string };
export type Mosque = { id: string; name: string; area: string; active: boolean; scans: number; code: string };

export class HeroOffline extends Error {
  constructor() {
    super('offline');
  }
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase || !(await currentUser())) throw new HeroOffline();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message || 'error');
  return data as T;
}

export const signedIn = async () => !!supabase && !!(await currentUser());

// ---- আমার সার্ভারের অবস্থা: ফোনেও রাখা থাকে, তাই অফলাইনেও শেষ জানা তথ্য দেখায় ----
const ME_KEY = 'hero:me';
let me: HeroMe | null = null;
let meLoaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function normMe(x: Partial<HeroMe> | null): HeroMe | null {
  if (!x || typeof x !== 'object' || typeof x.alias !== 'string') return null;
  return {
    alias: x.alias,
    show: x.show !== false,
    ref_code: String(x.ref_code ?? ''),
    referred: !!x.referred,
    can_claim: !!x.can_claim,
    refs: Number(x.refs) || 0,
    total: Number(x.total) || 0,
    stotal: Number(x.stotal) || 0,
    streak: Number(x.streak) || 0,
    best: Number(x.best) || 0,
    ok_days: Number(x.ok_days) || 0,
    fajr_days: Number(x.fajr_days) || 0,
    pals: Number(x.pals) || 0,
    server: x.server && typeof x.server === 'object' ? x.server : {},
    fajr: { ci: !!x.fajr?.ci, got10: !!x.fajr?.got10, scans: Number(x.fajr?.scans) || 0, mosque: x.fajr?.mosque ?? null },
    week: { total: Number(x.week?.total) || 0, days: Number(x.week?.days) || 0, rank: x.week?.rank ?? null, of: Number(x.week?.of) || 0 },
    live: Number(x.live) || 0,
    open: !!x.open,
    mosque_maker: !!x.mosque_maker,
    at: Number(x.at) || Date.now(),
  };
}

async function loadMe() {
  if (meLoaded) return;
  meLoaded = true;
  try {
    me = normMe(JSON.parse((await AsyncStorage.getItem(ME_KEY)) ?? 'null'));
    emit();
  } catch {
    /* কিছু না */
  }
}

function setMe(x: HeroMe | null) {
  me = normMe(x ? { ...x, at: Date.now() } : null);
  if (me) AsyncStorage.setItem(ME_KEY, JSON.stringify(me)).catch(() => {});
  emit();
}

export function useHeroMe(): HeroMe | null {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      loadMe();
      return () => {
        subs.delete(cb);
      };
    },
    () => me,
    () => me
  );
}
export const lastMe = () => me;

export async function fetchMe(): Promise<HeroMe> {
  const r = await rpc<HeroMe>('hero_me');
  setMe(r);
  return me!;
}

export async function submit(days: { d: string; p: number; ok: boolean; f: boolean }[], streak: number, best: number): Promise<HeroMe> {
  const r = await rpc<HeroMe>('hero_submit', { p_days: days, p_streak: streak, p_best: best });
  setMe(r);
  return me!;
}

export async function setAlias(alias: string, show: boolean): Promise<HeroMe> {
  const r = await rpc<HeroMe>('hero_set', { p_alias: alias, p_show: show });
  setMe(r);
  return me!;
}

export const checkin = () => rpc<{ ok: boolean; why?: string; first?: boolean; live?: number }>('hero_checkin');
export const live = () => rpc<{ today: number; yesterday: number }>('hero_live');
export const board = (scope: Board['scope'], period: Board['period'], owner?: string) => rpc<Board>('hero_board', { p_scope: scope, p_period: period, p_owner: owner || null });
export const campaigns = () => rpc<Campaign[]>('hero_campaigns');
export const joinCampaign = (id: string) => rpc<void>('hero_campaign_join', { p_id: id });
export const claimRef = (code: string) => rpc<ScanResult>('hero_ref_claim', { p_code: code.trim().toUpperCase() });
export const scanPal = (code: string) => rpc<ScanResult>('hero_scan', { p_code: code });
export const scanMosque = (code: string) => rpc<ScanResult>('hero_mosque_scan', { p_code: code });
export const createMosque = (name: string, area: string) => rpc<Mosque>('hero_mosque_create', { p_name: name, p_area: area });
export const myMosques = () => rpc<Mosque[]>('hero_mosques_mine');

// ---- ফজর সাথীর QR: সার্ভারের দৈনিক গোপন বীজ দিয়ে প্রতি ৩০ সেকেন্ডে নতুন কোড ----
export type QrSeed = { u: string; seed: string; d: string };
export const qrSeed = () => rpc<QrSeed>('hero_qr');
export const WINDOW_SEC = 30;
export async function qrCode(s: QrSeed, at = Date.now()): Promise<{ text: string; left: number }> {
  const win = Math.floor(at / 1000 / WINDOW_SEC);
  const hex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, s.seed + ':' + win);
  return { text: 'RF1:' + s.u + ':' + win + ':' + hex.slice(0, 20), left: WINDOW_SEC - (Math.floor(at / 1000) % WINDOW_SEC) };
}

export const isPalCode = (t: string) => /^RF1:[0-9a-f-]{36}:\d{6,12}:[0-9a-f]{20}$/.test(t);
export const isMosqueCode = (t: string) => /^RFM:[0-9a-f-]{36}:[0-9a-f]{24}$/.test(t);

/** সার্ভারের "কেন হলো না" → বাংলা */
export function whyText(why?: string): string {
  switch (why) {
    case 'self':
      return 'এটি আপনার নিজের QR। সাথীর ফোনের QR স্ক্যান করুন।';
    case 'time':
      return 'ফজর সাথী ও মসজিদের QR শুধু ভোরে (৩:৩০–৭:৩০) কাজ করে।';
    case 'old':
      return 'QR-টি পুরনো হয়ে গেছে। সাথীর ফোনে নতুন QR আসার পর আবার স্ক্যান করুন।';
    case 'used':
      return 'আজ এই QR থেকে পয়েন্ট নেওয়া হয়ে গেছে — যাঁর QR একবার স্ক্যান হয়েছে বা যিনি ১০ পয়েন্ট পেয়েছেন, আজ তাঁর QR আর চলবে না।';
    case 'late':
      return 'দাওয়াত কোড শুধু যোগ দেওয়ার প্রথম ৭ দিনের মধ্যে একবার বসানো যায়।';
    default:
      return 'QR-টি সঠিক নয়।';
  }
}

export function errText(e: unknown): string {
  if (e instanceof HeroOffline) return 'এই অংশের জন্য লগইন ও ইন্টারনেট লাগবে।';
  const m = e instanceof Error ? e.message : '';
  if (/rate limit/.test(m)) return 'অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।';
  if (/not allowed/.test(m)) return 'শুধু দায়িত্বশীলরা মসজিদের QR বানাতে পারেন।';
  if (/bad alias/.test(m)) return 'নামটি ২–২৪ অক্ষরের হতে হবে, লিংক বা চিহ্ন ছাড়া।';
  if (/closed/.test(m)) return 'এই ক্যাম্পেইন শেষ হয়ে গেছে।';
  if (/fetch|network|Failed/i.test(m)) return 'ইন্টারনেট সংযোগ পাওয়া যায়নি।';
  return 'কাজটি হয়নি। একটু পরে আবার চেষ্টা করুন।';
}
