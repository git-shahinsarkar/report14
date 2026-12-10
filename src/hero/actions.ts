import { dateKey } from '../bn';
import { checkin, fetchMe, signedIn } from './api';
import { updateHero } from './store';

/**
 * ফজরের চেক-ইন: ফোনে সঙ্গে সঙ্গে বসে (অফলাইনেও ১৫ পয়েন্ট), ইন্টারনেট থাকলে সার্ভার সময় মিলিয়ে লাইভ কাউন্টারে যোগ করে।
 * win = ফোনের চেক-ইনের সময়সীমা (দিনের মিনিট)।
 */
export async function fajrCheckin(win: [number, number]): Promise<{ ok: boolean; msg: string; live?: number }> {
  const now = new Date();
  const min = now.getHours() * 60 + now.getMinutes();
  if (min < win[0] || min > win[1]) return { ok: false, msg: 'চেক-ইন শুধু ফজরের সময়ে করা যায়।' };
  const d = dateKey(now);
  updateHero((h) => {
    if (h.fj[d] == null) h.fj[d] = min;
  }, { now: true });
  if (!(await signedIn())) return { ok: true, msg: 'চেক-ইন হয়েছে · +১৫' };
  try {
    const r = await checkin();
    if (r.ok) {
      updateHero((h) => {
        h.fv[d] = 1;
      }, { now: true });
      fetchMe().catch(() => {});
      return { ok: true, msg: 'চেক-ইন হয়েছে · +১৫', live: r.live };
    }
    return { ok: true, msg: 'চেক-ইন হয়েছে · +১৫ (সার্ভারের সময়ের বাইরে, লাইভ কাউন্টারে যোগ হয়নি)' };
  } catch {
    return { ok: true, msg: 'চেক-ইন হয়েছে · +১৫ (ইন্টারনেট পেলে লাইভ কাউন্টারে যোগ হবে)' };
  }
}

/** সাথী বা মসজিদের QR সফল হলে ফজরের চেক-ইনও বসে যায় */
export function markAwake() {
  const now = new Date();
  const d = dateKey(now);
  updateHero((h) => {
    if (h.fj[d] == null) h.fj[d] = now.getHours() * 60 + now.getMinutes();
    h.fv[d] = 1;
  }, { now: true });
}
