import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { monthTitle } from '../bn';
import { useNav } from '../nav';
import { encodePayload, SignKind, useIdentity } from '../sign';
import { PROFILE_KEY, useDoc } from '../store';
import { C, F } from '../theme';
import { keep } from '../palette';
import { Btn, Card, Header, Rise, s } from '../ui';

/** জনশক্তির ফোনে: দায়িত্বশীলকে দেখানোর QR, তারপর তাঁর উত্তর-QR স্ক্যান */
export default function Qr({ k, ym }: { k: SignKind; ym: string }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const code = useIdentity();
  const profile = useDoc(PROFILE_KEY) ?? {};
  const what = (k === 'table' ? 'মাসিক রিপোর্টের ছক' : 'একনজরে মাসিক রিপোর্ট') + ' · ' + monthTitle(ym);

  return (
    <View style={s.screen}>
      <Header title="সিগনেচারের QR" subtitle={what} onBack={nav.back} />
      <Rise>
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <Card style={{ alignItems: 'center' }}>
          {code ? (
            <View style={st.qrBox} accessible accessibilityLabel="দায়িত্বশীলকে দেখানোর QR কোড">
              <QRCode value={encodePayload({ t: 'rq', c: code, n: profile.name ?? '', k, ym })} size={230} color={keep('#0B2434')} backgroundColor={keep('#FFFFFF')} quietZone={10} />
            </View>
          ) : null}
          <Text style={st.code}>{code ?? '…'}</Text>
        </Card>
        <Card style={{ gap: 8 }}>
          <Text style={st.step}>১. দায়িত্বশীল তাঁর অ্যাপের হোম থেকে এই QR স্ক্যান করবেন।</Text>
          <Text style={st.step}>২. সিগনেচার দিলে তাঁর ফোনে একটি উত্তর-QR দেখাবে।</Text>
          <Text style={st.step}>৩. নিচের বোতাম চেপে সেই QR স্ক্যান করুন — সিগনেচার আপনার রিপোর্টে বসে যাবে।</Text>
        </Card>
        <Btn title="দায়িত্বশীলের QR স্ক্যান করুন" onPress={() => nav.replace({ name: 'scan' })} />
      </ScrollView>
      </Rise>
    </View>
  );
}

const st = StyleSheet.create({
  qrBox: { padding: 14, backgroundColor: C.white, borderRadius: 20, borderWidth: 1, borderColor: C.line },
  code: { fontFamily: F.h6, fontSize: 18, letterSpacing: 2, color: C.navy },
  step: { fontFamily: F.b4, fontSize: 15, lineHeight: 24, color: C.navy },
});
