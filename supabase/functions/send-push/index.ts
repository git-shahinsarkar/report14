// পুশ নোটিফিকেশন পাঠানো (Supabase Edge Function: send-push)
// ড্যাশবোর্ড push_messages-এ নতুন বার্তা যোগ করে এই ফাংশনকে তার id দেয়। ফাংশন:
//   ১. যিনি ডাকছেন তিনি shop_admins-এ আছেন কি না যাচাই করে (তাঁর নিজের লগইন টোকেন দিয়ে),
//   ২. বার্তাটিকে "sending" অবস্থায় নিয়ে নেয় (একই বার্তা দুবার যায় না),
//   ৩. চালু থাকা সব ফোনে (বা "test" হলে শুধু অ্যাডমিনের নিজের ফোনে) ১০০টি করে Expo-তে পাঠায়,
//   ৪. বন্ধ/মুছে ফেলা ফোনের টোকেন সরিয়ে দেয়, আর কয়টি গেল তা খাতায় লেখে।
// service role কী শুধু এখানেই (Supabase-এর ভেতরে) থাকে; ব্রাউজার বা ওয়েবসাইটের সার্ভারে নয়।
import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED = (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://shahinsarkar.com,https://www.shahinsarkar.com,http://localhost:5173')
  .split(',')
  .map((s) => s.trim());

function cors(req: Request) {
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ALLOWED.includes(origin) ? origin : ALLOWED[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });

const VER = /^\d{1,3}(\.\d{1,3}){0,2}$/;
/** "1.2.10" > "1.2.9" — অঙ্ক ধরে তুলনা */
function older(a: string, b: string): boolean {
  const x = a.split('.').map((n) => parseInt(n, 10) || 0);
  const y = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d < 0;
  }
  return false;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN') ?? '';
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json(req, { error: 'login required' }, 401);

  // ডাকছেন কে? তাঁর নিজের টোকেন দিয়ে ডেটাবেসকেই জিজ্ঞেস করা হয়
  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: who } = await asUser.auth.getUser();
  const { data: isAdmin } = await asUser.rpc('is_shop_admin');
  if (!who?.user || isAdmin !== true) return json(req, { error: 'not admin' }, 403);

  let id = '';
  try {
    id = String((await req.json())?.id ?? '');
  } catch {
    /* নিচে ধরা পড়বে */
  }
  if (!UUID.test(id)) return json(req, { error: 'bad input' }, 400);

  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  // queued → sending (একসাথে দুবার চাপলেও একবারই যায়)
  const { data: msg } = await db
    .from('push_messages')
    .update({ status: 'sending' })
    .eq('id', id)
    .eq('status', 'queued')
    .select('*')
    .maybeSingle();
  if (!msg) return json(req, { error: 'not queued' }, 409);

  const tokens: string[] = [];
  const owners: (string | null)[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db.from('push_tokens').select('token,user_id').eq('enabled', true).order('token').range(from, from + 999);
    if (msg.audience === 'test') q = q.eq('user_id', who.user.id);
    const { data, error } = await q;
    if (error) break;
    for (const r of data ?? []) {
      tokens.push(r.token as string);
      owners.push((r.user_id as string | null) ?? null);
    }
    if (!data || data.length < 1000) break;
  }
  // "outdated": শুধু যাঁদের ফোনে target-এর চেয়ে পুরনো সংস্করণ (সংস্করণ জানা না থাকলে পুরনো ধরা হয়)
  if (msg.audience === 'outdated' && VER.test(String(msg.target ?? ''))) {
    const latest = String(msg.target);
    const ids = [...new Set(owners.filter((x): x is string => !!x))];
    const ver = new Map<string, string>();
    for (let i = 0; i < ids.length; i += 500) {
      const { data } = await db.from('app_seen').select('user_id,version').in('user_id', ids.slice(i, i + 500));
      for (const r of data ?? []) ver.set(r.user_id as string, r.version as string);
    }
    const keep = tokens.map((_, i) => {
      const v = owners[i] ? ver.get(owners[i] as string) : undefined;
      return !v || older(v, latest);
    });
    const kept = tokens.filter((_, i) => keep[i]);
    tokens.length = 0;
    tokens.push(...kept);
  }

  const payload = (to: string) => ({
    to,
    title: msg.title,
    body: msg.body,
    sound: 'default',
    priority: 'high',
    channelId: 'default',
    data: { action: msg.action, target: msg.action === 'update' ? '' : msg.target, id: msg.id },
    ...(msg.image_url ? { richContent: { image: msg.image_url } } : {}),
  });

  let sent = 0;
  let failed = 0;
  const dead: string[] = [];
  let lastError = '';
  for (let i = 0; i < tokens.length; i += 100) {
    const chunk = tokens.slice(i, i + 100);
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
          ...(expoToken ? { Authorization: `Bearer ${expoToken}` } : {}),
        },
        body: JSON.stringify(chunk.map(payload)),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(body?.data)) {
        failed += chunk.length;
        lastError = String(body?.errors?.[0]?.message ?? `Expo HTTP ${res.status}`).slice(0, 300);
        continue;
      }
      body.data.forEach((t: { status: string; details?: { error?: string }; message?: string }, k: number) => {
        if (t.status === 'ok') sent++;
        else {
          failed++;
          if (t.details?.error === 'DeviceNotRegistered') dead.push(chunk[k]);
          else if (t.message) lastError = String(t.message).slice(0, 300);
        }
      });
    } catch (e) {
      failed += chunk.length;
      lastError = String((e as Error).message ?? e).slice(0, 300);
    }
  }

  // অ্যাপ মুছে ফেলা ফোনগুলো তালিকা থেকে বাদ
  for (let i = 0; i < dead.length; i += 200) await db.from('push_tokens').delete().in('token', dead.slice(i, i + 200));

  await db
    .from('push_messages')
    .update({
      status: tokens.length && sent === 0 ? 'failed' : 'sent',
      sent,
      failed,
      removed: dead.length,
      error: tokens.length === 0 ? 'কোনো ফোন পাওয়া যায়নি' : lastError,
      finished_at: new Date().toISOString(),
    })
    .eq('id', id);

  return json(req, { sent, failed, removed: dead.length, total: tokens.length });
});
