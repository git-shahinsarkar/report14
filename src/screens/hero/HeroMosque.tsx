import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bn } from '../../bn';
import { Icon } from '../../icons';
import { keep } from '../../palette';
import { useNav } from '../../nav';
import { useToast } from '../../ui';
import { createMosque, errText, Mosque, myMosques } from '../../hero/api';
import { D, DawnSky, Glass, GoldBtn, hs } from './parts';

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
    <View style={{ flex: 1, backgroundColor: D.night }}>
      <StatusBar style="light" />
      <View style={{ height: 150 + insets.top, overflow: 'hidden' }}>
        <DawnSky height={150 + insets.top} glow={0.4} />
        <View style={[st.top, { paddingTop: insets.top + 6 }]}>
          <Pressable onPress={nav.back} accessibilityRole="button" accessibilityLabel="পেছনে যান" style={st.round}>
            <Icon name="left" size={22} width={2.2} color={D.ink} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={hs.label}>দায়িত্বশীলদের জন্য</Text>
            <Text style={st.title}>মসজিদের ফজর-QR</Text>
          </View>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 30 }} keyboardShouldPersistTaps="handled">
        {cur ? (
          <Glass style={{ alignItems: 'center' }}>
            <View style={st.qr}>
              <QRCode value={cur.code} size={220} color={keep('#070D24')} backgroundColor={keep('#FFFFFF')} quietZone={12} />
              <Text style={st.qrName}>{cur.name}</Text>
              <Text style={st.qrSub}>ফজরের হিরো · ভোরে স্ক্যান করুন</Text>
            </View>
            <Text style={hs.small}>
              {cur.area ? cur.area + ' · ' : ''}মোট {bn(cur.scans)} বার স্ক্যান{cur.active ? '' : ' · বন্ধ করা আছে'}
            </Text>
            <Text style={[hs.small, { textAlign: 'center' }]}>স্ক্রিনশট নিয়ে ছাপিয়ে মসজিদে রাখুন। ছবিটি অনলাইনে ছড়াবেন না — অপব্যবহার হলে অ্যাডমিন QR বন্ধ করতে পারেন।</Text>
          </Glass>
        ) : null}

        {list && list.length > 1 ? (
          <Glass>
            <Text style={hs.h3}>আমার বানানো QR</Text>
            {list.map((m) => (
              <Pressable key={m.id} onPress={() => setSel(m.id)} accessibilityRole="button" accessibilityState={{ selected: m.id === sel }} style={[st.item, m.id === sel && st.itemOn]}>
                <Icon name="mosque" size={18} width={2} color={m.id === sel ? D.night : D.gold} />
                <Text style={[hs.h3, { flex: 1 }, m.id === sel && { color: D.night }]} numberOfLines={1}>{m.name}</Text>
                <Text style={[hs.small, m.id === sel && { color: D.night }]}>{bn(m.scans)}</Text>
              </Pressable>
            ))}
          </Glass>
        ) : null}

        <Glass>
          <Text style={hs.h2}>নতুন মসজিদ যোগ করুন</Text>
          <TextInput value={name} onChangeText={setName} maxLength={80} placeholder="মসজিদের নাম" placeholderTextColor={D.mute} style={hs.input} accessibilityLabel="মসজিদের নাম" />
          <TextInput value={area} onChangeText={setArea} maxLength={80} placeholder="এলাকা (ঐচ্ছিক)" placeholderTextColor={D.mute} style={hs.input} accessibilityLabel="এলাকা" />
          <GoldBtn title="QR তৈরি করুন" icon="qr" onPress={make} disabled={name.trim().length < 2} loading={busy} />
        </Glass>
        {!list && !err ? <ActivityIndicator color={D.gold} /> : null}
        {err ? <Text style={[hs.small, { textAlign: 'center' }]}>{err}</Text> : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: hs.h1.fontFamily, fontSize: 21, color: D.ink, lineHeight: 29 },
  qr: { backgroundColor: keep('#FFFFFF'), borderRadius: 24, padding: 16, alignItems: 'center', gap: 4 },
  qrName: { fontFamily: hs.h1.fontFamily, fontSize: 18, color: keep('#070D24'), marginTop: 6, textAlign: 'center' },
  qrSub: { fontFamily: hs.small.fontFamily, fontSize: 12.5, color: keep('#5A4E78') },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.05)' },
  itemOn: { backgroundColor: D.gold },
});
