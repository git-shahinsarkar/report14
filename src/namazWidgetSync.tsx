import { useCallback, useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { dateKey } from './bn';
import { useOnForeground } from './cloud';
import { NAMAZ_KEY } from './namaz';
import {
  applyWidgetChange,
  emitWidgetApplied,
  onWidgetTap,
  readNamazDoc,
  syncNamazWidget,
  takeWidgetChanges,
  WidgetChange,
} from './namazWidget';
import { Day, DayMap, emptyDay, useStore } from './store';

async function storedDay(date: string): Promise<Day | undefined> {
  try {
    const raw = await AsyncStorage.getItem('d:' + date.slice(0, 7));
    return raw ? (JSON.parse(raw) as DayMap)[date] : undefined;
  } catch {
    return undefined;
  }
}

const STASH = 'namazw:pending';

async function readStash(): Promise<WidgetChange[]> {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(STASH)) ?? '[]');
    return Array.isArray(list)
      ? list.filter((x) => x && typeof x.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && Number.isInteger(x.i) && x.i >= 0 && x.i <= 4 && Number.isInteger(x.v) && x.v >= 0 && x.v <= 3)
      : [];
  } catch {
    return [];
  }
}

/**
 * নামাজের উইজেট ⇄ দৈনিক রিপোর্ট।
 * - নোটিফিকেশনে চাপ দিয়ে করা বদলগুলো (অ্যাপ খুললে, বা খোলা থাকলে সাথে সাথে) রিপোর্টে বসায়।
 * - অ্যাপে আজকের নামাজ বদলে সংরক্ষণ করলে উইজেটও সেই অবস্থা দেখায়।
 * কিছু আঁকে না; Main-এর ভেতরে একবার বসে।
 */
export function NamazWidgetSync() {
  const { months, loadMonth, saveDay, docs, loadDoc } = useStore();
  const today = dateKey(new Date());
  const ym = today.slice(0, 7);
  useEffect(() => {
    loadMonth(ym);
    loadDoc(NAMAZ_KEY);
  }, [ym, loadMonth, loadDoc]);

  const busy = useRef(false);
  const again = useRef(false);

  const run = useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      do {
        again.current = false;
        const doc = await readNamazDoc();
        // নেটিভ তালিকা নেওয়ার সাথে সাথে খালি হয়, তাই আগে ফোনে রেখে তারপর বসানো হয় — মাঝপথে থামলেও হারায় না
        // (একই বদল দুবার বসালেও ফল একই, কারণ প্রতিটি বদল চূড়ান্ত অবস্থা বলে)
        const fresh = takeWidgetChanges();
        const stashed = await readStash();
        const changes = [...stashed, ...fresh];
        if (fresh.length) await AsyncStorage.setItem(STASH, JSON.stringify(changes.slice(-400)));
        const byDate = new Map<string, WidgetChange[]>();
        for (const c of changes) byDate.set(c.date, [...(byDate.get(c.date) ?? []), c]);
        for (const [date, list] of byDate) {
          const base = (await storedDay(date)) ?? emptyDay();
          let next = list.reduce(applyWidgetChange, base);
          next = { ...next, ns: next.ns ?? { on: doc?.on === '1' ? 1 : 0, free: 0 }, fd: next.fd ?? date };
          await saveDay(date, next);
          emitWidgetApplied(date, list);
        }
        if (changes.length) await AsyncStorage.removeItem(STASH);
        if (doc?.widget === '1') {
          const now = dateKey(new Date());
          await syncNamazWidget(doc, (await storedDay(now))?.namaz);
        }
      } while (again.current);
    } catch {
      // পরের বার (অ্যাপ সামনে এলে) জমা রাখা বদলসহ আবার চেষ্টা হয়
    } finally {
      busy.current = false;
    }
  }, [saveDay]);

  // অ্যাপ সামনে এলে, আর অ্যাপ খোলা অবস্থায় উইজেটে চাপ পড়লে
  useOnForeground(() => {
    run();
  });
  useEffect(() => onWidgetTap(() => run()), [run]);

  // অ্যাপে আজকের নামাজ বদলালে (দৈনিক রিপোর্ট সংরক্ষণ) উইজেটও বদলায়
  const doc = docs[NAMAZ_KEY];
  const todayNamaz = months[ym]?.[today]?.namaz?.join('') ?? '';
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (doc?.widget !== '1' || busy.current) return;
    syncNamazWidget(doc, months[ym]?.[today]?.namaz).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayNamaz]);

  return null;
}
