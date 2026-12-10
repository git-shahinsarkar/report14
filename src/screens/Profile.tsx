import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { bn, daysInMonth, MONTHS_SHORT } from '../bn';
import { filledCount } from '../calc';
import { useDonation } from '../donate';
import { Icon } from '../icons';
import { useNav } from '../nav';
import { useStore } from '../store';
import { C, F } from '../theme';
import { Card, Header, Rise, s, useTabSpace } from '../ui';
import { useNavT, useT } from '../i18n';
import { ProfileHero, SettingsList } from './Settings';

/**
 * নিচের মেনুর "সেটিং" পাতা: ওপরে প্রোফাইল, তারপর এ বছরের মাসিক রিপোর্ট, তারপর সেটিংয়ের সব অংশ।
 * (রুটের নাম আগের মতো 'profile'; বার্ষিক পরিকল্পনা এখন হোম থেকে আলাদা পাতায়)
 */
export default function Profile() {
  const t = useT();
  const nt = useNavT();
  const donation = useDonation();
  const nav = useNav();
  const tabSpace = useTabSpace();
  const { months, loadMonth } = useStore();
  const now = new Date();
  const year = now.getFullYear();
  const thisMonth = now.getMonth();

  const yms = MONTHS_SHORT.map((_, i) => year + '-' + (i < 9 ? '0' + (i + 1) : i + 1));
  useEffect(() => {
    yms.forEach(loadMonth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, loadMonth]);

  const counts = yms.map((ym) => Object.values(months[ym] ?? {}).filter((d) => filledCount(d) > 0).length);
  const totalDays = counts.reduce((a, n) => a + n, 0);

  return (
    <View style={s.screen}>
      <Header
        title={nt('সেটিং', 'Settings')}
        subtitle={nt('প্রোফাইল, রিপোর্ট ও অ্যাপের সব সেটিং', 'Profile, reports and all app settings')}
        right={
          donation.enabled ? (
            <Pressable onPress={() => nav.go({ name: 'donate' })} accessibilityRole="button" accessibilityLabel={t('ডোনেট করুন', 'Donate')} style={({ pressed }) => [st.donate, pressed && { opacity: 0.85 }]}>
              <Icon name="heart" size={16} width={2.4} color={C.white} />
              <Text style={st.donateText}>{t('ডোনেট', 'Donate')}</Text>
            </Pressable>
          ) : undefined
        }
      />
      <Rise>
        <ScrollView contentContainerStyle={[s.body, { paddingBottom: tabSpace + 8 }]} keyboardShouldPersistTaps="handled">
          <ProfileHero />

          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="calendar" size={20} width={2} />
              <Text style={[st.h2, { flex: 1 }]}>{bn(year)}-এর মাসিক রিপোর্ট</Text>
              <Text style={s.muted}>মোট {bn(totalDays)} দিন</Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {yms.map((ym, i) => {
                const n = counts[i];
                const current = i === thisMonth;
                const future = i > thisMonth;
                const of = current ? now.getDate() : daysInMonth(ym);
                const pct = of ? Math.min(1, n / of) : 0;
                return (
                  <View key={ym} style={st.monthWrap}>
                    <Pressable
                      disabled={future}
                      onPress={() => nav.go({ name: 'summary', ym })}
                      accessibilityRole="button"
                      accessibilityLabel={MONTHS_SHORT[i] + ': ' + bn(n) + ' দিনের রিপোর্ট'}
                      style={({ pressed }) => [st.month, n > 0 && st.monthHas, current && st.monthNow, future && { opacity: 0.45 }, pressed && { transform: [{ scale: 0.96 }] }]}
                    >
                      <Text style={[st.monthText, n > 0 && !current && { color: C.white }]}>{MONTHS_SHORT[i]}</Text>
                      <Text style={[st.monthSub, n > 0 && !current && { color: 'rgba(255,255,255,0.8)' }]}>{future ? ' ' : bn(n) + ' দিন'}</Text>
                      {!future ? (
                        <View style={[st.monthTrack, n > 0 && !current && { backgroundColor: 'rgba(255,255,255,0.25)' }]}>
                          <View style={[st.monthFill, { width: `${pct * 100}%` }, n > 0 && !current && { backgroundColor: C.white }]} />
                        </View>
                      ) : null}
                    </Pressable>
                  </View>
                );
              })}
            </View>
            <Text style={s.muted}>মাসে চাপ দিলে সেই মাসের একনজরে রিপোর্ট খুলবে</Text>
          </Card>

          <SettingsList />
        </ScrollView>
      </Rise>
    </View>
  );
}

const st = StyleSheet.create({
  donate: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, backgroundColor: '#E2136E', elevation: 4, shadowColor: '#E2136E', shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  donateText: { fontFamily: F.b6, fontSize: 14, color: C.white },
  h2: { fontFamily: F.h6, fontSize: 17, color: C.navy, lineHeight: 24 },
  monthWrap: { width: `${100 / 4}%`, padding: 4 },
  month: { height: 64, borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', gap: 1, paddingHorizontal: 6 },
  monthHas: { backgroundColor: C.blue, borderColor: C.blue },
  monthNow: { backgroundColor: C.sky100, borderColor: C.navy, borderWidth: 2 },
  monthText: { fontFamily: F.b6, fontSize: 14, color: C.navy, lineHeight: 19 },
  monthSub: { fontFamily: F.b4, fontSize: 11, color: C.muted, lineHeight: 14 },
  monthTrack: { alignSelf: 'stretch', height: 3, borderRadius: 2, backgroundColor: C.lineSoft, marginTop: 4, overflow: 'hidden' },
  monthFill: { height: 3, borderRadius: 2, backgroundColor: C.blue },
});
