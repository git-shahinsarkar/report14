import { useEffect } from 'react';
import { dateKey } from '../../bn';
import { audioNow, setAutoDownload, setListenHandler, setRate } from '../../audio';
import { useDeenPrefs } from '../../deen/prefs';
import { addListen } from '../../deen/seerah';

/** অ্যাপ জুড়ে একবার: অটো ডাউনলোডের সেটিং প্লেয়ারে পৌঁছায়, আর সীরাহ শোনার সময় হিসাব রাখে */
export function DeenSync() {
  const [prefs] = useDeenPrefs();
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
  return null;
}
