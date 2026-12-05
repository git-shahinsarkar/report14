import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dateKey } from './bn';
import { usePending } from './cloud';
import { useT } from './i18n';
import { Logo } from './logo';
import { useNav } from './nav';
import { useInboxMsgs } from './orgmsg';
import { C, F } from './theme';
import { useUpdate } from './update';
import { Header, HeaderBtn } from './ui';

/**
 * অ্যাপের মূল টপবার: লোগো (চাপলে সাংগঠনিক কাঠামো), "ব্যক্তিগত রিপোর্ট", আজকের তারিখ, ইনবক্স (নতুনের সংখ্যাসহ) আর QR।
 * হোম আর "আরো" মেনুর পাতাগুলোতে (কুরআন, হাদীস, সীরাহ) একই টপবার।
 */
export function MainHeader({ children }: { children?: React.ReactNode }) {
  const nav = useNav();
  const t = useT();
  const pending = usePending();
  const msgs = useInboxMsgs();
  const upd = useUpdate();
  const inboxCount = pending + msgs.unread + (upd.due ? 1 : 0);
  return (
    <Header
      title={t('ব্যক্তিগত রিপোর্ট', 'Personal Report')}
      subtitle={t.date(dateKey(new Date()))}
      left={
        <Pressable onPress={() => nav.go({ name: 'org' })} accessibilityRole="button" accessibilityLabel={t('সাংগঠনিক কাঠামো খুলুন', 'Open organisation')} hitSlop={6} style={({ pressed }) => [st.logo, pressed && { opacity: 0.85, transform: [{ scale: 0.96 }] }]}>
          <Logo size={50} radius={14} />
        </Pressable>
      }
      right={
        <View style={{ flexDirection: 'row' }}>
          <View>
            <HeaderBtn icon="inbox" label={t('ইনবক্স', 'Inbox') + (inboxCount > 0 ? ', ' + t.n(inboxCount) + t('টি নতুন', ' new') : '')} onPress={() => nav.go({ name: 'inbox' })} />
            {inboxCount > 0 ? <View style={st.badge} pointerEvents="none"><Text style={st.badgeText}>{inboxCount > 9 ? t('৯+', '9+') : t.n(inboxCount)}</Text></View> : null}
          </View>
          <HeaderBtn icon="scan" label={t('QR স্ক্যান করুন', 'Scan QR')} onPress={() => nav.go({ name: 'scan' })} />
        </View>
      }
    >
      {children}
    </Header>
  );
}

const st = StyleSheet.create({
  logo: { marginLeft: 8, marginRight: 4 },
  badge: { position: 'absolute', top: -4, right: 0, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.sky, borderWidth: 2, borderColor: C.navy, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeText: { fontFamily: F.b6, fontSize: 11, color: C.navy, lineHeight: 14 },
});
