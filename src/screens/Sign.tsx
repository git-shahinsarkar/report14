import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dateKey, longDate, monthTitle } from '../bn';
import { PROFILE_FIELDS } from '../forms';
import { useNav } from '../nav';
import { encodePayload, SignRequest, useIdentity, useMySign } from '../sign';
import { Doc, PROFILE_KEY, useDoc } from '../store';
import { C, F } from '../theme';
import { keep } from '../palette';
import { Btn, Card, Header, Rise, s, SignText } from '../ui';

/** দায়িত্বশীলের ফোনে: স্ক্যান করা রিপোর্টে সিগনেচার (ও পরামর্শ) দিয়ে উত্তর-QR দেখানো */
export default function SignScreen({ req }: { req: SignRequest }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const code = useIdentity();
  const mine = useMySign();
  const profile = useDoc(PROFILE_KEY) ?? {};
  const [advice, setAdvice] = useState('');
  const [qr, setQr] = useState<string | null>(null);
  const today = dateKey(new Date());
  const what = (req.k === 'table' ? 'মাসিক রিপোর্টের ছক' : 'একনজরে মাসিক রিপোর্ট') + ' · ' + monthTitle(req.ym);

  const give = () => {
    if (!code) return;
    // দায়িত্বশীলের প্রোফাইল (ছবি বাদে) সিগনেচারের সঙ্গে যায়
    const me: Doc = { code };
    for (const f of PROFILE_FIELDS) if (profile[f.k]) me[f.k] = profile[f.k];
    setQr(encodePayload({ t: 'sg', to: req.c, k: req.k, ym: req.ym, d: today, s: me, text: mine.text, font: mine.font, adv: advice.trim() || undefined }));
  };

  return (
    <View style={s.screen}>
      <Header title="সিগনেচার দিন" subtitle={what} onBack={nav.back} />
      <Rise>
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 6 }}>
          <Text style={s.muted}>যাঁর রিপোর্ট</Text>
          <Text style={st.name}>{req.n || 'নাম লেখা নেই'}</Text>
          <Text style={s.muted}>পরিচয় কোড: {req.c} · তারিখ: {longDate(today)}</Text>
        </Card>

        {mine.text === '' ? (
          <Card>
            <Text style={st.text}>আপনার সিগনেচার এখনো ঠিক করা হয়নি। আগে সেটিং থেকে সিগনেচার বেছে নিন।</Text>
            <Btn title="সিগনেচার ঠিক করুন" onPress={() => nav.go({ name: 'settings', section: 'sign' })} />
          </Card>
        ) : qr ? (
          <>
            <Card style={{ alignItems: 'center' }}>
              <View style={st.qrBox} accessible accessibilityLabel="জনশক্তিকে দেখানোর উত্তর QR কোড">
                <QRCode value={qr} size={250} color={keep('#0B2434')} backgroundColor={keep('#FFFFFF')} quietZone={10} />
              </View>
              <SignText text={mine.text} font={mine.font} size={30} color={C.blue} />
              <Text style={[st.text, { textAlign: 'center' }]}>জনশক্তিকে তাঁর ফোন দিয়ে এই QR স্ক্যান করতে বলুন। স্ক্যান হলেই সিগনেচার তাঁর রিপোর্টে বসে যাবে।</Text>
            </Card>
            <Btn kind="outline" title="শেষ" onPress={nav.back} />
          </>
        ) : (
          <>
            <Card>
              <Text style={s.muted}>আপনার সিগনেচার</Text>
              <View style={st.signBox}>
                <SignText text={mine.text} font={mine.font} size={34} color={C.blue} />
              </View>
              {req.k === 'summary' ? (
                <View style={{ gap: 6 }}>
                  <Text style={s.label}>পরামর্শ (ঐচ্ছিক, সর্বোচ্চ ২০০ অক্ষর)</Text>
                  <TextInput value={advice} onChangeText={setAdvice} maxLength={200} multiline accessibilityLabel="পরামর্শ" style={[s.input, { height: 96, textAlignVertical: 'top', paddingTop: 10 }]} />
                </View>
              ) : null}
            </Card>
            <Btn title="সিগনেচার দিন" onPress={give} />
          </>
        )}
      </ScrollView>
      </Rise>
    </View>
  );
}

const st = StyleSheet.create({
  name: { fontFamily: F.h6, fontSize: 20, color: C.navy, lineHeight: 28 },
  text: { fontFamily: F.b4, fontSize: 15, lineHeight: 24, color: C.navy },
  signBox: { backgroundColor: C.ground, borderRadius: 14, paddingVertical: 10, alignItems: 'center' },
  qrBox: { padding: 14, backgroundColor: C.white, borderRadius: 20, borderWidth: 1, borderColor: C.line },
});
