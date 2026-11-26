// কুরিয়ারে অর্ডার পাঠানো — Pathao, Steadfast, CarryBee (shahinsarkar.com অ্যাডমিন প্যানেল থেকে)
//
//   POST {action:"send", code, courier}      — শুধু নিশ্চিত (confirmed/packed) অর্ডার; সফল হলে অর্ডার "পথে" হয়, কনসাইনমেন্ট নম্বর বসে
//   POST {action:"status", code}             — কুরিয়ারের কাছে এখনকার অবস্থা
//   POST {action:"test", courier}            — চাবি ঠিক আছে কি না (Pathao/CarryBee-তে স্টোরের তালিকাও দেয়)
//
// নিরাপত্তা: ডাকছেন যিনি তিনি shop_admins-এ আছেন কি না সার্ভার যাচাই করে (admin_hit), দিনে সর্বোচ্চ ৫০০ বার।
// কুরিয়ারের চাবি integration_secrets-এ; ব্রাউজারে কখনো যায় না। শুধু নির্দিষ্ট ওয়েবসাইট (ADMIN_ORIGINS) থেকে ডাকা যায়।
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ORIGINS = (Deno.env.get('ADMIN_ORIGINS') ?? 'https://shahinsarkar.com,https://www.shahinsarkar.com,http://localhost:5173').split(',').map((x) => x.trim());
const db = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
const clip = (v: unknown, n: number) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, n);
const CODE = /^HS[0-9A-F]{8}$/;
type Courier = 'pathao' | 'steadfast' | 'carrybee';
const COURIERS: Courier[] = ['pathao', 'steadfast', 'carrybee'];

function cors(req: Request): Record<string, string> {
  const o = req.headers.get('Origin') ?? '';
  return ORIGINS.includes(o)
    ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' }
    : {};
}

async function secrets(name: Courier): Promise<Record<string, string | boolean>> {
  const { data } = await db.from('integration_secrets').select('value').eq('name', name).maybeSingle();
  return (data?.value ?? {}) as Record<string, string | boolean>;
}
async function call(url: string, init: RequestInit): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(25000) });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, body };
}
const msgOf = (b: Record<string, unknown>) => {
  const errs = b.errors && typeof b.errors === 'object' ? Object.values(b.errors as Record<string, unknown>).flat().map((x) => clip(x, 120)).join(' | ') : '';
  return clip(errs || b.message || b.error || b.errorMessage || 'courier error', 300);
};

// ---- Pathao ----
const pathaoBase = (s: Record<string, unknown>) => (s.sandbox === true ? 'https://courier-api-sandbox.pathao.com' : 'https://api-hermes.pathao.com');
async function pathaoToken(s: Record<string, unknown>): Promise<string> {
  const r = await call(pathaoBase(s) + '/aladdin/api/v1/issue-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: s.client_id, client_secret: s.client_secret, grant_type: 'password', username: s.username, password: s.password }),
  });
  const t = clip(r.body.access_token, 4000);
  if (!r.ok || !t) throw new Error('Pathao লগইন হয়নি: ' + msgOf(r.body));
  return t;
}

// ---- CarryBee ----
const cbBase = (s: Record<string, unknown>) => (s.sandbox === true ? 'https://stage-sandbox.carrybee.com' : 'https://developers.carrybee.com');
const cbHead = (s: Record<string, unknown>) => ({ 'Content-Type': 'application/json', Accept: 'application/json', 'Client-ID': clip(s.client_id, 200), 'Client-Secret': clip(s.client_secret, 200), 'Client-Context': clip(s.client_context, 200) });

type Order = { id: string; code: string; name: string; phone: string; address: string; city: string; area_name: string; note: string; total: number; payment: string; pay_status: string; status: string; courier: string | null; consignment: string | null; history: unknown[]; shop_order_items: { title: string; qty: number; variant: string }[] };

async function send(o: Order, courier: Courier): Promise<{ consignment: string; tracking: string; fee: number | null; status: string }> {
  const s = await secrets(courier);
  const cod = o.payment === 'cod' || o.pay_status !== 'paid' ? Math.round(Number(o.total)) : 0;
  const qty = o.shop_order_items.reduce((a, i) => a + Number(i.qty), 0) || 1;
  const desc = clip(o.shop_order_items.map((i) => i.title + (i.variant ? ' (' + i.variant + ')' : '') + ' x' + i.qty).join(', '), 250);
  const address = clip([o.address, o.city].filter(Boolean).join(', '), 220);
  if (courier === 'steadfast') {
    if (!s.api_key || !s.secret_key) throw new Error('Steadfast-এর API Key ও Secret Key দিন।');
    const r = await call('https://portal.packzy.com/api/v1/create_order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Api-Key': clip(s.api_key, 200), 'Secret-Key': clip(s.secret_key, 200) },
      body: JSON.stringify({ invoice: o.code, recipient_name: clip(o.name, 100), recipient_phone: o.phone, recipient_address: address, cod_amount: cod, note: clip(o.note, 200), item_description: desc, total_lot: qty }),
    });
    const c = (r.body.consignment ?? {}) as Record<string, unknown>;
    if (!r.ok || Number(r.body.status) !== 200 || !c.consignment_id) throw new Error('Steadfast: ' + msgOf(r.body));
    return { consignment: clip(c.consignment_id, 60), tracking: clip(c.tracking_code, 60), fee: null, status: clip(c.status, 60) || 'in_review' };
  }
  if (courier === 'pathao') {
    if (!s.client_id || !s.client_secret || !s.username || !s.password || !s.store_id) throw new Error('Pathao-র Client ID, Secret, ইমেইল, পাসওয়ার্ড ও Store ID দিন।');
    const t = await pathaoToken(s);
    const r = await call(pathaoBase(s) + '/aladdin/api/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + t },
      body: JSON.stringify({
        store_id: Number(s.store_id), merchant_order_id: o.code, recipient_name: clip(o.name, 100), recipient_phone: o.phone, recipient_address: address,
        delivery_type: 48, item_type: 2, item_quantity: qty, item_weight: Number(s.weight) > 0 ? Number(s.weight) : 0.5, amount_to_collect: cod,
        item_description: desc, special_instruction: clip(o.note, 200),
      }),
    });
    const d = (r.body.data ?? {}) as Record<string, unknown>;
    if (!r.ok || !d.consignment_id) throw new Error('Pathao: ' + msgOf(r.body));
    return { consignment: clip(d.consignment_id, 60), tracking: clip(d.consignment_id, 60), fee: Number(d.delivery_fee) || null, status: clip(d.order_status, 60) || 'Pending' };
  }
  // CarryBee: ঠিকানা থেকে শহর/জোন খুঁজে নিয়ে অর্ডার
  if (!s.client_id || !s.client_secret || !s.client_context || !s.store_id) throw new Error('CarryBee-র Client ID, Secret, Context ও Store ID দিন।');
  const look = await call(cbBase(s) + '/api/v2/address-details', { method: 'POST', headers: cbHead(s), body: JSON.stringify({ query: address }) });
  const loc = (look.body.data ?? {}) as Record<string, unknown>;
  if (!loc.city_id || !loc.zone_id) throw new Error('CarryBee ঠিকানা থেকে শহর/জোন চিনতে পারেনি। ঠিকানায় এলাকা ও থানার নাম স্পষ্ট লিখুন।');
  const r = await call(cbBase(s) + '/api/v2/orders', {
    method: 'POST',
    headers: cbHead(s),
    body: JSON.stringify({
      store_id: clip(s.store_id, 40), merchant_order_id: o.code, delivery_type: 1, product_type: 1, recipient_phone: o.phone, recipient_name: clip(o.name, 100),
      recipient_address: address, city_id: Number(loc.city_id), zone_id: Number(loc.zone_id), ...(loc.area_id ? { area_id: Number(loc.area_id) } : {}),
      item_weight: Number(s.weight) > 0 ? Math.round(Number(s.weight) * 1000) : 500, item_quantity: qty, collectable_amount: cod, product_description: desc,
    }),
  });
  const ord = ((r.body.data as Record<string, unknown> | undefined)?.order ?? {}) as Record<string, unknown>;
  if (!r.ok || r.body.error || !ord.consignment_id) throw new Error('CarryBee: ' + msgOf(r.body));
  return { consignment: clip(ord.consignment_id, 60), tracking: clip(ord.consignment_id, 60), fee: Number(ord.delivery_fee) || null, status: 'Pending' };
}

async function status(o: Order): Promise<string> {
  const courier = o.courier as Courier;
  const s = await secrets(courier);
  const cid = encodeURIComponent(o.consignment ?? '');
  if (courier === 'steadfast') {
    const r = await call('https://portal.packzy.com/api/v1/status_by_cid/' + cid, { headers: { 'Api-Key': clip(s.api_key, 200), 'Secret-Key': clip(s.secret_key, 200) } });
    return clip(r.body.delivery_status, 60);
  }
  if (courier === 'pathao') {
    const t = await pathaoToken(s);
    const r = await call(pathaoBase(s) + '/aladdin/api/v1/orders/' + cid + '/info', { headers: { Accept: 'application/json', Authorization: 'Bearer ' + t } });
    return clip(((r.body.data ?? {}) as Record<string, unknown>).order_status, 60);
  }
  const r = await call(cbBase(s) + '/api/v2/orders/' + cid + '/details', { headers: cbHead(s) });
  const d = (r.body.data ?? {}) as Record<string, unknown>;
  return clip(d.transfer_status ?? d.status ?? ((d.order ?? {}) as Record<string, unknown>).transfer_status, 60);
}

async function test(courier: Courier): Promise<Record<string, unknown>> {
  const s = await secrets(courier);
  if (courier === 'steadfast') {
    const r = await call('https://portal.packzy.com/api/v1/get_balance', { headers: { 'Api-Key': clip(s.api_key, 200), 'Secret-Key': clip(s.secret_key, 200) } });
    if (!r.ok || Number(r.body.status) !== 200) throw new Error('Steadfast: ' + msgOf(r.body));
    return { balance: r.body.current_balance };
  }
  if (courier === 'pathao') {
    const t = await pathaoToken(s);
    const r = await call(pathaoBase(s) + '/aladdin/api/v1/stores', { headers: { Accept: 'application/json', Authorization: 'Bearer ' + t } });
    const list = (((r.body.data ?? {}) as Record<string, unknown>).data ?? []) as Record<string, unknown>[];
    return { stores: list.slice(0, 30).map((x) => ({ id: clip(x.store_id, 40), name: clip(x.store_name, 80) })) };
  }
  const r = await call(cbBase(s) + '/api/v2/stores', { headers: cbHead(s) });
  if (!r.ok || r.body.error) throw new Error('CarryBee: ' + msgOf(r.body));
  const d = r.body.data as Record<string, unknown> | unknown[] | undefined;
  const list = (Array.isArray(d) ? d : ((d as Record<string, unknown> | undefined)?.stores as unknown[]) ?? []) as Record<string, unknown>[];
  return { stores: list.slice(0, 30).map((x) => ({ id: clip(x.id ?? x.store_id, 40), name: clip(x.name ?? x.store_name, 80) })) };
}

Deno.serve(async (req) => {
  const h = cors(req);
  const out = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code, headers: { ...h, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: h['Access-Control-Allow-Origin'] ? 204 : 403, headers: h });
  if (req.method !== 'POST') return out({ error: 'method' }, 405);
  if (req.headers.get('Origin') && !h['Access-Control-Allow-Origin']) return out({ error: 'origin' }, 403);

  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return out({ error: 'login required' }, 401);
  const asUser = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { error: denied } = await asUser.rpc('admin_hit', { p_action: 'courier', p_max: 500 });
  if (denied) return out({ error: denied.message.includes('rate limit') ? 'rate limit' : 'not admin' }, 403);

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return out({ error: 'bad input' }, 400);
  }
  try {
    if (body.action === 'test') {
      const courier = COURIERS.find((c) => c === body.courier);
      if (!courier) return out({ error: 'bad input' }, 400);
      return out({ ok: true, ...(await test(courier)) });
    }
    const code = clip(body.code, 12);
    if (!CODE.test(code)) return out({ error: 'bad input' }, 400);
    const { data: o } = await db.from('shop_orders').select('id, code, name, phone, address, city, area_name, note, total, payment, pay_status, status, courier, consignment, history, shop_order_items(title, qty, variant)').eq('code', code).maybeSingle();
    if (!o) return out({ error: 'not found' }, 404);
    const order = o as unknown as Order;

    if (body.action === 'status') {
      if (!order.courier || !order.consignment) return out({ error: 'not sent' }, 400);
      const st = await status(order);
      if (st) await db.from('shop_orders').update({ courier_status: st }).eq('id', order.id);
      return out({ ok: true, status: st });
    }
    if (body.action !== 'send') return out({ error: 'bad input' }, 400);
    const courier = COURIERS.find((c) => c === body.courier);
    if (!courier) return out({ error: 'bad input' }, 400);
    // শুধু নিশ্চিত হওয়া অর্ডার, একবারই
    if (!['confirmed', 'packed'].includes(order.status)) return out({ error: 'আগে অর্ডারটি নিশ্চিত করুন। শুধু নিশ্চিত অর্ডার কুরিয়ারে যায়।' }, 409);
    if (order.courier) return out({ error: 'অর্ডারটি আগেই ' + order.courier + '-এ পাঠানো হয়েছে।' }, 409);
    // একই অর্ডার দুবার না যায়: আগে দাবি করে রাখা
    const { data: claimed } = await db.from('shop_orders').update({ courier, courier_status: 'sending', courier_at: new Date().toISOString() }).eq('id', order.id).is('courier', null).select('id');
    if (!claimed?.length) return out({ error: 'অর্ডারটি এইমাত্র অন্য কেউ পাঠিয়েছেন।' }, 409);
    try {
      const r = await send(order, courier);
      const history = [...(Array.isArray(order.history) ? order.history : []), { s: 'shipped', at: new Date().toISOString(), by: courier }];
      await db.from('shop_orders').update({ consignment: r.consignment, tracking: r.tracking || r.consignment, courier_status: r.status, courier_fee: r.fee, status: 'shipped', history, updated_at: new Date().toISOString() }).eq('id', order.id);
      await db.from('courier_log').insert({ order_id: order.id, courier, ok: true, message: 'consignment ' + r.consignment });
      return out({ ok: true, ...r });
    } catch (e) {
      await db.from('shop_orders').update({ courier: null, courier_status: null, courier_at: null }).eq('id', order.id);
      const m = clip((e as Error).message, 400);
      await db.from('courier_log').insert({ order_id: order.id, courier, ok: false, message: m });
      return out({ error: m }, 502);
    }
  } catch (e) {
    return out({ error: clip((e as Error).message, 300) || 'server' }, 502);
  }
});
