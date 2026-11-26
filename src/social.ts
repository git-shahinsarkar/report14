import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { parseDate } from './bn';
import type { SocialUsage } from './store';

type Native = {
  hasPermission(): boolean;
  openSettings(): void;
  getUsage(startMs: number, endMs: number, packages: string[]): Promise<Record<string, number>>;
};

const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('SocialUsage') : null;

/**
 * যে অ্যাপগুলো "সোশ্যাল মিডিয়া" হিসেবে গোনা হয়।
 * নতুন অ্যাপ যোগ করতে এখানে প্যাকেজের নাম ও বাংলা নাম লিখুন।
 */
export const SOCIAL_APPS: Record<string, string> = {
  'com.facebook.katana': 'ফেসবুক',
  'com.facebook.lite': 'ফেসবুক লাইট',
  'com.instagram.android': 'ইনস্টাগ্রাম',
  'com.instagram.lite': 'ইনস্টাগ্রাম লাইট',
  'com.instagram.barcelona': 'থ্রেডস',
  'com.zhiliaoapp.musically': 'টিকটক',
  'com.ss.android.ugc.trill': 'টিকটক',
  'com.zhiliaoapp.musically.go': 'টিকটক লাইট',
  'com.google.android.youtube': 'ইউটিউব',
  'com.twitter.android': 'এক্স (টুইটার)',
  'com.snapchat.android': 'স্ন্যাপচ্যাট',
  'com.linkedin.android': 'লিংকডইন',
  'com.pinterest': 'পিন্টারেস্ট',
  'com.reddit.frontpage': 'রেডিট',
  'video.like': 'লাইকি',
  'com.discord': 'ডিসকর্ড',
};

/** এই ফোনে স্ক্রিন টাইম নিজে নিজে পড়া যায় কি না (শুধু অ্যান্ড্রয়েড) */
export const socialSupported = native != null;

export function hasSocialPermission(): boolean {
  try {
    return native ? native.hasPermission() : false;
  } catch {
    return false;
  }
}

export function openSocialSettings(): void {
  try {
    native?.openSettings();
  } catch {
    // সেটিংস খোলা না গেলে কিছু করার নেই
  }
}

/** অ্যান্ড্রয়েড ব্যবহারের ঘটনা মোটামুটি এক সপ্তাহ রাখে; এর চেয়ে পুরোনো দিন আর পড়া যায় না */
export const SOCIAL_LOOKBACK_DAYS = 7;

/**
 * একটি দিনের ('YYYY-MM-DD') সোশ্যাল মিডিয়ার সময়, মিনিটে।
 * অনুমতি না থাকলে বা পড়া না গেলে null।
 */
export async function readSocialUsage(date: string): Promise<SocialUsage | null> {
  if (!native || !hasSocialPermission()) return null;
  const start = parseDate(date);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  try {
    const raw = await native.getUsage(start.getTime(), end.getTime(), Object.keys(SOCIAL_APPS));
    const apps: Record<string, number> = {};
    let total = 0;
    for (const pkg of Object.keys(raw)) {
      const min = Math.round(raw[pkg] / 60000);
      if (min > 0) {
        apps[pkg] = min;
        total += min;
      }
    }
    return { total, apps };
  } catch {
    return null;
  }
}
