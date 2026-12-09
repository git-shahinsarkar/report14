import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { audioNow, setAutoDownload } from '../../audio';
import { Icon } from '../../icons';
import { useT } from '../../i18n';
import { C, F, R } from '../../theme';
import { Btn, Dialog, Stepper } from '../../ui';
import { AR_EDITIONS, DeenPrefs, PrefPatch, RECITERS, trKey } from '../../deen/prefs';
import { ARABIC_FONTS, loadArabicFont } from '../../deen/fonts';
import { syncDeenNotifications } from '../../deen/notify';
import { clearCache, prettySize, usage } from '../../deen/net';
import { Edition, loadEditions } from '../../deen/quran';
import { OcrBadge } from './parts';

/** ভাষার নাম বাংলায় (বাকিগুলো ইংরেজিতেই থাকে) */
export const LANG_BN: Record<string, string> = {
  Bengali: 'বাংলা',
  English: 'ইংরেজি',
  Arabic: 'আরবি',
  Urdu: 'উর্দু',
  Hindi: 'হিন্দি',
  Assamese: 'অসমিয়া',
  Indonesian: 'ইন্দোনেশীয়',
  Malay: 'মালয়',
  Turkish: 'তুর্কি',
  Persian: 'ফারসি',
  French: 'ফরাসি',
  German: 'জার্মান',
  Spanish: 'স্প্যানিশ',
  Chinese: 'চীনা',
  Tamil: 'তামিল',
  Nepali: 'নেপালি',
};

type Props = {
  visible: boolean;
  onClose: () => void;
  prefs: DeenPrefs;
  setPrefs: (p: PrefPatch) => Promise<void>;
};

/**
 * কুরআনের সেটিং: অনুবাদের ভাষা ও অনুবাদক (fawazahmed0/quran-api-এর সব অনুবাদ), আরবি লিপি,
 * পড়ার ধরন, লেখার মাপ, দৈনিক লক্ষ্য, তিলাওয়াতকারী, আর অটো ডাউনলোড (চালু/বন্ধ ও জায়গা খালি করা)।
 */
export function QuranSettings({ visible, onClose, prefs, setPrefs }: Props) {
  const t = useT();
  const [eds, setEds] = useState<Edition[] | null>(null);
  const [err, setErr] = useState(false);
  const [lang, setLang] = useState<string | null>(null);
  const [allLangs, setAllLangs] = useState(false);
  const [used, setUsed] = useState(0);

  useEffect(() => {
    if (!visible) return;
    setErr(false);
    loadEditions()
      .then((e) => setEds(e))
      .catch(() => setErr(true));
    setUsed(usage(['quran', 'audio-quran']));
  }, [visible]);

  const current = eds?.find((e) => e.name === prefs.tr);
  const langs = useMemo(() => {
    if (!eds) return [];
    const set = new Map<string, number>();
    for (const e of eds) if (e.language !== 'Arabic') set.set(e.language, (set.get(e.language) ?? 0) + 1);
    const first = ['Bengali', 'English', 'Urdu', 'Hindi', 'Assamese'];
    return [...set.keys()].sort((a, b) => {
      const ia = first.indexOf(a);
      const ib = first.indexOf(b);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      return a.localeCompare(b);
    });
  }, [eds]);
  const shownLang = lang ?? current?.language ?? (t.lang === 'en' ? 'English' : 'Bengali');
  const list = (eds ?? []).filter((e) => e.language === shownLang);
  const langName = (l: string) => (t.lang === 'bn' ? LANG_BN[l] ?? l : l);

  return (
    <Dialog visible={visible} onClose={onClose} title={t('কুরআনের সেটিং', 'Quran settings')}>
      <Text style={st.h}>{t('অনুবাদের ভাষা', 'Translation language')}</Text>
      {err ? <Text style={st.muted}>{t('ইন্টারনেট সংযোগ লাগবে — অনুবাদের তালিকা আনা গেল না।', 'Internet needed — could not load the list of translations.')}</Text> : null}
      {!eds && !err ? <ActivityIndicator color={C.blue} /> : null}
      {eds ? (
        <View style={st.wrap}>
          {(allLangs ? langs : langs.slice(0, 6)).map((l) => (
            <Pressable key={l} onPress={() => setLang(l)} accessibilityRole="radio" accessibilityState={{ checked: l === shownLang }} style={[st.chip, l === shownLang && st.chipOn]}>
              <Text style={[st.chipText, l === shownLang && { color: C.white }]}>{langName(l)}</Text>
            </Pressable>
          ))}
          {langs.length > 6 ? (
            <Pressable onPress={() => setAllLangs((v) => !v)} accessibilityRole="button" style={[st.chip, { borderStyle: 'dashed' }]}>
              <Text style={st.chipText}>{allLangs ? t('কম দেখান', 'Show fewer') : t('সব ভাষা (' + t.n(langs.length) + ')', 'All languages (' + langs.length + ')')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {eds ? <Text style={st.h}>{t('অনুবাদ', 'Translation')}</Text> : null}
      {list.map((e) => {
        const on = e.name === prefs.tr;
        return (
          <Pressable key={e.name} onPress={() => setPrefs({ [trKey(t.lang)]: e.name })} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[st.ed, on && st.edOn]}>
            <View style={[st.radio, on && st.radioOn]}>{on ? <View style={st.radioDot} /> : null}</View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={st.edName}>{e.author}</Text>
              {e.source ? <Text style={st.muted} numberOfLines={1}>{t('উৎস: ', 'Source: ')}{e.source.replace(/^https?:\/\//, '').replace(/\/$/, '')}</Text> : null}
            </View>
            {e.ocr ? <OcrBadge compact /> : null}
          </Pressable>
        );
      })}
      {current?.ocr ? <OcrBadge /> : null}

      <Text style={st.h}>{t('আরবি লিপি', 'Arabic script')}</Text>
      {AR_EDITIONS.map((a) => {
        const on = a.id === prefs.ar;
        return (
          <Pressable key={a.id} onPress={() => setPrefs({ ar: a.id })} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[st.ed, on && st.edOn]}>
            <View style={[st.radio, on && st.radioOn]}>{on ? <View style={st.radioDot} /> : null}</View>
            <Text style={[st.edName, { flex: 1 }]}>{t(a.bn, a.en)}</Text>
          </Pressable>
        );
      })}

      <Text style={st.h}>{t('আরবি ফন্ট', 'Arabic font')}</Text>
      {ARABIC_FONTS.map((f) => {
        const on = f.id === prefs.font;
        return (
          <Pressable
            key={f.id}
            onPress={() => {
              loadArabicFont(f.id);
              setPrefs({ font: f.id });
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={[st.ed, on && st.edOn]}
          >
            <View style={[st.radio, on && st.radioOn]}>{on ? <View style={st.radioDot} /> : null}</View>
            <Text style={[st.edName, { flex: 1 }]}>{t(f.bn, f.en)}</Text>
          </Pressable>
        );
      })}

      <Text style={st.h}>{t('পড়ার পাতায় দেখাবে', 'Show while reading')}</Text>
      <View style={st.wrap}>
        {([['sar', prefs.showAr, t('আরবি', 'Arabic')], ['str', prefs.showTr, t('অনুবাদ', 'Translation')], ['spr', prefs.showPr, t('বাংলা উচ্চারণ', 'Transliteration')]] as const).map(([key, on, label]) => (
          <Pressable
            key={key}
            onPress={() => {
              const next = { sar: prefs.showAr, str: prefs.showTr, spr: prefs.showPr, [key]: !on };
              if (!next.sar && !next.str && !next.spr) return;
              setPrefs(next);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            style={[st.chip, on && st.chipOn, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}
          >
            {on ? <Icon name="check" size={14} color={C.white} width={2.6} /> : null}
            <Text style={[st.chipText, on && { color: C.white }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Stepper label={t('আরবি লেখার মাপ', 'Arabic text size')} value={prefs.size} step={2} onChange={(v) => setPrefs({ size: Math.max(18, Math.min(44, v)) })} />
      <Stepper label={t('দৈনিক লক্ষ্য (আয়াত)', 'Daily goal (ayahs)')} value={prefs.goal} step={5} onChange={(v) => setPrefs({ goal: Math.max(1, Math.min(1000, v)) })} />

      <Text style={st.h}>{t('তিলাওয়াত (ক্বারী)', 'Recitation (reciter)')}</Text>
      {RECITERS.map((r) => {
        const on = r.id === prefs.reciter;
        return (
          <Pressable key={r.id} onPress={() => setPrefs({ reciter: r.id })} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[st.ed, on && st.edOn]}>
            <View style={[st.radio, on && st.radioOn]}>{on ? <View style={st.radioDot} /> : null}</View>
            <Text style={[st.edName, { flex: 1 }]}>{t(r.bn, r.en)}</Text>
            {on ? <Icon name="headphones" size={18} color={C.blue} /> : null}
          </Pressable>
        );
      })}
      <Text style={st.muted}>{t('অডিও: Islamic Network CDN (EveryAyah)', 'Audio: Islamic Network CDN (EveryAyah)')}</Text>

      <Text style={st.h}>{t('নোটিফিকেশন', 'Notifications')}</Text>
      <View style={st.autoRow}>
        <View style={{ flex: 1 }}>
          <Text style={st.edName}>{t('আজকের কুরআন', "Today's Quran")}</Text>
          <Text style={st.muted}>{t('প্রতিদিন সকাল ৭টায় একটি আয়াত, চাপ দিলে সরাসরি সেই আয়াতে', 'One ayah every day at 7 am; tap to open it')}</Text>
        </View>
        <Switch value={prefs.nq} onValueChange={(v) => { setPrefs({ nq: v }).then(() => v && syncDeenNotifications({ force: true, ask: true })); }} trackColor={{ true: C.blue, false: C.line }} thumbColor={C.white} accessibilityLabel={t('আজকের কুরআন নোটিফিকেশন', "Today's Quran notification")} />
      </View>

      <Text style={st.h}>{t('অফলাইন', 'Offline')}</Text>
      <View style={st.autoRow}>
        <View style={{ flex: 1 }}>
          <Text style={st.edName}>{t('অটো ডাউনলোড', 'Auto download')}</Text>
          <Text style={st.muted}>{t('যে সূরা পড়বেন বা শুনবেন তা ফোনে থেকে যাবে, পরে ইন্টারনেট ছাড়াই চলবে', 'Surahs you read or listen to stay on the phone and work without internet later')}</Text>
        </View>
        <Switch
          value={prefs.auto}
          onValueChange={(v) => {
            setAutoDownload(v);
            setPrefs({ auto: v });
          }}
          trackColor={{ true: C.blue, false: C.line }}
          thumbColor={C.white}
          accessibilityLabel={t('অটো ডাউনলোড', 'Auto download')}
        />
      </View>
      <Text style={st.muted}>{t('ফোনে জায়গা নিচ্ছে: ', 'Space used: ')}{prettySize(used, t.lang)}</Text>
      <Btn
        kind="outline"
        size="sm"
        icon="trash"
        title={t('ডাউনলোড করা কুরআন মুছুন', 'Delete downloaded Quran')}
        disabled={used === 0 || audioNow().queue[audioNow().index]?.kind === 'quran'}
        onPress={() => {
          clearCache(['quran-', 'audio-quran']);
          setUsed(usage(['quran', 'audio-quran']));
        }}
      />
      <Text style={[st.muted, { marginTop: 6 }]}>{t('লেখা ও অনুবাদ: fawazahmed0/quran-api (', 'Text & translations: fawazahmed0/quran-api (')}{current?.author ?? prefs.tr}{')'}</Text>
    </Dialog>
  );
}

const st = StyleSheet.create({
  h: { fontFamily: F.h6, fontSize: 15.5, color: C.navy, marginTop: 6 },
  muted: { fontFamily: F.b4, fontSize: 12.5, color: C.muted, lineHeight: 18 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 38, paddingHorizontal: 14, borderRadius: R.pill, borderWidth: 1.5, borderColor: '#9DBDCD', backgroundColor: C.white, justifyContent: 'center' },
  chipOn: { backgroundColor: C.blue, borderColor: C.blue },
  chipText: { fontFamily: F.b6, fontSize: 13.5, color: C.navy },
  ed: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, minHeight: 48 },
  edOn: { borderColor: C.blue, backgroundColor: C.infoBg },
  edName: { fontFamily: F.b6, fontSize: 14, color: C.navy, lineHeight: 20 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#9FB4C2', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: C.blue },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.blue },
  autoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
