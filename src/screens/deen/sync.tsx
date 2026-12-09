import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { dateKey } from '../../bn';
import { audioNow, setAutoDownload, setListenHandler, setRate } from '../../audio';
import { useOnForeground } from '../../cloud';
import { useLang } from '../../i18n';
import { useDeenPrefs } from '../../deen/prefs';
import { DEEN_NOTIFY_TASK, reportWritten, syncDeenNotifications } from '../../deen/notify';
import { addListen } from '../../deen/seerah';
import { useDoc, useMonth } from '../../store';

/**
 * অ্যাপ জুড়ে একবার: অটো ডাউনলোডের সেটিং প্লেয়ারে পৌঁছায়, সীরাহ শোনার সময় হিসাব রাখে,
 * আর প্রতিদিনের নোটিফিকেশন (আজকের কুরআন, আজকের হাদীস, এশার পরে রিপোর্টের কথা) ঠিক রাখে।
 */
export function DeenSync() {
  const [prefs] = useDeenPrefs();
  const lang = useLang();
  const namaz = useDoc('namaz');
  const today = dateKey(new Date());
  const month = useMonth(today.slice(0, 7));
  const writtenToday = reportWritten(month?.[today]);

  useEffect(() => setAutoDownload(prefs.auto), [prefs.auto]);
  useEffect(() => {
    setRate(prefs.speed);
  }, [prefs.speed]);
  useEffect(() => {
    setListenHandler((track, seconds) => {
      if (track.kind !== 'seerah') return;
      const st = audioNow();
      addListen(track.id, seconds, st.time, st.duration, dateKey(new Date())).catch(() => {});
    });
    return () => setListenHandler(null);
  }, []);

  // নোটিফিকেশন: অ্যাপ সামনে এলে, আর সেটিং/নামাজের সময়/আজকের রিপোর্ট বদলালে (একটু থেমে) আবার মেলায়
  useOnForeground(() => {
    syncDeenNotifications().catch(() => {});
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => syncDeenNotifications().catch(() => {}), 1500);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [prefs.nq, prefs.nh, prefs.nr, prefs.tr, lang, namaz?.e4, namaz?.fmt, writtenToday]);

  // অ্যাপ কয়েক দিন না খুললেও নোটিফিকেশন যেন না ফুরায়: পেছনের কাজ দিনে কয়েকবার টাটকা করে
  useEffect(() => {
    if (Platform.OS === 'web') return;
    TaskManager.isTaskRegisteredAsync(DEEN_NOTIFY_TASK)
      .then((has) => (has ? undefined : BackgroundTask.registerTaskAsync(DEEN_NOTIFY_TASK, { minimumInterval: 6 * 60 })))
      .catch(() => {});
  }, []);
  return null;
}
