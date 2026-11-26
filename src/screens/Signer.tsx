import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { longDate, monthTitle } from '../bn';
import { PROFILE_FIELDS } from '../forms';
import { useNav } from '../nav';
import { useSigns } from '../sign';
import { C, F } from '../theme';
import { Card, Header, Rise, s, SignText } from '../ui';

/** যিনি সিগনেচার দিয়েছেন তাঁর প্রোফাইল ও আমার রিপোর্টে তাঁর সব সিগনেচার */
export default function Signer({ code }: { code: string }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { signs, signers } = useSigns();
  const who = signers[code] ?? {};
  const list = signs.filter((x) => x.signer === code).slice().reverse();

  return (
    <View style={s.screen}>
      <Header title="দায়িত্বশীলের প্রোফাইল" onBack={nav.back} />
      <Rise>
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <Card>
          <Text style={st.name}>{who.name || 'নাম নেই'}</Text>
          <View style={s.grid}>
            {PROFILE_FIELDS.filter((f) => f.k !== 'name' && (who[f.k] ?? '').trim() !== '').map((f) => (
              <View key={f.k} style={f.wide ? s.full : s.half}>
                <View style={st.info}>
                  <Text style={st.infoLabel}>{f.label}</Text>
                  <Text style={st.infoValue}>{who[f.k]}</Text>
                </View>
              </View>
            ))}
          </View>
          <Text style={s.muted}>পরিচয় কোড: {code}</Text>
        </Card>

        <Card>
          <Text style={st.h2}>তাঁর দেওয়া সিগনেচার</Text>
          {list.map((x) => (
            <View key={x.id} style={st.row}>
              <SignText text={x.text} font={x.font} size={24} color={C.blue} />
              <Text style={s.muted}>
                {longDate(x.date)} · {x.k === 'table' ? 'মাসিক ছক' : 'একনজরে রিপোর্ট'} · {monthTitle(x.ym)}
              </Text>
              {x.advice ? <Text style={st.advice}>পরামর্শ: {x.advice}</Text> : null}
            </View>
          ))}
        </Card>
      </ScrollView>
      </Rise>
    </View>
  );
}

const st = StyleSheet.create({
  name: { fontFamily: F.h6, fontSize: 20, color: C.navy, lineHeight: 28 },
  h2: { fontFamily: F.h6, fontSize: 17, color: C.navy, lineHeight: 24 },
  info: { backgroundColor: C.ground, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  infoLabel: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  infoValue: { fontFamily: F.b5, fontSize: 15, color: C.navy },
  row: { gap: 2, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  advice: { fontFamily: F.b4, fontSize: 14, lineHeight: 22, color: C.navy },
});
