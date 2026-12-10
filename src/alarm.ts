import { useCallback, useMemo } from 'react';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Notifications from 'expo-notifications';
import { bn } from './bn';
import { WAQT_NAMES } from './forms';
import { timeText, waqtRange } from './namaz';
import { Doc, useDoc, useStore } from './store';

/**
 * অ্যালার্ম: ফজর অ্যালার্ম (একাধিক, নিজের সময় ও রিংটোন) আর জামাতের রিমাইন্ডার (পাঁচ ওয়াক্ত, জামাতের কয়েক মিনিট আগে)।
 * অ্যান্ড্রয়েডে নিজস্ব নেটিভ মডিউল (modules/fajr-alarm): ঠিক সময়ে বাজে, অ্যালার্মের শব্দে বারবার, নোটিফিকেশনে
 * "বন্ধ করুন" ও "স্নুজ"; ফোন চালু হলে আবার বসে। iOS-এ শুধু সাধারণ নোটিফিকেশন (নিজের রিংটোন চলে না)।
 * সেটিং থাকে doc "alarms"-এ (json), তাই Drive ব্যাকআপে যায়।
 */

/** রিংটোন: ফাঁকা uri = ফোনের অ্যালার্ম টোন */
export type Tone = { kind: 'default' | 'system' | 'custom'; uri: string; name: string };
export const DEFAULT_TONE: Tone = { kind: 'default', uri: '', name: 'ফোনের অ্যালার্ম টোন' };

export type FajrAlarm = {
  id: string;
  /** দিনের মিনিট */
  at: number;
  on: boolean;
  /** সপ্তাহের দিন (০ = রবিবার … ৬ = শনিবার); খালি = প্রতিদিন */
  days: number[];
  label: string;
  tone: Tone;
  vibrate: boolean;
  /** স্নুজ মিনিট; ০ = নেই */
  snooze: number;
};

export type JamaatCfg = {
  on: boolean;
  /** জামাতের কত মিনিট আগে */
  before: number;
  /** কোন কোন ওয়াক্ত (ফজর … এশা) */
  waqt: boolean[];
  tone: Tone;
  vibrate: boolean;
};

export type AlarmState = { fajr: FajrAlarm[]; jamaat: JamaatCfg };

export const DEFAULT_JAMAAT: JamaatCfg = { on: false, before: 10, waqt: [true, true, true, true, true], tone: DEFAULT_TONE, vibrate: true };

const KEY = 'alarms';

type Native = {
  setAlarms(json: string): boolean;
  canExact(): boolean;
  openExactSettings(): void;
  nearest(): number;
  stop(): void;
  preview(uri: string | null): void;
  stopPreview(): void;
  deleteTone(uri: string): boolean;
  pickRingtone(current: string | null): Promise<{ uri: string; name: string } | null>;
  pickAudio(): Promise<{ uri: string; name: string } | null>;
};
const native: Native | null = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('FajrAlarm') : null;

/** এই ফোনে আসল অ্যালার্ম (নিজের রিংটোনসহ) চলে কি না */
export const realAlarms = native != null;

const cleanTone = (t: unknown): Tone => {
  const o = (t ?? {}) as Partial<Tone>;
  const kind = o.kind === 'system' || o.kind === 'custom' ? o.kind : 'default';
  const uri = typeof o.uri === 'string' && /^(content|file):\/\//.test(o.uri) ? o.uri.slice(0, 600) : '';
  return kind === 'default' || !uri ? DEFAULT_TONE : { kind, uri, name: String(o.name ?? '').slice(0, 80) || 'রিংটোন' };
};

export function parseAlarms(doc: Doc | undefined): AlarmState {
  let j: Partial<AlarmState> = {};
  try {
    j = JSON.parse(doc?.json ?? '{}');
  } catch {
    j = {};
  }
  const fajr = (Array.isArray(j.fajr) ? j.fajr : [])
    .slice(0, 12)
    .map((a: Partial<FajrAlarm>, i: number) => ({
      id: typeof a.id === 'string' && a.id ? a.id.slice(0, 40) : 'f' + i,
      at: Number.isInteger(a.at) && a.at! >= 0 && a.at! < 1440 ? a.at! : 290,
      on: a.on !== false,
      days: Array.isArray(a.days) ? a.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [],
      label: String(a.label ?? '').slice(0, 60),
      tone: cleanTone(a.tone),
      vibrate: a.vibrate !== false,
      snooze: [0, 3, 5, 10].includes(Number(a.snooze)) ? Number(a.snooze) : 5,
    }));
  const jj = (j.jamaat ?? {}) as Partial<JamaatCfg>;
  const jamaat: JamaatCfg = {
    on: jj.on === true,
    before: [0, 5, 10, 15, 20].includes(Number(jj.before)) ? Number(jj.before) : 10,
    waqt: [0, 1, 2, 3, 4].map((i) => (Array.isArray(jj.waqt) ? jj.waqt[i] !== false : true)),
    tone: cleanTone(jj.tone),
    vibrate: jj.vibrate !== false,
  };
  return { fajr: fajr.sort((a, b) => a.at - b.at), jamaat };
}

export function useAlarms() {
  const doc = useDoc(KEY);
  const { saveDoc } = useStore();
  const state = useMemo(() => parseAlarms(doc), [doc]);
  const save = useCallback((next: AlarmState) => saveDoc(KEY, { json: JSON.stringify(next) }), [saveDoc]);
  return { ...state, save };
}

export const newAlarmId = () => 'f' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);

/** ওয়াক্তের নামের সম্বন্ধ পদ: ফজরের … এশার */
export const WAQT_OF = ['ফজরের', 'যোহরের', 'আসরের', 'মাগরিবের', 'এশার'];

const mask = (days: number[]) => days.reduce((m, d) => m | (1 << d), 0);

/** পরের বাজার সময় (মিলিসেকেন্ড) */
export function nextFire(a: Pick<FajrAlarm, 'at' | 'days'>, now = new Date()): Date {
  const d = new Date(now);
  d.setSeconds(0, 0);
  d.setHours(Math.floor(a.at / 60), a.at % 60);
  for (let i = 0; i < 8; i++) {
    if ((!a.days.length || a.days.includes(d.getDay())) && d.getTime() > now.getTime()) return d;
    d.setDate(d.getDate() + 1);
  }
  return d;
}

/** "কাল ভোর ৪:৫০ · আর ১০ ঘণ্টা ২০ মিনিট" */
export function nextAlarmText(list: FajrAlarm[], now = new Date()): string {
  if (!list.length) return '';
  const next = list.map((a) => nextFire(a, now)).sort((x, y) => x.getTime() - y.getTime())[0];
  const mins = Math.round((next.getTime() - now.getTime()) / 60000);
  const day = next.getDate() === now.getDate() ? 'আজ' : 'কাল';
  const left = mins >= 60 ? bn(Math.floor(mins / 60)) + ' ঘণ্টা ' + bn(mins % 60) + ' মিনিট' : bn(mins) + ' মিনিট';
  return day + ' ' + timeText(next.getHours() * 60 + next.getMinutes()) + ' · আর ' + left;
}

export const DAY_SHORT = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
export function daysText(days: number[]): string {
  if (!days.length || days.length === 7) return 'প্রতিদিন';
  return [6, 0, 1, 2, 3, 4, 5].filter((d) => days.includes(d)).map((d) => DAY_SHORT[d]).join(', ');
}

/** নেটিভ অ্যালার্মের তালিকা (শুধু চালুগুলো) */
function buildNative(state: AlarmState, namaz: Doc | undefined) {
  const out: Record<string, unknown>[] = [];
  for (const a of state.fajr) {
    if (!a.on) continue;
    out.push({
      id: a.id,
      at: a.at,
      days: mask(a.days),
      title: a.label || 'ফজরের অ্যালার্ম',
      body: 'আস-সালাতু খাইরুম মিনান নাউম — ঘুমের চেয়ে নামাজ উত্তম। উঠে চেক-ইন করুন।',
      tone: a.tone.uri,
      vibrate: a.vibrate,
      ringSec: 300,
      snoozeMin: a.snooze,
      kind: 'fajr',
    });
  }
  const j = state.jamaat;
  if (j.on) {
    for (let i = 0; i < 5; i++) {
      if (!j.waqt[i]) continue;
      const start = waqtRange(namaz ?? {}, i)[0];
      const at = (start - j.before + 1440) % 1440;
      out.push({
        id: 'jamaat-' + i,
        at,
        days: 0,
        title: WAQT_OF[i] + ' জামাত' + (j.before ? ' ' + bn(j.before) + ' মিনিট পরে' : ' এখন'),
        body: WAQT_OF[i] + ' জামাত ' + timeText(start) + '-এ। ওযু করে মসজিদের দিকে রওনা দিন।',
        tone: j.tone.uri,
        vibrate: j.vibrate,
        ringSec: 60,
        snoozeMin: 0,
        kind: 'jamaat',
      });
    }
  }
  return out;
}

let lastSig = '';
/** অ্যালার্মগুলো ফোনে বসানো (বদল থাকলে) */
export async function syncAlarms(state: AlarmState, namaz: Doc | undefined, force = false): Promise<void> {
  const list = buildNative(state, namaz);
  const sig = JSON.stringify(list);
  if (!force && sig === lastSig) return;
  lastSig = sig;
  if (native) {
    try {
      native.setAlarms(sig);
    } catch {
      lastSig = '';
    }
    return;
  }
  if (Platform.OS === 'web') return;
  // iOS: প্রতিদিনের সাধারণ নোটিফিকেশন (সপ্তাহের দিন বাছাই থাকলে সেই দিনগুলোয়)
  try {
    const old = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of old) if (n.identifier.startsWith('alarm-')) await Notifications.cancelScheduledNotificationAsync(n.identifier);
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return;
    for (const a of list) {
      const at = Number(a.at);
      const days = Number(a.days);
      const content = { title: String(a.title), body: String(a.body), sound: 'default', data: { action: a.kind === 'fajr' ? 'hero' : 'daily' } };
      if (!days) {
        await Notifications.scheduleNotificationAsync({ identifier: 'alarm-' + a.id, content, trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: Math.floor(at / 60), minute: at % 60 } });
      } else {
        for (let d = 0; d < 7; d++) {
          if (!((days >> d) & 1)) continue;
          await Notifications.scheduleNotificationAsync({
            identifier: 'alarm-' + a.id + '-' + d,
            content,
            trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: d + 1, hour: Math.floor(at / 60), minute: at % 60 },
          });
        }
      }
    }
  } catch {
    lastSig = '';
  }
}

export const canExact = () => (native ? native.canExact() : true);
export const openExactSettings = () => native?.openExactSettings();
export const stopRinging = () => native?.stop();
export const previewTone = (t: Tone) => native?.preview(t.uri || null);
export const stopPreview = () => native?.stopPreview();

/** ফোনের রিংটোনের তালিকা থেকে বাছাই */
export async function pickSystemTone(current: Tone): Promise<Tone | null> {
  if (!native) return null;
  const r = await native.pickRingtone(current.kind === 'system' ? current.uri : null);
  return r ? { kind: 'system', uri: r.uri, name: r.name } : null;
}

/** নিজের অডিও ফাইল (অ্যাপের ভেতরে কপি হয়ে থাকে) */
export async function pickCustomTone(): Promise<Tone | null> {
  if (!native) return null;
  const r = await native.pickAudio();
  return r ? { kind: 'custom', uri: r.uri, name: r.name } : null;
}

/** আর কোথাও ব্যবহার না হলে নিজের তোলা রিংটোনের ফাইল মুছে ফেলা */
export function cleanupTones(prev: AlarmState, next: AlarmState) {
  if (!native) return;
  const used = new Set([...next.fajr.map((a) => a.tone.uri), next.jamaat.tone.uri]);
  const old = new Set([...prev.fajr.map((a) => a.tone.uri), prev.jamaat.tone.uri]);
  for (const u of old) if (u.startsWith('file://') && !used.has(u)) native.deleteTone(u);
}
