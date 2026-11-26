// BD Courier ফ্রড চেক — একটি ফোন নম্বরের সব কুরিয়ারে আগের ডেলিভারি/বাতিলের হিসাব (অ্যাডমিন প্যানেল থেকে)
//
//   POST {phone, force?}       — একটি নম্বর (২৪ ঘণ্টার মধ্যে আগে দেখা হলে জমা ফল, force দিলে নতুন করে)
//   POST {phones: [...]}       — একসাথে সর্বোচ্চ ২০টি (অর্ডারের তালিকার জন্য)
//
// নিরাপত্তা: অ্যাডমিন যাচাই (admin_hit, দিনে ৩০০ বার), শুধু ADMIN_ORIGINS থেকে; API Key থাকে integration_secrets-এ ("bdcourier": {"api_key": "..."}).
// API: https://api.bdcourier.com/courier-check (Authorization: Bearer <key>, {"phone": "01XXXXXXXXX"})
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ORIGINS = (Deno.env.get('ADMIN_ORIGINS') ?? 'https://shahinsarkar.com,https://www.shahinsarkar.com,http://localhost:5173').split(',').map((x) => x.trim());
const db = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
const PHONE = /^01[3-9][0-9]{8}$/;
const clip = (v: unknown, n: number) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, n);
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
};
const norm = (p: string) => clip(p, 20).replace(/[\s-]/g, '').replace(/^\+?880/, '0');

export type Courier = { name: string; total: number; success: number; cancel: number; ratio: number; logo: string };
export type Result = { phone: string; total: number; success: number; cancel: number; ratio: number; risk: string; couriers: Courier[]; checked_at: string };

/** BD Courier-এর উত্তর থেকে কুরিয়ারভিত্তিক হিসাব (পুরনো ও নতুন দুই ধরনের উত্তরই চেনে) */
export function normalize(phone: string, raw: Record<string, unknown>): Result {
  const data = (raw.data && typeof raw.data === 'object' ? raw.data : raw) as Record<string, unknown>;
  const couriers: Courier[] = [];
  const pick = (key: string, v: Record<string, unknown>) => {
    const total = num(v.total_parcel ?? v.total ?? v.total_delivery ?? v.totalParcel);
    const success = num(v.success_parcel ?? v.success ?? v.delivered ?? v.successParcel);
    const cancel = num(v.cancelled_parcel ?? v.cancel ?? v.cancelled ?? v.returned ?? v.cancelledParcel);
    if (!total && !success && !cancel) return;
    couriers.push({ name: clip(v.name ?? key, 40), total: total || success + cancel, success, cancel, ratio: total ? Math.round((success / total) * 1000) / 10 : 0, logo: /^https:\/\//.test(clip(v.logo, 300)) ? clip(v.logo, 300) : '' });
  };
  const list = Array.isArray(data.couriers) ? data.couriers : Array.isArray(raw.couriers) ? raw.couriers : null;
  if (list) for (const v of list) pick('', (v ?? {}) as Record<string, unknown>);
  else for (const [k, v] of Object.entries(data)) if (k !== 'summary' && v && typeof v === 'object' && !Array.isArray(v)) pick(k, v as Record<string, unknown>);
  const sum = ((data.summary ?? raw.summary) ?? {}) as Record<string, unknown>;
  const total = num(sum.total_parcel ?? raw.total_parcel) || couriers.reduce((a, c) => a + c.total, 0);
  const success = num(sum.success_parcel ?? raw.success_parcel) || couriers.reduce((a, c) => a + c.success, 0);
  const cancel = num(sum.cancelled_parcel ?? raw.cancelled_parcel) || couriers.reduce((a, c) => a + c.cancel, 0);
  const ratio = Number(sum.success_ratio ?? raw.success_ratio);
  const r = Number.isFinite(ratio) && ratio >= 0 && ratio <= 100 ? Math.round(ratio * 10) / 10 : total ? Math.round((success / total) * 1000) / 10 : 0;
  const risk = clip(raw.risk_level ?? data.risk_level, 20) || (total === 0 ? 'new' : r >= 80 ? 'low' : r >= 50 ? 'medium' : 'high');
  return { phone, total, success, cancel, ratio: r, risk, couriers: couriers.slice(0, 15), checked_at: new Date().toISOString() };
}

async function check(phone: string, force: boolean, key: string): Promise<Result> {
  if (!force) {
    const { data } = await db.from('fraud_checks').select('*').eq('phone', phone).gte('checked_at', new Date(Date.now() - 864e5).toISOString()).maybeSingle();
    if (data) return { ...(data as Result), ratio: Number(data.ratio) };
  }
  const res = await fetch('https://api.bdcourier.com/courier-check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ phone }),
    signal: AbortSignal.timeout(20000),
  });
  const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || raw.status === 'error') throw new Error(clip(raw.message ?? raw.error, 200) || 'BD Courier উত্তর দেয়নি (' + res.status + ')');
  const r = normalize(phone, raw);
  await db.from('fraud_checks').upsert({ phone, total: r.total, success: r.success, cancel: r.cancel, ratio: r.ratio, risk: r.risk, couriers: r.couriers, checked_at: r.checked_at });
  return r;
}

Deno.serve(async (req) => {
  const o = req.headers.get('Origin') ?? '';
  const h: Record<string, string> = ORIGINS.includes(o)
    ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' }
    : {};
  const out = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code, headers: { ...h, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: h['Access-Control-Allow-Origin'] ? 204 : 403, headers: h });
  if (req.method !== 'POST') return out({ error: 'method' }, 405);
  if (o && !h['Access-Control-Allow-Origin']) return out({ error: 'origin' }, 403);
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return out({ error: 'login required' }, 401);
  const asUser = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { error: denied } = await asUser.rpc('admin_hit', { p_action: 'fraud', p_max: 300 });
  if (denied) return out({ error: denied.message.includes('rate limit') ? 'rate limit' : 'not admin' }, 403);

  const { data: sec } = await db.from('integration_secrets').select('value').eq('name', 'bdcourier').maybeSingle();
  const key = clip((sec?.value as Record<string, unknown> | undefined)?.api_key, 300);
  if (!key) return out({ error: 'অ্যাডমিন প্যানেল → সংযোগ → BD Courier-এ API Key দিন।' }, 400);

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return out({ error: 'bad input' }, 400);
  }
  try {
    if (Array.isArray(body.phones)) {
      const phones = [...new Set(body.phones.map((p) => norm(clip(p, 20))).filter((p) => PHONE.test(p)))].slice(0, 20);
      const results: Record<string, Result | { error: string }> = {};
      for (const p of phones) {
        try {
          results[p] = await check(p, false, key);
        } catch (e) {
          results[p] = { error: clip((e as Error).message, 200) };
        }
      }
      return out({ ok: true, results });
    }
    const phone = norm(clip(body.phone, 20));
    if (!PHONE.test(phone)) return out({ error: 'সঠিক মোবাইল নম্বর দিন' }, 400);
    return out({ ok: true, result: await check(phone, body.force === true, key) });
  } catch (e) {
    return out({ error: clip((e as Error).message, 300) }, 502);
  }
});
