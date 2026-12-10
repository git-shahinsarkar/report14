import AsyncStorage from '@react-native-async-storage/async-storage';
import { dateKey, parseDate } from '../bn';
import { currentUser, supabase } from '../auth';
import { listenLog } from './seerah';

/**
 * সীরাহ শোনার ১৫ দিনের হিসাব ড্যাশবোর্ডে পাঠানো।
 * ফোন প্রতিদিনের শোনা সেকেন্ড নিজের কাছেই রাখে (seerah:listen → days)। ১৫ দিনের একটি পর্ব শেষ হলে
 * শুধু সেই পর্বের মোট সেকেন্ড একবার পাঠায় — কোন পর্ব, কোন দিন বা কখন শুনেছেন তা যায় না।
 * পর্ব গোনা শুরু ২০২৬-১২-০১ থেকে (সার্ভারের schema.sql ১৭-এর সাথে মিল রেখে)। লগইন না থাকলে কিছুই যায় না।
 */
const EPOCH = '2026-12-01';
const LEN = 15;
/** সার্ভার শেষ ৮টি শেষ-হওয়া পর্বই নেয় */
const KEEP = 8;
/** দিনে ১২ ঘণ্টার বেশি ধরা হয় না */
const MAX = LEN * 12 * 3600;
const SENT_KEY = 'seerah:sent';
/** খুব ঘনঘন না পাঠাতে: ৬ ঘণ্টায় একবার দেখা */
const GAP_MS = 6 * 3600 * 1000;

export function periodOf(key: string): number {
  const days = Math.round((parseDate(key).getTime() - parseDate(EPOCH).getTime()) / 86400000);
  return Math.floor(days / LEN);
}

type Sent = { at: number; p: Record<string, number> };
let running = false;

export async function reportSeerah(force = false): Promise<void> {
  if (running || !supabase) return;
  running = true;
  try {
    let sent: Sent = { at: 0, p: {} };
    try {
      const j = JSON.parse((await AsyncStorage.getItem(SENT_KEY)) ?? '{}');
      sent = { at: Number(j.at) || 0, p: j.p && typeof j.p === 'object' ? j.p : {} };
    } catch {}
    if (!force && Date.now() - sent.at < GAP_MS) return;
    if (!(await currentUser())) return;

    const cur = periodOf(dateKey(new Date()));
    if (cur < 1) return;
    const log = await listenLog();
    const sums: Record<number, number> = {};
    for (const [k, sec] of Object.entries(log.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
      const p = periodOf(k);
      if (p >= cur || p < cur - KEEP || p < 0) continue;
      sums[p] = (sums[p] ?? 0) + Math.max(0, Number(sec) || 0);
    }
    for (const [ps, raw] of Object.entries(sums)) {
      const secs = Math.min(MAX, Math.round(raw));
      if (secs < 1 || sent.p[ps] === secs) continue;
      const { error } = await supabase.rpc('seerah_report', { p_period: Number(ps), p_seconds: secs });
      // সময়-অঞ্চলের কারণে সার্ভার "চলতি পর্ব" বললে পরে আবার চেষ্টা হবে
      if (!error) sent.p[ps] = secs;
    }
    // পুরোনো পর্বের চিহ্ন বাদ
    for (const k of Object.keys(sent.p)) if (Number(k) < cur - KEEP - 2) delete sent.p[k];
    sent.at = Date.now();
    await AsyncStorage.setItem(SENT_KEY, JSON.stringify(sent));
  } catch {
    // পরে আবার চেষ্টা হবে
  } finally {
    running = false;
  }
}
