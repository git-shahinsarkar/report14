import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { WAQT_NAMES } from './forms';
import { timeText, waqtRange } from './namaz';
import type { Doc } from './store';

/**
 * নামাজের "উইজেট": ফোনের নোটিফিকেশন প্যানেলে স্থায়ী একটি নোটিফিকেশন — ফজর থেকে এশা পর্যন্ত মসজিদের জামায়াতের সময়।
 * অ্যাপে না ঢুকেই এক নজরে দেখা যায়; চাপ দিলে আজকের দৈনিক রিপোর্ট খোলে (নামাজের ঘর)।
 * নামাজের সেটিং থেকে চালু/বন্ধ (doc.widget = '1'); সময় বদলালে নোটিফিকেশনও সাথে সাথে বদলায়।
 */
const ID = 'namaz-widget';
const CHANNEL = 'namaz';

export const widgetSupported = Platform.OS !== 'web';

/** "ফজর ৫:১৫ · যোহর ১:৩০ · …" — পরের জামায়াত আগে বলা হয় */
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

/** উইজেট দেখায় বা হালনাগাদ করে (একই id, তাই পুরনোটার জায়গায় বসে) */
export async function showNamazWidget(doc: Doc): Promise<boolean> {
  if (!widgetSupported || !(await allowed())) return false;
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
      identifier: ID,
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
  await Notifications.dismissNotificationAsync(ID).catch(() => {});
  await Notifications.cancelScheduledNotificationAsync(ID).catch(() => {});
}

/** অ্যাপ খুললে: চালু থাকলে উইজেটের লেখা টাটকা করে (পরের জামায়াত বদলায়), বন্ধ থাকলে সরায় */
export async function syncNamazWidget(doc: Doc | undefined): Promise<void> {
  if (!doc) return;
  if (doc.widget === '1') await showNamazWidget(doc);
  else await hideNamazWidget();
}
