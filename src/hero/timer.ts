import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useActive } from '../nav';
import { addRead, loadHero } from './store';

/**
 * সত্যিকারের পড়ার সময় গোনা (ফজরের হিরোর পয়েন্টে):
 *  • শুধু কুরআনের সূরা/পারার ভেতরে, হাদীস পড়ার পাতায়, আর "আজকের আয়াত" / "আজকের হাদীস" পর্দায় থাকলে
 *  • পাতাটি পর্দার ওপরে আছে, অ্যাপ সামনে খোলা, আর শেষ ৪৫ সেকেন্ডের মধ্যে স্ক্রল/ছোঁয়া হয়েছে — তবেই গোনে
 *  • ৪৫ সেকেন্ড কিছু না করলে গোনা থেমে যায়; আবার স্ক্রল করলে চালু
 *  • একই সময়ে দুই পাতা থেকে দুবার গোনা যায় না (প্রতি ধরনের জন্য সেকেন্ডে একবার)
 */
export const IDLE_MS = 45_000;

const lastTick: Record<'q' | 'h', number> = { q: 0, h: 0 };
let appActive = AppState.currentState === 'active';
AppState.addEventListener('change', (s) => {
  appActive = s === 'active';
});

/**
 * kind: q = কুরআন, h = হাদীস। on = এই অংশটি এখন দেখা যাচ্ছে কি না।
 * ফেরত দেয় poke() — স্ক্রল বা ছোঁয়ায় ডাকতে হয়।
 */
export function useReadTimer(kind: 'q' | 'h', on = true): () => void {
  const active = useActive();
  const last = useRef(0);
  const live = active && on;

  const poke = useCallback(() => {
    last.current = Date.now();
  }, []);

  useEffect(() => {
    if (!live) return;
    loadHero();
    // পাতা খোলা বা অংশটি দেখা দেওয়াটাও একটি ছোঁয়া
    last.current = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      if (!appActive || now - last.current > IDLE_MS) return;
      // অন্য কোনো পাতা এই সেকেন্ডে ইতিমধ্যে গুনে থাকলে বাদ
      if (now - lastTick[kind] < 900) return;
      lastTick[kind] = now;
      addRead(kind, 1);
    }, 1000);
    return () => clearInterval(id);
  }, [live, kind]);

  return poke;
}

/**
 * স্ক্রলের ভেতরের একটি কার্ড ("আজকের আয়াত", "আজকের হাদীস") পর্দায় অন্তত অর্ধেক দেখা গেলে তবেই গোনে।
 * card: কার্ডের onLayout (স্ক্রলের ভেতরের অবস্থান), list: স্ক্রলের নিজের onLayout, onScroll: স্ক্রলের onScroll।
 * offset: কার্ডের ওপরে স্ক্রলের ভেতরে আর কতটা জায়গা (যেমন তালিকার শিরোনাম-মোড়কের প্যাডিং)।
 */
export function useCardTimer(kind: 'q' | 'h', ready: boolean, offset = 0) {
  const box = useRef({ y: 0, h: 0 });
  const view = useRef({ off: 0, h: 700 });
  const [vis, setVis] = useState(false);
  const check = useCallback(() => {
    const b = box.current;
    const v = view.current;
    if (b.h <= 0) return;
    const top = b.y + offset;
    const overlap = Math.min(top + b.h, v.off + v.h) - Math.max(top, v.off);
    const seen = overlap >= Math.min(b.h, v.h) * 0.5;
    setVis((old) => (old === seen ? old : seen));
  }, [offset]);
  const poke = useReadTimer(kind, ready && vis);
  return {
    card: (e: LayoutChangeEvent) => {
      box.current = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height };
      check();
    },
    list: (e: LayoutChangeEvent) => {
      view.current.h = e.nativeEvent.layout.height;
      check();
    },
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      view.current.off = e.nativeEvent.contentOffset.y;
      check();
      poke();
    },
    poke,
  };
}
