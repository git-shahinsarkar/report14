import { useEffect, useRef } from 'react';
import { supabase } from './auth';
import { ensureProfile, loggedIn, pullSigned, pushProfile, useOnForeground } from './cloud';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { autoBackup, RESYNC_SIGNS, syncAutoBackup } from './drive';
import { useMySign, useSigns } from './sign';
import { PROFILE_KEY, useDoc, useStore } from './store';

/**
 * লগইন থাকলে অ্যাপ সামনে এলেই নীরবে:
 * ১. সার্ভারের স্থায়ী পরিচয় কোড ফোনে বসায়
 * ২. প্রোফাইল ও সিগনেচার বদলালে সার্ভারে তোলে
 * ৩. পাঠানো রিপোর্টে নতুন সিগনেচার এলে রিপোর্টে বসায়
 * ৪. Drive সংযুক্ত থাকলে ব্যাকআপ নেয়
 * ইন্টারনেট না থাকলে কিছু হয় না; পরের বার আবার চেষ্টা হয়।
 */
export function useCloudSync(): () => void {
  const { saveDoc } = useStore();
  const identity = useDoc('identity');
  const profile = useDoc(PROFILE_KEY);
  const mine = useMySign();
  const mySignDoc = useDoc('mysign');
  const signs = useSigns();

  // সবসময় সর্বশেষ মান পেতে
  const latest = useRef({ identity, profile, mine, mySignDoc, signs, saveDoc });
  latest.current = { identity, profile, mine, mySignDoc, signs, saveDoc };
  const running = useRef(false);
  const pushed = useRef('');

  const run = async () => {
    if (running.current) return;
    running.current = true;
    try {
      if (!(await loggedIn())) return;
      // ফোনের তথ্য পড়া শেষ না হলে একটু অপেক্ষা
      for (let i = 0; i < 20; i++) {
        const now = latest.current;
        if (now.identity && now.profile && now.mySignDoc && now.signs.ready) break;
        await new Promise((r) => setTimeout(r, 150));
      }
      const now = latest.current;
      if (!now.identity || !now.profile || !now.mySignDoc || !now.signs.ready) return;

      const code = await ensureProfile();
      if (now.identity.code !== code) await now.saveDoc('identity', { code });

      const fingerprint = JSON.stringify([now.profile, now.mine]);
      if (fingerprint !== pushed.current) {
        await pushProfile(now.profile, now.mine);
        pushed.current = fingerprint;
      }

      // ব্যাকআপ ফেরানোর পরে, বা ফোনে একটিও সিগনেচার না থাকলে, সার্ভারের সব পুরনো সিগনেচার আবার আনে
      // ফোনের সিগনেচার এখনো পড়া না হলে এবার বাদ (নইলে পুরনোগুলো মুছে যেতে পারত)
      if (latest.current.signs.ready) {
        const resync = (await AsyncStorage.getItem(RESYNC_SIGNS)) === '1' || latest.current.signs.signs.length === 0;
        const { list, done } = await pullSigned(code, resync);
        if (list.length > 0) {
          await latest.current.signs.addMany(list);
          await done();
        }
        if (resync) await AsyncStorage.removeItem(RESYNC_SIGNS);
      }
      await autoBackup();
      await syncAutoBackup();
    } catch {
      // নীরব; পরের বার আবার
    } finally {
      running.current = false;
    }
  };

  useOnForeground(run);
  // অ্যাপের ভেতর থেকে লগইন করলে সঙ্গে সঙ্গে মিলিয়ে নেয়
  useEffect(() => {
    const sub = supabase?.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') setTimeout(run, 0);
    });
    return () => sub?.data.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return run;
}
