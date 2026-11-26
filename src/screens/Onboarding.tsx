import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GUIDE } from '../guide';
import { Logo } from '../logo';
import { C, F } from '../theme';
import { BottomBar, Btn, Header, s } from '../ui';

const GOLD = '#E3B85A';

function Dots({ on, dark }: { on: number; dark?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={{ width: i === on ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === on ? (dark ? GOLD : C.blue) : dark ? '#3A5A6E' : '#C5D8E4' }}
        />
      ))}
    </View>
  );
}
export { Dots };

const VERSES = [
  {
    ar: 'يَا أَيُّهَا الَّذِينَ آمَنُوا اتَّقُوا اللَّهَ وَلْتَنْظُرْ نَفْسٌ مَا قَدَّمَتْ لِغَدٍ',
    bn: '“হে ঈমানদারগণ! তোমরা আল্লাহকে ভয় করো আর লক্ষ করো যে, আগামীকাল (আল্লাহর সামনে) কী আমলনামা পেশ করতে যাচ্ছ।”',
    ref: 'সূরা আল হাশর : ১৮',
  },
  {
    ar: 'اقْرَأْ كِتَابَكَ كَفَىٰ بِنَفْسِكَ الْيَوْمَ عَلَيْكَ حَسِيبًا',
    bn: '“পাঠ করো তুমি তোমার কিতাব (আমলনামা)! আজ তোমার হিসাব গ্রহণের জন্য তুমিই যথেষ্ট।”',
    ref: 'সূরা বনি ইসরাইল : ১৪',
  },
];

/** প্রথমবার চালু করলে প্রথম পাতা */
export function Welcome({ onNext }: { onNext: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[st.dark, { paddingTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 16) + 4 }]}>
      <ScrollView contentContainerStyle={{ gap: 18, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
        <View style={{ alignItems: 'center', gap: 14 }}>
          <Logo size={104} radius={26} />
          <View style={st.titleBox}>
            <Text style={st.title}>ব্যক্তিগত রিপোর্ট বই</Text>
          </View>
        </View>
        {VERSES.map((v) => (
          <View key={v.ref} style={st.verse}>
            <Text style={st.arabic}>{v.ar}</Text>
            <Text style={st.meaning}>{v.bn}</Text>
            <Text style={st.ref}>{v.ref}</Text>
          </View>
        ))}
      </ScrollView>
      <View style={{ gap: 16 }}>
        <Dots on={0} dark />
        <Pressable onPress={onNext} accessibilityRole="button" style={st.goldBtn}>
          <Text style={st.goldBtnText}>পরবর্তী</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** দ্বিতীয় পাতা: রিপোর্টের বিষয়গুলোর ব্যাখ্যা, স্ক্রল করে পড়া যায় */
export function Guide({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  return (
    <View style={s.screen}>
      <Header title="রিপোর্টের বিষয়গুলো" subtitle="নিচে স্ক্রল করে পড়ুন" onBack={onBack} />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 22 }}>
        {GUIDE.map((sec) => (
          <View key={sec.title} style={{ gap: 8 }}>
            <Text style={st.h2}>{sec.title}</Text>
            {sec.paras.map((p, i) => (
              <Text key={i} style={st.para}>{p}</Text>
            ))}
          </View>
        ))}
      </ScrollView>
      <BottomBar>
        <Dots on={1} />
        <Btn title="পরবর্তী" onPress={onNext} />
      </BottomBar>
    </View>
  );
}

const st = StyleSheet.create({
  dark: { flex: 1, backgroundColor: C.navy, paddingHorizontal: 20, gap: 12 },
  logo: { width: 104, height: 104, borderRadius: 26 },
  titleBox: { borderWidth: 1.5, borderColor: GOLD, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 22 },
  title: { fontFamily: F.h6, fontSize: 24, color: C.white, lineHeight: 34 },
  verse: { backgroundColor: '#123247', borderWidth: 1, borderColor: '#24516B', borderRadius: 20, padding: 16, gap: 10 },
  arabic: { fontSize: 23, lineHeight: 44, color: '#F0CC78', textAlign: 'center', writingDirection: 'rtl' },
  meaning: { fontFamily: F.b4, fontSize: 15, lineHeight: 26, color: C.white },
  ref: { fontFamily: F.b4, fontSize: 13, color: C.onNavy },
  goldBtn: { height: 52, borderRadius: 14, backgroundColor: GOLD, alignItems: 'center', justifyContent: 'center' },
  goldBtnText: { fontFamily: F.b6, fontSize: 16, color: C.navy },
  h2: { fontFamily: F.h6, fontSize: 18, color: C.blue, lineHeight: 26 },
  para: { fontFamily: F.b4, fontSize: 15, lineHeight: 27, color: C.navy },
});
