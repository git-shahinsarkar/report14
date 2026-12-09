import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from '../../icons';
import { useT } from '../../i18n';
import { C, F, R } from '../../theme';
import { Btn, Dialog, useToast } from '../../ui';
import { downloadAny, localAudio } from '../../deen/net';
import { DeenPrefs, RECITERS } from '../../deen/prefs';
import { audioUrls, Edition, loadChapter, loadEditions, PRON_SOURCE } from '../../deen/quran';
import { LANG_BN } from './QuranSettings';

export type RepeatMode = 'off' | 'one' | 'range' | 'surah';

const toNum = (x: string) => Number(x.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[^0-9]/g, ''));

/**
 * রিপিট বাছাইয়ের জানালা: এই আয়াত বারবার, নির্দিষ্ট আয়াত-রেঞ্জ বারবার, পুরো সূরা বারবার, অথবা রিপিট বন্ধ।
 */
export function RepeatDialog({
  visible,
  onClose,
  total,
  surahLabel,
  initial,
  onApply,
}: {
  visible: boolean;
  onClose: () => void;
  total: number;
  surahLabel: string;
  initial: { mode: RepeatMode; from: number; to: number };
  onApply: (mode: RepeatMode, from: number, to: number) => void;
}) {
  const t = useT();
  const [mode, setMode] = useState<RepeatMode>(initial.mode);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!visible) return;
    setMode(initial.mode);
    setFrom(t.n(initial.from));
    setTo(t.n(initial.to));
    setErr('');
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const ok = () => {
    if (mode === 'range') {
      const a = toNum(from);
      const b = toNum(to);
      if (!(a >= 1 && b >= 1 && a <= total && b <= total)) {
        setErr(t('আয়াত নম্বর ১ থেকে ' + t.n(total) + '-এর মধ্যে দিন', 'Ayah numbers must be between 1 and ' + total));
        return;
      }
      onApply('range', Math.min(a, b), Math.max(a, b));
    } else onApply(mode, 0, 0);
    onClose();
  };

  const opts: [RepeatMode, string][] = [
    ['one', t('এই আয়াতটি বার বার শুনুন', 'Repeat this ayah')],
    ['range', t('নির্দিষ্ট আয়াত রেঞ্জ নির্বাচন করে শুনুন', 'Repeat a range of ayahs')],
    ['surah', t('এই সূরাটি বার বার শুনুন', 'Repeat this surah')],
    ['off', t('রিপিট অপশনটি বন্ধ রাখুন', 'Turn repeat off')],
  ];
  return (
    <Dialog visible={visible} onClose={onClose} title={t('পুনরায় শোনার জন্য একটি অপশন নির্বাচন করুন', 'Choose how to repeat')}>
      <Text style={st.muted}>{surahLabel}</Text>
      {opts.map(([id, label]) => {
        const on = mode === id;
        return (
          <View key={id} style={[st.opt, on && st.optOn]}>
            <Pressable onPress={() => setMode(id)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={st.optRow}>
              <View style={[st.radio, on && st.radioOn]}>{on ? <View style={st.radioDot} /> : null}</View>
              <Text style={st.optText}>{label}</Text>
            </Pressable>
            {id === 'range' && on ? (
              <View style={{ gap: 6 }}>
                <View style={st.rangeRow}>
                  <TextInput value={from} onChangeText={setFrom} keyboardType="number-pad" placeholder={t('আয়াত নম্বর শুরু', 'From ayah')} placeholderTextColor={C.faint} style={st.input} accessibilityLabel={t('আয়াত নম্বর শুরু', 'From ayah')} maxLength={4} />
                  <TextInput value={to} onChangeText={setTo} keyboardType="number-pad" placeholder={t('আয়াত নম্বর শেষ', 'To ayah')} placeholderTextColor={C.faint} style={st.input} accessibilityLabel={t('আয়াত নম্বর শেষ', 'To ayah')} maxLength={4} />
                </View>
                {err ? <Text style={[st.muted, { color: C.red }]}>{err}</Text> : <Text style={st.muted}>{t('এই সূরায় মোট ' + t.n(total) + 'টি আয়াত', total + ' ayahs in this surah')}</Text>}
              </View>
            ) : null}
          </View>
        );
      })}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn kind="outline" title={t('বাতিল', 'Cancel')} onPress={onClose} style={{ flex: 1 }} />
        <Btn title={t('ঠিক আছে', 'OK')} onPress={ok} style={{ flex: 1 }} />
      </View>
    </Dialog>
  );
}

type Part = { s: number; from: number; to: number };

/**
 * সূরা (বা পারা) ডাউনলোড: আরবি, অনুবাদ (কোন অনুবাদকের), উচ্চারণ আর তিলাওয়াত (কার) — যেটি যেটি চাই।
 * নামানো জিনিস ফোনে থাকে, পরে ইন্টারনেট ছাড়াই খোলে ও বাজে।
 */
export function DownloadDialog({ visible, onClose, parts, title, prefs }: { visible: boolean; onClose: () => void; parts: Part[]; title: string; prefs: DeenPrefs }) {
  const t = useT();
  const toast = useToast();
  const [wantAr, setWantAr] = useState(true);
  const [wantTr, setWantTr] = useState(true);
  const [wantPr, setWantPr] = useState(prefs.showPr);
  const [wantAudio, setWantAudio] = useState(true);
  const [tr, setTr] = useState(prefs.tr);
  const [rec, setRec] = useState(prefs.reciter);
  const [eds, setEds] = useState<Edition[] | null>(null);
  const [allTr, setAllTr] = useState(false);
  const [allRec, setAllRec] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const stop = useRef(false);

  useEffect(() => {
    if (!visible) return;
    setTr(prefs.tr);
    setRec(prefs.reciter);
    setWantPr(prefs.showPr);
    setDone(0);
    setTotal(0);
    loadEditions()
      .then(setEds)
      .catch(() => setEds([]));
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const cur = eds?.find((e) => e.name === prefs.tr);
  const sameLang = (eds ?? []).filter((e) => e.language === (cur?.language ?? (t.lang === 'en' ? 'English' : 'Bengali')));
  const trList = sameLang.length ? sameLang : [{ name: prefs.tr, author: prefs.tr } as Edition];
  const shownTr = allTr ? trList : trList.filter((e) => e.name === tr).concat(trList.filter((e) => e.name !== tr)).slice(0, 3);
  const shownRec = allRec ? RECITERS : RECITERS.filter((r) => r.id === rec).concat(RECITERS.filter((r) => r.id !== rec)).slice(0, 3);
  const ayahs = parts.reduce((n, p) => n + (p.to - p.from + 1), 0);
  const haveAudio = parts.reduce((n, p) => {
    let k = 0;
    for (let a = p.from; a <= p.to; a++) if (localAudio('quran', rec + '-' + p.s + '-' + a + '.mp3')) k++;
    return n + k;
  }, 0);
  const langName = (l: string) => (t.lang === 'bn' ? LANG_BN[l] ?? l : l);

  const start = async () => {
    if (!wantAr && !wantTr && !wantPr && !wantAudio) return;
    stop.current = false;
    setBusy(true);
    const jobs: (() => Promise<boolean>)[] = [];
    for (const p of parts) {
      if (wantAr) jobs.push(() => loadChapter(prefs.ar, p.s, true).then(() => true));
      if (wantTr) jobs.push(() => loadChapter(tr, p.s, true).then(() => true));
      if (wantPr && prefs.ar !== PRON_SOURCE) jobs.push(() => loadChapter(PRON_SOURCE, p.s, true).then(() => true));
      if (wantAudio) for (let a = p.from; a <= p.to; a++) {
        const name = rec + '-' + p.s + '-' + a + '.mp3';
        if (localAudio('quran', name)) continue;
        const s = p.s;
        jobs.push(() => downloadAny(audioUrls(rec, s, a), 'quran', name).then((x) => !!x));
      }
    }
    setTotal(jobs.length);
    setDone(0);
    let failed = 0;
    let n = 0;
    // একসাথে তিনটি করে
    const lanes = Array.from({ length: 3 }, async () => {
      while (!stop.current) {
        const job = jobs.shift();
        if (!job) break;
        const okJob = await job().catch(() => false);
        if (!okJob) failed++;
        n++;
        setDone(n);
      }
    });
    await Promise.all(lanes);
    setBusy(false);
    if (stop.current) toast(t('ডাউনলোড থামানো হলো', 'Download stopped'));
    else if (failed) toast(t.n(failed) + t('টি জিনিস নামানো যায়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন', ' items failed — check the connection and retry'));
    else {
      toast(t('ডাউনলোড হয়েছে — এখন ইন্টারনেট ছাড়াই চলবে', 'Downloaded — works offline now'));
      onClose();
    }
  };

  const Check = ({ on, label, sub, onPress }: { on: boolean; label: string; sub?: string; onPress: () => void }) => (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: busy }} style={[st.opt, st.optRow, on && st.optOn]}>
      <View style={[st.box, on && st.boxOn]}>{on ? <Icon name="check" size={15} color={C.white} width={2.6} /> : null}</View>
      <View style={{ flex: 1 }}>
        <Text style={st.optText}>{label}</Text>
        {sub ? <Text style={st.muted}>{sub}</Text> : null}
      </View>
    </Pressable>
  );

  return (
    <Dialog visible={visible} onClose={() => (busy ? (stop.current = true) : onClose())} title={t('ডাউনলোড: ', 'Download: ') + title}>
      <Text style={st.muted}>{t('কী কী ফোনে রাখবেন বেছে নিন', 'Choose what to keep on the phone')}</Text>
      <Check on={wantAr} onPress={() => setWantAr((v) => !v)} label={t('আরবি', 'Arabic')} />
      <Check on={wantTr} onPress={() => setWantTr((v) => !v)} label={(cur ? langName(cur.language) + ' ' : '') + t('অনুবাদ', 'translation')} />
      {wantTr ? (
        <View style={st.sub}>
          <Text style={st.h}>{t('কোন অনুবাদকের', 'Translator')}</Text>
          {!eds ? <ActivityIndicator color={C.blue} /> : null}
          {shownTr.map((e) => (
            <Pressable key={e.name} disabled={busy} onPress={() => setTr(e.name)} accessibilityRole="radio" accessibilityState={{ checked: e.name === tr }} style={[st.pick, e.name === tr && st.pickOn]}>
              <View style={[st.radio, e.name === tr && st.radioOn]}>{e.name === tr ? <View style={st.radioDot} /> : null}</View>
              <Text style={[st.pickText, { flex: 1 }]} numberOfLines={1}>{e.author}</Text>
              {e.ocr ? <Text style={st.ocr}>OCR</Text> : null}
            </Pressable>
          ))}
          {trList.length > 3 ? (
            <Pressable onPress={() => setAllTr((v) => !v)} accessibilityRole="button" hitSlop={6}>
              <Text style={st.link}>{allTr ? t('কম দেখান', 'Show fewer') : t('সব অনুবাদক (' + t.n(trList.length) + ')', 'All translators (' + trList.length + ')')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <Check on={wantPr} onPress={() => setWantPr((v) => !v)} label={t('বাংলা উচ্চারণ', 'Transliteration')} />
      <Check on={wantAudio} onPress={() => setWantAudio((v) => !v)} label={t('তিলাওয়াত (অডিও)', 'Recitation (audio)')} sub={t.n(ayahs) + t('টি আয়াত · ফোনে আছে ', ' ayahs · on phone ') + t.n(haveAudio)} />
      {wantAudio ? (
        <View style={st.sub}>
          <Text style={st.h}>{t('কার তিলাওয়াত', 'Reciter')}</Text>
          {shownRec.map((r) => (
            <Pressable key={r.id} disabled={busy} onPress={() => setRec(r.id)} accessibilityRole="radio" accessibilityState={{ checked: r.id === rec }} style={[st.pick, r.id === rec && st.pickOn]}>
              <View style={[st.radio, r.id === rec && st.radioOn]}>{r.id === rec ? <View style={st.radioDot} /> : null}</View>
              <Text style={[st.pickText, { flex: 1 }]} numberOfLines={1}>{t(r.bn, r.en)}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => setAllRec((v) => !v)} accessibilityRole="button" hitSlop={6}>
            <Text style={st.link}>{allRec ? t('কম দেখান', 'Show fewer') : t('সব ক্বারী (' + t.n(RECITERS.length) + ')', 'All reciters (' + RECITERS.length + ')')}</Text>
          </Pressable>
        </View>
      ) : null}
      {busy || done > 0 ? (
        <View style={{ gap: 6 }}>
          <View style={st.track}>
            <View style={[st.fill, { width: ((total ? Math.min(1, done / total) : 0) * 100 + '%') as `${number}%` }]} />
          </View>
          <Text style={st.muted}>{t.n(done) + ' / ' + t.n(total)}</Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn kind="outline" title={busy ? t('থামান', 'Stop') : t('বাতিল', 'Cancel')} onPress={() => (busy ? (stop.current = true) : onClose())} style={{ flex: 1 }} />
        <Btn title={t('ডাউনলোড', 'Download')} icon="download" loading={busy} disabled={busy || (!wantAr && !wantTr && !wantPr && !wantAudio)} onPress={start} style={{ flex: 1 }} />
      </View>
    </Dialog>
  );
}

/** উচ্চারণ যে স্বয়ংক্রিয়ভাবে বানানো, তার ছোট সতর্ক-ব্যাজ; চাপ দিলে ব্যাখ্যা */
export function PronBadge() {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={t('উচ্চারণ সম্পর্কে জানুন', 'About the transliteration')} hitSlop={6} style={st.badge}>
        <Icon name="info" size={14} color={C.blue} />
        <Text style={st.badgeText}>{t('উচ্চারণ সহায়িকা', 'Transliteration guide')}</Text>
      </Pressable>
      <Dialog visible={open} onClose={() => setOpen(false)} title={t('উচ্চারণ সম্পর্কে', 'About the transliteration')}>
        <Text style={st.p}>{t('উচ্চারণটি আরবি হরকত (যবর, যের, পেশ, তাশদীদ, তানবীন) আর আলিফ-লাম, ওয়াসল ও ইদগামের নিয়ম মেনে অ্যাপ নিজে তৈরি করে।', 'The transliteration is generated by the app from the Arabic vowel marks, following the rules of the definite article, joining (wasl) and assimilation (idgham).')}</Text>
        <Text style={st.p}>{t('আরবির কিছু শব্দ বাংলা হরফে হুবহু লেখা যায় না — যেমন ع, ق, ض, ط-এর উচ্চারণ। "-" চিহ্নের আগে স্বর একটু টেনে পড়ুন।', 'Some Arabic sounds cannot be written exactly in Latin letters. A long vowel is marked with a macron (ā, ī, ū).')}</Text>
        <Text style={[st.p, { fontFamily: F.b6 }]}>{t('শুদ্ধ তিলাওয়াতের জন্য অডিও শুনুন এবং কোনো উস্তাদের কাছে শিখুন — উচ্চারণ শুধু সহায়িকা।', 'Listen to the recitation and learn from a teacher for correct recitation — this is only a guide.')}</Text>
      </Dialog>
    </>
  );
}

const st = StyleSheet.create({
  muted: { fontFamily: F.b4, fontSize: 12.5, color: C.muted, lineHeight: 18 },
  p: { fontFamily: F.b4, fontSize: 14.5, lineHeight: 23, color: C.navy },
  h: { fontFamily: F.b6, fontSize: 13, color: C.muted },
  opt: { borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, gap: 10, backgroundColor: C.white },
  optOn: { borderColor: C.blue, backgroundColor: C.infoBg },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 28 },
  optText: { flex: 1, fontFamily: F.b6, fontSize: 14.5, color: C.navy, lineHeight: 21 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#9FB4C2', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: C.blue },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: C.blue },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: '#9FB4C2', alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: C.blue, borderColor: C.blue },
  rangeRow: { flexDirection: 'row', gap: 10, paddingLeft: 34 },
  // প্রস্থ ০ থেকে শুরু করে দুটো ঘর সমান ভাগে (ওয়েবে ঘর বাইরে ঠেলে না যায়)
  input: { flex: 1, width: 0, minWidth: 0, height: 46, borderRadius: 12, borderWidth: 1.2, borderColor: '#B7CFDB', backgroundColor: C.white, paddingHorizontal: 12, fontFamily: F.b4, fontSize: 15, color: C.navy },
  sub: { gap: 8, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: C.sky100, marginLeft: 12 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 10, minHeight: 44 },
  pickOn: { borderColor: C.blue, backgroundColor: C.infoBg },
  pickText: { fontFamily: F.b6, fontSize: 13.5, color: C.navy },
  ocr: { fontFamily: F.b6, fontSize: 11, color: C.amberText, backgroundColor: C.amberBg, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 2 },
  link: { fontFamily: F.b6, fontSize: 13, color: C.blue },
  track: { height: 6, borderRadius: 3, backgroundColor: C.lineSoft, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: C.blue },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.sky100, borderRadius: R.pill, paddingHorizontal: 10, minHeight: 28 },
  badgeText: { fontFamily: F.b6, fontSize: 12, color: C.blue },
});
