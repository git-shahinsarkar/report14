import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import type { Doc } from '../store';
import type { HeroLog } from './store';

/**
 * ফজরের হিরোর দৈনিক নোটিফিকেশন (ফোনেই বসানো, সার্ভার লাগে না):
 *  • ঘুমের আগে — নিজের বেছে নেওয়া সময়ে "তাড়াতাড়ি ঘুমান, ফজরে দেখা হবে"
 * ফজরে জাগানো এখন "ফজর অ্যালার্ম"-এ (src/alarm.ts); পুরনো "hero-wake" নোটিফিকেশন মুছে ফেলা হয়।
 * চাপ দিলে ফজরের হিরো পাতা খোলে।
 */
const CH = 'hero';
const SIG = 'hero-notify-sig';

export async function syncHeroNotifications(log: HeroLog, _namaz: Doc | undefined, opts: { ask?: boolean } = {}): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const sig = JSON.stringify([log.bedOn, log.bedAt, 'v2']);
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && opts.ask && perm.canAskAgain && log.bedOn) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) return false;
    if (!opts.ask && (await AsyncStorage.getItem(SIG)) === sig) return true;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CH, {
        name: 'ফজরের হিরো',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 150, 250],
        lightColor: '#F7B267',
      }).catch(() => {});
    }
    await Notifications.cancelScheduledNotificationAsync('hero-bed').catch(() => {});
    await Notifications.cancelScheduledNotificationAsync('hero-wake').catch(() => {});
    if (log.bedOn) {
      await Notifications.scheduleNotificationAsync({
        identifier: 'hero-bed',
        content: { title: 'ফজরের জন্য এখনই ঘুমাতে যান 🌙', body: 'তাড়াতাড়ি ঘুম, ভোরে সতেজ জাগরণ — ফজরে দেখা হবে, ইনশাআল্লাহ।', data: { action: 'hero' }, sound: 'default' },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: Math.floor(log.bedAt / 60), minute: log.bedAt % 60, channelId: CH },
      });
    }
    await AsyncStorage.setItem(SIG, sig);
    return true;
  } catch {
    return false;
  }
}
