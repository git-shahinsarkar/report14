import { useSyncExternalStore } from 'react';
import { AudioPlayer, AudioStatus, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { downloadAudio, localAudio } from './deen/net';

/**
 * অ্যাপের একটাই অডিও প্লেয়ার (কুরআনের তিলাওয়াত ও সীরাহর লেকচার)।
 * পাতা বদলালেও বাজতে থাকে; লক স্ক্রিন ও নোটিফিকেশন থেকে চালানো/থামানো যায়; পেছনেও (ব্যাকগ্রাউন্ডে) চলে।
 * অটো ডাউনলোড চালু থাকলে যা শোনা হয় তা ফোনে নেমে থাকে, পরের বার ইন্টারনেট ছাড়াই বাজে।
 */
export type Track = {
  id: string;
  /** কোন ভাগ: 'quran' বা 'seerah' — ফোনে রাখার ফোল্ডার */
  kind: 'quran' | 'seerah';
  url: string;
  title: string;
  artist: string;
  /** কুরআন: [সূরা, আয়াত]; সীরাহ: পর্বের id */
  ref: string;
  /** একই আয়াত কয়বার (হিফজ) */
  repeat?: number;
};

type State = {
  queue: Track[];
  index: number;
  playing: boolean;
  time: number;
  duration: number;
  loading: boolean;
  rate: number;
  /** ঘুমের টাইমার শেষ হওয়ার সময় (ms), না থাকলে 0; -1 = এই পর্ব শেষে */
  sleepAt: number;
  error: string | null;
};

let state: State = { queue: [], index: -1, playing: false, time: 0, duration: 0, loading: false, rate: 1, sleepAt: 0, error: null };
const listeners = new Set<() => void>();
const emit = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

let player: AudioPlayer | null = null;
let keepDownloads = true;
let repeatLeft = 0;
let sleepTimer: ReturnType<typeof setTimeout> | null = null;
let modeSet = false;
/** কত সেকেন্ড শোনা হলো (সীরাহর হিসাবের জন্য) */
type ListenFn = (track: Track, seconds: number) => void;
let onListen: ListenFn | null = null;
let lastTick = 0;

export function setListenHandler(fn: ListenFn | null) {
  onListen = fn;
}
export function setAutoDownload(on: boolean) {
  keepDownloads = on;
}

async function ensureMode() {
  if (modeSet) return;
  modeSet = true;
  try {
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
  } catch {
    modeSet = false;
  }
}

function onStatus(st: AudioStatus) {
  const now = Date.now();
  const cur = state.queue[state.index];
  if (st.playing && cur && onListen && lastTick) {
    const dt = (now - lastTick) / 1000;
    if (dt > 0 && dt < 5) onListen(cur, dt * (state.rate || 1));
  }
  lastTick = st.playing ? now : 0;
  emit({ playing: st.playing, time: st.currentTime || 0, duration: st.duration || state.duration, loading: !st.isLoaded || (st.isBuffering && !st.playing), error: st.error ?? null });
  if (st.didJustFinish) finished();
}

function getPlayer(): AudioPlayer {
  if (!player) {
    player = createAudioPlayer(null, { updateInterval: 500 });
    player.addListener('playbackStatusUpdate', onStatus);
  }
  return player;
}

function finished() {
  const cur = state.queue[state.index];
  if (cur && repeatLeft > 1) {
    repeatLeft -= 1;
    getPlayer()
      .seekTo(0)
      .then(() => getPlayer().play())
      .catch(() => {});
    return;
  }
  if (state.sleepAt === -1) {
    stopSleep();
    emit({ playing: false });
    return;
  }
  if (state.index + 1 < state.queue.length) loadIndex(state.index + 1, true);
  else emit({ playing: false, time: 0 });
}

async function loadIndex(i: number, autoplay: boolean, startAt = 0) {
  const t = state.queue[i];
  if (!t) return;
  await ensureMode();
  const p = getPlayer();
  repeatLeft = Math.max(1, t.repeat ?? 1);
  emit({ index: i, time: startAt, duration: 0, loading: true, error: null });
  const local = localAudio(t.kind, t.id + '.mp3');
  const uri = local ?? t.url;
  p.replace({ uri });
  p.setPlaybackRate(state.rate);
  try {
    p.setActiveForLockScreen(true, { title: t.title, artist: t.artist, albumTitle: t.kind === 'quran' ? 'Quran' : 'Seerah' });
  } catch {
    // পুরনো ফোনে না থাকলেও বাজনা চলে
  }
  if (startAt > 0) p.seekTo(startAt).catch(() => {});
  if (autoplay) p.play();
  emit({ loading: false });
  // শোনা জিনিস ফোনে রেখে দেওয়া (পরের বার ইন্টারনেট ছাড়াই)
  if (!local && keepDownloads) downloadAudio(t.url, t.kind, t.id + '.mp3').catch(() => {});
  // সামনের দুটো আগেভাগে
  if (keepDownloads) {
    for (const n of state.queue.slice(i + 1, i + 3)) if (!localAudio(n.kind, n.id + '.mp3')) downloadAudio(n.url, n.kind, n.id + '.mp3').catch(() => {});
  }
}

export function playQueue(queue: Track[], start = 0, startAt = 0) {
  emit({ queue, index: start });
  loadIndex(start, true, startAt).catch(() => emit({ error: 'load' }));
}

export function toggle() {
  const p = getPlayer();
  if (state.index < 0) return;
  if (state.playing) p.pause();
  else p.play();
}
export function pause() {
  player?.pause();
}
export function next() {
  if (state.index + 1 < state.queue.length) loadIndex(state.index + 1, true).catch(() => {});
}
export function prev() {
  if (state.time > 3 || state.index === 0) getPlayer().seekTo(0).catch(() => {});
  else loadIndex(state.index - 1, true).catch(() => {});
}
export function seekBy(sec: number) {
  const to = Math.max(0, Math.min((state.duration || 0) - 1, state.time + sec));
  getPlayer().seekTo(to).catch(() => {});
}
export function seekTo(sec: number) {
  getPlayer().seekTo(Math.max(0, sec)).catch(() => {});
}
export function setRate(rate: number) {
  emit({ rate });
  player?.setPlaybackRate(rate);
}
export function stop() {
  player?.pause();
  try {
    player?.clearLockScreenControls();
  } catch {
    // কিছু করার নেই
  }
  stopSleep();
  emit({ queue: [], index: -1, playing: false, time: 0, duration: 0 });
}

function stopSleep() {
  if (sleepTimer) clearTimeout(sleepTimer);
  sleepTimer = null;
  emit({ sleepAt: 0 });
}
/** ঘুমের টাইমার: মিনিট (০ = বন্ধ, -১ = এই পর্ব শেষে) */
export function setSleep(minutes: number) {
  stopSleep();
  if (minutes === -1) {
    emit({ sleepAt: -1 });
    return;
  }
  if (minutes > 0) {
    const at = Date.now() + minutes * 60000;
    sleepTimer = setTimeout(() => {
      player?.pause();
      stopSleep();
    }, minutes * 60000);
    emit({ sleepAt: at });
  }
}

export function useAudio(): State & { current: Track | null } {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state
  );
  return { ...s, current: s.queue[s.index] ?? null };
}
export const audioNow = () => state;
