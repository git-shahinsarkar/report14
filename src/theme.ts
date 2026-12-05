import { Platform } from 'react-native';

export const C = {
  sky: '#00B5F1',
  blue: '#0A6A94',
  navy: '#0B2434',
  navy2: '#16384D',
  sky100: '#E1F4FC',
  ground: '#F3F8FB',
  white: '#FFFFFF',
  line: '#D5E3EB',
  lineSoft: '#E4EEF3',
  muted: '#4A6272',
  onNavy: '#B9DDEE',
  amberBg: '#FDEFD6',
  amberLine: '#B45309',
  amberText: '#6B3D00',
  // নতুন: অবস্থা বোঝানোর রং (সফল / সতর্ক / ভুল / তথ্য) ও কিছু সহায়ক রং
  green: '#15803D',
  greenBg: '#ECFDF3',
  greenLine: '#BBF7D0',
  red: '#B91C1C',
  redBg: '#FEF2F2',
  redLine: '#FECACA',
  infoBg: '#EEF8FD',
  infoLine: '#BFE3F3',
  purple: '#7C3AED',
  faint: '#8AA0AE',
};

export const F = {
  h6: 'AnekBangla_600SemiBold',
  h7: 'AnekBangla_700Bold',
  b4: 'HindSiliguri_400Regular',
  b5: 'HindSiliguri_500Medium',
  b6: 'HindSiliguri_600SemiBold',
  /** কুরআন ও হাদীসের আরবি লেখা */
  ar: 'Amiri_400Regular',
};

/** ফাঁকের মাপ (৪-এর গুণিতক) — সব পাতায় একই ছন্দ */
export const SP = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 };
/** কোণের গোলভাব */
export const R = { sm: 10, md: 14, lg: 20, xl: 24, pill: 999 };

/** নরম ছায়া: আইফোনে shadow, অ্যান্ড্রয়েডে elevation */
export const SH = {
  card: Platform.select({
    ios: { shadowColor: '#0B2434', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
    android: { elevation: 1.5, shadowColor: '#0B2434' },
    default: { shadowColor: '#0B2434', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  }) as object,
  raised: Platform.select({
    ios: { shadowColor: '#0B2434', shadowOpacity: 0.14, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
    android: { elevation: 6, shadowColor: '#0B2434' },
    default: { shadowColor: '#0B2434', shadowOpacity: 0.14, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  }) as object,
};
