import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { dateKey } from './bn';
import { WAQT_NAMES, WAQT_STATUS } from './forms';
import { NAMAZ_KEY, readTime, timeText, waqtRange } from './namaz';
import type { Day, DayMap, Doc, Waqt } from './store';

/**
 * নামাজের উইজেট: ফোনের নোটিফিকেশন প্যানেলে পাঁচ ওয়াক্তের পাঁচটি গোল ঘর (ফজর … এশা), নিচে অবস্থা।
 * অ্যান্ড্রয়েডে ঘরে চাপ দিলেই অ্যাপ না খুলে অবস্থা বদলায় (নিজস্ব নেটিভ মডিউল modules/namaz-widget)।
 * সেই বদলগুলো ফোনে জমে থাকে; অ্যাপ খুললে বা খোলা থাকলে সাথে সাথে দৈনিক রিপোর্টে বসে যায়।
 * নেটিভ মডিউল না থাকলে (iOS / পুরনো বিল্ড) আগের মতো শুধু সময়ের একটি নোটিফিকেশন।
 * নামাজের সেটিং থেকে চালু/বন্ধ (doc.widget = '1')।
 */

type NativeWidget = {
  show(config: string): boolean;
  hide(): void;
  takeChanges(): string;
  state(): string;
  isEnabled(): boolean;
  addListener?: (event: 'onChange', cb: () => void) => { remove(): void };
};

const native: NativeWidget | null = Platform.OS === 'android' ? requireOptionalNativeModule<NativeWidget>('NamazWidget') : null;

/** নোটিফিকেশন থেকেই চাপ দিয়ে অবস্থা বদলানো যায় কি না */
export const widgetInteractive = native != null;
export const widgetSupported = Platform.OS !== 'web';

const OLD_ID = 'namaz-widget';
const CHANNEL = 'namaz';

/** উইজেট থেকে আসা একটি বদল */
export type WidgetChange = { date: string; i: number; v: Waqt; outside: boolean };

/** পুরনো ধরনের নোটিফিকেশনের লেখা (iOS / বিকল্প): "পরের জামায়াত: …" */
export function widgetText(doc: Doc, now = new Date()): { title: string; body: string } {
  const minute = now.getHours() * 60 + now.getMinutes();
  const list = [0, 1, 2, 3, 4].map((i) => ({ i, start: waqtRange(doc, i)[0] }));
  const next = list.find((x) => x.start >= minute) ?? list[0];
  return {
    title: 'পরের জামায়াত: ' + WAQT_NAMES[next.i] + ' ' + timeText(next.start),
    body: list.map((x) => WAQT_NAMES[x.i] + ' ' + timeText(x.start)).join('  ·  '),
  };
}

async function allowed(): Promise<boolean> {
  try {
    const p = await Notifications.getPermissionsAsync();
    if (p.granted) return true;
    if (!p.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

async function readDay(date: string): Promise<Day | undefined> {
  try {
    const raw = await AsyncStorage.getItem('d:' + date.slice(0, 7));
    return raw ? (JSON.parse(raw) as DayMap)[date] : undefined;
  } catch {
    return undefined;
  }
}

/** মসজিদের সময় চালু থাকলে প্রতিটি ওয়াক্তের [শুরু, শেষ] (মিনিট); না থাকলে null — তখন সব চাপ সরাসরি ক্রমে */
function ranges(doc: Doc): ([number, number] | null)[] {
  return [0, 1, 2, 3, 4].map((i) => {
    if (doc.on !== '1') return null;
    const s = readTime(doc, 's' + i, i);
    const e = readTime(doc, 'e' + i, i);
    return s == null || e == null ? null : [s, e];
  });
}

/** উইজেট দেখায় বা হালনাগাদ করে। status না দিলে ফোনে রাখা আজকের রিপোর্ট থেকে নেয় */
export async function showNamazWidget(doc: Doc, status?: Waqt[]): Promise<boolean> {
  if (!widgetSupported || !(await allowed())) return false;
  if (native) {
    try {
      const today = dateKey(new Date());
      const st = status ?? (await readDay(today))?.namaz ?? [0, 0, 0, 0, 0];
      // আগের ধরনের (শুধু লেখা) নোটিফিকেশন থাকলে সরে যায়
      await Notifications.dismissNotificationAsync(OLD_ID).catch(() => {});
      return native.show(JSON.stringify({ date: today, status: st.slice(0, 5), names: WAQT_NAMES, labels: WAQT_STATUS, ranges: ranges(doc) }));
    } catch {
      return false;
    }
  }
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'নামাজের সময় (উইজেট)',
        importance: Notifications.AndroidImportance.LOW,
        sound: null,
        vibrationPattern: null,
        showBadge: false,
      });
    }
    const t = widgetText(doc);
    await Notifications.scheduleNotificationAsync({
      identifier: OLD_ID,
      content: { title: t.title, body: t.body, sticky: true, autoDismiss: false, data: { action: 'namaz' }, priority: Notifications.AndroidNotificationPriority.LOW },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
    });
    return true;
  } catch {
    return false;
  }
}

export async function hideNamazWidget(): Promise<void> {
  if (!widgetSupported) return;
  try {
    native?.hide();
  } catch {
    // নেটিভ অংশ না থাকলে কিছু করার নেই
  }
  await Notifications.dismissNotificationAsync(OLD_ID).catch(() => {});
  await Notifications.cancelScheduledNotificationAsync(OLD_ID).catch(() => {});
}

/** চালু থাকলে উইজেট টাটকা করে, বন্ধ থাকলে সরায় */
export async function syncNamazWidget(doc: Doc | undefined, status?: Waqt[]): Promise<void> {
  if (!doc) return;
  if (doc.widget === '1') await showNamazWidget(doc, status);
  else await hideNamazWidget();
}

/** নোটিফিকেশন থেকে জমে থাকা বদলগুলো নেয় (নেওয়ার পর নেটিভ তালিকা খালি) — যাচাই করে */
export function takeWidgetChanges(): WidgetChange[] {
  if (!native) return [];
  try {
    const list = JSON.parse(native.takeChanges() || '[]') as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter((x): x is WidgetChange =>
        !!x && typeof x.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.date) &&
        Number.isInteger(x.i) && x.i >= 0 && x.i <= 4 && Number.isInteger(x.v) && x.v >= 0 && x.v <= 3)
      .map((x) => ({ date: x.date, i: x.i, v: x.v as Waqt, outside: !!x.outside }));
  } catch {
    return [];
  }
}

/**
 * একটি বদল দিনের রিপোর্টে বসায় — দৈনিক রিপোর্টের setWaqt-এর একই নিয়ম:
 * সময়ের বাইরে জামায়াত হলে "জোরপূর্বক" চিহ্ন (কারণ পরে লেখা যায়), জামায়াত না থাকলে সেই চিহ্ন মুছে যায়,
 * কাজা/একাকী না থাকলে তাদের কারণও মুছে যায়।
 */
export function applyWidgetChange(d: Day, c: WidgetChange): Day {
  const namaz = d.namaz.slice() as Waqt[];
  while (namaz.length < 5) namaz.push(0);
  namaz[c.i] = c.v;
  const why: Record<string, string> = { ...(d.why ?? {}) };
  const kz: Record<string, string> = { ...(d.kz ?? {}) };
  const al: Record<string, string> = { ...(d.al ?? {}) };
  if (c.v === 1 && c.outside) why[c.i] = why[c.i] ?? '';
  else delete why[c.i];
  if (c.v !== 3) delete kz[c.i];
  if (c.v !== 2) delete al[c.i];
  return { ...d, namaz, why, kz, al };
}

/** উইজেটে চাপ পড়লে (অ্যাপ খোলা থাকলে) সাথে সাথে খবর */
export function onWidgetTap(cb: () => void): () => void {
  if (!native?.addListener) return () => {};
  try {
    const sub = native.addListener('onChange', cb);
    return () => sub.remove();
  } catch {
    return () => {};
  }
}

/** খোলা দৈনিক রিপোর্ট (সংরক্ষণ না করা) যেন উইজেটের বদলও নিজের ভেতরে নেয় */
type Applied = (date: string, changes: WidgetChange[]) => void;
const appliedListeners = new Set<Applied>();
export function onWidgetApplied(cb: Applied): () => void {
  appliedListeners.add(cb);
  return () => appliedListeners.delete(cb);
}
export function emitWidgetApplied(date: string, changes: WidgetChange[]): void {
  appliedListeners.forEach((cb) => {
    try {
      cb(date, changes);
    } catch {
      // একটির ভুলে অন্যগুলো থামে না
    }
  });
}

/** নামাজের সেটিং ফোন থেকে */
export async function readNamazDoc(): Promise<Doc | undefined> {
  try {
    const raw = await AsyncStorage.getItem(NAMAZ_KEY);
    return raw ? (JSON.parse(raw) as Doc) : undefined;
  } catch {
    return undefined;
  }
}
