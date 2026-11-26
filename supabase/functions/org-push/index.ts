// নোটিফিকেশন পাঠানো (Supabase Edge Function: org-push)
// অ্যাপ কাজ শেষ করার পর এই ফাংশনকে {kind, id} দেয়:
//   kind 'msg' (বা না দিলে) — সাংগঠনিক বার্তা: ডাকছেন যিনি তিনিই প্রেরক কি না যাচাই, প্রাপকদের ফোনে
//   kind 'report' — রিপোর্ট পাঠানো: ডাকছেন যিনি তিনিই প্রেরক কি না যাচাই, প্রাপকের ফোনে "নতুন রিপোর্ট এসেছে"
//   kind 'signed' — সিগনেচার: ডাকছেন যিনি তিনিই প্রাপক কি না যাচাই, প্রেরকের ফোনে "সিগনেচার হয়েছে"
// প্রতিটির জন্য একটি "পাঠানো হয়েছে" দাগ থাকে, তাই একই নোটিফিকেশন দুবার যায় না; এক ঘণ্টার পুরোনো কাজে যায় না।
// শুধু চালু থাকা ফোনে ১০০টি করে Expo-তে পাঠায়, মুছে ফেলা ফোনের টোকেন সরায়।
// নোটিফিকেশনে শুধু নাম আর লেখার শুরুটুকু যায়; রিপোর্টের ভেতরের তথ্য, ছবি বা লিংক নয়।
import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const BN = '০১২৩৪৫৬৭৮৯';
const bn = (x: string | number) => String(x).replace(/[0-9]/g, (d) => BN[Number(d)]);
const MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
const monthTitle = (ym: string) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(ym) ? MONTHS[Number(ym.slice(5)) - 1] + ' ' + bn(ym.slice(0, 4)) : '');
const kindName = (k: string) => (k === 'table' ? 'মাসিক রিপোর্টের ছক' : 'একনজরে মাসিক রিপোর্ট');
const nameOf = (info: unknown) => clip(String((info && typeof info === 'object' ? (info as Record<string, unknown>).name : '') || 'একজন'), 40);
type Note = { users: string[]; title: string; body: string; data: Record<string, string> };

async function tokensOf(db: SupabaseClient, users: string[]): Promise<string[]> {
  const tokens: string[] = [];
  for (let i = 0; i < users.length; i += 300) {
    const { data } = await db.from('push_tokens').select('token').eq('enabled', true).in('user_id', users.slice(i, i + 300));
    tokens.push(...(data ?? []).map((r) => r.token as string));
  }
  return tokens;
}

/** সাংগঠনিক বার্তা: প্রেরক নিজে, এক ঘণ্টার মধ্যে, একবারই */
async function msgNote(db: SupabaseClient, me: string, id: string): Promise<Note | null> {
  const { data: msg } = await db
    .from('org2_messages')
    .update({ pushed_at: new Date().toISOString() })
    .eq('id', id)
    .eq('sender', me)
    .is('pushed_at', null)
    .gte('created_at', new Date(Date.now() - 3600e3).toISOString())
    .select('id, sender_name, unit_name, title, body, link')
    .maybeSingle();
  if (!msg) return null;
  const members: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('org2_message_to').select('member').eq('message_id', id).order('member').range(from, from + 999);
    if (error) break;
    members.push(...(data ?? []).map((r) => r.member as string));
    if (!data || data.length < 1000) break;
  }
  const who = clip(String(msg.sender_name || 'দায়িত্বশীল'), 40);
  const head = msg.title ? clip(String(msg.title), 60) : who + (msg.unit_name ? ' · ' + clip(String(msg.unit_name), 30) : '');
  const text = String(msg.body || '').replace(/\s+/g, ' ').trim();
  const body = clip((msg.title ? who + ': ' : '') + (text || (msg.link ? 'একটি লিংক পাঠিয়েছেন' : 'একটি ছবি পাঠিয়েছেন')), 150);
  return { users: members, title: head, body, data: { action: 'orgmsg', target: id } };
}

/** রিপোর্ট পাঠানো: প্রেরক নিজে, এক ঘণ্টার মধ্যে, সিগনেচারের আগে, একবারই */
async function reportNote(db: SupabaseClient, me: string, id: string): Promise<Note | null> {
  const { data: r } = await db
    .from('reports')
    .update({ pushed_at: new Date().toISOString() })
    .eq('id', id)
    .eq('sender', me)
    .is('pushed_at', null)
    .is('signed_at', null)
    .gte('sent_at', new Date(Date.now() - 3600e3).toISOString())
    .select('id, recipient, kind, ym, sender_info')
    .maybeSingle();
  if (!r) return null;
  return {
    users: [String(r.recipient)],
    title: 'নতুন রিপোর্ট এসেছে',
    body: clip(nameOf(r.sender_info) + ' পাঠিয়েছেন: ' + monthTitle(String(r.ym)) + ' · ' + kindName(String(r.kind)) + '। দেখে সিগনেচার দিন।', 150),
    data: { action: 'report', target: id },
  };
}

/** সিগনেচার: প্রাপক নিজে, এক ঘণ্টার মধ্যে, একবারই */
async function signedNote(db: SupabaseClient, me: string, id: string): Promise<Note | null> {
  const { data: r } = await db
    .from('reports')
    .update({ signed_pushed_at: new Date().toISOString() })
    .eq('id', id)
    .eq('recipient', me)
    .is('signed_pushed_at', null)
    .not('signed_at', 'is', null)
    .gte('signed_at', new Date(Date.now() - 3600e3).toISOString())
    .select('id, sender, kind, ym, signer_info, recipient_info')
    .maybeSingle();
  if (!r) return null;
  return {
    users: [String(r.sender)],
    title: 'রিপোর্টে সিগনেচার হয়েছে',
    body: clip(nameOf(r.signer_info ?? r.recipient_info) + ' আপনার ' + monthTitle(String(r.ym)) + '-এর ' + kindName(String(r.kind)) + '-এ সিগনেচার দিয়েছেন।', 150),
    data: { action: 'signed', target: id },
  };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN') ?? '';
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'login required' }, 401);

  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: who } = await asUser.auth.getUser();
  if (!who?.user) return json({ error: 'login required' }, 401);

  let id = '';
  let kind = 'msg';
  try {
    const b = await req.json();
    id = String(b?.id ?? '');
    kind = String(b?.kind ?? 'msg');
  } catch {
    /* নিচে ধরা পড়বে */
  }
  if (!UUID.test(id) || !['msg', 'report', 'signed'].includes(kind)) return json({ error: 'bad input' }, 400);

  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  const note = kind === 'report' ? await reportNote(db, who.user.id, id) : kind === 'signed' ? await signedNote(db, who.user.id, id) : await msgNote(db, who.user.id, id);
  if (!note) return json({ error: 'not found' }, 404);
  const members = note.users;
  const tokens = await tokensOf(db, members);
  const payload = (to: string) => ({ to, title: note.title, body: note.body, sound: 'default', priority: 'high', channelId: 'default', data: note.data });

  let sent = 0;
  let failed = 0;
  const dead: string[] = [];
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
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(out?.data)) {
        failed += chunk.length;
        continue;
      }
      out.data.forEach((t: { status: string; details?: { error?: string } }, k: number) => {
        if (t.status === 'ok') sent++;
        else {
          failed++;
          if (t.details?.error === 'DeviceNotRegistered') dead.push(chunk[k]);
        }
      });
    } catch {
      failed += chunk.length;
    }
  }
  for (let i = 0; i < dead.length; i += 200) await db.from('push_tokens').delete().in('token', dead.slice(i, i + 200));
  return json({ sent, failed, devices: tokens.length, recipients: members.length });
});
