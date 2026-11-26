import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';

import { C, F } from './theme';

/**
 * অ্যাপ যেন কোনো ভুলে পুরো বন্ধ না হয়ে যায়:
 * - পর্দা আঁকতে ভুল হলে (ErrorBoundary) সেই অংশে "আবার চেষ্টা করুন" পাতা দেখায়, অ্যাপ চলতে থাকে।
 * - অন্য কোনো মারাত্মক ভুলে অ্যাপ বন্ধ হলে ভুলের বিবরণ ফোনে লিখে রাখে; পরের বার খুললে দেখায়,
 *   যাতে কপি করে ডেভেলপারকে পাঠানো যায়। বিবরণে কোনো ব্যক্তিগত তথ্য থাকে না — শুধু ভুলের বার্তা ও কোডের জায়গা।
 */
const KEY = 'last_crash';
export type CrashInfo = { at: number; where: string; message: string; stack: string };

const clean = (e: unknown, where: string): CrashInfo => {
  const err = e instanceof Error ? e : new Error(typeof e === 'string' ? e : 'অজানা ভুল');
  return { at: Date.now(), where, message: String(err.message || err.name).slice(0, 300), stack: String(err.stack ?? '').split('\n').slice(0, 12).join('\n').slice(0, 1500) };
};

export async function recordCrash(e: unknown, where: string): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(clean(e, where)));
  } catch {
    // লেখা না গেলেও কিছু করার নেই
  }
}

/** আগের বার অ্যাপ বন্ধ হওয়ার কারণ (একবার পড়লেই মুছে যায়) */
export async function takeLastCrash(): Promise<CrashInfo | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    await AsyncStorage.removeItem(KEY);
    const j = JSON.parse(raw);
    return j && typeof j.message === 'string' ? j : null;
  } catch {
    return null;
  }
}

export const crashText = (c: CrashInfo) =>
  `ব্যক্তিগত রিপোর্ট — ভুলের বিবরণ\nসময়: ${new Date(c.at).toISOString()}\nজায়গা: ${c.where}\nবার্তা: ${c.message}\n${c.stack}`;

/** মারাত্মক JS ভুল অ্যাপ বন্ধ করার আগে লিখে রাখে (একবারই বসে) */
let installed = false;
export function installCrashRecorder(): void {
  if (installed) return;
  installed = true;
  const EU = (globalThis as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } }).ErrorUtils;
  if (!EU) return;
  const prev = EU.getGlobalHandler();
  EU.setGlobalHandler((e, fatal) => {
    if (fatal) recordCrash(e, 'global');
    prev(e, fatal);
  });
}

type Props = { children: React.ReactNode; where: string; onBack?: () => void; full?: boolean };
type State = { error: CrashInfo | null; copied: boolean };

/** এর ভেতরের কোনো পাতা আঁকতে ভুল হলে পুরো অ্যাপ বন্ধ না হয়ে এখানে সামলানো হয় */
export class Boundary extends React.Component<Props, State> {
  state: State = { error: null, copied: false };

  static getDerivedStateFromError(e: unknown): Partial<State> {
    return { error: clean(e, 'render') };
  }

  render() {
    const { error, copied } = this.state;
    if (!error) return this.props.children;
    return (
      <View style={[st.wrap, this.props.full && { paddingTop: 72 }]}>
        <ScrollView contentContainerStyle={st.body}>
          <View style={st.badge}>
            <Text style={st.badgeText}>!</Text>
          </View>
          <Text style={st.title}>এই পাতাটি খুলতে সমস্যা হয়েছে</Text>
          <Text style={st.text}>আপনার কোনো তথ্য হারায়নি। আবার চেষ্টা করুন; না হলে নিচের বিবরণ কপি করে ডেভেলপারকে পাঠান।</Text>
          <View style={st.box}>
            <Text style={st.code} selectable numberOfLines={8}>
              {error.message}
            </Text>
          </View>
          <Pressable style={st.primary} onPress={() => this.setState({ error: null, copied: false })} accessibilityRole="button">
            <Text style={st.primaryText}>আবার চেষ্টা করুন</Text>
          </Pressable>
          {this.props.onBack ? (
            <Pressable style={st.outline} onPress={() => { this.setState({ error: null }); this.props.onBack?.(); }} accessibilityRole="button">
              <Text style={st.outlineText}>ফিরে যান</Text>
            </Pressable>
          ) : null}
          <Pressable
            style={st.outline}
            onPress={() => {
              Clipboard.setStringAsync(crashText({ ...error, where: this.props.where })).catch(() => {});
              this.setState({ copied: true });
            }}
            accessibilityRole="button"
          >
            <Text style={st.outlineText}>{copied ? 'কপি হয়েছে ✓' : 'বিবরণ কপি করুন'}</Text>
          </Pressable>
        </ScrollView>
      </View>
    );
  }
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.ground },
  body: { padding: 24, gap: 14, alignItems: 'stretch', justifyContent: 'center', flexGrow: 1 },
  badge: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.amberBg, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 30, color: C.amberLine, fontWeight: '700' },
  title: { fontFamily: F.h7, fontSize: 20, color: C.navy, textAlign: 'center' },
  text: { fontFamily: F.b4, fontSize: 15, lineHeight: 23, color: C.muted, textAlign: 'center' },
  box: { backgroundColor: C.white, borderRadius: 14, borderWidth: 1, borderColor: C.line, padding: 12 },
  code: { fontSize: 12.5, color: C.navy2, fontFamily: undefined },
  primary: { backgroundColor: C.blue, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  primaryText: { fontFamily: F.h6, fontSize: 16, color: C.white },
  outline: { borderWidth: 1.5, borderColor: C.line, borderRadius: 14, paddingVertical: 12, alignItems: 'center', backgroundColor: C.white },
  outlineText: { fontFamily: F.h6, fontSize: 15, color: C.navy },
});
