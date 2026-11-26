import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useNav } from '../nav';
import { decodePayload, useIdentity, useSigns } from '../sign';
import { C, F } from '../theme';
import { Btn, Header, s, useSaved } from '../ui';

/**
 * QR স্ক্যান। দুই রকম QR ধরে:
 *  - জনশক্তির অনুরোধ-QR → সিগনেচার দেওয়ার পাতায় নিয়ে যায় (দায়িত্বশীলের ফোনে)
 *  - দায়িত্বশীলের সিগনেচার-QR → নিজের রিপোর্টে সিগনেচার বসায় (জনশক্তির ফোনে)
 */
export default function Scan() {
  const nav = useNav();
  const flash = useSaved();
  const code = useIdentity();
  const { add, ready } = useSigns();
  const [permission, request] = useCameraPermissions();
  const [message, setMessage] = useState('');
  const done = useRef(false);

  const onScan = async (text: string) => {
    if (done.current || !ready || !code) return;
    const p = decodePayload(text);
    if (!p) {
      setMessage('এটি এই অ্যাপের QR নয়।');
      return;
    }
    if (p.t === 'rq') {
      if (p.c === code) {
        setMessage('এটি আপনার নিজের QR। দায়িত্বশীলকে তাঁর ফোন দিয়ে স্ক্যান করতে বলুন।');
        return;
      }
      done.current = true;
      nav.replace({ name: 'sign', req: p });
      return;
    }
    if (p.to !== code) {
      setMessage('এই সিগনেচারটি অন্য কারও রিপোর্টের জন্য।');
      return;
    }
    done.current = true;
    await add(p);
    flash('সিগনেচার যুক্ত হয়েছে');
    nav.back();
  };

  return (
    <View style={[s.screen, { backgroundColor: C.navy }]}>
      <Header title="QR স্ক্যান" subtitle="QR কোডটি ঘরের ভেতরে ধরুন" onBack={nav.back} />
      {permission?.granted ? (
        <View style={{ flex: 1 }}>
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(r) => onScan(r.data)} />
          <View pointerEvents="none" style={st.overlay}>
            <View style={st.frame} />
          </View>
          {message ? (
            <View style={st.toast} accessibilityLiveRegion="polite">
              <Text style={st.toastText}>{message}</Text>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={st.ask}>
          <Text style={st.askText}>QR স্ক্যান করতে ক্যামেরা ব্যবহারের অনুমতি লাগবে।</Text>
          <Btn title="ক্যামেরার অনুমতি দিন" onPress={request} />
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  overlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  frame: { width: 250, height: 250, borderRadius: 28, borderWidth: 3, borderColor: C.sky },
  toast: { position: 'absolute', left: 20, right: 20, bottom: 40, backgroundColor: C.amberBg, borderRadius: 14, padding: 14 },
  toastText: { fontFamily: F.b5, fontSize: 15, lineHeight: 22, color: C.amberText, textAlign: 'center' },
  ask: { flex: 1, justifyContent: 'center', padding: 24, gap: 16 },
  askText: { fontFamily: F.b4, fontSize: 16, lineHeight: 25, color: C.white, textAlign: 'center' },
});
