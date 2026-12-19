import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, PanResponder, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useAudioPick, useAudioWhen } from './audio';
import { Icon } from './icons';
import { Art, closePlayer, findMini, Ctl, CtlCtx, FlightLayer, isPlayerOpen, playerP, Rect, reduceMotion, setPlayerHandler, setPlayerOpen, THUMB, THUMB_DX } from './playerCtl';
import SeerahPlayer from './screens/deen/SeerahPlayer';
import { C, F } from './theme';

/** সীরাহর পূর্ণ প্লেয়ারের স্তর (নিয়ন্ত্রণ: playerCtl.tsx) — App-এ সবার ওপরে একবার বসে */
const OPEN = { damping: 24, stiffness: 210, mass: 1, useNativeDriver: true } as const;
const SHUT = { damping: 28, stiffness: 260, mass: 1, overshootClamping: true, useNativeDriver: true } as const;

export function PlayerHost() {
  const { height: H } = useWindowDimensions();
  const hasSeerah = useAudioPick((s) => s.current?.kind === 'seerah');
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  const [rect, setRect] = useState<Rect | null>(null);
  const [flight, setFlight] = useState(true);
  // উড়ন্ত ছবি: মাপ বদলালে তবেই নতুন করে আঁকা (প্রতি ৫০০ms-এর অডিও আপডেটে নয়)
  const artNode = useRef<React.ReactNode>(null);
  const [artGeo, setArtGeo] = useState<{ size: number; cx: number; cy: number } | null>(null);
  const setArt = useCallback((a: Art | null) => {
    artNode.current = a?.node ?? null;
    setArtGeo((g) => (a ? (g && g.size === a.size && g.cx === a.cx && g.cy === a.cy ? g : { size: a.size, cx: a.cx, cy: a.cy }) : g === null ? g : null));
  }, []);
  const scrolled = useRef(false);
  const rectRef = useRef<Rect | null>(null);
  rectRef.current = rect;
  const startY = rect ? rect.y : H;
  const startRef = useRef(startY);
  startRef.current = startY;

  // সীরাহ বাজতে শুরু করলে অবসরে প্লেয়ার আগেই তৈরি করে রাখা — প্রথমবার খুলতেও দেরি নয়
  useEffect(() => {
    if (!hasSeerah || mounted) return;
    // পাতা আঁকা ও অ্যানিমেশন শেষ হলে (একটু পরে) — যাতে এখনকার কাজে ভার না পড়ে
    const h = setTimeout(() => setMounted(true), 900);
    return () => clearTimeout(h);
  }, [hasSeerah, mounted]);
  // অডিও বন্ধ হলে আর প্লেয়ার বন্ধ থাকলে স্মৃতি খালি করা
  useEffect(() => {
    if (!hasSeerah && !shown) setMounted(false);
  }, [hasSeerah, shown]);

  const settle = (open: boolean) => {
    setPlayerOpen(open);
    if (open) {
      Animated.spring(playerP, { toValue: 1, ...(reduceMotion ? { ...SHUT, stiffness: 600 } : OPEN) }).start();
    } else {
      Animated.spring(playerP, { toValue: 0, ...(reduceMotion ? { ...SHUT, stiffness: 600 } : SHUT) }).start(({ finished }) => {
        if (finished && !isPlayerOpen()) {
          setShown(false);
          setFlight(true);
        }
      });
    }
  };
  const settleRef = useRef(settle);
  settleRef.current = settle;

  useEffect(() => {
    setPlayerHandler((c) => {
      if (c.kind === 'open' || c.kind === 'dragStart') {
        playerP.stopAnimation();
        if (!isPlayerOpen()) playerP.setValue(0);
        setRect(c.rect ?? null);
        setMounted(true);
        setShown(true);
        setFlight(true);
        scrolled.current = false;
        setPlayerOpen(true);
        // নতুন মাপে আঁকা হয়ে গেলে পরের ফ্রেমে চলা শুরু
        if (c.kind === 'open') requestAnimationFrame(() => requestAnimationFrame(() => settleRef.current(true)));
      } else if (c.kind === 'drag') {
        playerP.setValue(Math.max(0, Math.min(1, c.v ?? 0)));
      } else if (c.kind === 'dragEnd') {
        settleRef.current(!!c.open);
      } else if (c.kind === 'close') {
        const shut = () => requestAnimationFrame(() => requestAnimationFrame(() => settleRef.current(false)));
        if (scrolled.current) {
          setFlight(false);
          return shut();
        }
        // ওপর থেকে খোলা হলেও ফেরার সময় নিচের ছোট বারে গিয়ে মিশে যায় (বার থাকলে)
        if (rectRef.current) return shut();
        const { width, height } = Dimensions.get('window');
        findMini(width, height, (r) => {
          if (r) setRect(r);
          shut();
        });
      }
    });
    return () => {
      setPlayerHandler(null);
    };
  }, []);

  // ওপরের বার ধরে নিচে টানা
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
        onPanResponderGrant: () => playerP.stopAnimation(),
        onPanResponderMove: (_, g) => playerP.setValue(Math.max(0, Math.min(1, 1 - g.dy / Math.max(1, startRef.current)))),
        onPanResponderRelease: (_, g) => {
          const shut = g.dy > 120 || g.vy > 1;
          if (shut && scrolled.current) setFlight(false);
          settleRef.current(!shut);
        },
        onPanResponderTerminate: () => settleRef.current(true),
      }),
    []
  );

  const thumb = rect ? { x: rect.x + THUMB_DX, y: rect.h / 2 } : null;
  const ctl = useMemo<Ctl>(
    () => ({
      p: playerP,
      close: () => closePlayer(),
      drag: pan.panHandlers,
      thumb,
      setScrolled: (v) => (scrolled.current = v),
      flight,
      setArt,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pan, rect?.x, rect?.h, flight]
  );

  if (!mounted) return null;
  const clamp = 'clamp' as const;
  return (
    <View pointerEvents={shown ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { opacity: shown ? 1 : 0 }]}>
      {shown ? <StatusBar style="light" /> : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.dim, { opacity: playerP.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: clamp }) }]} />
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: playerP.interpolate({ inputRange: [0, 1], outputRange: [startY, 0], extrapolateLeft: clamp }) }] }]}>
        {/* সাদা ছোট বার থেকে নেভি পাতা: রং খুব তাড়াতাড়ি বদলায়, যাতে মনে হয় বারটিই ফুলে উঠছে */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.sheet, { opacity: playerP.interpolate({ inputRange: [0, 0.18], outputRange: [0, 1], extrapolate: clamp }) }]} />
        {/* ছোট বারের ছবি নেভি পাতার ওপরে, কিন্তু উড়ন্ত ছবির নিচে */}
        {rect ? (
          <Animated.View
            pointerEvents="none"
            style={[st.replica, { left: rect.x, width: rect.w, height: rect.h }, { opacity: playerP.interpolate({ inputRange: [0, 0.22], outputRange: [1, 0], extrapolate: clamp }) }]}
          >
            <Replica active={shown} />
          </Animated.View>
        ) : null}
        <CtlCtx.Provider value={ctl}>
          <SeerahPlayer active={shown} />
        </CtlCtx.Provider>
        {thumb && flight && artGeo ? <FlightLayer art={{ ...artGeo, node: artNode.current }} thumb={thumb} p={playerP} /> : null}
      </Animated.View>
    </View>
  );
}

/** ছোট প্লেয়ারের হুবহু ছবি — খোলার প্রথম মুহূর্তে বারটিকেই দেখায় (ছবির ঘর ফাঁকা: আসল ছবি ওখান থেকে উড়ে যায়) */
function Replica({ active }: { active: boolean }) {
  const a = useAudioWhen(active);
  const pct = a.duration > 0 ? Math.min(1, a.time / a.duration) : 0;
  return (
    <>
      <View style={{ width: THUMB }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={st.rTitle} numberOfLines={1}>
          {a.current?.title ?? ''}
        </Text>
        <Text style={st.rSub} numberOfLines={1}>
          {a.current?.artist ?? ''}
        </Text>
      </View>
      <View style={st.rClose}>
        <Icon name="close" size={18} color={C.muted} width={2.2} />
      </View>
      <View style={st.rBtn}>
        <Icon name={a.playing ? 'pause' : 'play'} size={18} color={C.white} />
      </View>
      <View style={[st.rBar, { width: (pct * 100 + '%') as `${number}%` }]} />
    </>
  );
}

const st = StyleSheet.create({
  dim: { backgroundColor: 'rgba(3,12,18,0.55)' },
  sheet: { backgroundColor: C.navy, borderTopLeftRadius: 26, borderTopRightRadius: 26 },
  replica: { position: 'absolute', top: 0, borderRadius: 20, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, overflow: 'hidden' },
  rTitle: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  rSub: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  rBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  rClose: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  rBar: { position: 'absolute', left: 0, bottom: 0, height: 3, backgroundColor: C.sky },
});

