import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../icons';
import { useNav } from '../nav';
import { decodePayload, useIdentity, useSigns } from '../sign';
import { F } from '../theme';
import { Btn, useSaved } from '../ui';
import { errText, fetchMe, isMosqueCode, isPalCode, scanMosque, scanPal, whyText } from '../hero/api';
import { markAwake } from '../hero/actions';

/**
 * QR স্ক্যান। চার রকম QR ধরে:
 *  - জনশক্তির অনুরোধ-QR → সিগনেচার দেওয়ার পাতায় নিয়ে যায় (দায়িত্বশীলের ফোনে)
 *  - দায়িত্বশীলের সিগনেচার-QR → নিজের রিপোর্টে সিগনেচার বসায় (জনশক্তির ফোনে)
 *  - ফজর সাথীর QR (RF1:) ও মসজিদের QR (RFM:) → সার্ভার যাচাই করে পয়েন্ট দেয় (ফজরের হিরো)
 * পুরো পর্দা জুড়ে ক্যামেরা, মাঝে কোনা-আঁকা ফ্রেম, ওঠানামা করা স্ক্যান-রেখা, টর্চ, আর পেলে কম্পন ও সবুজ টিক।
 */
const SIZE = Math.min(270, Dimensions.get('window').width - 90);
const DARK = 'rgba(4,14,21,0.62)';

export default function Scan() {
  const nav = useNav();
  const flash = useSaved();
  const insets = useSafeAreaInsets();
  const code = useIdentity();
  const { add, ready } = useSigns();
  const [permission, request] = useCameraPermissions();
  const [message, setMessage] = useState('');
  const [torch, setTorch] = useState(false);
  const [found, setFound] = useState(false);
  const done = useRef(false);
  const lastBad = useRef('');

  // স্ক্যান-রেখা ওঠানামা, কোনাগুলো নিঃশ্বাসের মতো, পেলে সবুজ ফুটে ওঠা
  const line = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;
  const ok = useRef(new Animated.Value(0)).current;
  const toast = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(line, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(line, { toValue: 0, duration: 1700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    const b = Animated.loop(Animated.sequence([
      Animated.timing(breathe, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(breathe, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [line, breathe]);

  const say = (t: string) => {
    setMessage(t);
    toast.setValue(0);
    Animated.spring(toast, { toValue: 1, useNativeDriver: true, damping: 14, stiffness: 180 }).start();
  };

  const success = () => {
    setFound(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Animated.spring(ok, { toValue: 1, useNativeDriver: true, damping: 12, stiffness: 160 }).start();
  };

  const onScan = async (text: string) => {
    if (done.current) return;
    const bad = (t: string) => {
      // একই ভুল QR বারবার ধরলে বারবার কাঁপে না
      if (lastBad.current === text) return;
      lastBad.current = text;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      say(t);
    };
    // ফজরের হিরো: সাথী বা মসজিদের QR
    if (isPalCode(text) || isMosqueCode(text)) {
      if (lastBad.current === text) return;
      done.current = true;
      say('যাচাই হচ্ছে…');
      try {
        const pal = isPalCode(text);
        const r = pal ? await scanPal(text) : await scanMosque(text);
        if (!r.ok) {
          done.current = false;
          return bad(whyText(r.why));
        }
        success();
        markAwake();
        fetchMe().catch(() => {});
        const msg = pal ? 'ফজর সাথী' + (r.alias ? ' “' + r.alias + '”' : '') + ' · আপনি +' + (r.mine ?? 0) + ', সাথী +' + (r.theirs ?? 10) : (r.name ?? 'মসজিদ') + ' · +' + (r.mine ?? 10);
        say(msg.replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]));
        setTimeout(() => {
          flash(pal ? 'ফজর সাথী যুক্ত হয়েছে' : 'মসজিদে চেক-ইন হয়েছে');
          nav.back();
        }, 1600);
      } catch (e) {
        done.current = false;
        bad(errText(e));
      }
      return;
    }
    if (!ready || !code) return;
    const p = decodePayload(text);
    if (!p) return bad('এটি এই অ্যাপের QR নয়।');
    if (p.t === 'rq') {
      if (p.c === code) return bad('এটি আপনার নিজের QR। দায়িত্বশীলকে তাঁর ফোন দিয়ে স্ক্যান করতে বলুন।');
      done.current = true;
      success();
      setTimeout(() => nav.replace({ name: 'sign', req: p }), 550);
      return;
    }
    if (p.to !== code) return bad('এই সিগনেচারটি অন্য কারও রিপোর্টের জন্য।');
    done.current = true;
    success();
    await add(p);
    setTimeout(() => {
      flash('সিগনেচার যুক্ত হয়েছে');
      nav.back();
    }, 650);
  };

  const corner = (pos: object, rot: string) => (
    <Animated.View
      style={[st.corner, pos, { transform: [{ rotate: rot }, { scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }] }, found && { borderColor: '#22C55E' }]}
    />
  );

  return (
    <View style={st.screen}>
      {permission?.granted ? (
        <>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={found ? undefined : (r) => onScan(r.data)}
          />
          {/* ফ্রেমের চারপাশ অন্ধকার, মাঝখান পরিষ্কার */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <View style={[st.shade, { flex: 1 }]} />
            <View style={{ flexDirection: 'row', height: SIZE }}>
              <View style={[st.shade, { flex: 1 }]} />
              <View style={{ width: SIZE, height: SIZE }}>
                {corner({ left: 0, top: 0 }, '0deg')}
                {corner({ right: 0, top: 0 }, '90deg')}
                {corner({ right: 0, bottom: 0 }, '180deg')}
                {corner({ left: 0, bottom: 0 }, '270deg')}
                {!found ? (
                  <Animated.View style={[st.scanLine, { transform: [{ translateY: line.interpolate({ inputRange: [0, 1], outputRange: [14, SIZE - 18] }) }] }]}>
                    <View style={st.scanGlow} />
                  </Animated.View>
                ) : null}
                <Animated.View style={[st.okWrap, { opacity: ok, transform: [{ scale: ok.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] }]}>
                  <View style={st.okCircle}>
                    <Icon name="check" size={46} width={3.2} color="#FEFEFE" />
                  </View>
                </Animated.View>
              </View>
              <View style={[st.shade, { flex: 1 }]} />
            </View>
            <View style={[st.shade, { flex: 1.25, alignItems: 'center', paddingTop: 26, gap: 6 }]}>
              <Text style={st.hint}>{found ? 'পাওয়া গেছে!' : 'QR কোডটি ফ্রেমের ভেতরে ধরুন'}</Text>
              <Text style={st.hintSub}>{found ? 'একটু অপেক্ষা করুন…' : 'সিগনেচারের QR, ফজর সাথী বা মসজিদের QR'}</Text>
            </View>
          </View>

          {/* ওপরের সারি: পেছনে, শিরোনাম, টর্চ */}
          <View style={[st.top, { paddingTop: insets.top + 10 }]}>
            <Pressable onPress={nav.back} accessibilityRole="button" accessibilityLabel="পেছনে যান" style={st.round}>
              <Icon name="left" size={22} width={2.2} color="#FEFEFE" />
            </Pressable>
            <Text style={st.title}>QR স্ক্যান</Text>
            <Pressable onPress={() => setTorch(!torch)} accessibilityRole="switch" accessibilityState={{ checked: torch }} accessibilityLabel="টর্চ" style={[st.round, torch && st.roundOn]}>
              <Icon name="bolt" size={20} width={2.2} color={torch ? '#0B2434' : '#FFFFFF'} />
            </Pressable>
          </View>

          {message ? (
            <Animated.View
              style={[st.toast, { bottom: insets.bottom + 28, opacity: toast, transform: [{ translateY: toast.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }]}
              accessibilityLiveRegion="polite"
            >
              <Icon name="info" size={18} width={2.2} color="#FDE68A" />
              <Text style={st.toastText}>{message}</Text>
            </Animated.View>
          ) : null}
        </>
      ) : (
        <View style={[st.ask, { paddingTop: insets.top + 20 }]}>
          <Pressable onPress={nav.back} accessibilityRole="button" accessibilityLabel="পেছনে যান" style={[st.round, { position: 'absolute', top: insets.top + 10, left: 16 }]}>
            <Icon name="left" size={22} width={2.2} color="#FEFEFE" />
          </Pressable>
          <View style={st.askIcon}>
            <Icon name="scan" size={40} width={2} color="#00B5F1" />
          </View>
          <Text style={st.askTitle}>ক্যামেরার অনুমতি লাগবে</Text>
          <Text style={st.askText}>QR কোড স্ক্যান করতে ক্যামেরা ব্যবহারের অনুমতি দিন। ছবি কোথাও জমা হয় না।</Text>
          <Btn title="ক্যামেরার অনুমতি দিন" icon="camera" onPress={request} />
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#040E15' },
  shade: { backgroundColor: DARK },
  corner: { position: 'absolute', width: 46, height: 46, borderLeftWidth: 5, borderTopWidth: 5, borderColor: '#00B5F1', borderTopLeftRadius: 22 },
  scanLine: { position: 'absolute', left: 16, right: 16, height: 3, borderRadius: 2, backgroundColor: '#00B5F1' },
  scanGlow: { position: 'absolute', left: -6, right: -6, top: -10, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,181,241,0.22)' },
  okWrap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  okCircle: { width: 96, height: 96, borderRadius: 48, backgroundColor: '#16A34A', alignItems: 'center', justifyContent: 'center', shadowColor: '#16A34A', shadowOpacity: 0.6, shadowRadius: 20, elevation: 12 },
  hint: { fontFamily: F.h6, fontSize: 18, color: '#FEFEFE', textAlign: 'center' },
  hintSub: { fontFamily: F.b4, fontSize: 13.5, color: '#B9DDEE', textAlign: 'center', paddingHorizontal: 30 },
  top: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  title: { fontFamily: F.h6, fontSize: 18, color: '#FEFEFE' },
  round: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },
  roundOn: { backgroundColor: '#FDE68A', borderColor: '#FDE68A' },
  toast: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(30,24,6,0.92)', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: 'rgba(253,230,138,0.35)' },
  toastText: { flex: 1, fontFamily: F.b5, fontSize: 14.5, lineHeight: 21, color: '#FEF3C7' },
  ask: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 },
  askIcon: { width: 96, height: 96, borderRadius: 30, backgroundColor: 'rgba(0,181,241,0.12)', alignItems: 'center', justifyContent: 'center' },
  askTitle: { fontFamily: F.h7, fontSize: 21, color: '#FEFEFE' },
  askText: { fontFamily: F.b4, fontSize: 15, lineHeight: 23, color: '#B9DDEE', textAlign: 'center', marginBottom: 6 },
});
