import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './auth';
import { text } from './safe';

/**
 * দূর থেকে নিয়ন্ত্রণ: Supabase-এর app_config ও promos টেবিল বদলালেই অ্যাপ বদলায়, নতুন কোড লাগে না।
 * শেষ পাওয়া মান ফোনে রাখা থাকে, তাই ইন্টারনেট না থাকলেও আগের অবস্থা দেখায়।
 * সার্ভার থেকে আসা সব মান যাচাই করে নেওয়া হয় (ঠিকানা শুধু https, সংখ্যা সীমার মধ্যে)।
 */

export type PromoAction = 'none' | 'shop' | 'product' | 'category' | 'url' | 'donate';
export type Promo = { id: string; image: string; action: PromoAction; target: string; mode: 'once' | 'daily' | 'always' };
export type BannerAction = 'none' | 'shop' | 'product' | 'category' | 'url' | 'list';
export type Banner = { id: string; image: string; title: string; sub: string; action: BannerAction; target: string };
export type SectionId = 'banners' | 'categories' | 'offers' | 'popular' | 'featured' | 'new';
export type Section = { id: SectionId; title: string; sub: string; on: boolean };
export type Zone = { id: string; name: string; fee: number; note: string };
/**
 * at: কবে প্রকাশ হলো (ISO); remind: প্রকাশের কত নম্বর দিনে মনে করাবে (১ = প্রকাশের দিন); force: যত নম্বর দিন থেকে
 * আপডেট ছাড়া চলবে না (০ = কখনো নয়) — সবই অ্যাডমিন প্যানেল থেকে
 */
export type AppUpdate = { latest: string; min: string; android: string; ios: string; notes: string; at: string; remind: number[]; force: number };
export const DEFAULT_SECTIONS: Section[] = [
  { id: 'banners', title: 'ব্যানার', sub: '', on: true },
  { id: 'categories', title: 'ক্যাটাগরি', sub: '', on: true },
  { id: 'offers', title: 'অফারে আছে', sub: 'বেশি ছাড় আগে', on: true },
  { id: 'popular', title: 'সবচেয়ে বেশি বিক্রি', sub: 'সবাই যা কিনছেন', on: true },
  { id: 'featured', title: 'বিশেষ পণ্য', sub: 'বাছাই করা', on: false },
  { id: 'new', title: 'নতুন পণ্য', sub: 'সদ্য যোগ হয়েছে', on: true },
];
export type RemoteConfig = {
  shopTab: boolean;
  tagline: string;
  banners: Banner[];
  sections: Section[];
  zones: Zone[];
  cod: boolean;
  eps: boolean;
  donateEps: boolean;
  update: AppUpdate | null;
  shopTitle: string;
  deliveryInside: number;
  deliveryOutside: number;
  freeOver: number;
  phone: string;
  whatsapp: string;
  notice: string;
  promo: Promo | null;
  /** শপ খুললে পুরো পর্দা জুড়ে ব্যানার (অ্যাডমিন → শপের সাজ); every: day দিনে একবার, open প্রতিবার, once একবারই */
  shopPopup: (Banner & { every: 'day' | 'open' | 'once' }) | null;
};

const DEFAULT_ZONES: Zone[] = [
  { id: 'inside', name: 'ঢাকার ভেতরে', fee: 70, note: '১–২ দিনে' },
  { id: 'outside', name: 'ঢাকার বাইরে', fee: 130, note: '২–৪ দিনে' },
];
const DEFAULT: RemoteConfig = {
  shopTab: false, tagline: 'পণ্য হাতে পেয়ে টাকা দিন', banners: [], sections: DEFAULT_SECTIONS, zones: DEFAULT_ZONES, cod: true, eps: false, donateEps: false, update: null, shopPopup: null,
  shopTitle: 'শপ', deliveryInside: 70, deliveryOutside: 130, freeOver: 0, phone: '', whatsapp: '', notice: '', promo: null,
};
const CACHE_KEY = 'remote_config';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** শুধু নিরাপদ https ঠিকানা; বাকি সব ফাঁকা */
export function safeUrl(v: unknown): string {
  const t = text(v, 600);
  return /^https:\/\/[^\s"'<>]+$/.test(t) ? t : '';
}
const int = (v: unknown, max: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.round(v), 0), max) : fallback);
const phoneText = (v: unknown) => text(v, 20).replace(/[^0-9+]/g, '');

function cleanPromo(raw: unknown): Promo | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const image = safeUrl(r.image_url ?? r.image);
  const id = text(r.id, 40);
  if (!image || !UUID.test(id)) return null;
  const action = (['none', 'shop', 'product', 'category', 'url', 'donate'] as const).find((a) => a === r.action) ?? 'none';
  let target = text(r.target, 600);
  if (action === 'url') target = safeUrl(target);
  if ((action === 'product' || action === 'category') && !UUID.test(target)) return null;
  if (action === 'url' && !target) return null;
  const mode = (['once', 'daily', 'always'] as const).find((m) => m === (r.show_mode ?? r.mode)) ?? 'daily';
  return { id, image, action, target, mode };
}

const objOf = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const ZONE_ID = /^[a-z0-9_-]{1,30}$/;
const VERSION = /^\d{1,3}(\.\d{1,3}){0,2}$/;
function cleanBanners(raw: unknown): Banner[] {
  return (Array.isArray(raw) ? raw : [])
    .slice(0, 8)
    .map((x) => {
      const b = objOf(x);
      const image = safeUrl(b.image);
      const action = (['none', 'shop', 'product', 'category', 'url', 'list'] as const).find((a) => a === b.action) ?? 'none';
      let target = text(b.target, 600);
      if (action === 'url') target = safeUrl(target);
      if ((action === 'product' || action === 'category') && !UUID.test(target)) return null;
      if (action === 'list' && !['offers', 'popular', 'new', 'featured'].includes(target)) target = 'new';
      return image ? { id: text(b.id, 40) || image.slice(-20), image, title: text(b.title, 80), sub: text(b.sub, 120), action, target } : null;
    })
    .filter((b): b is Banner => !!b);
}
function cleanSections(raw: unknown): Section[] {
  const list = Array.isArray(raw) ? raw.map(objOf) : [];
  const out: Section[] = [];
  for (const x of list) {
    const base = DEFAULT_SECTIONS.find((d) => d.id === x.id);
    if (!base || out.some((o) => o.id === base.id)) continue;
    out.push({ id: base.id, title: text(x.title, 40).trim() || base.title, sub: text(x.sub, 60), on: x.on !== false });
  }
  for (const d of DEFAULT_SECTIONS) if (!out.some((o) => o.id === d.id)) out.push(d);
  return out;
}
function cleanZones(raw: unknown, inside: number, outside: number): Zone[] {
  const list = (Array.isArray(raw) ? raw : [])
    .slice(0, 12)
    .map((x) => {
      const z = objOf(x);
      const id = text(z.id, 30);
      const name = text(z.name, 60).trim();
      return ZONE_ID.test(id) && name ? { id, name, fee: int(z.fee, 5000, 0), note: text(z.note, 60) } : null;
    })
    .filter((z): z is Zone => !!z);
  return list.length ? list : [{ ...DEFAULT_ZONES[0], fee: inside }, { ...DEFAULT_ZONES[1], fee: outside }];
}
function cleanUpdate(raw: unknown): AppUpdate | null {
  const u = objOf(raw);
  const latest = text(u.latest, 12);
  if (!VERSION.test(latest)) return null;
  const min = text(u.min, 12);
  const at = text(u.at, 40);
  const remind = (Array.isArray(u.remind) ? u.remind : [1, 3])
    .map((d) => Math.round(Number(d)))
    .filter((d) => Number.isFinite(d) && d >= 1 && d <= 60)
    .slice(0, 10);
  return {
    latest,
    min: VERSION.test(min) ? min : '',
    android: safeUrl(u.android),
    ios: safeUrl(u.ios),
    notes: text(u.notes, 500),
    at: Number.isFinite(Date.parse(at)) ? at : '',
    remind: remind.length ? [...new Set(remind)].sort((a, b) => a - b) : [],
    force: u.force === undefined ? 5 : int(u.force, 90, 0),
  };
}

function cleanPopup(raw: unknown): RemoteConfig['shopPopup'] {
  const p = objOf(raw);
  if (p.on !== true) return null;
  const b = cleanBanners([p])[0];
  if (!b) return null;
  const every = p.every === 'open' || p.every === 'once' ? p.every : 'day';
  return { ...b, id: text(p.id, 40) || b.image.slice(-24), every };
}

function cleanConfig(raw: unknown, promo: unknown): RemoteConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const layout = objOf(r.shop_layout ?? r.layout);
  const pay = objOf(r.payments);
  const inside = int(r.delivery_inside ?? r.deliveryInside, 5000, DEFAULT.deliveryInside);
  const outside = int(r.delivery_outside ?? r.deliveryOutside, 5000, DEFAULT.deliveryOutside);
  return {
    tagline: text(layout.tagline ?? r.tagline, 60).trim() || DEFAULT.tagline,
    banners: cleanBanners(layout.banners ?? r.banners),
    sections: cleanSections(layout.sections ?? r.sections),
    zones: cleanZones(r.delivery_zones ?? r.zones, inside, outside),
    cod: pay.cod !== false && r.cod !== false,
    eps: pay.eps === true || r.eps === true,
    donateEps: pay.donate === true || r.donateEps === true,
    update: cleanUpdate(r.app_update ?? r.update),
    shopTab: r.shop_tab === true || r.shopTab === true,
    shopTitle: text(r.shop_title ?? r.shopTitle, 20).trim() || 'শপ',
    deliveryInside: inside,
    deliveryOutside: outside,
    freeOver: int(r.free_delivery_over ?? r.freeOver, 10000000, 0),
    phone: phoneText(r.support_phone ?? r.phone),
    whatsapp: phoneText(r.support_whatsapp ?? r.whatsapp),
    notice: text(r.shop_notice ?? r.notice, 200),
    promo: cleanPromo(promo),
    shopPopup: cleanPopup(layout.popup),
  };
}

let current: RemoteConfig = DEFAULT;
let loaded = false;
const listeners = new Set<() => void>();
function set(next: RemoteConfig) {
  current = next;
  listeners.forEach((l) => l());
}

export function useRemote(): RemoteConfig {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current
  );
}
export const remoteNow = () => current;

/** আগের বার পাওয়া মান ফোন থেকে আনে (অ্যাপ খোলার সঙ্গে সঙ্গে) */
export async function loadCachedRemote(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (raw) {
      const j = JSON.parse(raw);
      set(cleanConfig(j, j?.promo));
    }
  } catch {
    // নষ্ট হলে ডিফল্টই থাকে
  }
}

let lastFetch = 0;
/** সার্ভার থেকে নতুন মান আনে; ১০ মিনিটে একবারের বেশি নয় (force দিলে এখনই) */
export async function refreshRemote(force = false): Promise<RemoteConfig> {
  if (!supabase) return current;
  if (!force && Date.now() - lastFetch < 10 * 60 * 1000) return current;
  lastFetch = Date.now();
  try {
    const [cfg, promos] = await Promise.all([
      supabase.from('app_config').select('*').eq('id', 1).maybeSingle(),
      supabase.from('promos').select('id,image_url,action,target,show_mode').order('priority', { ascending: false }).order('created_at', { ascending: false }).limit(1),
    ]);
    if (cfg.error) return current;
    const next = cleanConfig(cfg.data, promos.error ? null : promos.data?.[0]);
    set(next);
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(next));
  } catch {
    // ইন্টারনেট না থাকলে আগের মান চলে
  }
  return current;
}

// ---- প্রোমো কখন দেখাবে ----
const SEEN_KEY = 'promo_seen';
const today = () => new Date().toISOString().slice(0, 10);

/** এই প্রোমো এখন দেখানো উচিত কি না (একবার / দিনে একবার / প্রতিবার) */
export async function promoDue(p: Promo): Promise<boolean> {
  if (p.mode === 'always') return true;
  try {
    const seen = JSON.parse((await AsyncStorage.getItem(SEEN_KEY)) || '{}') as Record<string, string>;
    const last = typeof seen[p.id] === 'string' ? seen[p.id] : '';
    if (!last) return true;
    return p.mode === 'daily' && last !== today();
  } catch {
    return true;
  }
}

export async function markPromoSeen(p: Promo): Promise<void> {
  try {
    const seen = JSON.parse((await AsyncStorage.getItem(SEEN_KEY)) || '{}') as Record<string, string>;
    // পুরোনো প্রোমোর হিসাব জমে না: শেষ ২০টিই থাকে
    const entries = Object.entries(seen).filter(([k]) => k !== p.id).slice(-19);
    await AsyncStorage.setItem(SEEN_KEY, JSON.stringify(Object.fromEntries([...entries, [p.id, today()]])));
  } catch {
    // কিছু না
  }
}
