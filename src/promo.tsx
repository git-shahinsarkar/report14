import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from './icons';
import { useLock } from './lock';
import { useNav } from './nav';
import { markPromoSeen, Promo, promoDue, safeUrl, useRemote } from './remote';
import { C, F } from './theme';

/**
 * অ্যাপ খোলার সময় পুরো পর্দার প্রোমো ছবি (Supabase-এর promos টেবিল থেকে)।
 * সার্ভার থেকে টাটকা তথ্য আসার পরেই দেখায় (বন্ধ করা প্রোমো পুরোনো জমা থেকে ভেসে ওঠে না),
 * ছবি আগে নামিয়ে নেয় যাতে ফাঁকা পর্দা না আসে, আর অ্যাপ লক থাকলে কখনো দেখায় না।
 * এক বার খোলায় সর্বোচ্চ একবার।
 */
export function PromoGate({ ready }: { ready: boolean }) {
  const nav = useNav();
  const remote = useRemote();
  const { locked } = useLock();
  const insets = useSafeAreaInsets();
  const [promo, setPromo] = useState<Promo | null>(null);
  const done = useRef(false);
  const a = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const p = remote.promo;
    if (!ready || !p || done.current) return;
    let live = true;
    (async () => {
      if (!(await promoDue(p))) return;
      const loaded = await Promise.race([Image.prefetch(p.image).catch(() => false), new Promise<boolean>((r) => setTimeout(() => r(false), 6000))]);
      if (!loaded || !live || done.current) return;
      done.current = true;
      setPromo(p);
      markPromoSeen(p);
    })();
    return () => {
      live = false;
    };
  }, [ready, remote.promo]);

  const visible = promo != null && !locked;
  useEffect(() => {
    if (!visible) return;
    a.setValue(0);
    Animated.timing(a, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [visible, a]);

  const close = () => setPromo(null);
  const open = async () => {
    const p = promo;
    if (!p) return;
    setPromo(null);
    if (p.action === 'shop') nav.go({ name: 'shop' });
    else if (p.action === 'product') nav.go({ name: 'product', id: p.target });
    else if (p.action === 'category') nav.go({ name: 'shopList', cat: p.target });
    else if (p.action === 'donate') nav.go({ name: 'donate' });
    else if (p.action === 'url') {
      // শুধু https; অ্যাপের ভেতরের ব্রাউজারে খোলে (অ্যাপের লগইন বা তথ্য সেই সাইট পায় না)
      const url = safeUrl(p.target);
      if (url) await WebBrowser.openBrowserAsync(url, { toolbarColor: C.navy, controlsColor: C.white, showTitle: true, enableBarCollapsing: true }).catch(() => {});
    }
  };

  if (!promo) return null;
  const tappable = promo.action !== 'none';
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <Animated.View style={[st.back, { opacity: a }]}>
        {/* পেছনে একই ছবি ঝাপসা করে, সামনে পুরো ছবি (কোনো অংশ কাটা পড়ে না) */}
        <Image source={{ uri: promo.image }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={40} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(4,18,28,0.45)' }]} />
        <Animated.View style={{ flex: 1, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }}>
          <Pressable onPress={tappable ? open : undefined} disabled={!tappable} accessibilityRole={tappable ? 'link' : 'image'} accessibilityLabel="অফার" style={{ flex: 1, paddingTop: insets.top + 56, paddingBottom: insets.bottom + (tappable ? 96 : 32), paddingHorizontal: 16 }}>
            <Image source={{ uri: promo.image }} style={{ flex: 1, borderRadius: 22 }} contentFit="contain" />
          </Pressable>
        </Animated.View>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="বন্ধ করুন" hitSlop={10} style={[st.close, { top: insets.top + 10 }]}>
          <Icon name="close" size={22} width={2.4} color={C.white} />
        </Pressable>
        {tappable ? (
          <Pressable onPress={open} accessibilityRole="button" style={({ pressed }) => [st.cta, { bottom: insets.bottom + 26 }, pressed && { transform: [{ scale: 0.97 }] }]}>
            <Text style={st.ctaText}>{promo.action === 'url' ? 'ওয়েবসাইটে দেখুন' : promo.action === 'donate' ? 'ডোনেট করুন' : 'এখনই দেখুন'}</Text>
            <Icon name="right" size={18} width={2.4} color={C.navy} />
          </Pressable>
        ) : null}
      </Animated.View>
    </Modal>
  );
}

const st = StyleSheet.create({
  back: { flex: 1, backgroundColor: '#04121C' },
  close: { position: 'absolute', right: 14, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', alignItems: 'center', justifyContent: 'center' },
  cta: { position: 'absolute', alignSelf: 'center', height: 54, paddingHorizontal: 28, borderRadius: 27, backgroundColor: C.white, flexDirection: 'row', alignItems: 'center', gap: 8, elevation: 8, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
  ctaText: { fontFamily: F.b6, fontSize: 16, color: C.navy },
});
