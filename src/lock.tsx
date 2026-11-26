import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { Icon } from './icons';
import { secureDelete, secureGet, secureSet } from './secure';
import { C, F } from './theme';

/**
 * অ্যাপ লক (ঐচ্ছিক; সেটিং → নিরাপত্তা থেকে চালু হয়)।
 * চালু থাকলে অ্যাপ খোলার সময় এবং আধা মিনিটের বেশি বাইরে থেকে ফিরলে
 * ফোনের নিজের আঙুলের ছাপ, চেহারা বা পিন দিয়ে পরিচয় নিশ্চিত করতে হয়।
 * অ্যাপ কোনো পিন বা আঙুলের ছাপ নিজে রাখে না; যাচাই করে ফোনের সিস্টেম।
 */
const KEY = 'app_lock';
const AWAY_MS = 30 * 1000;

type LockValue = {
  enabled: boolean;
  /** এখন লক পর্দা দেখানো হচ্ছে কি না (তখন কোনো জানালা বা প্রোমো ওপরে আসে না) */
  locked: boolean;
  /** চালু বা বন্ধ করে; সফল হলে null, নইলে দেখানোর মতো বার্তা */
  setEnabled: (on: boolean) => Promise<string | null>;
};
const Ctx = createContext<LockValue>({ enabled: false, locked: false, setEnabled: async () => null });
export const useLock = () => useContext(Ctx);

export function LockProvider({ children }: { children: React.ReactNode }) {
  // null = এখনো জানা যায়নি; ততক্ষণ ভেতরের কিছু দেখানো হয় না
  const [enabled, setEnabledState] = useState<boolean | null>(null);
  const [locked, setLocked] = useState(false);
  const asking = useRef(false);
  const leftAt = useRef<number | null>(null);

  const confirm = useCallback(async (message: string): Promise<boolean> => {
    if (asking.current) return false;
    asking.current = true;
    try {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: message, cancelLabel: 'বাতিল' });
      return r.success;
    } catch {
      return false;
    } finally {
      asking.current = false;
      leftAt.current = null;
    }
  }, []);

  const unlock = useCallback(async () => {
    if (await confirm('অ্যাপ খুলতে পরিচয় নিশ্চিত করুন')) setLocked(false);
  }, [confirm]);

  useEffect(() => {
    secureGet(KEY).then((v) => {
      const on = v === '1';
      setEnabledState(on);
      if (on) {
        setLocked(true);
        unlock();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', (state) => {
      // পরিচয় যাচাইয়ের জানালা নিজেই অ্যাপকে পেছনে পাঠাতে পারে; তখন গোনা হয় না
      if (asking.current) return;
      if (state === 'background') {
        leftAt.current = Date.now();
      } else if (state === 'active' && leftAt.current != null) {
        const away = Date.now() - leftAt.current;
        leftAt.current = null;
        if (away > AWAY_MS) {
          setLocked(true);
          unlock();
        }
      }
    });
    return () => sub.remove();
  }, [enabled, unlock]);

  const setEnabled = useCallback(
    async (on: boolean): Promise<string | null> => {
      try {
        if ((await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) {
          return 'আগে ফোনের সেটিংস থেকে স্ক্রিন লক (পিন, প্যাটার্ন বা আঙুলের ছাপ) চালু করুন।';
        }
      } catch {
        return 'এই ফোনে অ্যাপ লক ব্যবহার করা যাচ্ছে না।';
      }
      // চালু ও বন্ধ — দুই ক্ষেত্রেই আগে পরিচয় নিশ্চিত করতে হয়
      if (!(await confirm(on ? 'অ্যাপ লক চালু করতে পরিচয় নিশ্চিত করুন' : 'অ্যাপ লক বন্ধ করতে পরিচয় নিশ্চিত করুন'))) return 'পরিচয় নিশ্চিত হয়নি।';
      try {
        if (on) await secureSet(KEY, '1');
        else await secureDelete(KEY);
      } catch {
        return 'সেটিংটি সংরক্ষণ করা যায়নি।';
      }
      setEnabledState(on);
      return null;
    },
    [confirm]
  );

  const cover = enabled === null || locked;
  return (
    <Ctx.Provider value={{ enabled: enabled === true, locked: cover, setEnabled }}>
      {/* লক থাকা অবস্থায় ভেতরের লেখা স্ক্রিন-রিডারও পড়তে পারে না */}
      <View style={{ flex: 1 }} pointerEvents={cover ? 'none' : 'auto'} importantForAccessibility={cover ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={cover}>
        {enabled === null ? null : children}
      </View>
      {cover ? (
        <View style={st.cover} accessibilityViewIsModal>
          {locked ? (
            <>
              <View style={st.badge}>
                <Icon name="lock" size={34} color={C.sky} width={2} />
              </View>
              <Text style={st.title}>অ্যাপ লক করা আছে</Text>
              <Text style={st.sub}>আপনার রিপোর্ট দেখতে ফোনের আঙুলের ছাপ, চেহারা বা পিন দিয়ে পরিচয় নিশ্চিত করুন।</Text>
              <Pressable onPress={unlock} accessibilityRole="button" style={st.btn}>
                <Text style={st.btnText}>আনলক করুন</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      ) : null}
    </Ctx.Provider>
  );
}

const st = StyleSheet.create({
  cover: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 },
  badge: { width: 84, height: 84, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.h7, fontSize: 24, color: C.white, lineHeight: 34 },
  sub: { fontFamily: F.b4, fontSize: 15, color: C.onNavy, lineHeight: 24, textAlign: 'center' },
  btn: { marginTop: 8, height: 54, paddingHorizontal: 34, borderRadius: 27, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: F.b6, fontSize: 16, color: C.navy },
});
