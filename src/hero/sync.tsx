import { useEffect, useRef } from 'react';
import { useOnForeground } from '../cloud';
import { reportSeerah } from '../deen/seerahReport';
import { fetchMe, signedIn, submit } from './api';
import { submitDays } from './engine';
import { syncHeroNotifications } from './notify';
import { useHero } from './useHero';

let lastSent = '';
let lastAt = 0;
let busy = false;

/**
 * অ্যাপ জুড়ে একবার: শেষ ১০ দিনের সারাংশ সার্ভারে পাঠায় (লিডারবোর্ড, ক্যাম্পেইন, দাওয়াতের জন্য),
 * আর ঘুমের আগে / ফজরে জাগানোর নোটিফিকেশন ঠিক রাখে।
 * একই তথ্য বারবার পাঠায় না; বদল হলে কয়েক সেকেন্ড থেমে পাঠায়, অ্যাপ সামনে এলে আবার।
 */
export async function pushHero(days: ReturnType<typeof submitDays>, streak: number, best: number, force = false) {
  if (busy) return;
  const sig = JSON.stringify([days, streak, best]);
  if (!force && sig === lastSent && Date.now() - lastAt < 10 * 60_000) return;
  if (!(await signedIn())) return;
  busy = true;
  try {
    await submit(days, streak, best);
    lastSent = sig;
    lastAt = Date.now();
  } catch {
    // অফলাইন — পরে আবার
  } finally {
    busy = false;
  }
}

export function HeroSync() {
  const { calc, ready, log, namaz } = useHero();
  const ref = useRef(calc);
  ref.current = calc;
  const sig = calc && ready ? JSON.stringify([submitDays(calc), calc.streak, calc.best]) : '';

  useEffect(() => {
    if (!sig) return;
    const t = setTimeout(() => {
      const c = ref.current;
      if (c) pushHero(submitDays(c), c.streak, c.best);
    }, 4000);
    return () => clearTimeout(t);
  }, [sig]);

  useOnForeground(() => {
    // সীরাহ শোনার ১৫ দিনের মোট (শেষ হওয়া পর্ব থাকলে)
    reportSeerah().catch(() => {});
    const c = ref.current;
    if (c && ready) pushHero(submitDays(c), c.streak, c.best, true);
    else
      signedIn()
        .then((ok) => {
          if (ok) fetchMe().catch(() => {});
        })
        .catch(() => {});
  });

  useEffect(() => {
    if (log) syncHeroNotifications(log, namaz).catch(() => {});
  }, [log?.bedOn, log?.bedAt, log?.wakeOn, namaz?.s0, namaz?.fmt]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
