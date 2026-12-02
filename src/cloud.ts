import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { supabase } from './auth';
import { PROFILE_FIELDS } from './forms';
import { cleanDays, cleanDoc, CODE, DATE, minimizeDays, text, YM } from './safe';
import { SIGN_FONTS } from './sign';
import type { SignKind, SignResponse } from './sign';
import type { DayMap, Doc } from './store';

/**
 * সার্ভারের (Supabase) সব কাজ এক জায়গায়: স্থায়ী কোড, কাঠামো, রিপোর্ট পাঠানো ও দূর থেকে সিগনেচার।
 * টেবিল ও ফাংশনগুলো supabase/schema.sql-এ।
 * প্রতিটি ফাংশন সফল হলে মান দেয়, ব্যর্থ হলে বাংলা বার্তাসহ Error ছোড়ে।
 */

export const LEVELS: { id: string; name: string }[] = [
  { id: 'central', name: 'কেন্দ্রীয়' },
  { id: 'branch', name: 'শাখা' },
  { id: 'thana', name: 'থানা শাখা' },
  { id: 'ward', name: 'ওয়ার্ড' },
  { id: 'sub', name: 'উপশাখা' },
];
export const levelName = (id: string) => LEVELS.find((l) => l.id === id)?.name ?? '';

export type Person = { id: string; code: string; name: string; rank?: string; duty?: string; branch?: string };
export type Linked = { role: 'leader' | 'member'; id: string; code: string; name: string; info: Doc; level: string; unit: string; since: string };
export type ReportRow = {
  id: string;
  sender: string;
  recipient: string;
  kind: SignKind;
  ym: string;
  sender_info: Doc;
  recipient_info: Doc;
  sent_at: string;
  signed_at: string | null;
  sign_date: string | null;
  sign_text: string | null;
  sign_font: string | null;
  advice: string | null;
  signer_info: Doc | null;
  delivered: boolean;
};
export type ReportPayload = { days: DayMap; extra: Doc };

/** সার্ভার থেকে আসা সারি যাচাই করে চেনা আকারে আনে; অন্যের লেখা তথ্য কখনো সরাসরি ব্যবহার হয় না */
function cleanRow(raw: unknown): ReportRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = text(r.id, 40);
  const ym = text(r.ym, 7);
  if (!/^[0-9a-f-]{36}$/.test(id) || !YM.test(ym) || (r.kind !== 'table' && r.kind !== 'summary')) return null;
  const signDate = text(r.sign_date, 10);
  const signed = typeof r.signed_at === 'string' && DATE.test(signDate);
  const font = text(r.sign_font, 60);
  return {
    id,
    sender: text(r.sender, 40),
    recipient: text(r.recipient, 40),
    kind: r.kind,
    ym,
    sender_info: cleanDoc(r.sender_info, 12, 120),
    recipient_info: cleanDoc(r.recipient_info, 12, 120),
    sent_at: text(r.sent_at, 40),
    signed_at: signed ? text(r.signed_at, 40) : null,
    sign_date: signed ? signDate : null,
    sign_text: signed ? text(r.sign_text, 60) : null,
    sign_font: signed ? (SIGN_FONTS.some((f) => f.id === font) ? font : SIGN_FONTS[0].id) : null,
    advice: signed ? text(r.advice, 200) || null : null,
    signer_info: signed ? cleanDoc(r.signer_info, 12, 120) : null,
    delivered: r.delivered === true,
  };
}

function cleanPerson(raw: unknown): Person | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = text(r.id, 40);
  const code = text(r.code, 24);
  if (!/^[0-9a-f-]{36}$/.test(id) || !CODE.test(code)) return null;
  return { id, code, name: text(r.name, 80), rank: text(r.rank, 120) || undefined, duty: text(r.duty, 120) || undefined, branch: text(r.branch, 120) || undefined };
}

const ROW = 'id,sender,recipient,kind,ym,sender_info,recipient_info,sent_at,signed_at,sign_date,sign_text,sign_font,advice,signer_info,delivered';

/** সার্ভারের ইংরেজি ত্রুটিকে দেখানোর মতো বাংলা বার্তায় বদলায় */
function explain(message: string | undefined): string {
  const m = message ?? '';
  if (m.includes('login required') || m.includes('JWT')) return 'আগে লগইন করুন।';
  if (m.includes('rate limit')) return 'অল্প সময়ে অনেকবার চেষ্টা হয়েছে। নিরাপত্তার জন্য কিছুক্ষণ পরে আবার চেষ্টা করুন।';
  if (m.includes('inbox full')) return 'প্রাপকের ইনবক্স ভরে গেছে। তিনি কিছু রিপোর্টে সিগনেচার দিলে আবার পাঠানো যাবে।';
  if (m.includes('bad input')) return 'তথ্যটি সঠিক আকারে নেই।';
  if (m.includes('already signed')) return 'এই রিপোর্টে আগেই সিগনেচার হয়ে গেছে, তাই আর বদলানো যাবে না।';
  if (m.includes('no signature')) return 'আগে সেটিং থেকে আপনার সিগনেচার ঠিক করুন।';
  if (m.includes('no profile')) return 'যাঁকে পাঠাচ্ছেন তাঁর অ্যাকাউন্ট পাওয়া যায়নি।';
  if (m.includes('self')) return 'নিজেকে রিপোর্ট পাঠানো যায় না।';
  if (m.includes('Network') || m.includes('fetch')) return 'ইন্টারনেট সংযোগ নেই। সংযোগ দেখে আবার চেষ্টা করুন।';
  if (m.includes('does not exist') || m.includes('schema cache')) return 'সার্ভারের টেবিল এখনো বসানো হয়নি (supabase/schema.sql চালান)।';
  return 'কাজটি হয়নি। একটু পরে আবার চেষ্টা করুন।';
}

function client() {
  if (!supabase) throw new Error('সার্ভার এখনো যুক্ত করা হয়নি।');
  return supabase;
}

async function userId(): Promise<string> {
  const { data } = await client().auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error('আগে লগইন করুন।');
  return id;
}

/** লগইন করা আছে কি না (সার্ভারে না গিয়ে) */
export async function loggedIn(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.getSession();
  return data.session != null;
}

/** স্থায়ী পরিচয় কোড: প্রথমবার তৈরি হয়, পরে যে ফোন থেকেই লগইন হোক একই থাকে */
export async function ensureProfile(): Promise<string> {
  const { data, error } = await client().rpc('ensure_profile');
  if (error || typeof data !== 'string' || !CODE.test(data)) throw new Error(explain(error?.message));
  return data;
}

/** ফোনের প্রোফাইল ও সিগনেচার সার্ভারে তোলে (ছবি বাদে) */
export async function pushProfile(profile: Doc, sign: { text: string; font: string }): Promise<void> {
  const id = await userId();
  const info: Doc = {};
  // শুধু প্রোফাইলের চেনা ঘরগুলো যায়; ছবির ঠিকানা বা অন্য কিছু কখনো নয়
  for (const f of PROFILE_FIELDS) if (f.k !== 'name' && profile[f.k]) info[f.k] = text(profile[f.k], 200);
  const { error } = await client().from('profiles').update({ name: text(profile.name, 80), info, sign_text: text(sign.text, 60), sign_font: text(sign.font, 60) }).eq('id', id);
  if (error) throw new Error(explain(error.message));
}

export async function findByCode(code: string): Promise<Person | null> {
  const wanted = code.trim().toUpperCase();
  if (!CODE.test(wanted)) return null;
  const { data, error } = await client().rpc('profile_by_code', { p_code: wanted });
  if (error) throw new Error(explain(error.message));
  return Array.isArray(data) ? cleanPerson(data[0]) : null;
}

export async function myPeople(): Promise<Linked[]> {
  const { data, error } = await client().rpc('my_people');
  if (error) throw new Error(explain(error.message));
  const out: Linked[] = [];
  for (const raw of Array.isArray(data) ? data.slice(0, 2000) : []) {
    const p = cleanPerson(raw);
    const r = raw as Record<string, unknown>;
    if (!p || (r.role !== 'leader' && r.role !== 'member')) continue;
    out.push({ role: r.role, id: p.id, code: p.code, name: p.name, info: cleanDoc(r.info, 20, 200), level: text(r.level, 12), unit: text(r.unit, 80), since: text(r.since, 40) });
  }
  return out;
}

export async function createInvite(level: string, unit: string): Promise<{ code: string; expires_at: string }> {
  const { data, error } = await client().rpc('create_invite', { p_level: level, p_unit: unit });
  const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
  const invite = text(row?.code, 8);
  if (error || !/^\d{8}$/.test(invite)) throw new Error(explain(error?.message));
  return { code: invite, expires_at: text(row?.expires_at, 40) };
}

/** দায়িত্বশীলের নাম ফেরত দেয় */
export async function joinInvite(code: string): Promise<string> {
  const digits = code.replace(/\D/g, '');
  if (digits.length !== 8) throw new Error('কোডটি ৮ সংখ্যার হতে হবে।');
  const { data, error } = await client().rpc('join_invite', { p_code: digits });
  if (error) throw new Error(explain(error.message));
  const r = (data ?? {}) as Record<string, unknown>;
  if (r.ok !== true) {
    throw new Error(r.why === 'own' ? 'এটি আপনার নিজের কোড।' : r.why === 'full' ? 'আপনি ইতোমধ্যে সর্বোচ্চ সংখ্যক দায়িত্বশীলের সঙ্গে যুক্ত।' : 'কোডটি ভুল, অথবা এর মেয়াদ শেষ।');
  }
  return text(r.name, 80);
}

export async function removeLink(leader: string, member: string): Promise<void> {
  const { error } = await client().from('links').delete().eq('leader', leader).eq('member', member);
  if (error) throw new Error(explain(error.message));
}

export async function sendReport(recipient: string, kind: SignKind, ym: string, payload: ReportPayload): Promise<void> {
  // পাঠানোর আগে ব্যক্তিগত অংশ বাদ যায়: কোন অ্যাপে কত সময় ও জামায়াত ছুটে যাওয়ার কারণ
  const safe: ReportPayload = { days: minimizeDays(payload.days, ym), extra: cleanDoc(payload.extra, 60, 300) };
  const { data, error } = await client().rpc('send_report', { p_recipient: recipient, p_kind: kind, p_ym: ym, p_payload: safe });
  if (error) throw new Error(explain(error.message));
  if (typeof data === 'string') notify('report', data);
}

/** প্রাপক/প্রেরকের ফোনে নোটিফিকেশন (না গেলেও কাজটি হয়ে গেছে, তাই ভুল উপেক্ষা) */
function notify(kind: 'report' | 'signed', id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  client()
    .functions.invoke('org-push', { body: { kind, id } })
    .catch(() => {});
}

/** আমার পাওয়া ও পাঠানো রিপোর্ট (ভারী অংশ ছাড়া), নতুনগুলো আগে */
export async function listReports(): Promise<{ me: string; received: ReportRow[]; sent: ReportRow[] }> {
  const me = await userId();
  const { data, error } = await client().from('reports').select(ROW).order('sent_at', { ascending: false }).limit(200);
  if (error) throw new Error(explain(error.message));
  const rows = (Array.isArray(data) ? data : []).map(cleanRow).filter((r): r is ReportRow => r != null);
  setPending(rows.filter((r) => r.recipient === me && !r.signed_at).length);
  return { me, received: rows.filter((r) => r.recipient === me), sent: rows.filter((r) => r.sender === me) };
}

export async function getReport(id: string): Promise<(ReportRow & { payload: ReportPayload | null }) | null> {
  const { data, error } = await client().from('reports').select(ROW + ',payload').eq('id', id).maybeSingle();
  if (error) throw new Error(explain(error.message));
  const row = cleanRow(data);
  if (!row) return null;
  // অন্যের পাঠানো রিপোর্ট দেখানোর আগে চেনা আকারে ছেঁটে নেওয়া হয়
  const p = (data as unknown as { payload?: { days?: unknown; extra?: unknown } | null }).payload;
  return { ...row, payload: p && typeof p === 'object' ? { days: cleanDays(p.days, row.ym), extra: cleanDoc(p.extra, 60, 300) } : null };
}

export async function signReport(id: string, date: string, advice: string): Promise<void> {
  const { error } = await client().rpc('sign_report', { p_id: id, p_date: date, p_advice: advice });
  if (error) throw new Error(explain(error.message));
  notify('signed', id);
}

export async function deleteReport(id: string): Promise<void> {
  const { error } = await client().from('reports').delete().eq('id', id);
  if (error) throw new Error(explain(error.message));
}

/**
 * আমার পাঠানো রিপোর্টে নতুন সিগনেচার এলে সেগুলো আনে (ফোনে বসানোর মতো আকারে),
 * আর সিগনেচার বাকি আছে এমন পাওয়া রিপোর্টের সংখ্যা হালনাগাদ করে।
 * done() ডাকলে সার্ভারে "পৌঁছে গেছে" চিহ্ন পড়ে — ফোনে সংরক্ষণের পরেই ডাকুন।
 */
export async function pullSigned(myCode: string, all = false): Promise<{ list: SignResponse[]; done: () => Promise<void> }> {
  const { sent } = await listReports();
  // all = true: আগে পৌঁছে যাওয়াগুলোও (ব্যাকআপ ফেরানোর পরে বা নতুন ফোনে সব সিগনেচার ও সিগনেচারদাতা আবার পেতে)
  const fresh = sent.filter((r) => r.signed_at && (all || !r.delivered) && r.sign_text && r.sign_date && CODE.test(r.signer_info?.code ?? ''));
  const list: SignResponse[] = fresh.map((r) => ({
    t: 'sg',
    to: myCode,
    k: r.kind,
    ym: r.ym,
    d: r.sign_date as string,
    s: r.signer_info ?? {},
    text: r.sign_text as string,
    font: r.sign_font ?? '',
    adv: r.advice ?? undefined,
    via: 'server',
  }));
  return {
    list,
    done: async () => {
      const ids = fresh.filter((r) => !r.delivered).map((r) => r.id);
      if (ids.length > 0) await client().rpc('mark_delivered', { p_ids: ids });
    },
  };
}

// ---- সিগনেচার বাকি থাকা পাওয়া রিপোর্টের সংখ্যা (হোমের ব্যাজের জন্য) ----
let pending = 0;
const listeners = new Set<() => void>();
function setPending(n: number) {
  if (n === pending) return;
  pending = n;
  listeners.forEach((l) => l());
}
export function usePending(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => pending
  );
}

/** অ্যাপ সামনে এলে job চালায় (শুরুতেও একবার) */
export function useOnForeground(job: () => void) {
  useEffect(() => {
    job();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') job();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

// ---- সার্ভারের তালিকা বদলালে খোলা পাতাগুলোকে আবার আনতে বলা ----
let version = 0;
const versionListeners = new Set<() => void>();
/** রিপোর্ট পাঠানো, সিগনেচার বা কাঠামো বদলের পরে ডাকুন */
export function bump() {
  version++;
  versionListeners.forEach((l) => l());
}
export function useVersion(): number {
  return useSyncExternalStore(
    (l) => {
      versionListeners.add(l);
      return () => versionListeners.delete(l);
    },
    () => version
  );
}
