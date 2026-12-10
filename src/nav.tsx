import { createContext, useContext } from 'react';
import type { ReportPayload } from './cloud';
import type { SignKind, SignRequest } from './sign';
import type { Doc } from './store';

/** অন্যের পাঠানো রিপোর্ট দেখার সময় ছক ও একনজরে পাতায় এই তথ্য যায় */
export type Remote = ReportPayload & { name: string };
export type SettingsSection = 'profile' | 'sign' | 'logo' | 'theme' | 'backup' | 'signers' | 'update' | 'feedback';

export type Route =
  | { name: 'home' }
  | { name: 'month'; ym?: string }
  | { name: 'plan' }
  | { name: 'yearPlan' }
  | { name: 'yearStats'; year: number }
  | { name: 'profile' }
  | { name: 'daily'; date: string }
  | { name: 'summary'; ym: string }
  | { name: 'progress'; ym?: string }
  | { name: 'table'; ym: string; remote?: Remote }
  | { name: 'namazReport'; ym: string; remote?: Remote }
  | { name: 'donate' }
  | { name: 'sheet'; ym: string; remote?: Remote }
  | { name: 'scan' }
  | { name: 'qr'; k: SignKind; ym: string }
  | { name: 'sign'; req: SignRequest }
  | { name: 'settings'; section?: SettingsSection }
  | { name: 'send'; k: SignKind; ym: string }
  | { name: 'inbox' }
  | { name: 'review'; id: string }
  | { name: 'people' }
  // সাংগঠনিক কাঠামো
  | { name: 'org' }
  | { name: 'orgUnit'; id: string }
  | { name: 'orgUnitForm'; parent?: string | null; id?: string }
  | { name: 'orgPerson'; unit: string; id?: string; member?: boolean }
  | { name: 'orgPersonView'; id: string }
  | { name: 'orgRequest'; id: string }
  | { name: 'orgJoin' }
  | { name: 'orgHandover'; mode: 'give' | 'take' }
  | { name: 'orgSend'; unitId?: string; preset?: string[]; prefill?: { title: string; body: string; link: string } }
  | { name: 'orgMessages'; tab?: 'in' | 'out' }
  | { name: 'orgMsg'; id: string }
  | { name: 'person'; title: string; info: Doc }
  | { name: 'signer'; code: string }
  | { name: 'namaz' }
  // শপ
  | { name: 'shop' }
  | { name: 'shopList'; cat?: string; q?: string; title?: string }
  | { name: 'shopSearch' }
  | { name: 'product'; id: string }
  | { name: 'cart' }
  | { name: 'checkout' }
  | { name: 'thanks'; code: string; pay?: 'paid' | 'unpaid' }
  | { name: 'orders' }
  | { name: 'order'; code: string }
  | { name: 'track'; code?: string }
  | { name: 'shopAccount' }
  // কুরআন, হাদীস, সীরাহ ("আরো" মেনু)
  | { name: 'quran' }
  | { name: 'quranRead'; surah: number; ayah?: number; juz?: number }
  | { name: 'hadith' }
  | { name: 'hadithTopic'; id: string; title: string }
  | { name: 'hadithRead'; id: string }
  | { name: 'hadithBook'; book: string; section?: number }
  | { name: 'hadithSaved' }
  | { name: 'seerah' }
  | { name: 'seerahPlayer' }
  // রিজালুল ফজর • ফজরের হিরো
  | { name: 'hero'; tab?: HeroTab }
  | { name: 'heroQr' }
  | { name: 'heroMosque' }
  | { name: 'heroAlarm' }
  | { name: 'heroRules' };

export type HeroTab = 'today' | 'progress' | 'board' | 'campaign';

export type Nav = {
  /** নতুন স্ক্রিন খোলে (পেছনে ফেরা যায়) */
  go: (r: Route) => void;
  /** আগের স্ক্রিনে ফেরে */
  back: () => void;
  /** ওপরের স্ক্রিনটি বদলে দেয় (পেছনে ফিরলে এটি আর আসে না) */
  replace: (r: Route) => void;
};

export const NavCtx = createContext<Nav>({ go: () => {}, back: () => {}, replace: () => {} });
export const useNav = () => useContext(NavCtx);

/** এই পাতাটি এখন পর্দার ওপরে কি না (পেছনের পাতাগুলো লুকিয়ে থাকে, কিন্তু মাউন্ট থাকে) */
export const ActiveCtx = createContext(true);
export const useActive = () => useContext(ActiveCtx);

/** নিচের মেনুর স্ক্রিন। দূর থেকে শপ চালু হলে "পরিকল্পনা"-র জায়গায় "শপ" বসে (সার্ভারের app_config থেকে) */
export const tabNames = (shop: boolean) => (shop ? ['home', 'month', 'shop', 'profile'] : ['home', 'month', 'plan', 'profile']).concat(['quran', 'hadith', 'seerah']);
export const TAB_NAMES = tabNames(false);
