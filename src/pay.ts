import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from './auth';
import { text } from './safe';

/**
 * EPS (Easy Payment System) দিয়ে অনলাইন পেমেন্ট — শপের অর্ডার ও ডোনেশন।
 * মার্চেন্টের গোপন চাবি কখনো অ্যাপে থাকে না: Supabase-এর "eps" Edge Function টাকার অঙ্ক সার্ভার থেকে নিজে বসিয়ে
 * EPS-এর পেমেন্ট পাতা খোলে, আর ফিরে এলে EPS-এর সার্ভার থেকে লেনদেন যাচাই করে তবেই "পরিশোধিত" লেখে।
 * অ্যাপের ফেরত-ঠিকানা (reportapp://pay) শুধু পর্দা বন্ধ করে; আসল ফল সবসময় সার্ভারের যাচাই থেকে আসে।
 */
export type PayResult = { status: 'paid' | 'failed' | 'cancelled' | 'pending'; tx: string; amount: number; method: string };
const RETURN = 'reportapp://pay';

function client() {
  if (!supabase) throw new PayError('অনলাইন পেমেন্ট এখনো চালু হয়নি।', 'not-deployed');
  return supabase;
}

/** কেন পেমেন্ট শুরু হলো না — পর্দায় বার্তা ও (দরকার হলে) ক্যাশ অন ডেলিভারির পরামর্শ দেখাতে */
export type PayIssue = 'not-deployed' | 'not-configured' | 'disabled' | 'login' | 'network' | 'server' | 'rejected';
export class PayError extends Error {
  issue: PayIssue;
  constructor(message: string, issue: PayIssue) {
    super(message);
    this.name = 'PayError';
    this.issue = issue;
  }
}
type Ctx = 'order' | 'donation' | 'verify';
const NOT_READY: Record<Ctx, string> = {
  order: 'অনলাইন পেমেন্ট এখনো চালু হয়নি। একটু পরে চেষ্টা করুন বা ক্যাশ অন ডেলিভারি বেছে নিন।',
  donation: 'অনলাইন পেমেন্ট এখনো চালু হয়নি। একটু পরে আবার চেষ্টা করুন।',
  verify: 'পেমেন্টের ফল এখন জানা যাচ্ছে না। একটু পরে "আমার অর্ডার" থেকে দেখুন।',
};

type FnError = { name?: string; context?: { status?: number; json?: () => Promise<unknown> } };
async function reason(error: unknown): Promise<{ status: number; why: string; net: boolean }> {
  const e = error as FnError;
  const status = typeof e?.context?.status === 'number' ? e.context.status : 0;
  let why = '';
  try {
    const j = (await e?.context?.json?.()) as { error?: string } | undefined;
    why = typeof j?.error === 'string' ? j.error : '';
  } catch {
    why = '';
  }
  // ইন্টারনেট/সংযোগের সমস্যা হলে Response থাকে না
  return { status, why, net: !status || e?.name === 'FunctionsFetchError' };
}

async function call(body: Record<string, unknown>, ctx: Ctx): Promise<Record<string, unknown>> {
  let res: { data: unknown; error: unknown };
  try {
    res = await client().functions.invoke('eps', { body });
  } catch (e) {
    if (e instanceof PayError) throw e;
    throw new PayError('ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না। নেট চালু করে আবার চেষ্টা করুন।', 'network');
  }
  if (!res.error) return (res.data ?? {}) as Record<string, unknown>;
  const { status, why, net } = await reason(res.error);
  const cod = ctx === 'order' ? ' ক্যাশ অন ডেলিভারি বেছে নিতে পারেন।' : '';
  if (net && !status) throw new PayError('ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না। নেট চালু করে আবার চেষ্টা করুন।', 'network');
  if (status === 401) throw new PayError('অনলাইন পেমেন্টের জন্য আগে লগইন করুন (সেটিং → Google দিয়ে লগইন)।', 'login');
  // ফাংশনের নিজের "not found" মানে অর্ডার/লেনদেন নেই; অন্য 404 মানে সার্ভারে ফাংশনই বসানো নেই
  if (status === 404 && why === 'not found') throw new PayError(ctx === 'verify' ? 'লেনদেনটি পাওয়া যায়নি।' : 'অর্ডারটি পাওয়া যায়নি।', 'rejected');
  if (status === 404) throw new PayError(NOT_READY[ctx], 'not-deployed');
  if (why === 'not configured') throw new PayError(NOT_READY[ctx], 'not-configured');
  if (why === 'disabled') throw new PayError('অনলাইন পেমেন্ট এখন বন্ধ আছে।' + cod, 'disabled');
  if (why === 'paid') throw new PayError('এই অর্ডারের টাকা আগেই পরিশোধ হয়েছে।', 'rejected');
  if (why === 'rate limit' || status === 429) throw new PayError('অল্প সময়ে অনেকবার চেষ্টা হয়েছে। একটু পরে আবার চেষ্টা করুন।', 'rejected');
  if (why === 'amount') throw new PayError('টাকার পরিমাণ ঠিক নয় (১০ থেকে ৫,০০,০০০ টাকা)।', 'rejected');
  if (why === 'eps') throw new PayError('EPS-এর পেমেন্ট সার্ভার এখন সাড়া দিচ্ছে না। একটু পরে আবার চেষ্টা করুন।' + cod, 'server');
  if (why === 'bad input') throw new PayError('তথ্য ঠিক নেই। পাতা বন্ধ করে আবার চেষ্টা করুন।', 'rejected');
  if (status >= 500) throw new PayError('পেমেন্টের সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।' + cod, 'server');
  throw new PayError('পেমেন্ট শুরু করা যায়নি। আবার চেষ্টা করুন।' + cod, 'server');
}

/** অনলাইন পেমেন্ট এখন চালু কি না (সার্ভারে ফাংশন বসানো, চাবি বসানো, শপ/ডোনেশনে চালু) — কোনো গোপন তথ্য আসে না */
export type PayHealth = {
  state: 'ready' | 'not-deployed' | 'not-configured' | 'offline';
  mode: 'live' | 'sandbox' | '';
  shop: boolean;
  donate: boolean;
};
export async function paymentStatus(): Promise<PayHealth> {
  const off: PayHealth = { state: 'offline', mode: '', shop: false, donate: false };
  if (!supabase) return { ...off, state: 'not-deployed' };
  try {
    const { data, error } = await supabase.functions.invoke('eps?health=1', { method: 'GET' });
    if (error) {
      const { status } = await reason(error);
      return { ...off, state: status === 404 ? 'not-deployed' : 'offline' };
    }
    const j = (data ?? {}) as Record<string, unknown>;
    return {
      state: j.configured === true ? 'ready' : 'not-configured',
      mode: j.mode === 'live' ? 'live' : j.mode === 'sandbox' ? 'sandbox' : '',
      shop: j.shop === true,
      donate: j.donate === true,
    };
  } catch {
    return off;
  }
}
const platform = () => (Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web');

/** লেনদেনের অবস্থা সার্ভার থেকে (সার্ভার EPS-এর কাছে যাচাই করে) */
export async function verifyPayment(tx: string): Promise<PayResult> {
  const r = await call({ action: 'verify', tx }, 'verify');
  const status = (['paid', 'failed', 'cancelled', 'pending'] as const).find((x) => x === r.status) ?? 'pending';
  return { status, tx, amount: Number(r.amount) || 0, method: text(r.method, 40) };
}

async function run(init: Record<string, unknown>): Promise<PayResult> {
  const r = await call({ ...init, action: 'init', platform: platform() }, init.kind === 'order' ? 'order' : 'donation');
  const url = text(r.url, 1000);
  const tx = text(r.tx, 40);
  // শুধু EPS-এর নিজের পাতা খোলা হয়
  if (!/^https:\/\/([a-z0-9-]+\.)*eps\.com\.bd\//.test(url) || !tx) throw new PayError('পেমেন্ট পাতা পাওয়া যায়নি। একটু পরে আবার চেষ্টা করুন।', 'server');
  await WebBrowser.openAuthSessionAsync(url, RETURN, { showInRecents: true }).catch(() => null);
  // ফেরার পর কয়েকবার যাচাই (EPS-এর ফল পৌঁছাতে কয়েক সেকেন্ড লাগতে পারে)
  let last: PayResult = { status: 'pending', tx, amount: 0, method: '' };
  for (let i = 0; i < 4; i++) {
    last = await verifyPayment(tx).catch(() => last);
    if (last.status !== 'pending') break;
    await new Promise((res) => setTimeout(res, 1500));
  }
  return last;
}

/** শপের অর্ডারের টাকা অনলাইনে (অর্ডার আগে তৈরি হয়, পরে পেমেন্ট) */
export const payOrder = (code: string) => run({ kind: 'order', code });

/** ডোনেশন: পরিমাণ (টাকা), নাম/ফোন/বার্তা ঐচ্ছিক */
export const payDonation = (amount: number, info: { name?: string; phone?: string; message?: string }) =>
  run({ kind: 'donation', amount: Math.round(amount), name: (info.name ?? '').slice(0, 80), phone: (info.phone ?? '').slice(0, 20), message: (info.message ?? '').slice(0, 200) });
