import { useEffect, useMemo, useState } from 'react';
import { dateKey } from '../bn';
import { listenLog, onListen } from '../deen/seerah';
import { waqtRange } from '../namaz';
import { useSigns } from '../sign';
import { useDoc, useStore } from '../store';
import { useHeroMe } from './api';
import { badgesOf, computeHero, levelOf, monthsBetween } from './engine';
import { useHeroLog } from './store';

/** দিনের তারিখ মিনিটে মিনিটে বদলায় (মাঝরাত পার হলে নতুন দিন) */
export function useToday(): string {
  const [d, setD] = useState(() => dateKey(new Date()));
  useEffect(() => {
    const id = setInterval(() => {
      const k = dateKey(new Date());
      setD((old) => (old === k ? old : k));
    }, 30_000);
    return () => clearInterval(id);
  }, []);
  return d;
}

export function useNowMin(): number {
  const [m, setM] = useState(() => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  });
  useEffect(() => {
    const id = setInterval(() => {
      const n = new Date();
      setM(n.getHours() * 60 + n.getMinutes());
    }, 20_000);
    return () => clearInterval(id);
  }, []);
  return m;
}

/** ফোনে ফজরের চেক-ইনের সময়: ভোর ৩:৩০ থেকে ফজরের জামায়াত শেষের ৪৫ মিনিট পর পর্যন্ত (সর্বোচ্চ ৭:৩০) */
export const FAJR_OPEN = 3 * 60 + 30;
export function fajrWindow(namaz: Record<string, string> | undefined): [number, number] {
  const [, end] = waqtRange(namaz ?? {}, 0);
  return [FAJR_OPEN, Math.max(FAJR_OPEN + 60, Math.min(7 * 60 + 30, end + 45))];
}

type Seerah = { days: Record<string, number>; at: Record<string, string>; done: number };

function useSeerahLog(): Seerah {
  const [s, setS] = useState<Seerah>({ days: {}, at: {}, done: 0 });
  useEffect(() => {
    let alive = true;
    const read = () =>
      listenLog()
        .then((l) => alive && setS({ days: { ...l.days }, at: { ...l.at }, done: Object.keys(l.at).length }))
        .catch(() => {});
    read();
    const off = onListen(read);
    return () => {
      alive = false;
      off();
    };
  }, []);
  return s;
}

/** ফজরের হিরোর সব হিসাব এক জায়গায়: ফোনের পয়েন্ট + সার্ভারের পয়েন্ট, ধারা, স্তর, ব্যাজ */
export function useHero() {
  const log = useHeroLog();
  const me = useHeroMe();
  const today = useToday();
  const { months, loadMonth } = useStore();
  const { signs } = useSigns();
  const seerah = useSeerahLog();
  const namaz = useDoc('namaz');

  const yms = useMemo(() => (log ? monthsBetween(log.start, today) : []), [log, today]);
  useEffect(() => {
    // হিসাবের শুরু থেকে আজ পর্যন্ত সব মাস (আগের দিনের পরে লেখা রিপোর্টও ধরতে)
    for (const ym of yms) loadMonth(ym);
  }, [yms, loadMonth]);
  const ready = !!log && yms.every((ym) => months[ym] !== undefined);

  const calc = useMemo(() => {
    if (!log) return null;
    return computeHero({ log, today, months, signs, seerahDays: seerah.days, seerahAt: seerah.at });
  }, [log, today, months, signs, seerah]);

  const extra = useMemo(() => {
    if (!calc || !log) return null;
    const sPts = me?.stotal ?? 0;
    const total = calc.total + sPts;
    const signedMonths = new Set(signs.filter((x) => x.ym >= log.start.slice(0, 7)).map((x) => x.ym)).size;
    const badges = badgesOf(calc, {
      pals: me?.pals ?? 0,
      refs: me?.refs ?? 0,
      seerahDone: seerah.done,
      c40done: log.c40done.length,
      signedMonths,
      checkins: Object.keys(log.fj).length,
    });
    const todayServer = me?.server?.[today] ?? 0;
    return { total, level: levelOf(total), badges, todayServer, todayTotal: calc.today.pts + todayServer };
  }, [calc, log, me, signs, seerah.done, today]);

  return { log, me, calc, extra, today, ready, namaz, win: fajrWindow(namaz) };
}
