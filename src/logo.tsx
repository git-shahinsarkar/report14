import React from 'react';
import { Image, ImageSourcePropType, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { useDoc, useStore } from './store';

/**
 * অ্যাপের তিনটি লোগো। সেটিং থেকে একটি বাছলে অ্যাপের ভেতরের সব জায়গায়
 * এবং ফোনের হোম স্ক্রিনের আইকনেও সেটি বসে।
 * নতুন লোগো যোগ করতে: assets/logos ও assets/icons-এ ছবি, এখানে একটি সারি, আর app.json-এর withAppIcons-এ একটি ঘর।
 */
export const LOGOS: { id: string; name: string; src: ImageSourcePropType }[] = [
  { id: 'navy', name: 'সোনালি · নেভি', src: require('../assets/logos/navy.png') },
  { id: 'ivory', name: 'সোনালি · আইভরি', src: require('../assets/logos/ivory.png') },
  { id: 'blue', name: 'নীল · সাদা', src: require('../assets/logos/blue.png') },
];
/** app.json-এর withAppIcons-এর "primary"-র সঙ্গে মিলতে হবে */
const PRIMARY = 'navy';
const LOGO_KEY = 'logo';

type Native = { setIcon(id: string, all: string[], primary: string): Promise<boolean> };
const native = Platform.OS === 'web' ? null : requireOptionalNativeModule<Native>('AppIcon');

/** এখন বাছাই করা লোগোর id */
export function useLogoId(): string {
  const id = useDoc(LOGO_KEY)?.id;
  return LOGOS.some((l) => l.id === id) ? (id as string) : PRIMARY;
}

/** লোগো বদলায়। হোম স্ক্রিনের আইকনও বদলালে true (না পারলে false; ভেতরের লোগো তবু বদলায়) */
export function useSetLogo(): (id: string) => Promise<boolean> {
  const { saveDoc } = useStore();
  return async (id) => {
    await saveDoc(LOGO_KEY, { id });
    if (!native) return false;
    try {
      return await native.setIcon(id, LOGOS.map((l) => l.id), PRIMARY);
    } catch {
      return false;
    }
  };
}

export function Logo({ size, radius }: { size: number; radius?: number }) {
  const id = useLogoId();
  const logo = LOGOS.find((l) => l.id === id) ?? LOGOS[0];
  return <Image source={logo.src} accessibilityLabel="অ্যাপের লোগো" style={{ width: size, height: size, borderRadius: radius ?? size * 0.26 }} />;
}
