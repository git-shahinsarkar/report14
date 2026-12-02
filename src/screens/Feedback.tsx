import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from '../auth';
import { bn, dateKey, longDate } from '../bn';
import { Icon, IconName } from '../icons';
import { C, F } from '../theme';
import { APP_VERSION } from '../update';
import { Btn, Card, Notice, s, useToast } from '../ui';

/**
 * মতামত ও সমস্যা জানান: বাগ রিপোর্ট, নতুন ফিচারের অনুরোধ বা যেকোনো পরামর্শ।
 * পাঠানো সব লেখা অ্যাডমিন প্যানেলের "মতামত" অংশে যায়; অ্যাডমিন উত্তর লিখলে এখানে নিচে দেখা যায়।
 */
type Kind = 'bug' | 'feature' | 'idea';
const KINDS: { id: Kind; label: string; icon: IconName; hint: string; tint: string }[] = [
  { id: 'bug', label: 'সমস্যা / বাগ', icon: 'bolt', hint: 'কোন পাতায়, কী করতে গিয়ে, কী হলো — যত পরিষ্কার লিখবেন তত দ্রুত ঠিক হবে', tint: '#B91C1C' },
  { id: 'feature', label: 'নতুন ফিচার', icon: 'sparkle', hint: 'অ্যাপে নতুন কী যোগ হলে আপনার কাজে লাগবে?', tint: '#7C3AED' },
  { id: 'idea', label: 'পরামর্শ', icon: 'star', hint: 'কোন জিনিসটা আরও ভালো করা যায়?', tint: '#0A6A94' },
];
type Row = { id: string; kind: Kind; message: string; status: 'new' | 'seen' | 'done'; reply: string; created_at: string };
const STATUS: Record<Row['status'], { label: string; bg: string; ink: string }> = {
  new: { label: 'পাঠানো হয়েছে', bg: '#E1F4FC', ink: '#0A6A94' },
  seen: { label: 'দেখা হয়েছে', bg: '#FDEFD6', ink: '#6B3D00' },
  done: { label: 'সমাধান হয়েছে', bg: '#ECFDF3', ink: '#15803D' },
};

export function Feedback() {
  const toast = useToast();
  const [kind, setKind] = useState<Kind>('bug');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [mine, setMine] = useState<Row[] | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return setOnline(false);
    const { data } = await supabase.auth.getSession();
    if (!data.session) return setOnline(false);
    setOnline(true);
    const r = await supabase.rpc('feedback_mine');
    if (!r.error) setMine((r.data as Row[]) ?? []);
  }, []);
  useEffect(() => {
    load().catch(() => setOnline(false));
  }, [load]);

  const k = KINDS.find((x) => x.id === kind)!;
  const len = text.trim().length;
  const send = async () => {
    if (!supabase || len < 10) return;
    setBusy(true);
    setErr('');
    const { error } = await supabase.rpc('feedback_send', { p_kind: kind, p_message: text.trim().slice(0, 1500), p_version: APP_VERSION, p_platform: Platform.OS === 'ios' ? 'ios' : 'android' });
    setBusy(false);
    if (error) {
      setErr(/rate limit/.test(error.message) ? 'আজ অনেকবার পাঠানো হয়েছে। কাল আবার চেষ্টা করুন।' : /schema cache|does not exist|Could not find/.test(error.message) ? 'সার্ভার এখনো প্রস্তুত নয় (schema.sql চালানো বাকি)।' : 'পাঠানো যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।');
      return;
    }
    setText('');
    toast('ধন্যবাদ! আপনার লেখা পৌঁছে গেছে');
    load().catch(() => {});
  };

  if (online === false) {
    return <Notice tone="info" text="মতামত পাঠাতে আগে Google দিয়ে লগইন করুন (সেটিং → নিচে লগইন)।" />;
  }

  return (
    <>
      <Card>
        <Text style={st.lead}>কী জানাতে চান?</Text>
        <View style={st.kinds}>
          {KINDS.map((x) => {
            const on = x.id === kind;
            return (
              <Pressable key={x.id} onPress={() => setKind(x.id)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[st.kind, on && { borderColor: x.tint, backgroundColor: x.tint + '14' }]}>
                <View style={[st.kindIcon, { backgroundColor: on ? x.tint : C.ground }]}>
                  <Icon name={x.icon} size={18} width={2.2} color={on ? '#FFFFFF' : x.tint} />
                </View>
                <Text style={[st.kindText, on && { color: x.tint }]} numberOfLines={1}>{x.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={s.muted}>{k.hint}</Text>
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          maxLength={1500}
          placeholder="এখানে লিখুন…"
          placeholderTextColor={C.faint}
          style={st.box}
          accessibilityLabel="আপনার লেখা"
        />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={s.muted}>{len < 10 ? 'অন্তত ১০ অক্ষর' : ''}</Text>
          <Text style={s.muted}>{bn(text.length)}/{bn(1500)}</Text>
        </View>
        {err ? <Notice tone="error" text={err} /> : null}
        <Btn title="পাঠান" icon="send" onPress={send} loading={busy} disabled={len < 10 || online !== true} />
        <Text style={[s.muted, { textAlign: 'center' }]}>সাথে যাবে: অ্যাপের সংস্করণ {APP_VERSION} ও ফোনের ধরন</Text>
      </Card>

      <Text style={st.h}>আপনার পাঠানো</Text>
      {mine === null ? (
        <ActivityIndicator color={C.blue} />
      ) : mine.length === 0 ? (
        <Text style={s.muted}>এখনো কিছু পাঠানো হয়নি।</Text>
      ) : (
        mine.map((r) => {
          const kk = KINDS.find((x) => x.id === r.kind) ?? KINDS[2];
          const stt = STATUS[r.status] ?? STATUS.new;
          return (
            <Card key={r.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name={kk.icon} size={16} width={2.2} color={kk.tint} />
                <Text style={[st.kindText, { flex: 1, color: kk.tint }]}>{kk.label}</Text>
                <View style={[st.badge, { backgroundColor: stt.bg }]}>
                  <Text style={[st.badgeText, { color: stt.ink }]}>{stt.label}</Text>
                </View>
              </View>
              <Text style={st.msg}>{r.message}</Text>
              <Text style={s.muted}>{longDate(dateKey(new Date(r.created_at)))}</Text>
              {r.reply ? (
                <View style={st.reply}>
                  <Text style={[st.kindText, { color: C.blue }]}>অ্যাডমিনের উত্তর</Text>
                  <Text style={st.msg}>{r.reply}</Text>
                </View>
              ) : null}
            </Card>
          );
        })
      )}
    </>
  );
}

const st = StyleSheet.create({
  lead: { fontFamily: F.h6, fontSize: 17, color: C.navy },
  kinds: { flexDirection: 'row', gap: 8 },
  kind: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 4, borderRadius: 16, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white },
  kindIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  kindText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  box: { minHeight: 140, borderWidth: 1.2, borderColor: C.line, borderRadius: 14, padding: 12, fontFamily: F.b4, fontSize: 15, lineHeight: 23, color: C.navy, backgroundColor: C.white, textAlignVertical: 'top' },
  h: { fontFamily: F.h6, fontSize: 16, color: C.navy, marginTop: 4 },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  badgeText: { fontFamily: F.b6, fontSize: 12 },
  msg: { fontFamily: F.b4, fontSize: 14.5, lineHeight: 22, color: C.navy },
  reply: { gap: 4, padding: 10, borderRadius: 12, backgroundColor: C.infoBg, borderWidth: 1, borderColor: C.infoLine },
});
