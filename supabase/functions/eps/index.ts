// EPS (Easy Payment System) — শপের অর্ডার ও ডোনেশনের অনলাইন পেমেন্ট
//
// কাজ তিনটি:
//   POST {action:"init", kind:"order", code}               — অ্যাপ থেকে (লগইন করা ব্যবহারকারী): EPS-এর পেমেন্ট পাতার ঠিকানা দেয়
//   POST {action:"init", kind:"donation", amount, ...}     — ডোনেশন
//   POST {action:"verify", tx}                             — অ্যাপ ফিরে এসে ফল জানতে চায় (সার্ভার EPS-কে জিজ্ঞেস করে)
//   GET  ?r=success|fail|cancel&tx=...                     — EPS পেমেন্ট শেষে ব্রাউজার এখানে পাঠায়; যাচাই করে অ্যাপে ফেরায়
//   GET  ?health=1                                         — ফাংশন বসানো আছে কি না, চাবি বসানো কি না (কোনো গোপন তথ্য নয়)
//
// নিরাপত্তা:
//   • টাকার অঙ্ক সবসময় সার্ভারের অর্ডার থেকে; অ্যাপ থেকে আসা দাম কখনো নেওয়া হয় না।
//   • "পরিশোধিত" লেখা হয় শুধু EPS-এর সার্ভার থেকে লেনদেন যাচাই করে, আর অঙ্ক মিললে — ব্রাউজারের ঠিকানার কথায় নয়।
//   • মার্চেন্ট আইডি, পাসওয়ার্ড, হ্যাশ কী থাকে integration_secrets টেবিলে (শুধু এই ফাংশন service role দিয়ে পড়ে)।
//   • প্রতিটি ব্যবহারকারী দিনে সর্বোচ্চ ৩০টি পেমেন্ট শুরু করতে পারেন (pay_hit)।
//
// Supabase-এ বসানো: Edge Functions → eps → এই ফাইল; "Verify JWT" বন্ধ রাখুন (EPS ফেরার সময় লগইন ছাড়াই আসে —
// ফাংশন নিজেই init/verify-এ লগইন যাচাই করে)। supabase/config.toml-এও verify_jwt = false দেওয়া আছে।
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const APP_RETURN = 'reportapp://pay';
const db = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const TX = /^[0-9]{12,20}$/;
const CODE = /^HS[0-9A-F]{8}$/;
const clip = (v: unknown, n: number) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, n);

type Creds = { base: string; merchantId: string; storeId: string; userName: string; password: string; hashKey: string; mode: 'live' | 'sandbox'; returnBase: string };
async function creds(): Promise<Creds | null> {
  const { data } = await db.from('integration_secrets').select('value').eq('name', 'eps').maybeSingle();
  const v = (data?.value ?? {}) as Record<string, unknown>;
  const mode = v.mode === 'live' ? 'live' : 'sandbox';
  const p = mode + '_';
  const c = {
    base: mode === 'live' ? 'https://pgapi.eps.com.bd/v1' : 'https://sandboxpgapi.eps.com.bd/v1',
    merchantId: clip(v[p + 'merchant_id'], 100),
    storeId: clip(v[p + 'store_id'], 100),
    userName: clip(v[p + 'username'], 200),
    password: clip(v[p + 'password'], 200),
    hashKey: clip(v[p + 'hash_key'], 500),
    mode,
    // EPS শুধু নিবন্ধিত ডোমেইনের ফেরত-ঠিকানা মানে; দিলে সেই ডোমেইন হয়ে এখানে ফেরে (যেমন https://shahinsarkar.com/pay/eps)
    returnBase: /^https:\/\/[a-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~\/-]*)?$/.test(clip(v.return_base, 200)) ? clip(v.return_base, 200).replace(/\/+$/, '') : '',
  } as Creds;
  return c.merchantId && c.storeId && c.userName && c.password && c.hashKey ? c : null;
}

/** EPS কখনো PascalCase (RedirectURL), কখনো camelCase (redirectURL) নামে ফেরত দেয় — বড়/ছোট হাতের অক্ষর না মেনে খোঁজে */
function pick(j: unknown, ...names: string[]): unknown {
  if (!j || typeof j !== 'object') return undefined;
  const o = j as Record<string, unknown>;
  for (const n of names) {
    if (n in o) return o[n];
    const k = Object.keys(o).find((x) => x.toLowerCase() === n.toLowerCase());
    if (k) return o[k];
  }
  return undefined;
}

/** EPS-এর নিয়মে x-hash: HMAC-SHA512(চাবি = হ্যাশ কী-এর UTF-8, বার্তা = মান) → base64 */
async function xhash(key: string, value: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(value)));
  let s = '';
  for (const b of sig) s += String.fromCharCode(b);
  return btoa(s);
}

let cached: { token: string; until: number; key: string } | null = null;
async function token(c: Creds): Promise<string> {
  const key = c.mode + c.userName;
  if (cached && cached.key === key && cached.until > Date.now()) return cached.token;
  const res = await fetch(c.base + '/Auth/GetToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hash': await xhash(c.hashKey, c.userName) },
    body: JSON.stringify({ userName: c.userName, password: c.password }),
  });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const tk = pick(j, 'token', 'Token');
  if (!res.ok || typeof tk !== 'string' || tk.length < 20) {
    const m = clip(pick(j, 'ErrorMessage', 'message', 'title'), 160);
    throw new Error('token http ' + res.status + (m ? ' ' + m : ''));
  }
  const ed = clip(pick(j, 'expireDate', 'ExpireDate'), 40);
  const exp = ed ? Date.parse(ed) : NaN;
  cached = { token: tk, until: Math.min(Number.isFinite(exp) ? exp - 120_000 : Infinity, Date.now() + 50 * 60_000), key };
  return tk;
}

function newTx(): string {
  const r = crypto.getRandomValues(new Uint32Array(1))[0] % 10000;
  return String(Date.now()) + String(r).padStart(4, '0');
}

type Pay = { id: string; tx: string; kind: 'order' | 'donation'; order_id: string | null; donation_id: string | null; user_id: string | null; amount: number; status: string; mode: string };

/** EPS থেকে লেনদেন যাচাই করে টেবিলগুলো হালনাগাদ; ফল ফেরত */
async function settle(p: Pay): Promise<{ status: string; amount: number; method: string }> {
  if (p.status === 'paid' || p.status === 'failed' || p.status === 'cancelled') {
    const { data } = await db.from('payments').select('method').eq('id', p.id).maybeSingle();
    return { status: p.status, amount: Number(p.amount), method: clip(data?.method, 60) };
  }
  const c = await creds();
  if (!c) return { status: 'pending', amount: Number(p.amount), method: '' };
  let r: Record<string, unknown> = {};
  try {
    const res = await fetch(c.base + '/EPSEngine/CheckMerchantTransactionStatus?merchantTransactionId=' + encodeURIComponent(p.tx), {
      headers: { 'x-hash': await xhash(c.hashKey, p.tx), Authorization: 'Bearer ' + (await token(c)) },
    });
    r = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  } catch {
    return { status: 'pending', amount: Number(p.amount), method: '' };
  }
  const raw = clip(pick(r, 'Status'), 40).toLowerCase();
  const paidAmount = Number(pick(r, 'TotalAmount'));
  let status = raw.includes('success') ? 'paid' : raw.includes('cancel') ? 'cancelled' : raw.includes('fail') || raw.includes('declin') ? 'failed' : 'pending';
  // অঙ্ক না মিললে কখনো "পরিশোধিত" নয়
  if (status === 'paid' && !(Number.isFinite(paidAmount) && Math.abs(paidAmount - Number(p.amount)) < 0.01)) status = 'failed';
  const method = clip(pick(r, 'FinancialEntity'), 60);
  const keep = Object.fromEntries(['Status', 'TotalAmount', 'TransactionDate', 'FinancialEntity', 'EpsTransactionId', 'ErrorCode', 'ErrorMessage'].map((k) => [k, clip(pick(r, k), 200)]));
  await db.from('payments').update({ status, method: method || null, eps_tx: clip(pick(r, 'EpsTransactionId'), 80) || undefined, raw: keep, updated_at: new Date().toISOString() }).eq('id', p.id).neq('status', 'paid');
  if (p.kind === 'order' && p.order_id) {
    if (status === 'paid') await db.from('shop_orders').update({ pay_status: 'paid', paid_amount: Number(p.amount), paid_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', p.order_id);
    else if (status !== 'pending') await db.from('shop_orders').update({ pay_status: status }).eq('id', p.order_id).neq('pay_status', 'paid');
  }
  if (p.kind === 'donation' && p.donation_id && status !== 'pending') {
    await db.from('donations').update({ status, paid_at: status === 'paid' ? new Date().toISOString() : null }).eq('id', p.donation_id).neq('status', 'paid');
  }
  return { status, amount: Number(p.amount), method };
}

async function user(req: Request) {
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return null;
  const asUser = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data } = await asUser.auth.getUser();
  return data?.user ? { id: data.user.id, email: data.user.email ?? '', client: asUser } : null;
}

// স্বাস্থ্য-পরীক্ষা (অ্যাডমিন প্যানেল ব্রাউজার থেকে ডাকে) — শুধু হ্যাঁ/না তথ্য, তাই যেকোনো ঠিকানা থেকে পড়া যায়
const HEALTH_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Max-Age': '600',
};
async function health(): Promise<Response> {
  let configured = false;
  let mode: 'live' | 'sandbox' = 'sandbox';
  let shop = false;
  let donate = false;
  let database = true;
  try {
    const { data, error } = await db.from('integration_secrets').select('value').eq('name', 'eps').maybeSingle();
    if (error) database = false;
    const v = (data?.value ?? {}) as Record<string, unknown>;
    mode = v.mode === 'live' ? 'live' : 'sandbox';
    configured = !!(await creds());
    const { data: cfg } = await db.from('app_config').select('payments').eq('id', 1).maybeSingle();
    const pays = (cfg?.payments ?? {}) as Record<string, unknown>;
    shop = pays.eps === true;
    donate = pays.donate === true;
  } catch {
    database = false;
  }
  return new Response(JSON.stringify({ ok: true, configured, mode, shop, donate, database }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...HEALTH_CORS },
  });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEALTH_CORS });
  if (req.method === 'GET' && url.searchParams.has('health')) return health();
  if (req.method === 'POST' && url.searchParams.has('health')) return health();

  // ---- EPS থেকে ফেরা (ব্রাউজার) ----
  if (req.method === 'GET') {
    const tx = url.searchParams.get('tx') ?? '';
    let status = 'pending';
    if (TX.test(tx)) {
      const { data } = await db.from('payments').select('*').eq('tx', tx).maybeSingle();
      if (data) status = (await settle(data as Pay)).status;
    }
    return new Response(null, { status: 302, headers: { Location: `${APP_RETURN}?tx=${encodeURIComponent(TX.test(tx) ? tx : '')}&status=${status}`, 'Cache-Control': 'no-store' } });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const who = await user(req);
  if (!who) return json({ error: 'login required' }, 401);
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad input' }, 400);
  }

  // ---- ফল জানা ----
  if (body.action === 'verify') {
    const tx = clip(body.tx, 30);
    if (!TX.test(tx)) return json({ error: 'bad input' }, 400);
    const { data } = await db.from('payments').select('*').eq('tx', tx).eq('user_id', who.id).maybeSingle();
    if (!data) return json({ error: 'not found' }, 404);
    return json(await settle(data as Pay));
  }

  if (body.action !== 'init') return json({ error: 'bad input' }, 400);
  const { error: limited } = await who.client.rpc('pay_hit');
  if (limited) return json({ error: limited.message.includes('rate limit') ? 'rate limit' : 'server' }, 429);
  const { data: cfg } = await db.from('app_config').select('payments').eq('id', 1).maybeSingle();
  const pays = (cfg?.payments ?? {}) as Record<string, unknown>;
  const c = await creds();
  if (!c) return json({ error: 'not configured' }, 503);

  const platform = body.platform === 'ios' ? 3 : body.platform === 'android' ? 2 : 1;
  const tx = newTx();
  let amount = 0;
  let customer = { name: '', phone: '', address: '', city: '' };
  let product = '';
  let items: { ProductName: string; NoOfItem: string; ProductProfile: string; ProductCategory: string; ProductPrice: string }[] = [];
  let ref: { order_id?: string; donation_id?: string } = {};
  let customerOrderId = '';

  if (body.kind === 'order') {
    if (pays.eps !== true) return json({ error: 'disabled' }, 403);
    const code = clip(body.code, 12);
    if (!CODE.test(code)) return json({ error: 'bad input' }, 400);
    const { data: o } = await db.from('shop_orders').select('id, user_id, name, phone, address, city, total, status, payment, pay_status, shop_order_items(title, qty, price)').eq('code', code).maybeSingle();
    if (!o || o.user_id !== who.id) return json({ error: 'not found' }, 404);
    if (o.pay_status === 'paid') return json({ error: 'paid' }, 409);
    if (o.status === 'cancelled' || o.payment !== 'eps') return json({ error: 'bad input' }, 400);
    amount = Number(o.total);
    customer = { name: o.name, phone: o.phone, address: o.address, city: o.city || 'Dhaka' };
    const its = (o.shop_order_items ?? []) as { title: string; qty: number; price: number }[];
    product = clip(its.map((i) => i.title).join(', '), 200) || 'Order ' + code;
    items = its.slice(0, 20).map((i) => ({ ProductName: clip(i.title, 100), NoOfItem: String(i.qty), ProductProfile: 'general', ProductCategory: 'shop', ProductPrice: String(i.price) }));
    ref = { order_id: o.id };
    customerOrderId = code + '-' + tx.slice(-6);
  } else if (body.kind === 'donation') {
    if (pays.donate !== true) return json({ error: 'disabled' }, 403);
    amount = Math.round(Number(body.amount));
    if (!Number.isFinite(amount) || amount < 10 || amount > 500000) return json({ error: 'amount' }, 400);
    const name = clip(body.name, 80).trim();
    const phone = clip(body.phone, 20).replace(/[^0-9+]/g, '');
    const { data: d, error } = await db.from('donations').insert({ user_id: who.id, name, phone, message: clip(body.message, 200), amount }).select('id').single();
    if (error || !d) return json({ error: 'server' }, 500);
    customer = { name: name || 'Donor', phone: phone || '01000000000', address: 'Bangladesh', city: 'Dhaka' };
    product = 'Donation';
    items = [{ ProductName: 'Donation', NoOfItem: '1', ProductProfile: 'donation', ProductCategory: 'donation', ProductPrice: String(amount) }];
    ref = { donation_id: d.id };
    customerOrderId = 'DN-' + tx;
  } else return json({ error: 'bad input' }, 400);

  const { data: pay, error: perr } = await db.from('payments').insert({ tx, kind: body.kind, user_id: who.id, amount, mode: c.mode, ...ref }).select('id').single();
  if (perr || !pay) return json({ error: 'server' }, 500);

  const back = (r: string) => `${c.returnBase || SUPABASE_URL + '/functions/v1/eps'}?r=${r}&tx=${tx}`;
  const payload = {
    merchantId: c.merchantId,
    storeId: c.storeId,
    CustomerOrderId: customerOrderId,
    merchantTransactionId: tx,
    transactionTypeId: platform,
    financialEntityId: 0,
    transitionStatusId: 0,
    totalAmount: amount,
    ipAddress: clip(req.headers.get('x-forwarded-for')?.split(',')[0]?.trim(), 45) || '0.0.0.0',
    version: '1',
    successUrl: back('success'),
    failUrl: back('fail'),
    cancelUrl: back('cancel'),
    customerName: clip(customer.name, 80),
    customerEmail: clip(who.email, 120) || 'customer@example.com',
    CustomerAddress: clip(customer.address, 200),
    CustomerAddress2: '',
    CustomerCity: clip(customer.city, 60),
    CustomerState: clip(customer.city, 60),
    CustomerPostcode: '1000',
    CustomerCountry: 'BD',
    CustomerPhone: clip(customer.phone, 20),
    ShipmentName: clip(customer.name, 80),
    ShipmentAddress: clip(customer.address, 200),
    ShipmentCity: clip(customer.city, 60),
    ShipmentCountry: 'BD',
    ValueA: body.kind as string,
    ValueB: '',
    ValueC: '',
    ValueD: '',
    ShippingMethod: 'NO',
    NoOfItem: String(items.reduce((a, i) => a + Number(i.NoOfItem), 0) || 1),
    ProductName: product,
    ProductProfile: 'general',
    ProductCategory: body.kind as string,
    ProductList: items,
  };
  try {
    const res = await fetch(c.base + '/EPSEngine/InitializeEPS', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-hash': await xhash(c.hashKey, tx), Authorization: 'Bearer ' + (await token(c)) },
      body: JSON.stringify(payload),
    });
    const rawText = await res.text();
    let j: unknown = {};
    try { j = JSON.parse(rawText); } catch { /* json নয় */ }
    const redirect = clip(pick(j, 'RedirectURL', 'redirectUrl', 'redirect_url', 'paymentUrl'), 1000).replace(/\s+/g, '');
    const errMsg = clip(pick(j, 'ErrorMessage', 'errorMessage', 'message'), 200);
    if (!res.ok || !/^https:\/\/([a-z0-9-]+\.)*eps\.com\.bd\//.test(redirect)) {
      await db.from('payments').update({ status: 'failed', raw: { step: 'init', http: res.status, ErrorMessage: errMsg, redirect: redirect ? 'bad-host: ' + clip(redirect, 80) : 'none', body: clip(rawText, 600).replace(/Bearer\s+\S+/g, '') } }).eq('id', pay.id);
      return json({ error: 'eps', why: errMsg }, 502);
    }
    await db.from('payments').update({ status: 'pending', eps_tx: clip(pick(j, 'TransactionId', 'transactionId'), 80) }).eq('id', pay.id);
    if (ref.order_id) await db.from('shop_orders').update({ pay_status: 'pending' }).eq('id', ref.order_id).neq('pay_status', 'paid');
    return json({ url: redirect, tx });
  } catch (e) {
    await db.from('payments').update({ status: 'failed', raw: { step: 'call', error: clip((e as Error)?.message, 200) } }).eq('id', pay.id);
    return json({ error: 'eps' }, 502);
  }
});
