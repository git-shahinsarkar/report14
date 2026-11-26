// Google Drive-এর নতুন access token (Supabase Edge Function: drive-token)
// অ্যাপ প্রতিদিন রাত ১১:৫৫-এ নিজে থেকে ব্যাকআপ নেয়। Google-এর টোকেন এক ঘণ্টা চলে, তাই অ্যাপ তার নিজের
// refresh token এখানে পাঠায়; এই ফাংশন Google-এর গোপন চাবি (client secret) দিয়ে নতুন টোকেন এনে দেয়।
//   ১. যিনি ডাকছেন তিনি লগইন করা ব্যবহারকারী কি না যাচাই (তাঁর নিজের টোকেন দিয়ে),
//   ২. দিনে সর্বোচ্চ ৬০ বার (drive_token_hit),
//   ৩. শুধু Drive-এর লুকানো অ্যাপ-ফোল্ডারের অনুমতি থাকলে টোকেন ফেরত দেয়।
// refresh token বা নতুন টোকেন কোথাও লেখা/জমা হয় না। client secret শুধু এখানে (Secrets-এ) থাকে, অ্যাপে কখনো নয়।
//
// Supabase → Edge Functions → Secrets-এ বসাতে হয়:
//   GOOGLE_CLIENT_ID      (Authentication → Providers → Google-এ যেটি দেওয়া আছে)
//   GOOGLE_CLIENT_SECRET  (একই জায়গার Client Secret)
import { createClient } from 'npm:@supabase/supabase-js@2';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

// Google-এর refresh token-এ শুধু এই অক্ষরগুলো থাকে (যেমন 1//0g...)
const TOKEN = /^[A-Za-z0-9\-._~+/]{20,512}$/;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const clientId = Deno.env.get('GOOGLE_CLIENT_ID') ?? '';
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '';
  if (!clientId || !clientSecret) return json({ error: 'not configured' }, 503);

  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'login required' }, 401);
  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: who } = await asUser.auth.getUser();
  if (!who?.user) return json({ error: 'login required' }, 401);

  const { error: limited } = await asUser.rpc('drive_token_hit');
  if (limited) return json({ error: limited.message.includes('rate limit') ? 'rate limit' : 'server' }, 429);

  let refresh = '';
  try {
    const body = await req.json();
    refresh = typeof body?.refresh_token === 'string' ? body.refresh_token : '';
  } catch {
    refresh = '';
  }
  if (!TOKEN.test(refresh)) return json({ error: 'bad input' }, 400);

  let res: Response;
  try {
    res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refresh, grant_type: 'refresh_token' }),
    });
  } catch {
    return json({ error: 'google unreachable' }, 502);
  }
  const g = (await res.json().catch(() => ({}))) as { access_token?: unknown; expires_in?: unknown; scope?: unknown; error?: unknown };
  // ব্যবহারকারী Google অ্যাকাউন্ট থেকে অনুমতি তুলে নিলে: অ্যাপকে আবার সংযুক্ত করতে বলা হয়
  if (g.error === 'invalid_grant') return json({ error: 'reconnect' }, 410);
  if (!res.ok || typeof g.access_token !== 'string') return json({ error: 'google' }, 502);
  if (typeof g.scope === 'string' && !g.scope.includes('https://www.googleapis.com/auth/drive.appdata')) return json({ error: 'scope' }, 403);

  const seconds = Number(g.expires_in);
  return json({ access_token: g.access_token, expires_in: Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 3600) : 3600 });
});
