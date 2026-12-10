import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bn } from '../../bn';
import { Icon } from '../../icons';
import { keep } from '../../palette';
import { useNav } from '../../nav';
import { createMosque, errText, Mosque, myMosques } from '../../hero/api';
import { hs } from './parts';
import { C, F } from '../../theme';
import { Btn, Card, Header, s, useToast } from '../../ui';

/**
 * দায়িত্বশীলদের জন্য: মসজিদের ফজর-QR বানানো ও দেখানো।
 * QR ছাপিয়ে মসজিদে রাখুন; ভোরে (৩:৩০–৭:৩০) স্ক্যান করলে দিনে একবার +১০।
 */
export default function HeroMosque() {
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<Mosque[] | null>(null);
  const [err, setErr] = useState('');
  const [sel, setSel] = useState<string>('');
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    myMosques()
      .then((l) => {
        setList(l);
        if (l[0]) setSel(l[0].id);
      })
      .catch((e) => setErr(errText(e)));
  }, []);

  const make = async () => {
    setBusy(true);
    try {
      const m = await createMosque(name.trim(), area.trim());
      setList((l) => [{ ...m, active: true, scans: 0 }, ...(l ?? [])]);
      setSel(m.id);
      setName('');
      setArea('');
      toast('মসজিদের QR তৈরি হয়েছে');
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const cur = list?.find((m) => m.id === sel);
  return (
    <View style={{ flex: 1 }}>
      <Header title="মসজিদের ফজর-QR" subtitle="দায়িত্বশীলদের জন্য" onBack={nav.back} />
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 30 }]} keyboardShouldPersistTaps="handled">
        {cur ? (
          <Card style={{ alignItems: 'center' }}>
            <View style={st.qr}>
              <QRCode value={cur.code} size={220} color={keep('#0B2434')} backgroundColor={keep('#FFFFFF')} quietZone={12} />
              <Text style={st.qrName}>{cur.name}</Text>
              <Text style={st.qrSub}>ফজরের হিরো · ভোরে স্ক্যান করুন</Text>
            </View>
            <Text style={hs.small}>
              {cur.area ? cur.area + ' · ' : ''}মোট {bn(cur.scans)} বার স্ক্যান{cur.active ? '' : ' · বন্ধ করা আছে'}
            </Text>
            <Text style={[hs.small, { textAlign: 'center' }]}>স্ক্রিনশট নিয়ে ছাপিয়ে মসজিদে রাখুন। ছবিটি অনলাইনে ছড়াবেন না — অপব্যবহার হলে অ্যাডমিন QR বন্ধ করতে পারেন।</Text>
          </Card>
        ) : null}

        {list && list.length > 1 ? (
          <Card>
            <Text style={hs.h3}>আমার বানানো QR</Text>
            {list.map((m) => (
              <Pressable key={m.id} onPress={() => setSel(m.id)} accessibilityRole="button" accessibilityState={{ selected: m.id === sel }} style={[st.item, m.id === sel && st.itemOn]}>
                <Icon name="mosque" size={18} width={2} color={m.id === sel ? C.white : C.blue} />
                <Text style={[hs.h3, { flex: 1 }, m.id === sel && { color: C.white }]} numberOfLines={1}>
                  {m.name}
                </Text>
                <Text style={[hs.small, m.id === sel && { color: C.white }]}>{bn(m.scans)}</Text>
              </Pressable>
            ))}
          </Card>
        ) : null}

        <Card>
          <Text style={hs.h2}>নতুন মসজিদ যোগ করুন</Text>
          <TextInput value={name} onChangeText={setName} maxLength={80} placeholder="মসজিদের নাম" placeholderTextColor={C.faint} style={st.input} accessibilityLabel="মসজিদের নাম" />
          <TextInput value={area} onChangeText={setArea} maxLength={80} placeholder="এলাকা (ঐচ্ছিক)" placeholderTextColor={C.faint} style={st.input} accessibilityLabel="এলাকা" />
          <Btn title="QR তৈরি করুন" icon="qr" onPress={make} disabled={name.trim().length < 2} loading={busy} />
        </Card>
        {!list && !err ? <ActivityIndicator color={C.blue} /> : null}
        {err ? <Text style={[hs.small, { textAlign: 'center' }]}>{err}</Text> : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  qr: { backgroundColor: keep('#FFFFFF'), borderRadius: 24, padding: 16, alignItems: 'center', gap: 4, borderWidth: 1, borderColor: C.lineSoft },
  qrName: { fontFamily: F.h7, fontSize: 18, color: keep('#0B2434'), marginTop: 6, textAlign: 'center' },
  qrSub: { fontFamily: F.b4, fontSize: 12.5, color: keep('#4A6272') },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: C.ground },
  itemOn: { backgroundColor: C.blue },
  input: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 14, fontFamily: F.b5, fontSize: 15.5, color: C.navy },
});
