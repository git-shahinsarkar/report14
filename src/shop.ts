import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './auth';
import { safeUrl } from './remote';
import { text } from './safe';
import { secureGet, secureSet } from './secure';

/**
 * শপের সব কাজ: পণ্য আনা, খোঁজা, কার্ট, অর্ডার দেওয়া, অর্ডারের অবস্থা।
 * সার্ভারের টেবিল ও ফাংশন supabase/schema.sql-এর ৫ নম্বর অংশে।
 * দাম ও স্টক সবসময় সার্ভার হিসাব করে; কার্টে রাখা দাম শুধু দেখানোর জন্য, অর্ডারের সময় পাঠানো হয় না।
 */

export type Category = { id: string; name: string; image: string };
export type Product = {
  id: string;
  title: string;
  description: string;
  price: number;
  compare: number | null;
  images: string[];
  categoryId: string | null;
  stock: number;
  featured: boolean;
  tags: string[];
  sold: number;
  /** ভেরিয়েশনের ধরন, যেমন [{ name: 'রং', values: ['লাল', 'নীল'] }, { name: 'সাইজ', values: ['M', 'L'] }] */
  options: ProductOption[];
  /** ডিজিটাল পণ্য (ই-বুক, কোর্স, ফাইল): ডেলিভারি নেই, পেমেন্টের পর অর্ডারের পাতায় ডাউনলোড লিংক */
  digital: boolean;
};
export type ProductOption = { name: string; values: string[] };
/** একটি ভেরিয়েশন: combo = প্রতিটি ধরনের বাছাই করা মান, options-এর ক্রমে */
export type Variant = { id: string; combo: string[]; price: number; compare: number | null; stock: number; image: string; sku: string };
export type Status = 'pending' | 'confirmed' | 'packed' | 'shipped' | 'delivered' | 'cancelled';
export type OrderItem = { productId: string | null; title: string; image: string; price: number; qty: number; variant: string };
export type PayMethod = 'cod' | 'eps';
export type PayStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunded';
export const PAY_STATUS: Record<PayStatus, string> = { unpaid: 'পরিশোধ বাকি', pending: 'পেমেন্ট চলছে', paid: 'পরিশোধিত', failed: 'পেমেন্ট ব্যর্থ', cancelled: 'পেমেন্ট বাতিল', refunded: 'টাকা ফেরত' };
export type Order = {
  code: string;
  name: string;
  phone: string;
  address: string;
  city: string;
  area: string;
  areaName: string;
  note: string;
  payment: PayMethod;
  payStatus: PayStatus;
  subtotal: number;
  delivery: number;
  total: number;
  status: Status;
  history: { s: Status; at: string }[];
  createdAt: string;
  items: OrderItem[];
};
export type Sort = 'new' | 'low' | 'high' | 'popular' | 'discount';
export type Query = { q?: string; cat?: string | null; min?: number | null; max?: number | null; sort?: Sort; inStock?: boolean; featured?: boolean; limit?: number; offset?: number };

export const SORTS: { id: Sort; name: string }[] = [
  { id: 'new', name: 'নতুন আগে' },
  { id: 'popular', name: 'বেশি বিক্রি' },
  { id: 'low', name: 'দাম: কম থেকে বেশি' },
  { id: 'high', name: 'দাম: বেশি থেকে কম' },
  { id: 'discount', name: 'বেশি ছাড়' },
];
export const STATUS: Record<Status, string> = {
  pending: 'অপেক্ষমাণ',
  confirmed: 'নিশ্চিত হয়েছে',
  packed: 'প্যাক হয়েছে',
  shipped: 'পথে আছে',
  delivered: 'পৌঁছে গেছে',
  cancelled: 'বাতিল',
};
export const STEPS: Status[] = ['pending', 'confirmed', 'packed', 'shipped', 'delivered'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const ORDER_CODE = /^HS[0-9A-F]{8}$/;
/** বাংলাদেশি মোবাইল নম্বর; +৮৮০ বা ৮৮০ দিয়ে শুরু হলেও চলে */
export function cleanPhone(t: string): string {
  const ascii = t.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[\s-]/g, '');
  return ascii.replace(/^\+?880/, '0');
}
export const phoneOk = (t: string) => /^01[3-9]\d{8}$/.test(cleanPhone(t));

// ---------- টাকা দেখানো ----------
const DIGITS = '০১২৩৪৫৬৭৮৯';
const bn = (t: string) => t.replace(/[0-9]/g, (d) => DIGITS[Number(d)]);
/** ১২৫০০০ → ৳১,২৫,০০০ (দেশি কমা) */
export function taka(n: number): string {
  const fixed = Math.round(n * 100) / 100;
  const [i, d] = (Number.isInteger(fixed) ? String(fixed) : fixed.toFixed(2)).split('.');
  let last = i.slice(-3);
  let rest = i.slice(0, -3);
  if (rest) last = ',' + last;
  rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return '৳' + bn(rest + last + (d ? '.' + d : ''));
}
export const offPct = (p: Product) => (p.compare && p.compare > p.price ? Math.round(((p.compare - p.price) / p.compare) * 100) : 0);

// ---------- সার্ভার থেকে আসা তথ্য যাচাই ----------
const money = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n < 1e8 ? n : 0;
};
function cleanProduct(raw: unknown): Product | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = text(r.id, 40);
  if (!UUID.test(id)) return null;
  const price = money(r.price);
  if (price <= 0) return null;
  const compare = money(r.compare_price);
  return {
    id,
    title: text(r.title, 160),
    description: text(r.description, 5000),
    price,
    compare: compare > price ? compare : null,
    images: (Array.isArray(r.images) ? r.images : []).map(safeUrl).filter(Boolean).slice(0, 8),
    categoryId: UUID.test(text(r.category_id, 40)) ? text(r.category_id, 40) : null,
    stock: r.kind === 'digital' ? 999 : Math.max(0, Math.floor(money(r.stock))),
    featured: r.featured === true,
    tags: (Array.isArray(r.tags) ? r.tags : []).map((t) => text(t, 40)).filter(Boolean).slice(0, 20),
    sold: Math.floor(money(r.sold)),
    options: cleanOptions(r.options),
    digital: r.kind === 'digital',
  };
}
function cleanOptions(raw: unknown): ProductOption[] {
  return (Array.isArray(raw) ? raw : [])
    .slice(0, 3)
    .map((o) => {
      const x = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
      return { name: text(x.name, 30).trim(), values: (Array.isArray(x.values) ? x.values : []).map((v) => text(v, 40).trim()).filter(Boolean).slice(0, 30) };
    })
    .filter((o) => o.name && o.values.length);
}
function cleanVariant(raw: unknown, n: number): Variant | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = text(r.id, 40);
  const price = money(r.price);
  const combo = (Array.isArray(r.combo) ? r.combo : []).map((v) => text(v, 40));
  if (!UUID.test(id) || price <= 0 || combo.length !== n) return null;
  const compare = money(r.compare_price);
  return { id, combo, price, compare: compare > price ? compare : null, stock: Math.max(0, Math.floor(money(r.stock))), image: safeUrl(r.image), sku: text(r.sku, 40) };
}
function cleanCategory(raw: unknown): Category | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = text(r.id, 40);
  if (!UUID.test(id)) return null;
  return { id, name: text(r.name, 60), image: safeUrl(r.image_url) };
}
const STATUSES = Object.keys(STATUS) as Status[];
const asStatus = (v: unknown): Status => STATUSES.find((s) => s === v) ?? 'pending';
function cleanOrder(raw: unknown): Order | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const code = text(r.code, 12);
  if (!ORDER_CODE.test(code)) return null;
  const items = (Array.isArray(r.shop_order_items) ? r.shop_order_items : []).slice(0, 40).map((x) => {
    const i = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    return {
      productId: UUID.test(text(i.product_id, 40)) ? text(i.product_id, 40) : null,
      title: text(i.title, 160),
      image: safeUrl(i.image),
      price: money(i.price),
      qty: Math.min(20, Math.max(1, Math.floor(money(i.qty)))),
      variant: text(i.variant, 120),
    };
  });
  const history = (Array.isArray(r.history) ? r.history : []).slice(0, 20).map((h) => {
    const x = (h && typeof h === 'object' ? h : {}) as Record<string, unknown>;
    return { s: asStatus(x.s), at: text(x.at, 40) };
  });
  return {
    code,
    name: text(r.name, 80),
    phone: text(r.phone, 20),
    address: text(r.address, 300),
    city: text(r.city, 60),
    area: text(r.area, 30),
    areaName: text(r.area_name, 60) || (r.area === 'outside' ? 'ঢাকার বাইরে' : r.area === 'inside' ? 'ঢাকার ভেতরে' : text(r.area, 30)),
    note: text(r.note, 300),
    payment: r.payment === 'eps' ? 'eps' : 'cod',
    payStatus: (['unpaid', 'pending', 'paid', 'failed', 'cancelled', 'refunded'] as const).find((x) => x === r.pay_status) ?? 'unpaid',
    subtotal: money(r.subtotal),
    delivery: money(r.delivery),
    total: money(r.total),
    status: asStatus(r.status),
    history,
    createdAt: text(r.created_at, 40),
    items,
  };
}

/** সার্ভারের ইংরেজি ত্রুটিকে বাংলা বার্তায় */
function explain(m: string | undefined): string {
  const t = m ?? '';
  if (t.includes('login required') || t.includes('JWT')) return 'অর্ডার করতে আগে লগইন করুন।';
  if (t.includes('rate limit')) return 'অল্প সময়ে অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।';
  if (t.includes('bad zone')) return 'ডেলিভারি এলাকা বাছুন।';
  if (t.includes('bad payment')) return 'এই পেমেন্ট পদ্ধতি এখন চালু নেই।';
  if (t.includes('pick variant')) return 'পণ্যের রং/সাইজ বেছে নিন।';
  if (t.includes('out of stock')) return 'কার্টের কোনো পণ্যের স্টক শেষ বা চাওয়া পরিমাণ নেই। কার্ট দেখে পরিমাণ ঠিক করুন।';
  if (t.includes('unavailable')) return 'কার্টের কোনো পণ্য এখন আর পাওয়া যাচ্ছে না। কার্ট থেকে সেটি সরিয়ে দিন।';
  if (t.includes('bad phone')) return 'সঠিক মোবাইল নম্বর দিন (যেমন ০১৭১২৩৪৫৬৭৮)।';
  if (t.includes('too many open')) return 'আপনার ৫টি অর্ডার এখনো নিশ্চিত হওয়ার অপেক্ষায়। সেগুলো নিশ্চিত হলে আবার অর্ডার করুন।';
  if (t.includes('not cancellable')) return 'অর্ডারটি নিশ্চিত হয়ে গেছে, তাই এখন আর বাতিল করা যাবে না। প্রয়োজনে যোগাযোগ করুন।';
  if (t.includes('not found')) return 'অর্ডারটি পাওয়া যায়নি।';
  if (t.includes('bad')) return 'তথ্যগুলো ঠিকমতো লিখুন।';
  if (t.includes('Network') || t.includes('fetch')) return 'ইন্টারনেট সংযোগ নেই। সংযোগ দেখে আবার চেষ্টা করুন।';
  if (t.includes('does not exist') || t.includes('schema cache')) return 'শপের সার্ভার এখনো প্রস্তুত নয় (supabase/schema.sql চালান)।';
  return 'কাজটি হয়নি। একটু পরে আবার চেষ্টা করুন।';
}
function client() {
  if (!supabase) throw new Error('শপের সার্ভার এখনো যুক্ত করা হয়নি।');
  return supabase;
}

// ---------- পণ্য ----------
const productCache = new Map<string, Product>();
const remember = (list: Product[]) => list.forEach((p) => productCache.set(p.id, p));
export const cachedProduct = (id: string) => productCache.get(id);

let catCache: { at: number; list: Category[] } | null = null;
export async function categories(): Promise<Category[]> {
  if (catCache && Date.now() - catCache.at < 5 * 60 * 1000) return catCache.list;
  const { data, error } = await client().from('shop_categories').select('id,name,image_url').order('sort').order('name').limit(100);
  if (error) throw new Error(explain(error.message));
  const list = (data ?? []).map(cleanCategory).filter((c): c is Category => c != null);
  catCache = { at: Date.now(), list };
  return list;
}

export async function search(q: Query): Promise<Product[]> {
  const { data, error } = await client().rpc('shop_search', {
    p_q: text(q.q ?? '', 60),
    p_cat: q.cat && UUID.test(q.cat) ? q.cat : null,
    p_min: q.min != null && q.min > 0 ? q.min : null,
    p_max: q.max != null && q.max > 0 ? q.max : null,
    p_sort: q.sort ?? 'new',
    p_in_stock: !!q.inStock,
    p_featured: !!q.featured,
    p_limit: Math.min(q.limit ?? 20, 40),
    p_offset: Math.max(0, q.offset ?? 0),
  });
  if (error) throw new Error(explain(error.message));
  const list = (Array.isArray(data) ? data : []).map(cleanProduct).filter((p): p is Product => p != null);
  remember(list);
  return list;
}

export async function product(id: string): Promise<Product | null> {
  if (!UUID.test(id)) return null;
  const { data, error } = await client().from('shop_products').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(explain(error.message));
  const p = cleanProduct(data);
  if (p) remember([p]);
  return p;
}

/** কার্টের পণ্যগুলোর এখনকার দাম ও স্টক */
export async function productsById(ids: string[]): Promise<Map<string, Product>> {
  const good = ids.filter((i) => UUID.test(i)).slice(0, 40);
  const map = new Map<string, Product>();
  if (!good.length) return map;
  const { data, error } = await client().from('shop_products').select('*').in('id', good);
  if (error) throw new Error(explain(error.message));
  for (const raw of data ?? []) {
    const p = cleanProduct(raw);
    if (p) map.set(p.id, p);
  }
  remember([...map.values()]);
  return map;
}

/** একই ক্যাটাগরির পণ্য, কম পেলে বেশি বিক্রি হওয়া পণ্য দিয়ে ভরে */
/** একটি পণ্যের চালু ভেরিয়েশনগুলো */
export async function variantsOf(p: Product): Promise<Variant[]> {
  if (!p.options.length) return [];
  const { data, error } = await client().from('shop_variants').select('id,combo,price,compare_price,stock,image,sku').eq('product_id', p.id).eq('active', true).order('sort').limit(200);
  if (error) throw new Error(explain(error.message));
  return (data ?? []).map((r) => cleanVariant(r, p.options.length)).filter((v): v is Variant => v != null);
}
export async function variantsById(ids: string[]): Promise<Map<string, Variant & { productId: string }>> {
  const out = new Map<string, Variant & { productId: string }>();
  const clean = ids.filter((x) => UUID.test(x)).slice(0, 30);
  if (!clean.length) return out;
  const { data, error } = await client().from('shop_variants').select('id,product_id,combo,price,compare_price,stock,image,sku,active').in('id', clean);
  if (error) throw new Error(explain(error.message));
  for (const r of data ?? []) {
    const row = r as Record<string, unknown>;
    if (row.active === false) continue;
    const v = cleanVariant(row, Array.isArray(row.combo) ? row.combo.length : 0);
    if (v) out.set(v.id, { ...v, productId: text(row.product_id, 40) });
  }
  return out;
}

export async function suggestions(opts: { exclude?: string[]; cat?: string | null; limit?: number }): Promise<Product[]> {
  const limit = opts.limit ?? 8;
  const skip = new Set(opts.exclude ?? []);
  const out: Product[] = [];
  if (opts.cat) for (const p of await search({ cat: opts.cat, sort: 'popular', inStock: true, limit: limit + 4 })) if (!skip.has(p.id) && out.length < limit) { out.push(p); skip.add(p.id); }
  if (out.length < limit) for (const p of await search({ sort: 'popular', inStock: true, limit: limit + 8 })) if (!skip.has(p.id) && out.length < limit) { out.push(p); skip.add(p.id); }
  return out;
}

// ---------- কার্ট (ফোনে থাকে) ----------
/** কার্টের একটি সারি; একই পণ্যের আলাদা ভেরিয়েশন আলাদা সারি (key = id:variant) */
export type CartLine = { key: string; id: string; variant: string; label: string; qty: number; title: string; price: number; image: string; digital?: boolean };
const CART_KEY = 'shop_cart';
const lineKey = (id: string, variant?: string) => id + (variant ? ':' + variant : '');
let cart: CartLine[] = [];
let cartLoaded = false;
const cartListeners = new Set<() => void>();
function setCart(next: CartLine[]) {
  cart = next.slice(0, 30);
  cartListeners.forEach((l) => l());
  AsyncStorage.setItem(CART_KEY, JSON.stringify(cart)).catch(() => {});
}
export async function loadCart() {
  if (cartLoaded) return;
  cartLoaded = true;
  try {
    const raw = JSON.parse((await AsyncStorage.getItem(CART_KEY)) || '[]');
    if (Array.isArray(raw)) {
      cart = raw
        .filter((x) => x && typeof x === 'object' && UUID.test(text(x.id, 40)))
        .slice(0, 30)
        .map((x) => {
          const variant = UUID.test(text(x.variant, 40)) ? text(x.variant, 40) : '';
          return { key: lineKey(text(x.id, 40), variant), id: text(x.id, 40), variant, label: text(x.label, 120), qty: Math.min(20, Math.max(1, Math.floor(money(x.qty)) || 1)), title: text(x.title, 160), price: money(x.price), image: safeUrl(x.image) };
        });
      cartListeners.forEach((l) => l());
    }
  } catch {
    // নষ্ট হলে খালি কার্ট
  }
}
export function useCart(): CartLine[] {
  return useSyncExternalStore(
    (l) => {
      cartListeners.add(l);
      if (!cartLoaded) loadCart();
      return () => cartListeners.delete(l);
    },
    () => cart
  );
}
export const cartCount = (lines: CartLine[]) => lines.reduce((a, l) => a + l.qty, 0);
export const comboLabel = (p: Product, v: Variant) => v.combo.map((x, i) => (p.options[i] ? x : '')).filter(Boolean).join(' / ');
export function addToCart(p: Product, qty = 1, v?: Variant | null) {
  const key = lineKey(p.id, v?.id);
  const has = cart.find((l) => l.key === key);
  const stock = v ? v.stock : p.stock;
  const price = v ? v.price : p.price;
  const image = (v?.image || p.images[0]) ?? '';
  const max = Math.min(20, Math.max(stock, 1));
  if (has) setCart(cart.map((l) => (l.key === key ? { ...l, qty: p.digital ? 1 : Math.min(max, l.qty + qty), price, title: p.title, image, digital: p.digital } : l)));
  else setCart([...cart, { key, id: p.id, variant: v?.id ?? '', label: v ? comboLabel(p, v) : '', qty: p.digital ? 1 : Math.min(max, qty), title: p.title, price, image, digital: p.digital }]);
}
export function setQty(key: string, qty: number) {
  if (qty <= 0) setCart(cart.filter((l) => l.key !== key));
  else setCart(cart.map((l) => (l.key === key ? { ...l, qty: Math.min(20, qty) } : l)));
}
/** ভেরিয়েশন ছাড়া সারির দাম ও নাম হালনাগাদ (ভেরিয়েশনের দাম চেকআউটে সার্ভার মেলায়) */
export function updateLine(id: string, p: Product) {
  setCart(cart.map((l) => (l.id === id && !l.variant ? { ...l, price: p.price, title: p.title, image: p.images[0] ?? l.image } : l.id === id ? { ...l, title: p.title } : l)));
}
export const clearCart = () => setCart([]);

// ---------- ঠিকানা (সুরক্ষিত ভাণ্ডারে) ----------
export type Ship = { name: string; phone: string; address: string; city: string; area: string };
const SHIP_KEY = 'shop_ship';
export async function savedShip(): Promise<Ship | null> {
  try {
    const raw = await secureGet(SHIP_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw);
    return { name: text(j.name, 80), phone: text(j.phone, 20), address: text(j.address, 300), city: text(j.city, 60), area: text(j.area, 30) || 'inside' };
  } catch {
    return null;
  }
}
export const saveShip = (s: Ship) => secureSet(SHIP_KEY, JSON.stringify(s));

// ---------- সাম্প্রতিক খোঁজ ----------
const RECENT_KEY = 'shop_recent';
export async function recentSearches(): Promise<string[]> {
  try {
    const j = JSON.parse((await AsyncStorage.getItem(RECENT_KEY)) || '[]');
    return Array.isArray(j) ? j.map((x) => text(x, 60)).filter(Boolean).slice(0, 8) : [];
  } catch {
    return [];
  }
}
export async function addRecent(q: string) {
  const t = q.trim().slice(0, 60);
  if (!t) return;
  const list = [t, ...(await recentSearches()).filter((x) => x !== t)].slice(0, 8);
  await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(list));
}
export const clearRecent = () => AsyncStorage.removeItem(RECENT_KEY);

// ---------- অর্ডার ----------
/** ডিজিটাল পণ্যের ডাউনলোড লিংক — পেমেন্ট হলে (বা অ্যাডমিন "ডেলিভারি হয়েছে" করলে) তবেই সার্ভার দেয় */
export type Download = { title: string; url: string; note: string };
export async function myDownloads(code: string): Promise<Download[]> {
  if (!ORDER_CODE.test(code)) return [];
  const { data, error } = await client().rpc('shop_my_digital', { p_code: code });
  if (error || !Array.isArray(data)) return [];
  return data
    .map((d: Record<string, unknown>) => ({ title: text(d.title, 160), url: safeUrl(d.url), note: text(d.note, 300) }))
    .filter((d) => d.url);
}

export async function placeOrder(lines: CartLine[], ship: Ship, note: string, payment: PayMethod = 'cod'): Promise<string> {
  // শুধু পণ্যের id, ভেরিয়েশন ও পরিমাণ যায়; দাম, স্টক ও ডেলিভারি চার্জ সার্ভার নিজে বসায়
  const items = lines.map((l) => (l.variant ? { id: l.id, variant: l.variant, qty: l.qty } : { id: l.id, qty: l.qty }));
  const { data, error } = await client().rpc('place_order', {
    p_items: items,
    p_name: ship.name.trim().slice(0, 80),
    p_phone: cleanPhone(ship.phone),
    p_address: ship.address.trim().slice(0, 300),
    p_city: ship.city.trim().slice(0, 60),
    p_area: ship.area,
    p_note: note.trim().slice(0, 300),
    p_payment: payment,
  });
  if (error || typeof data !== 'string' || !ORDER_CODE.test(data)) throw new Error(explain(error?.message));
  return data;
}

const ORDER_COLS = 'code,name,phone,address,city,area,area_name,note,payment,pay_status,subtotal,delivery,total,status,history,created_at,shop_order_items(product_id,title,image,price,qty,variant)';
export async function myOrders(): Promise<Order[]> {
  const { data, error } = await client().from('shop_orders').select(ORDER_COLS).order('created_at', { ascending: false }).limit(50);
  if (error) throw new Error(explain(error.message));
  return (data ?? []).map(cleanOrder).filter((o): o is Order => o != null);
}
export async function order(code: string): Promise<Order | null> {
  if (!ORDER_CODE.test(code)) return null;
  const { data, error } = await client().from('shop_orders').select(ORDER_COLS).eq('code', code).maybeSingle();
  if (error) throw new Error(explain(error.message));
  return cleanOrder(data);
}
export async function cancelOrder(code: string): Promise<void> {
  const { error } = await client().rpc('cancel_order', { p_code: code });
  if (error) throw new Error(explain(error.message));
}
export type Tracked = { code: string; status: Status; history: { s: Status; at: string }[]; total: number; items: number; createdAt: string };
export async function trackOrder(code: string, phone: string): Promise<Tracked | null> {
  const c = code.trim().toUpperCase();
  if (!ORDER_CODE.test(c)) throw new Error('অর্ডার কোড ঠিক নেই (যেমন HS1A2B3C4D)।');
  if (!phoneOk(phone)) throw new Error('অর্ডারে দেওয়া মোবাইল নম্বরটি লিখুন।');
  const { data, error } = await client().rpc('track_order', { p_code: c, p_phone: cleanPhone(phone) });
  if (error) throw new Error(explain(error.message));
  const row = Array.isArray(data) ? data[0] : null;
  const o = cleanOrder(row ? { ...row, name: '', phone: '', address: '' } : null);
  if (!o) return null;
  return { code: o.code, status: o.status, history: o.history, total: o.total, items: Math.floor(money((row as Record<string, unknown>).items)), createdAt: o.createdAt };
}
