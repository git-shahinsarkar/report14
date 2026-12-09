import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { addDays, dateKey } from '../bn';
import { waqtRange } from '../namaz';
import type { Day, DayMap, Doc } from '../store';
import { encToday } from './hadith';
import { readPrefs } from './prefs';
import { ayahOfDay, loadChapter } from './quran';
import { SURAHS } from './quranMeta';

/**
 * ফোনের নিজের নির্ধারিত নোটিফিকেশন (সার্ভার লাগে না):
 *  • আজকের কুরআন — সকাল ৭টায়, লেখা সরাসরি কুরআন API থেকে (ফোনে রাখা), চাপ দিলে সেই আয়াত
 *  • আজকের হাদীস — সকাল ১১টায়, HadeethEnc API থেকে, চাপ দিলে সেই হাদীস
 *  • এশার পরে (এশার জামায়াত শেষের ৩০ মিনিট পরে) দৈনিক রিপোর্ট না লেখা থাকলে মনে করানো, চাপ দিলে দৈনিক রিপোর্ট
 * সামনের কয়েক দিনেরটা আগেভাগে বসানো থাকে, তাই অ্যাপ বন্ধ থাকলেও আসে; অ্যাপ খুললে বা পেছনের কাজে আবার টাটকা হয়।
 */
export const DEEN_NOTIFY_TASK = 'deen-notify';
const DAYS_AHEAD = 10;
const SIG_KEY = 'deen-notify-sig';
const CH_DEEN = 'deen';
const CH_REMIND = 'remind';
const QURAN_AT = 7 * 60;
const HADITH_AT = 11 * 60;

const bnNum = (x: string | number) => String(x).replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

async function readDoc(key: string): Promise<Doc> {
  try {
    return JSON.parse((await AsyncStorage.getItem(key)) ?? '{}') as Doc;
  } catch {
    return {};
  }
}
async function readMonth(ym: string): Promise<DayMap> {
  try {
    return JSON.parse((await AsyncStorage.getItem('d:' + ym)) ?? '{}') as DayMap;
  } catch {
    return {};
  }
}

/** দৈনিক রিপোর্ট লেখা হয়েছে কি না: কোনো সংখ্যার ঘর, পত্রিকা/ব্যায়াম/আত্মসমালোচনা, বা পাঁচ ওয়াক্তই ভরা */
export function reportWritten(day: Day | undefined): boolean {
  if (!day) return false;
  if (Object.values(day.v ?? {}).some((x) => Number(x) > 0)) return true;
  if (day.paper || day.body || day.self) return true;
  return Array.isArray(day.namaz) && day.namaz.length >= 5 && day.namaz.every((x) => x > 0);
}

const at = (date: string, minutes: number) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, Math.floor(minutes / 60), minutes % 60, 0, 0);
};

async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CH_DEEN, { name: 'আজকের কুরআন ও হাদীস', importance: Notifications.AndroidImportance.DEFAULT, lightColor: '#F2C96B' }).catch(() => {});
  await Notifications.setNotificationChannelAsync(CH_REMIND, { name: 'রিপোর্ট লেখার কথা মনে করানো', importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 200, 120, 200], lightColor: '#F2C96B' }).catch(() => {});
}

/**
 * নোটিফিকেশনগুলো ঠিক করে বসায়। কিছু না বদলালে (একই দিন, একই সেটিং) কিছুই করে না।
 * ask = true হলে অনুমতি না থাকলে চেয়ে নেয় (সেটিং থেকে চালু করার সময়)।
 */
export async function syncDeenNotifications(opts: { force?: boolean; ask?: boolean } = {}): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && opts.ask && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) return false;

    const langDoc = await readDoc('lang');
    const lang: 'bn' | 'en' = langDoc.v === 'en' ? 'en' : 'bn';
    const prefs = readPrefs(await readDoc('deen'), lang);
    const isha = waqtRange(await readDoc('namaz'), 4)[1];
    const remindAt = Math.min(23 * 60 + 50, isha + 30);
    const today = dateKey(new Date());
    const days = Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i));
    const months: Record<string, DayMap> = {};
    for (const d of days) if (!months[d.slice(0, 7)]) months[d.slice(0, 7)] = await readMonth(d.slice(0, 7));
    const written = days.filter((d) => reportWritten(months[d.slice(0, 7)]?.[d]));

    const sig = JSON.stringify([lang, prefs.nq, prefs.nh, prefs.nr, prefs.tr, remindAt, today, written]);
    if (!opts.force && (await AsyncStorage.getItem(SIG_KEY)) === sig) return true;
    await ensureChannels();

    const t = (b: string, e: string) => (lang === 'en' ? e : b);
    const now = Date.now() + 60_000;
    type Plan = { id: string; when: Date; title: string; body: string; data: Record<string, string>; channel: string };
    const plan: Plan[] = [];

    for (const d of days) {
      // আজকের কুরআন
      if (prefs.nq) {
        const when = at(d, QURAN_AT);
        if (when.getTime() > now) {
          const [s, a] = ayahOfDay(d);
          const name = SURAHS[s - 1]?.[lang === 'en' ? 1 : 3] ?? '';
          const ref = lang === 'en' ? 'Surah ' + name + ' ' + s + ':' + a : 'সূরা ' + name + ' ' + bnNum(s + ':' + a);
          let text = '';
          try {
            text = (await loadChapter(prefs.tr, s, true)).find((v) => v.verse === a)?.text ?? '';
          } catch {
            text = '';
          }
          plan.push({
            id: 'dq-' + d,
            when,
            title: t('আজকের কুরআন', "Today's Quran"),
            body: text ? clip(text, 220) + '\n— ' + ref : ref + t(' — পড়তে চাপ দিন', ' — tap to read'),
            data: { action: 'quran', target: s + ':' + a },
            channel: CH_DEEN,
          });
        }
      }
      // আজকের হাদীস
      if (prefs.nh) {
        const when = at(d, HADITH_AT);
        if (when.getTime() > now) {
          try {
            const it = await encToday(lang, d, true);
            plan.push({ id: 'dh-' + d, when, title: t('আজকের হাদীস', "Today's Hadith"), body: clip(it.title, 220), data: { action: 'hadith', target: it.id }, channel: CH_DEEN });
          } catch {
            // ইন্টারনেট না থাকলে এই দিনেরটা পরে বসবে
          }
        }
      }
      // এশার পরে রিপোর্টের কথা
      if (prefs.nr && !written.includes(d)) {
        const when = at(d, remindAt);
        if (when.getTime() > now) {
          plan.push({
            id: 'dr-' + d,
            when,
            title: t('আজকের রিপোর্ট লেখা হয়নি', "Today's report isn't filled in"),
            body: t('এশার পর দৈনিক রিপোর্টটি এখনই পূরণ করে নিন — চাপ দিলেই খুলবে।', 'Fill in your daily report now that Isha is over — tap to open it.'),
            data: { action: 'daily', target: d },
            channel: CH_REMIND,
          });
        }
      }
    }

    // আগের বসানোগুলোর মধ্যে যা আর দরকার নেই সেগুলো মুছে নতুনগুলো বসায় (একই id হলে বদলে যায়)
    const keep = new Set(plan.map((p) => p.id));
    const old = await Notifications.getAllScheduledNotificationsAsync().catch(() => [] as Notifications.NotificationRequest[]);
    await Promise.all(old.filter((n) => /^d[qhr]-/.test(n.identifier) && !keep.has(n.identifier)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})));
    for (const p of plan) {
      await Notifications.scheduleNotificationAsync({
        identifier: p.id,
        content: { title: p.title, body: p.body, data: p.data, sound: 'default' },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.when, channelId: p.channel },
      }).catch(() => {});
    }
    await AsyncStorage.setItem(SIG_KEY, sig);
    return true;
  } catch {
    return false;
  }
}

/** আজকের রিপোর্ট লেখা হলে আজকের মনে করানোটি সঙ্গে সঙ্গে সরায় */
export async function cancelTodayReminder() {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync('dr-' + dateKey(new Date())).catch(() => {});
}
