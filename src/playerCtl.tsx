import React, { createContext, useContext, useLayoutEffect } from 'react';
import { AccessibilityInfo, Animated, PanResponder } from 'react-native';

/**
 * সীরাহর পূর্ণ প্লেয়ার — স্ট্যাকের পাতা নয়, সবসময় তৈরি থাকা একটি স্তর।
 * তাই খোলার সময় নতুন করে কিছু আঁকতে হয় না; শুধু অ্যানিমেশন চলে (UI থ্রেডে, native driver)।
 *
 * খোলা: নিচের ছোট প্লেয়ারটিই ফুলে ওঠে — সাদা বার মিলিয়ে নেভি পাতা হয়, ছবিটি ছোট ঘর থেকে উড়ে
 * মাঝখানে বড় হয়, বাকি অংশ নিচ থেকে ভেসে আসে, পেছনের পাতা একটু পিছিয়ে যায়।
 * বন্ধ: উল্টো পথে ছোট প্লেয়ারে ফিরে যায়। ওপরের বার ধরে নিচে টানলে আঙুলের সাথে নামে,
 * ছোট প্লেয়ার ধরে ওপরে টানলে আঙুলের সাথে খোলে।
 */

export type Rect = { x: number; y: number; w: number; h: number };

/** ০ = বন্ধ (ছোট প্লেয়ারের জায়গায়), ১ = পুরো খোলা */
export const playerP = new Animated.Value(0);

type Cmd = { kind: 'open' | 'close' | 'dragStart' | 'drag' | 'dragEnd'; rect?: Rect | null; v?: number; open?: boolean };
let handler: ((c: Cmd) => void) | null = null;
export type PlayerCmd = Cmd;
export const setPlayerHandler = (h: ((c: Cmd) => void) | null) => (handler = h);
export const setPlayerOpen = (v: boolean) => (isOpen = v);
let isOpen = false;
export let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((v) => (reduceMotion = v))
  .catch(() => {});

export const isPlayerOpen = () => isOpen;
export const openPlayer = (rect?: Rect | null) => handler?.({ kind: 'open', rect: rect ?? null });
export const closePlayer = () => handler?.({ kind: 'close' });
/** ছোট প্লেয়ার ধরে ওপরে টানা: শুরু, অংশ (০–১), শেষ */
export const playerDragStart = (rect: Rect) => handler?.({ kind: 'dragStart', rect });
export const playerDrag = (v: number) => handler?.({ kind: 'drag', v });
export const playerDragEnd = (open: boolean) => handler?.({ kind: 'dragEnd', open });

/** প্লেয়ার খোলা থাকলে পেছনের অ্যাপ যতটা পিছিয়ে যায় (App.tsx) */
export const BG_SCALE = 0.93;
export const BG_DY = 14;

/** খোলা ছোট প্লেয়ারগুলোর মাপ নেওয়ার উপায় — বন্ধ করার সময় প্লেয়ার ঠিক ছোট বারে ফিরে যায় */
type Measure = (cb: (r: Rect | null) => void) => void;
const minis = new Set<Measure>();
export const addMini = (m: Measure) => {
  minis.add(m);
  return () => {
    minis.delete(m);
  };
};
/** দেখা যাচ্ছে এমন ছোট বারের মাপ (পেছনের অ্যাপ ছোট হয়ে থাকলেও আসল জায়গা হিসাব করে) */
export function findMini(W: number, H: number, cb: (r: Rect | null) => void) {
  const list = [...minis];
  const s = isOpen ? BG_SCALE : 1;
  const dy = isOpen ? BG_DY : 0;
  const next = (i: number) => {
    if (i >= list.length) return cb(null);
    list[i]((r) => {
      if (!r || r.w < 1 || r.h < 1) return next(i + 1);
      cb({ x: (r.x - W / 2) / s + W / 2, y: (r.y - H / 2) / s + H / 2 - dy, w: r.w / s, h: r.h / s });
    });
  };
  next(0);
}

/** ছোট প্লেয়ারের ভেতরের মাপ (parts.tsx-এর st.mini অনুযায়ী): বাঁ দিক থেকে ছবির মাঝ পর্যন্ত */
export const THUMB = 44;
export const THUMB_DX = 1 + 8 + THUMB / 2;

export type Ctl = {
  p: Animated.Value;
  close: () => void;
  drag: ReturnType<typeof PanResponder.create>['panHandlers'];
  /** ছবি উড়ে আসার শুরুর বিন্দু (পাতার স্থানাঙ্কে); না থাকলে ছবি শুধু মিলিয়ে আসে */
  thumb: { x: number; y: number } | null;
  /** ছবিটা স্ক্রলের ওপরে আছে কি না (নিচে স্ক্রল করা থাকলে উড়ে ফেরে না) */
  setScrolled: (v: boolean) => void;
  flight: boolean;
  /** উড়ন্ত ছবির মাপ ও জায়গা জানানো — ছবিটা স্ক্রলের বাইরে আলাদা স্তরে ওড়ে, তাই কোথাও কেটে যায় না */
  setArt: (a: Art | null) => void;
};
export type Art = { size: number; cx: number; cy: number; node: React.ReactNode };
export const CtlCtx = createContext<Ctl | null>(null);
export const usePlayerCtl = () => useContext(CtlCtx);

/** ছবিটি ছোট ঘর থেকে বড় জায়গায় উড়ে যায় (পূর্ণ প্লেয়ারের ভেতরে ব্যবহার) */
export function FlyingArt({ size, center, children }: { size: number; center: { x: number; y: number }; children: React.ReactNode }) {
  const ctl = usePlayerCtl();
  const fly = !!(ctl && ctl.thumb && ctl.flight);
  const setArt = ctl?.setArt;
  // ওড়ার সময় ছবিটা প্লেয়ারের ওপরের আলাদা স্তরে আঁকা হয় (স্ক্রল বা ওপরের বারে কেটে না যায়)
  useLayoutEffect(() => {
    if (!setArt) return;
    setArt({ size, cx: center.x, cy: center.y, node: children });
  });
  if (!ctl || !fly) {
    const p = ctl?.p ?? playerP;
    return (
      <Animated.View style={{ opacity: p.interpolate({ inputRange: [0.25, 0.8], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1], extrapolate: 'clamp' }) }] }}>
        {children}
      </Animated.View>
    );
  }
  // পুরো খোলা অবস্থায় আসল ছবি; ওড়ার সময় লুকানো (ঠিক একই জায়গায় থাকে, তাই বদলটা চোখে পড়ে না)
  return <Animated.View style={{ opacity: ctl.p.interpolate({ inputRange: [0.985, 1], outputRange: [0, 1], extrapolate: 'clamp' }) }}>{children}</Animated.View>;
}

/** উড়ন্ত ছবি: ছোট ঘর (thumb) থেকে বড় জায়গায় — শুধু transform, তাই UI থ্রেডেই চলে */
export function FlightLayer({ art, thumb, p }: { art: Art; thumb: { x: number; y: number }; p: Animated.Value }) {
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: art.cx - art.size / 2,
        top: art.cy - art.size / 2,
        width: art.size,
        height: art.size,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: p.interpolate({ inputRange: [0.985, 1], outputRange: [1, 0], extrapolate: 'clamp' }),
        transform: [
          { translateX: p.interpolate({ inputRange: [0, 1], outputRange: [thumb.x - art.cx, 0], extrapolate: 'clamp' }) },
          { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [thumb.y - art.cy, 0], extrapolate: 'clamp' }) },
          { scale: p.interpolate({ inputRange: [0, 1], outputRange: [THUMB / art.size, 1], extrapolateLeft: 'clamp' }) },
        ],
      }}
    >
      {art.node}
    </Animated.View>
  );
}

/** পূর্ণ প্লেয়ারের বাকি অংশ: ছবি জায়গায় পৌঁছানোর আগেই নিচ থেকে আলতো ভেসে আসে */
export function PlayerFade({ children, from = 28, start = 0.35 }: { children: React.ReactNode; from?: number; start?: number }) {
  const ctl = usePlayerCtl();
  const p = ctl?.p ?? playerP;
  return (
    <Animated.View
      style={{
        opacity: p.interpolate({ inputRange: [start, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
        transform: [{ translateY: p.interpolate({ inputRange: [start, 1], outputRange: [from, 0], extrapolate: 'clamp' }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

