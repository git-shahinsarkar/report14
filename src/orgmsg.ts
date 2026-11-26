import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';
import * as SMS from 'expo-sms';
import { supabase } from './auth';
import { loggedIn } from './cloud';
import { OrgData, OrgPerson, orgError } from './org';
import { text } from './safe';

/**
 * সাংগঠনিক বার্তা: কাঠামোর মানুষদের লেখা, ছবি ও লিংক পাঠানো।
 * - অ্যাপে যুক্ত (কোড দিয়ে যুক্ত, userId আছে) মানুষেরা পান অ্যাপে + নোটিফিকেশনে। কাকে পাঠানো যাবে তা সার্ভার নিজে যাচাই করে।
 * - অ্যাপে নেই কিন্তু ফোন নম্বর আছে — ফোনের SMS অ্যাপে একসাথে খুলে দেওয়া হয় (ছবি SMS-এ যায় না, লেখা আর লিংক যায়)।
 * - ছবি ১২৮০px JPEG, প্রাপক খুললেই "দেখেছেন" হয়; প্রেরক দেখেন কতজন দেখেছেন।
 */
export const MSG_BODY_MAX = 2000;
export const MSG_TITLE_MAX = 80;
export const MSG_PHOTO_MAX = 420_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HTTPS = /^https:\/\/[^\s"'<>]+$/;
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const obj = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const int = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.floor(x)) : 0);

export type InboxMsg = { id: string; sender: string; senderName: string; unitName: string; title: string; body: string; link: string; hasPhoto: boolean; readAt: string; at: string };
export type SentMsg = { id: string; unitName: string; title: string; body: string; link: string; hasPhoto: boolean; recipients: number; read: number; pushed: boolean; at: string };
export type FullMsg = InboxMsg & { photo: string; mine: boolean; recipients: number; read: number };
export type Reader = { member: string; readAt: string };

/** লিংক ঠিক আছে কি না (শুধু https, ফাঁকা জায়গা ছাড়া) — খালি হলে '' */
export function cleanLink(raw: string): string | null {
  const t = raw.trim();
  if (!t) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t;
  if (!HTTPS.test(withScheme) || withScheme.length > 500) return null;
  const host = hostOf(withScheme);
  // ডোমেইন থাকতে হবে (যেমন example.com); ইউজারনেম@ধরনের লুকানো ঠিকানা চলবে না
  return host && host.includes('.') && !/@/.test(withScheme.split(/[/?#]/)[2] ?? '') ? withScheme : null;
}
export const hostOf = (link: string) => (link.match(/^https:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i)?.[1] ?? '').toLowerCase().replace(/^www\./, '');

function client() {
  if (!supabase) throw new Error('সার্ভার যুক্ত করা হয়নি।');
  return supabase;
}
async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await client().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
export function msgError(e: unknown): string {
  const m = String((e as Error)?.message ?? e ?? '');
  if (m.includes('no recipients')) return 'নির্বাচিতদের কেউ এখনো অ্যাপে আপনার কাঠামোয় যুক্ত হননি। কোড দিয়ে যুক্ত হলে তবেই অ্যাপে বার্তা পাবেন।';
  if (m.includes('bad link')) return 'লিংকটি ঠিক নয় (শুধু https:// লিংক চলে)।';
  if (m.includes('bad photo')) return 'ছবিটি পাঠানো গেল না। অন্য ছবি দিন।';
  if (m.includes('empty')) return 'বার্তা, ছবি বা লিংক — অন্তত একটি দিন।';
  return orgError(e);
}

function cleanInbox(raw: unknown): InboxMsg | null {
  const x = obj(raw);
  const id = text(x.id, 40);
  if (!UUID.test(id)) return null;
  const link = text(x.link, 500);
  return {
    id,
    sender: text(x.sender, 40),
    senderName: text(x.sender_name, 80),
    unitName: text(x.unit_name, 120),
    title: text(x.title, MSG_TITLE_MAX),
    body: text(x.body, MSG_BODY_MAX),
    link: HTTPS.test(link) ? link : '',
    hasPhoto: x.has_photo === true || (typeof x.photo === 'string' && JPEG.test(x.photo)),
    readAt: text(x.read_at, 40),
    at: text(x.created_at, 40),
  };
}

// ---------- আমার কাছে আসা বার্তা (ফোনে জমা থাকে, ইন্টারনেট ছাড়াও দেখা যায়) ----------
const INBOX_KEY = 'orgmsg:inbox';
const PHOTO_KEY = (id: string) => 'orgmsg:p:' + id;
const PHOTO_INDEX = 'orgmsg:pidx';
let inboxList: InboxMsg[] = [];
let inboxLoaded = false;
let unread = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

async function loadCached() {
  if (inboxLoaded) return;
  inboxLoaded = true;
  try {
    const raw = JSON.parse((await AsyncStorage.getItem(INBOX_KEY)) || '[]');
    if (Array.isArray(raw) && !inboxList.length) {
      inboxList = raw.map(cleanInbox).filter((m): m is InboxMsg => !!m);
      unread = inboxList.filter((m) => !m.readAt).length;
      emit();
    }
  } catch {
    // নষ্ট হলে খালি
  }
}

let busy: Promise<InboxMsg[]> | null = null;
export function refreshInbox(): Promise<InboxMsg[]> {
  if (busy) return busy;
  busy = (async () => {
    await loadCached();
    if (!(await loggedIn())) return inboxList;
    const raw = await rpc<unknown>('org2_msg_inbox');
    inboxList = (Array.isArray(raw) ? raw : []).map(cleanInbox).filter((m): m is InboxMsg => !!m);
    unread = inboxList.filter((m) => !m.readAt).length;
    AsyncStorage.setItem(INBOX_KEY, JSON.stringify(inboxList.map((m) => ({ id: m.id, sender: m.sender, sender_name: m.senderName, unit_name: m.unitName, title: m.title, body: m.body, link: m.link, has_photo: m.hasPhoto, read_at: m.readAt, created_at: m.at })))).catch(() => {});
    emit();
    return inboxList;
  })().finally(() => {
    busy = null;
  });
  return busy;
}

/** শুধু না-পড়া সংখ্যা (হোমের ব্যাজ) — হালকা অনুরোধ */
export async function refreshUnread(): Promise<number> {
  await loadCached();
  if (!(await loggedIn())) return unread;
  const n = await rpc<number>('org2_msg_unread');
  if (typeof n === 'number' && n !== unread) {
    unread = n;
    emit();
    if (n > inboxList.filter((m) => !m.readAt).length) refreshInbox().catch(() => {});
  }
  return unread;
}

export function useInboxMsgs(): { list: InboxMsg[]; unread: number } {
  const list = useSyncExternalStore(subscribe, () => inboxList);
  const n = useSyncExternalStore(subscribe, () => unread);
  useEffect(() => {
    loadCached();
  }, []);
  return { list, unread: n };
}

async function cachePhoto(id: string, photo: string) {
  try {
    const idx: string[] = JSON.parse((await AsyncStorage.getItem(PHOTO_INDEX)) || '[]');
    const next = [id, ...idx.filter((x) => x !== id)];
    // সর্বশেষ ২৪টি বার্তার ছবি ফোনে থাকে
    for (const old of next.slice(24)) await AsyncStorage.removeItem(PHOTO_KEY(old));
    await AsyncStorage.setItem(PHOTO_KEY(id), photo);
    await AsyncStorage.setItem(PHOTO_INDEX, JSON.stringify(next.slice(0, 24)));
  } catch {
    // জায়গা না থাকলে ছবি জমা থাকে না, পরে আবার আনা হয়
  }
}

/** একটি বার্তা খোলা (ছবিসহ)। প্রাপক খুললে "দেখেছেন" হয়ে যায়। ইন্টারনেট না থাকলে জমা কপি */
export async function openMessage(id: string): Promise<FullMsg | null> {
  await loadCached();
  const local = inboxList.find((m) => m.id === id) ?? null;
  const cachedPhoto = (await AsyncStorage.getItem(PHOTO_KEY(id)).catch(() => null)) ?? '';
  try {
    const raw = obj(await rpc<unknown>('org2_msg_get', { p_id: id }));
    const base = cleanInbox(raw);
    if (!base) return null;
    const photo = typeof raw.photo === 'string' && JPEG.test(raw.photo) ? raw.photo : '';
    if (photo) cachePhoto(id, photo);
    const full: FullMsg = { ...base, photo, mine: raw.mine === true, recipients: int(raw.recipients), read: int(raw.read) };
    if (local && !local.readAt && !full.mine) {
      inboxList = inboxList.map((m) => (m.id === id ? { ...m, readAt: full.readAt || new Date().toISOString() } : m));
      unread = Math.max(0, unread - 1);
      emit();
    }
    return full;
  } catch (e) {
    if (local) return { ...local, photo: cachedPhoto, mine: false, recipients: 0, read: 0 };
    throw e;
  }
}

export async function deleteMessage(id: string): Promise<void> {
  await rpc('org2_msg_delete', { p_id: id });
  const was = inboxList.find((m) => m.id === id);
  inboxList = inboxList.filter((m) => m.id !== id);
  if (was && !was.readAt) unread = Math.max(0, unread - 1);
  AsyncStorage.removeItem(PHOTO_KEY(id)).catch(() => {});
  emit();
}

// ---------- পাঠানো ----------
export type Draft = { title: string; body: string; link: string; photo: string | null; unitName: string };
export type SendResult = { id: string; sent: number; skipped: number; pushed: number | null };

export async function sendMessage(userIds: string[], d: Draft): Promise<SendResult> {
  const ids = [...new Set(userIds.filter((x) => UUID.test(x)))];
  if (!ids.length) throw new Error('no recipients');
  const link = d.link ? cleanLink(d.link) : '';
  if (link === null) throw new Error('bad link');
  if (d.photo && (!JPEG.test(d.photo) || d.photo.length > MSG_PHOTO_MAX)) throw new Error('bad photo');
  const raw = obj(
    await rpc<unknown>('org2_msg_send', {
      p_to: ids,
      p_title: d.title.trim().slice(0, MSG_TITLE_MAX),
      p_body: d.body.trim().slice(0, MSG_BODY_MAX),
      p_link: link || null,
      p_photo: d.photo || null,
      p_unit: d.unitName.slice(0, 120),
    })
  );
  const id = text(raw.id, 40);
  let pushed: number | null = null;
  try {
    const { data } = await client().functions.invoke('org-push', { body: { id } });
    pushed = typeof data?.sent === 'number' ? data.sent : null;
  } catch {
    // নোটিফিকেশন না গেলেও বার্তা অ্যাপে আছে
  }
  return { id, sent: int(raw.sent), skipped: int(raw.skipped), pushed };
}

export async function sentMessages(): Promise<SentMsg[]> {
  const raw = await rpc<unknown>('org2_msg_sent');
  return (Array.isArray(raw) ? raw : [])
    .map((r) => {
      const x = obj(r);
      const base = cleanInbox(x);
      return base ? { id: base.id, unitName: base.unitName, title: base.title, body: base.body, link: base.link, hasPhoto: base.hasPhoto, recipients: int(x.recipients), read: int(x.read), pushed: x.pushed === true, at: base.at } : null;
    })
    .filter((m): m is SentMsg => !!m);
}

export async function readersOf(id: string): Promise<Reader[]> {
  const raw = await rpc<unknown>('org2_msg_readers', { p_id: id });
  return (Array.isArray(raw) ? raw : []).map((r) => ({ member: text(obj(r).member, 40), readAt: text(obj(r).read_at, 40) })).filter((r) => UUID.test(r.member));
}

// ---------- কার কাছে কীভাবে পৌঁছাবে ----------
export type Channel = 'app' | 'sms' | 'none';
const phoneOf = (p: OrgPerson) => {
  const d = p.phone.replace(/[^\d+]/g, '').replace(/^\+?88/, '');
  return /^01[3-9]\d{8}$/.test(d) ? d : '';
};
export const channelOf = (p: OrgPerson): Channel => (UUID.test(p.userId) ? 'app' : phoneOf(p) ? 'sms' : 'none');

export function splitChannels(people: OrgPerson[]) {
  const app: OrgPerson[] = [];
  const sms: OrgPerson[] = [];
  const none: OrgPerson[] = [];
  const seenUser = new Set<string>();
  for (const p of people) {
    const c = channelOf(p);
    if (c === 'app') {
      // একই মানুষ দুই ইউনিটে থাকলে একবারই
      if (seenUser.has(p.userId)) continue;
      seenUser.add(p.userId);
      app.push(p);
    } else if (c === 'sms') sms.push(p);
    else none.push(p);
  }
  return { app, sms, none, numbers: [...new Set(sms.map(phoneOf))] };
}

/** SMS-এর লেখা: শিরোনাম, বার্তা, লিংক (ছবি SMS-এ যায় না) */
export function smsText(d: Draft): string {
  const parts = [d.title.trim(), d.body.trim(), d.link ? cleanLink(d.link) || '' : ''].filter(Boolean);
  return parts.join('\n\n').slice(0, 1500);
}

/** ফোনের SMS অ্যাপ খোলে প্রাপকদের নম্বর ও লেখাসহ; ব্যবহারকারী নিজে "পাঠান" চাপেন */
export async function openSms(numbers: string[], body: string): Promise<'sent' | 'cancelled' | 'unknown' | 'unavailable'> {
  if (!numbers.length) return 'cancelled';
  if (!(await SMS.isAvailableAsync())) return 'unavailable';
  const r = await SMS.sendSMSAsync(numbers.slice(0, 200), body);
  return r.result === 'sent' ? 'sent' : r.result === 'cancelled' ? 'cancelled' : 'unknown';
}

/** পাঠানো বার্তার প্রাপকদের নাম ফোনের কাঠামো থেকে মেলানো */
export function personByUser(o: OrgData, userId: string): OrgPerson | null {
  return o.people.find((p) => p.userId === userId) ?? null;
}
