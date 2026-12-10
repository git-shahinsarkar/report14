import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DAY_SHORT, DEFAULT_TONE, pickCustomTone, pickSystemTone, previewTone, realAlarms, stopPreview, Tone } from './alarm';
import { Icon, IconName } from './icons';
import { C, F } from './theme';
import { Dialog, s, useToast } from './ui';

/** রিংটোন বাছাইয়ের সারি: চাপ দিলে ফোনের টোন / ফোনের রিংটোন / নিজের অডিও ফাইল, আর শুনে দেখা */
export function ToneRow({ tone, onChange, label = 'রিংটোন' }: { tone: Tone; onChange: (t: Tone) => void; label?: string }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!open) {
      stopPreview();
      setPlaying(false);
    }
  }, [open]);
  useEffect(() => () => stopPreview(), []);

  const choose = async (kind: Tone['kind']) => {
    stopPreview();
    setPlaying(false);
    try {
      if (kind === 'default') {
        onChange(DEFAULT_TONE);
        setOpen(false);
        return;
      }
      const t = kind === 'system' ? await pickSystemTone(tone) : await pickCustomTone();
      if (t) {
        onChange(t);
        setOpen(false);
      }
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : 'ফাইলটি নেওয়া যায়নি');
    }
  };
  const opt = (kind: Tone['kind'], icon: IconName, title: string, sub: string) => {
    const on = tone.kind === kind;
    return (
      <Pressable key={kind} onPress={() => choose(kind)} accessibilityRole="button" accessibilityState={{ selected: on }} style={({ pressed }) => [st.opt, on && st.optOn, pressed && { opacity: 0.8 }]}>
        <View style={[st.optIcon, on && { backgroundColor: C.blue }]}>
          <Icon name={icon} size={18} width={2.1} color={on ? C.white : C.blue} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={st.optTitle}>{title}</Text>
          <Text style={s.muted} numberOfLines={1}>{on && kind !== 'default' ? tone.name : sub}</Text>
        </View>
        {on ? <Icon name="check" size={18} width={2.6} color={C.blue} /> : <Icon name="right" size={16} width={2.2} color={C.muted} />}
      </Pressable>
    );
  };
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={label + ': ' + tone.name} style={({ pressed }) => [st.row, pressed && { opacity: 0.8 }]}>
        <View style={st.optIcon}>
          <Icon name="bell" size={18} width={2.1} color={C.blue} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={st.optTitle}>{label}</Text>
          <Text style={s.muted} numberOfLines={1}>{tone.name}</Text>
        </View>
        <Text style={s.link}>বদলান</Text>
      </Pressable>
      <Dialog visible={open} onClose={() => setOpen(false)} title="রিংটোন">
        <View style={{ gap: 8 }}>
          {opt('default', 'bell', 'ফোনের অ্যালার্ম টোন', 'ফোনের সেটিংয়ে যেটা বাছা আছে')}
          {realAlarms ? opt('system', 'music', 'ফোনের রিংটোন থেকে', 'তালিকা থেকে একটি বেছে নিন') : null}
          {realAlarms ? opt('custom', 'upload', 'নিজের অডিও ফাইল', 'MP3 / M4A ইত্যাদি, সর্বোচ্চ ২০ MB') : null}
          {realAlarms ? (
            <Pressable
              onPress={() => {
                if (playing) {
                  stopPreview();
                  setPlaying(false);
                } else {
                  previewTone(tone);
                  setPlaying(true);
                  setTimeout(() => setPlaying(false), 12000);
                }
              }}
              accessibilityRole="button"
              style={({ pressed }) => [st.preview, pressed && { opacity: 0.8 }]}
            >
              <Icon name={playing ? 'stop' : 'play'} size={16} color={C.blue} />
              <Text style={s.link}>{playing ? 'থামান' : 'বাছাই করা টোন শুনে দেখুন'}</Text>
            </Pressable>
          ) : (
            <Text style={s.muted}>নিজের রিংটোন ও আসল অ্যালার্ম শুধু অ্যান্ড্রয়েড অ্যাপে চলে; এখানে সাধারণ নোটিফিকেশন আসবে।</Text>
          )}
        </View>
      </Dialog>
    </>
  );
}

/** সপ্তাহের দিন বাছাই (শনি থেকে শুক্র); কিছু না বাছলে প্রতিদিন */
export function DayPicker({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  const order = [6, 0, 1, 2, 3, 4, 5];
  const all = !days.length || days.length === 7;
  return (
    <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="radiogroup">
      {order.map((d) => {
        const on = all || days.includes(d);
        return (
          <Pressable
            key={d}
            onPress={() => {
              const base = all ? [0, 1, 2, 3, 4, 5, 6] : days;
              const next = base.includes(d) ? base.filter((x) => x !== d) : [...base, d];
              onChange(next.length === 7 ? [] : next.length ? next.sort() : base);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={DAY_SHORT[d]}
            style={[st.day, on && st.dayOn]}
          >
            <Text style={[st.dayText, on && { color: C.white }]} numberOfLines={1} adjustsFontSizeToFit>
              {DAY_SHORT[d]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: C.lineSoft, backgroundColor: C.white },
  optOn: { borderColor: C.blue, backgroundColor: C.sky100 },
  optIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  optTitle: { fontFamily: F.b6, fontSize: 15, color: C.navy, lineHeight: 21 },
  preview: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, marginTop: 4 },
  day: { flex: 1, height: 38, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.white, paddingHorizontal: 2 },
  dayOn: { backgroundColor: C.blue, borderColor: C.blue },
  dayText: { fontFamily: F.b6, fontSize: 12.5, color: C.navy2 },
});
