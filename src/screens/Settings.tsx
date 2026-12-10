import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { File, Paths } from 'expo-file-system';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authConfigured, currentUser, googleLogin, signOut } from '../auth';
import { bn, dateKey, longDate } from '../bn';
import { loggedIn, pushProfile, useOnForeground } from '../cloud';
import { DRIVE_BACKUP } from '../config';
import { autoState, AutoState, backupNow, backupTime, driveReady, lastBackup, restoreNow, setAuto as setAutoBackup, setBackupMinute, syncAutoBackup, testDrive } from '../drive';
import { TimeWheel } from '../timewheel';
import { PROFILE_FIELDS } from '../forms';
import { Icon } from '../icons';
import { BRAND, PentagonBackdrop } from '../pentagon';
import { useLock } from '../lock';
import { LOGOS, useLogoId, useSetLogo } from '../logo';
import { SettingsSection, useNav } from '../nav';
import { useDeenPrefs } from '../deen/prefs';
import { syncDeenNotifications } from '../deen/notify';
import { SIGN_FONTS, useIdentity, useMySign, useSigns } from '../sign';
import { Doc, PROFILE_KEY, useDoc, useStore } from '../store';
import { C, F } from '../theme';
import { keep } from '../palette';
import { Btn, Card, Dialog, FieldGrid, Group, Header, Notice, Rise, Row, s, SignText, THEMES, useSaved, useSetTheme, useThemeId } from '../ui';
import { APP_VERSION, UpdateBody, useUpdate } from '../update';
import { Feedback } from './Feedback';
import { useNavT, useSetLang, useT } from '../i18n';

const TITLES: Record<SettingsSection, string> = {
  profile: 'প্রোফাইল সম্পাদনা',
  sign: 'আমার সিগনেচার',
  logo: 'অ্যাপের লোগো',
  theme: 'থিম',
  backup: 'Google Drive ব্যাকআপ',
  signers: 'যাঁরা সিগনেচার দিয়েছেন',
  update: 'অ্যাপ আপডেট',
  feedback: 'মতামত ও সমস্যা জানান',
};
const TITLES_EN: Record<SettingsSection, string> = {
  profile: 'Edit profile',
  sign: 'My signature',
  logo: 'App logo',
  theme: 'Theme',
  backup: 'Google Drive backup',
  signers: 'People who signed',
  update: 'App update',
  feedback: 'Feedback & problems',
};

/** তারিখ ও সময়, যেমন "১৬ নভেম্বর ২০২৬, ২২:৩০" */
function stamp(ms: number): string {
  const d = new Date(ms);
  const two = (n: number) => (n < 10 ? '0' + n : '' + n);
  return longDate(dateKey(d)) + ', ' + bn(two(d.getHours()) + ':' + two(d.getMinutes()));
}

/** সেটিং: section না দিলে মূল তালিকা, দিলে সেই অংশের পাতা */
export default function Settings({ section }: { section?: SettingsSection }) {
  const nav = useNav();
  const nt = useNavT();
  const insets = useSafeAreaInsets();
  const pad = { paddingBottom: Math.max(insets.bottom, 16) + 8 };
  return (
    <View style={s.screen}>
      <Header title={section ? (nt.lang === 'en' ? TITLES_EN[section] : TITLES[section]) : nt('সেটিং', 'Settings')} onBack={nav.back} />
      <Rise>
        <ScrollView contentContainerStyle={[s.body, pad]} keyboardShouldPersistTaps="handled">
          {section === 'profile' ? <ProfileForm /> : section === 'sign' ? <SignForm /> : section === 'logo' ? <LogoPicker /> : section === 'theme' ? <ThemePicker /> : section === 'backup' ? <Backup /> : section === 'signers' ? <Signers /> : section === 'update' ? <UpdatePage /> : section === 'feedback' ? <Feedback /> : <Menu />}
        </ScrollView>
      </Rise>
    </View>
  );
}

function Menu() {
  return (
    <>
      <ProfileHero />
      <SettingsList />
    </>
  );
}

/** ওপরের প্রোফাইল কার্ড: ছবি, নাম, দায়িত্ব, ই-মেইল ও পরিচয় কোড; চাপলে প্রোফাইল সম্পাদনা */
export function ProfileHero() {
  const nav = useNav();
  const p = useDoc(PROFILE_KEY) ?? {};
  const code = useIdentity();
  const [email, setEmail] = useState('');
  useEffect(() => {
    currentUser().then((u) => setEmail(u?.email ?? ''));
  }, []);
  const sub = [p.rank, p.duty, p.branch].filter(Boolean).join(' · ');
  const facts = [p.inst, p.dept, p.year ? (/বর্ষ|year/i.test(p.year) ? p.year : p.year + ' বর্ষ') : ''].map((x) => (x ?? '').trim()).filter((x) => x !== '');
  const [qr, setQr] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <>
    <View style={st.hero}>
      <PentagonBackdrop />
      {/* সম্পাদনার বোতাম কোণে ভাসমান — নাম তার পাশ ঘেঁষে এক লাইনে, বাকি লেখা বোতামের নিচ দিয়ে পুরো চওড়ায় */}
      <Pressable onPress={() => nav.go({ name: 'settings', section: 'profile' })} accessibilityRole="button" accessibilityLabel="প্রোফাইল সম্পাদনা" hitSlop={6} style={({ pressed }) => [st.heroEdit, pressed && { opacity: 0.8 }]}>
        <Icon name="pen" size={16} width={2.2} color={BRAND.ink} />
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Pressable onPress={() => nav.go({ name: 'settings', section: 'profile' })} accessibilityRole="button" accessibilityLabel="প্রোফাইলের ছবি বদলান" style={st.heroRing}>
          <View style={st.heroAvatar}>
            {p.photo ? <Image source={{ uri: p.photo }} accessibilityLabel="প্রোফাইলের ছবি" style={st.heroPhoto} /> : <Icon name="user" size={32} color={BRAND.sub} />}
          </View>
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, gap: 2, paddingTop: 2 }}>
          <Text style={[st.heroName, { marginRight: 40 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>{p.name || 'নাম লেখা হয়নি'}</Text>
          {sub ? <Text style={st.heroSub} numberOfLines={2}>{sub}</Text> : null}
          {email ? <Text style={st.heroMail} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{email}</Text> : null}
        </View>
      </View>
      {facts.length ? (
        <View style={st.heroChips}>
          {facts.map((f, i) => (
            <View key={i} style={st.heroChip}>
              <Text style={st.heroChipText} numberOfLines={1}>{f}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <Pressable onPress={() => code && setQr(true)} accessibilityRole="button" accessibilityLabel="পরিচয় কোডের QR দেখুন" style={({ pressed }) => [st.codeRow, pressed && { opacity: 0.85 }]}>
        <View style={{ flex: 1 }}>
          <Text style={st.codeLabel} numberOfLines={1}>{email ? 'স্থায়ী পরিচয় কোড · চাপলে QR' : 'পরিচয় কোড (লগইন ছাড়া, এই ফোনের)'}</Text>
          <Text style={st.code} numberOfLines={1} adjustsFontSizeToFit>{code ?? '…'}</Text>
        </View>
        <View style={st.qrChip}>
          <Icon name="qr" size={24} color={BRAND.navy} width={2} />
        </View>
      </Pressable>
    </View>
    <Dialog visible={qr} onClose={() => { setQr(false); setCopied(false); }} title="আমার পরিচয় কোড">
      <View style={{ alignItems: 'center', gap: 12 }}>
        <View style={st.qrBox} accessible accessibilityLabel="পরিচয় কোডের QR">
          {code ? <QRCode value={'RPT-ID:' + code} size={210} color={keep('#0B2434')} backgroundColor={keep('#FFFFFF')} quietZone={10} /> : null}
        </View>
        <Text style={st.qrName}>{p.name || ''}</Text>
        <Text style={st.qrCode}>{code ?? ''}</Text>
        <Text style={[s.muted, { textAlign: 'center' }]}>দায়িত্বশীল এই QR স্ক্যান করে বা কোডটি লিখে আপনাকে চিনতে পারবেন।</Text>
      </View>
      <Btn title={copied ? 'কপি হয়েছে ✓' : 'কোড কপি করুন'} kind="outline" onPress={async () => { if (code) { await Clipboard.setStringAsync(code); setCopied(true); } }} />
    </Dialog>
    </>
  );
}

/** সেটিংয়ের সব অংশ (প্রোফাইল কার্ডের নিচে বসে): অ্যাকাউন্ট, সংগঠন, অ্যাপ, নিরাপত্তা, লগআউট */
export function SettingsList() {
  const nav = useNav();
  const mine = useMySign();
  const { signers } = useSigns();
  const logoId = useLogoId();
  const themeId = useThemeId();
  const [email, setEmail] = useState('');
  const [asking, setAsking] = useState(false);
  const [last, setLast] = useState<number | null>(null);
  const [auto, setAuto] = useState<AutoState | null>(null);
  const lock = useLock();
  const upd = useUpdate();
  const [lockNote, setLockNote] = useState('');
  const toggleLock = async (on: boolean) => setLockNote((await lock.setEnabled(on)) ?? '');

  useEffect(() => {
    currentUser().then((u) => setEmail(u?.email ?? ''));
    lastBackup().then(setLast);
    autoState().then(setAuto);
  }, []);

  const online = email !== '';
  const t = useT();
  const nt = useNavT();
  const setLang = useSetLang();
  const [deen, setDeen] = useDeenPrefs();
  const setNotify = async (key: 'nq' | 'nh' | 'nr', on: boolean) => {
    await setDeen({ [key]: on });
    if (on) syncDeenNotifications({ force: true, ask: true }).catch(() => {});
  };

  return (
    <>
      <Group title={nt('ভাষা', 'Language')}>
        <View style={st.langRow}>
          <View style={[st.langIcon]}><Icon name="globe" size={20} color="#0A6A94" /></View>
          <View style={{ flex: 1 }}>
            <Text style={st.langTitle}>{nt('অ্যাপের ভাষা', 'App language')}</Text>
            <Text style={s.muted}>{'ইংরেজিতে শুধু মেনু ও সেটিংয়ের শিরোনাম বদলায়'}</Text>
          </View>
          <View style={st.langSeg} accessibilityRole="radiogroup">
            {([['bn', 'বাংলা'], ['en', 'English']] as const).map(([id, label]) => {
              const on = nt.lang === id;
              return (
                <Pressable key={id} onPress={() => setLang(id)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[st.langBtn, on && st.langBtnOn]}>
                  <Text style={[st.langBtnText, on && { color: C.white }]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </Group>

      <Group title={nt('নোটিফিকেশন', 'Notifications')}>
        {([
          ['nq', deen.nq, 'book', nt('আজকের কুরআন', "Today's Quran"), t('প্রতিদিন সকাল ৭টায় একটি আয়াত', 'One ayah every day at 7 am')],
          ['nh', deen.nh, 'chat', nt('আজকের হাদীস', "Today's Hadith"), t('প্রতিদিন সকাল ১১টায় একটি হাদীস', 'One hadith every day at 11 am')],
          ['nr', deen.nr, 'bell', nt('রিপোর্ট লেখার কথা মনে করানো', 'Daily report reminder'), t('এশার পরে দৈনিক রিপোর্ট না লেখা থাকলে', 'After Isha, if the daily report is empty')],
        ] as const).map(([key, on, icon, title, sub], i) => (
          <Row
            key={key}
            icon={icon}
            tint="#0A6A94"
            title={title}
            sub={sub}
            onPress={() => setNotify(key, !on)}
            right={<Switch value={on} onValueChange={(v) => setNotify(key, v)} trackColor={{ true: C.blue, false: C.line }} thumbColor={C.white} accessibilityLabel={title} />}
            last={i === 2}
          />
        ))}
      </Group>

      <Group title={nt('অ্যাকাউন্ট', 'Account')}>
        <Row icon="user" tint="#0A6A94" title={nt('প্রোফাইল সম্পাদনা', 'Edit profile')} sub={t('নাম, ছবি, সাংগঠনিক মান, শিক্ষাপ্রতিষ্ঠান', 'Name, photo, rank, institution')} onPress={() => nav.go({ name: 'settings', section: 'profile' })} />
        <Row icon="pen" tint="#0A6A94" title={nt('আমার সিগনেচার', 'My signature')} sub={mine.text ? t('ঠিক করা আছে', 'Set') : t('এখনো ঠিক করা হয়নি', 'Not set yet')} onPress={() => nav.go({ name: 'settings', section: 'sign' })} last />
      </Group>

      <Group title={nt('সংগঠন', 'Organisation')}>
        <Row icon="tree" tint="#7C3AED" title={nt('সাংগঠনিক কাঠামো', 'Organisation structure')} sub={t('কেন্দ্র থেকে উপশাখা: ইউনিট, দায়িত্বশীল ও জনশক্তি', 'From centre to sub-unit: units, leaders and members')} onPress={() => nav.go({ name: 'org' })} />
        <Row icon="users" tint="#7C3AED" title={nt('যাঁরা সিগনেচার দিয়েছেন', 'People who signed')} sub={t.n(Object.keys(signers).length) + t(' জন', ' people')} onPress={() => nav.go({ name: 'settings', section: 'signers' })} last />
      </Group>

      <Group title={nt('অ্যাপ', 'App')}>
        <Row icon="moon" tint="#0F766E" title={nt('থিম', 'Theme')} sub={THEMES.find((x) => x.id === themeId)?.name} onPress={() => nav.go({ name: 'settings', section: 'theme' })} />
        <Row icon="namaz" tint="#0F766E" title={nt('নামাজের সেটিং', 'Prayer settings')} sub={t('মসজিদের জামায়াতের সময়', 'Mosque congregation times')} onPress={() => nav.go({ name: 'namaz' })} />
        <Row icon="image" tint="#0F766E" title={nt('অ্যাপের লোগো', 'App logo')} sub={LOGOS.find((l) => l.id === logoId)?.name} onPress={() => nav.go({ name: 'settings', section: 'logo' })} />
        <Row
          icon="cloud"
          tint="#0F766E"
          title={nt('Google Drive ব্যাকআপ', 'Google Drive backup')}
          sub={(auto?.on ? t('প্রতিদিন ' + clock(auto.time) + '-এ নিজে থেকে · ', 'Daily at ' + Math.floor(auto.time / 60) + ':' + String(auto.time % 60).padStart(2, '0') + ' · ') : '') + (last ? t('শেষ: ', 'Last: ') + stamp(last) : t('এখনো ব্যাকআপ নেওয়া হয়নি', 'No backup yet'))}
          onPress={() => nav.go({ name: 'settings', section: 'backup' })}
        />
        <Row
          icon="refresh"
          tint="#0F766E"
          title={nt('অ্যাপ আপডেট', 'App update')}
          sub={upd.due ? t('নতুন সংস্করণ ' + upd.u?.latest + ' এসেছে — চাপ দিয়ে আপডেট করুন', 'Version ' + upd.u?.latest + ' is available — tap to update') : t('আপনি সর্বশেষ সংস্করণে আছেন (' + APP_VERSION + ')', 'You are on the latest version (' + APP_VERSION + ')')}
          dot={upd.due}
          onPress={() => nav.go({ name: 'settings', section: 'update' })}
        />
        <Row icon="chat" tint="#0F766E" title={nt('মতামত ও সমস্যা জানান', 'Feedback & problems')} sub={t('বাগ রিপোর্ট, নতুন ফিচার বা কোনো পরামর্শ', 'Bug reports, feature ideas or suggestions')} onPress={() => nav.go({ name: 'settings', section: 'feedback' })} last />
      </Group>

      <Group title={nt('নিরাপত্তা', 'Security')}>
        <Row
          icon="lock"
          tint="#B45309"
          title={nt('অ্যাপ লক', 'App lock')}
          sub={lock.enabled ? t('চালু: খুলতে আঙুলের ছাপ, চেহারা বা পিন লাগবে', 'On: fingerprint, face or PIN needed to open') : t('বন্ধ: চালু করলে অন্য কেউ আপনার রিপোর্ট খুলতে পারবে না', 'Off: turn on so nobody else can open your reports')}
          onPress={() => toggleLock(!lock.enabled)}
          right={<Switch value={lock.enabled} onValueChange={toggleLock} trackColor={{ true: C.blue, false: C.line }} thumbColor={C.white} accessibilityLabel={t('অ্যাপ লক', 'App lock')} />}
          last
        />
      </Group>
      {lockNote ? <Notice text={lockNote} /> : null}

      {online ? (
        <Group>
          <Row icon="logout" title={nt('লগআউট', 'Log out')} sub={t('রিপোর্ট এই ফোনেই থেকে যাবে', 'Your reports stay on this phone')} onPress={() => setAsking(true)} danger last />
        </Group>
      ) : authConfigured ? (
        <Btn title={t('Google দিয়ে লগইন করুন', 'Sign in with Google')} onPress={async () => { if (!(await googleLogin())) currentUser().then((u) => setEmail(u?.email ?? '')); }} />
      ) : null}

      <View style={st.footer}>
        <Text style={st.footerName}>{t('ব্যক্তিগত রিপোর্ট', 'Personal Report')}</Text>
        <Text style={s.muted}>{t('সংস্করণ ', 'Version ')}{APP_VERSION}</Text>
      </View>

      <Dialog visible={asking} onClose={() => setAsking(false)} title={t('লগআউট করবেন?', 'Log out?')}>
        <Text style={st.text}>{t('আপনার রিপোর্ট এই ফোনেই থাকবে। আবার লগইন করলে একই পরিচয় কোড ফিরে পাবেন।', 'Your reports stay on this phone. Sign in again to get the same ID code back.')}</Text>
        <Btn title={t('লগআউট', 'Log out')} onPress={() => { setAsking(false); signOut(); }} />
        <Btn kind="outline" title={t('থাক', 'Cancel')} onPress={() => setAsking(false)} />
      </Dialog>
    </>
  );
}

function ProfileForm() {
  const nav = useNav();
  const { saveDoc } = useStore();
  const flash = useSaved();
  const mine = useMySign();
  const stored = useDoc(PROFILE_KEY);
  // কাঠামোতে অনুমোদিত হলে দায়িত্ব, শাখা ও মান কাঠামো থেকেই আসে (এখানে বদলানো যায় না)
  const linked = useDoc('orgmember');
  const [profile, setProfile] = useState<Doc | null>(null);
  useEffect(() => {
    if (stored && profile === null) setProfile(stored);
  }, [stored, profile]);
  const p = profile ?? {};

  /** গ্যালারি থেকে ছবি বেছে অ্যাপের নিজের ফোল্ডারে কপি করে রাখে */
  const pickPhoto = async () => {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.6 });
      if (r.canceled || !r.assets[0]) return;
      const target = new File(Paths.document, 'profile-' + Date.now() + '.jpg');
      new File(r.assets[0].uri).copy(target);
      setProfile({ ...p, photo: target.uri });
    } catch {
      // ছবি নেওয়া না গেলে আগের ছবিই থাকে
    }
  };

  return (
    <Card>
      <Pressable onPress={pickPhoto} accessibilityRole="button" accessibilityLabel="প্রোফাইলের ছবি বদলান" style={st.photoRow}>
        <View style={st.avatar}>
          {p.photo ? <Image source={{ uri: p.photo }} style={st.photo} /> : <Icon name="user" size={28} />}
          <View style={st.camera}>
            <Icon name="camera" size={14} color={C.white} width={2} />
          </View>
        </View>
        <Text style={s.link}>ছবি বেছে নিন</Text>
      </Pressable>
      {linked?.on === '1' ? (
        <View style={st.orgLock}>
          <Icon name="shieldCheck" size={18} width={2} color="#15803D" />
          <View style={{ flex: 1 }}>
            <Text style={st.orgLockTitle}>সাংগঠনিক কাঠামো থেকে বসানো</Text>
            <Text style={st.orgLockText}>{[linked.duty, linked.branch, linked.rank].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>
      ) : null}
      <FieldGrid
        fields={linked?.on === '1' ? PROFILE_FIELDS.filter((f) => f.k !== 'duty' && f.k !== 'branch' && !(f.k === 'rank' && linked.rank)) : PROFILE_FIELDS}
        values={p}
        onChange={(k, t) => setProfile({ ...p, [k]: t })}
      />
      <Btn
        title="প্রোফাইল সংরক্ষণ করুন"
        onPress={async () => {
          await saveDoc(PROFILE_KEY, p);
          flash();
          nav.back();
          // লগইন থাকলে সার্ভারেও তোলে, যাতে দায়িত্বশীল হালনাগাদ নাম দেখেন
          if (await loggedIn()) pushProfile(p, mine).catch(() => {});
        }}
      />
    </Card>
  );
}

function SignForm() {
  const nav = useNav();
  const { saveDoc } = useStore();
  const flash = useSaved();
  const mine = useMySign();
  const profile = useDoc(PROFILE_KEY) ?? {};
  const [text, setText] = useState<string | null>(null);
  const [font, setFont] = useState<string | null>(null);
  const signText = text ?? mine.text;
  const signFont = font ?? mine.font;

  return (
    <Card>
      <View style={st.preview}>
        <SignText text={signText || 'Signature'} font={signFont} size={38} color={C.blue} />
      </View>
      <View style={{ gap: 6 }}>
        <Text style={s.label}>সিগনেচারে যা লেখা থাকবে</Text>
        <TextInput value={signText} onChangeText={setText} placeholder="যেমন: Shahin" accessibilityLabel="সিগনেচারের লেখা" style={s.input} />
        <Text style={s.muted}>এই ফন্টগুলো ইংরেজি অক্ষরের; বাংলায় লিখলে সাধারণ অক্ষরে দেখাবে।</Text>
      </View>
      <View style={s.grid} accessibilityRole="radiogroup">
        {SIGN_FONTS.map((f) => {
          const on = f.id === signFont;
          return (
            <View key={f.id} style={s.half}>
              <Pressable onPress={() => setFont(f.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={f.name} style={[st.fontBox, on && st.picked]}>
                <SignText text={signText || 'Signature'} font={f.id} size={24} />
              </Pressable>
            </View>
          );
        })}
      </View>
      <Btn
        title="সিগনেচার সংরক্ষণ করুন"
        disabled={signText.trim() === ''}
        onPress={async () => {
          const next = { text: signText.trim(), font: signFont };
          await saveDoc('mysign', next);
          flash();
          nav.back();
          if (await loggedIn()) pushProfile(profile, next).catch(() => {});
        }}
      />
    </Card>
  );
}

function LogoPicker() {
  const current = useLogoId();
  const setLogo = useSetLogo();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const pick = async (id: string) => {
    if (busy || id === current) return;
    setBusy(true);
    const iconChanged = await setLogo(id);
    setBusy(false);
    setNote(
      iconChanged
        ? 'লোগো বদলেছে। ফোনের হোম স্ক্রিনের আইকন কয়েক সেকেন্ডের মধ্যে বদলে যাবে; কিছু ফোনে অ্যাপ একবার বন্ধ হয়ে যেতে পারে।'
        : 'অ্যাপের ভেতরের লোগো বদলেছে। এই ফোনে হোম স্ক্রিনের আইকন বদলানো যায়নি।'
    );
  };

  return (
    <>
      <Card>
        <Text style={st.text}>একটি লোগো বেছে নিন। হোম পেজ, লগইন পাতা ও ফোনের হোম স্ক্রিনের আইকন — সব জায়গায় এটি বসবে।</Text>
        <View style={{ gap: 12 }} accessibilityRole="radiogroup">
          {LOGOS.map((l) => {
            const on = l.id === current;
            return (
              <Pressable key={l.id} onPress={() => pick(l.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={l.name} style={[st.logoRow, on && st.picked]}>
                <Image source={l.src} style={st.logoImg} />
                <View style={{ flex: 1 }}>
                  <Text style={st.logoName}>{l.name}</Text>
                  <Text style={s.muted}>{on ? 'এখন এটি চলছে' : 'বেছে নিতে চাপ দিন'}</Text>
                </View>
                <View style={[st.radio, on && { backgroundColor: C.blue, borderColor: C.blue }]}>
                  {on ? <Icon name="check" size={16} color={C.white} width={3} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </Card>
      {note ? <Notice text={note} /> : null}
    </>
  );
}

/** সেটিং → অ্যাপ আপডেট: নতুন সংস্করণ থাকলে সেখান থেকেই আপডেট, না থাকলে বর্তমান সংস্করণ */
function UpdatePage() {
  const info = useUpdate();
  if (info.due) {
    return (
      <Card style={{ alignItems: 'center', overflow: 'hidden', gap: 10 }}>
        <UpdateBody info={info} />
      </Card>
    );
  }
  return (
    <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 28 }}>
      <View style={st.okIcon}>
        <Icon name="check" size={30} width={2.6} color="#FFFFFF" />
      </View>
      <Text style={st.okTitle}>আপনি সর্বশেষ সংস্করণে আছেন</Text>
      <Text style={s.muted}>সংস্করণ {APP_VERSION}</Text>
      {info.u?.notes && !info.due ? (
        <View style={st.okNotes}>
          <Text style={[s.muted, { fontFamily: F.b6 }]}>এই সংস্করণে যা নতুন</Text>
          {info.u.notes.split('\n').filter((l) => l.trim()).slice(0, 8).map((l, i) => (
            <Text key={i} style={st.text}>• {l.replace(/^[-•*]\s*/, '')}</Text>
          ))}
        </View>
      ) : null}
      <Text style={[s.muted, { textAlign: 'center' }]}>নতুন সংস্করণ এলে এখানে লাল বিন্দু দেখাবে, আর ফোনে নোটিফিকেশন যাবে।</Text>
    </Card>
  );
}

function ThemePicker() {
  const current = useThemeId();
  const setTheme = useSetTheme();
  return (
    <Card>
      <Text style={st.text}>অ্যাপের চেহারা বেছে নিন। চাপ দিলেই পুরো অ্যাপে বদলে যায়।</Text>
      <View style={{ gap: 12 }} accessibilityRole="radiogroup">
        {THEMES.map((t) => {
          const on = t.id === current;
          const glass = t.id === 'glass';
          const dk = t.id === 'dark';
          return (
            <Pressable key={t.id} onPress={() => setTheme(t.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t.name} style={[st.logoRow, on && st.picked]}>
              {/* থিমের ছোট নমুনা: হেডার, কার্ড ও মেনু */}
              <View style={[st.swatch, { backgroundColor: keep(dk ? '#0A141B' : glass ? '#BFE3F5' : '#F3F8FB') }]}>
                {glass ? <View style={st.swatchGlow} /> : null}
                <View style={[st.swatchHead, glass ? st.swatchGlass : { backgroundColor: keep(dk ? '#16242E' : '#0B2434') }]} />
                <View style={[st.swatchCard, glass ? st.swatchGlass : { backgroundColor: keep(dk ? '#1A2A35' : '#FFFFFF') }]} />
                <View style={[st.swatchTab, glass ? st.swatchGlass : { backgroundColor: keep(dk ? '#1A2A35' : '#FFFFFF'), borderWidth: 1, borderColor: keep(dk ? '#2A3E4B' : '#D5E3EB') }]} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.logoName}>{t.name}</Text>
                <Text style={s.muted}>{t.sub}</Text>
              </View>
              <View style={[st.radio, on && { backgroundColor: C.blue, borderColor: C.blue }]}>
                {on ? <Icon name="check" size={16} color={C.white} width={3} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

/** ৯৫৫ → "রাত ১১:৫৫" */
function clock(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const part = h < 4 ? 'রাত' : h < 6 ? 'ভোর' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 18 ? 'বিকাল' : h < 20 ? 'সন্ধ্যা' : 'রাত';
  return part + ' ' + bn(h % 12 || 12) + ':' + bn(String(m).padStart(2, '0'));
}

function Backup() {
  const { reload } = useStore();
  const flash = useSaved();
  const [ready, setReady] = useState<boolean | null>(null);
  const [local, setLocal] = useState<number | null>(null);
  const [remote, setRemote] = useState<number | null>(null);
  const [auto, setAuto] = useState<AutoState | null>(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const [picking, setPicking] = useState(false);
  const [pickMin, setPickMin] = useState(23 * 60 + 55);

  const refresh = async () => {
    const ok = await driveReady();
    setReady(ok);
    setLocal(await lastBackup());
    setAuto(await autoState());
    if (ok) backupTime().then(setRemote).catch(() => {});
  };
  useEffect(() => {
    refresh();
  }, []);
  useOnForeground(() => {
    syncAutoBackup().then(refresh).catch(() => {});
  });

  const run = async (label: string, job: () => Promise<void>) => {
    setBusy(label);
    setNote('');
    try {
      await job();
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'কাজটি হয়নি।');
    }
    setBusy('');
    refresh();
  };
  const connect = () =>
    run('Google খোলা হচ্ছে…', async () => {
      const error = await googleLogin();
      if (error) throw new Error(error);
      await syncAutoBackup();
    });

  if (!authConfigured || !DRIVE_BACKUP) {
    return <Notice text="সার্ভার যুক্ত না থাকায় ব্যাকআপ এখন বন্ধ। লগইন চালু হলে এখান থেকে ব্যাকআপ নেওয়া যাবে।" />;
  }

  return (
    <>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={[st.status, { backgroundColor: ready ? C.sky100 : C.amberBg }]}>
            <Icon name="cloud" size={24} width={2} color={ready ? C.blue : C.amberLine} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.logoName}>{ready === null ? 'দেখা হচ্ছে…' : ready ? 'Drive সংযুক্ত আছে' : 'Drive সংযুক্ত নেই'}</Text>
            <Text style={s.muted}>{local ? 'এই ফোন থেকে শেষ ব্যাকআপ: ' + stamp(local) : 'এই ফোন থেকে এখনো ব্যাকআপ হয়নি'}</Text>
            {remote ? <Text style={s.muted}>Drive-এ থাকা ব্যাকআপ: {stamp(remote)}</Text> : null}
          </View>
        </View>
        {busy ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <ActivityIndicator color={C.blue} />
            <Text style={st.text}>{busy}</Text>
          </View>
        ) : ready ? (
          <>
            <Btn title="এখনই ব্যাকআপ নিন" onPress={() => run('ব্যাকআপ নেওয়া হচ্ছে…', async () => { await backupNow(); flash('ব্যাকআপ নেওয়া সম্পন্ন হয়েছে'); })} />
            <Btn kind="outline" title="ব্যাকআপ থেকে ফিরিয়ে আনুন" onPress={() => setAsking(true)} />
          </>
        ) : (
          <Btn title="Google Drive সংযুক্ত করুন" onPress={connect} />
        )}
      </Card>
      {note ? <Notice text={note} /> : null}

      {auto ? (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={[st.status, { backgroundColor: auto.on ? '#DCFCE7' : C.ground }]}>
              <Icon name="clock" size={22} width={2} color={auto.on ? '#047857' : C.muted} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={st.logoName}>প্রতিদিন স্বয়ংক্রিয় ব্যাকআপ</Text>
              <Text style={s.muted}>
                {auto.on ? 'চালু · প্রতিদিন ' + clock(auto.time) + '-এ, অ্যাপ বন্ধ থাকলেও' : !auto.wanted ? 'বন্ধ করা আছে' : 'Drive একবার সংযুক্ত করলেই চালু হবে'}
              </Text>
            </View>
            <Switch
              value={auto.wanted}
              onValueChange={(v) => {
                setAuto({ ...auto, wanted: v, on: v && auto.linked });
                setAutoBackup(v).then(refresh);
              }}
              trackColor={{ true: C.blue, false: C.line }}
              thumbColor={C.white}
              accessibilityLabel="প্রতিদিনের স্বয়ংক্রিয় ব্যাকআপ"
            />
          </View>
          {auto.wanted ? (
            <Pressable onPress={() => { setPickMin(auto.time); setPicking(true); }} accessibilityRole="button" accessibilityLabel="ব্যাকআপের সময় বদলান" style={st.timeRow}>
              <Text style={st.timeLabel}>ব্যাকআপের সময়</Text>
              <Text style={st.timeValue}>{clock(auto.time)}</Text>
              <Icon name="pen" size={16} width={2} color={C.blue} />
            </Pressable>
          ) : null}
          {auto.wanted && !auto.linked ? (
            <>
              <Text style={st.hint}>Google দিয়ে একবার Drive সংযুক্ত করুন। এরপর আর কখনো লগইন বা সংযোগ লাগবে না, প্রতিদিন নিজে থেকেই ব্যাকআপ যাবে।</Text>
            </>
          ) : null}
          {auto.on && !auto.background ? (
            <Text style={st.hint}>ফোনে ব্যাটারি সেভার বা "ব্যাকগ্রাউন্ড রিফ্রেশ" বন্ধ থাকায় অ্যাপ বন্ধ অবস্থায় ব্যাকআপ দেরিতে হতে পারে। অ্যাপ খুললেই বাকি ব্যাকআপ সঙ্গে সঙ্গে হয়ে যাবে।</Text>
          ) : null}
          {auto.last ? (
            <Text style={[s.muted, { color: auto.last.ok ? '#047857' : '#B91C1C' }]}>
              শেষ স্বয়ংক্রিয় ব্যাকআপ: {stamp(auto.last.at)} · {auto.last.ok ? 'সফল' : 'হয়নি' + (auto.last.msg ? ' (' + auto.last.msg + ')' : '')}
            </Text>
          ) : null}
          {auto.on ? (
            <Text style={[s.link, { alignSelf: 'flex-start' }]} onPress={() => run('সংযোগ পরীক্ষা হচ্ছে…', async () => { await testDrive(); setNote('✓ সংযোগ ঠিক আছে — স্বয়ংক্রিয় ব্যাকআপ চলবে।'); })}>
              সংযোগ পরীক্ষা করুন
            </Text>
          ) : null}
        </Card>
      ) : null}

      <Card style={{ gap: 8 }}>
        <Text style={st.text}>• ব্যাকআপ যায় আপনার নিজের Google Drive-এর লুকানো অ্যাপ-ফোল্ডারে। অন্য কেউ বা অন্য অ্যাপ এটি দেখতে পায় না।</Text>
        <Text style={st.text}>• রিপোর্ট, পরিকল্পনা, প্রোফাইল, সিগনেচার আর পুরো সাংগঠনিক কাঠামো (ছবিসহ) ব্যাকআপে যায়।</Text>
        <Text style={st.text}>• বেছে নেওয়া সময়ে ফোন বন্ধ থাকলে চালু হওয়ার পর, বা অ্যাপ খুললেই বাকি ব্যাকআপটা হয়ে যায়।</Text>
        <Text style={st.text}>• Drive-এর সংযোগ নিজে থেকেই নবায়ন হয়। শুধু Google অ্যাকাউন্ট থেকে অনুমতি তুলে নিলে আবার সংযুক্ত করতে হবে।</Text>
        <Text style={st.text}>• নতুন ফোনে লগইন করলে ব্যাকআপ নিজে থেকেই ফিরে আসে।</Text>
      </Card>

      <Dialog visible={picking} onClose={() => setPicking(false)} title="কখন ব্যাকআপ হবে?">
        <TimeWheel value={pickMin} onChange={setPickMin} />
        <Btn
          title={'প্রতিদিন ' + clock(pickMin) + '-এ'}
          onPress={async () => {
            setPicking(false);
            await setBackupMinute(pickMin);
            await syncAutoBackup();
            refresh();
            flash();
          }}
        />
      </Dialog>

      <Dialog visible={asking} onClose={() => setAsking(false)} title="ব্যাকআপ থেকে ফিরিয়ে আনবেন?">
        <Text style={st.text}>Drive-এর ব্যাকআপে যে মাসগুলো আছে, এই ফোনে সেই মাসগুলোর এখনকার লেখা বদলে যাবে। এটি আর ফেরানো যাবে না।</Text>
        <Btn
          title="ফিরিয়ে আনুন"
          onPress={() => {
            setAsking(false);
            run('ফিরিয়ে আনা হচ্ছে…', async () => {
              if (!(await restoreNow())) throw new Error('Drive-এ কোনো ব্যাকআপ পাওয়া যায়নি।');
              await reload();
              flash('ব্যাকআপ ফিরিয়ে আনা সম্পন্ন হয়েছে');
            });
          }}
        />
        <Btn kind="outline" title="থাক" onPress={() => setAsking(false)} />
      </Dialog>
    </>
  );
}

function Signers() {
  const nav = useNav();
  const { signs, signers } = useSigns();
  const codes = Object.keys(signers);
  if (codes.length === 0) return <Card><Text style={st.text}>এখনো কেউ সিগনেচার দেননি।</Text></Card>;
  return (
    <Group>
      {codes.map((c, i) => {
        const who = signers[c];
        const list = signs.filter((x) => x.signer === c);
        const lastSign = list[list.length - 1];
        return (
          <Row
            key={c}
            icon="user"
            title={who.name || 'নাম নেই'}
            sub={([who.duty, who.branch].filter(Boolean).join(' · ') || c) + ' · ' + bn(list.length) + ' বার' + (lastSign ? ' · শেষ ' + longDate(lastSign.date) : '')}
            onPress={() => nav.go({ name: 'signer', code: c })}
            last={i === codes.length - 1}
          />
        );
      })}
    </Group>
  );
}

const st = StyleSheet.create({
  hero: { backgroundColor: BRAND.navy, borderRadius: 28, padding: 20, gap: 16, overflow: 'hidden', shadowColor: '#0B2434', shadowOpacity: 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 12 }, elevation: 8 },
  okIcon: { width: 68, height: 68, borderRadius: 34, backgroundColor: '#15803D', alignItems: 'center', justifyContent: 'center' },
  okTitle: { fontFamily: F.h6, fontSize: 19, color: C.navy, textAlign: 'center' },
  okNotes: { alignSelf: 'stretch', gap: 4, padding: 12, borderRadius: 14, backgroundColor: C.ground },
  heroRing: { width: 84, height: 84, borderRadius: 42, backgroundColor: 'rgba(0,181,241,0.14)', alignItems: 'center', justifyContent: 'center' },
  heroAvatar: { width: 74, height: 74, borderRadius: 37, backgroundColor: '#163A50', borderWidth: 2.5, borderColor: BRAND.sky, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  heroPhoto: { width: 69, height: 69, borderRadius: 35 },
  heroName: { fontFamily: F.h7, fontSize: 21, color: BRAND.ink, lineHeight: 28 },
  heroSub: { fontFamily: F.b4, fontSize: 13.5, color: BRAND.sub, lineHeight: 20 },
  heroMail: { fontFamily: F.b4, fontSize: 13, color: BRAND.soft, lineHeight: 19 },
  heroChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  heroChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', maxWidth: '100%' },
  heroChipText: { fontFamily: F.b5, fontSize: 12.5, color: '#E3F3FA' },
  heroEdit: { position: 'absolute', top: 14, right: 14, zIndex: 2, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(8,26,38,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },
  qrChip: { width: 54, height: 54, borderRadius: 17, backgroundColor: BRAND.sky, alignItems: 'center', justifyContent: 'center' },
  qrBox: { padding: 14, backgroundColor: C.white, borderRadius: 20, borderWidth: 1, borderColor: C.line },
  qrName: { fontFamily: F.h6, fontSize: 18, color: C.navy },
  qrCode: { fontFamily: F.h6, fontSize: 16, letterSpacing: 2, color: C.blue },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(6,22,33,0.62)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', borderRadius: 20, paddingVertical: 14, paddingLeft: 18, paddingRight: 14 },
  codeLabel: { fontFamily: F.b4, fontSize: 12.5, color: BRAND.soft, lineHeight: 18 },
  code: { fontFamily: F.h7, fontSize: 25, letterSpacing: 2.5, color: BRAND.ink, lineHeight: 32 },
  text: { fontFamily: F.b4, fontSize: 15, lineHeight: 24, color: C.navy },
  orgLock: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#BBF7D0', marginBottom: 12 },
  orgLockTitle: { fontFamily: F.b6, fontSize: 13, color: '#166534' },
  orgLockText: { fontFamily: F.b5, fontSize: 14, color: C.navy },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 52, borderRadius: 14, backgroundColor: C.sky100 },
  timeLabel: { flex: 1, fontFamily: F.b5, fontSize: 14, color: C.navy },
  timeValue: { fontFamily: F.h6, fontSize: 18, color: C.blue },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  photo: { width: 64, height: 64, borderRadius: 32 },
  camera: { position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, backgroundColor: C.blue, borderWidth: 2, borderColor: C.white, alignItems: 'center', justifyContent: 'center' },
  preview: { backgroundColor: C.ground, borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  fontBox: { minHeight: 56, borderRadius: 12, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  picked: { borderColor: C.blue, backgroundColor: C.sky100 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, borderRadius: 18, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white },
  logoImg: { width: 72, height: 72, borderRadius: 18 },
  logoName: { fontFamily: F.b6, fontSize: 16, color: C.navy, lineHeight: 23 },
  swatch: { width: 72, height: 96, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: C.line, justifyContent: 'space-between', paddingBottom: 6 },
  swatchGlow: { position: 'absolute', width: 70, height: 70, borderRadius: 35, backgroundColor: '#F2C96B', opacity: 0.55, left: -20, bottom: -10 },
  swatchHead: { height: 22, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
  swatchCard: { height: 30, marginHorizontal: 7, borderRadius: 8 },
  swatchTab: { height: 12, marginHorizontal: 10, borderRadius: 6 },
  swatchGlass: { backgroundColor: 'rgba(255,255,255,0.62)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.95)' },
  radio: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: '#9DBDCD', alignItems: 'center', justifyContent: 'center' },
  hint: { fontFamily: F.b4, fontSize: 13, lineHeight: 20, color: C.amberText, backgroundColor: C.amberBg, borderRadius: 12, padding: 10 },
  status: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  footer: { alignItems: 'center', gap: 2, paddingTop: 8, paddingBottom: 4 },
  langRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  langIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  langTitle: { fontFamily: F.b6, fontSize: 15, color: C.navy, lineHeight: 22 },
  langSeg: { flexDirection: 'row', backgroundColor: C.lineSoft, borderRadius: 20, padding: 3 },
  langBtn: { minHeight: 36, paddingHorizontal: 12, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  langBtnOn: { backgroundColor: C.blue },
  langBtnText: { fontFamily: F.b6, fontSize: 13.5, color: C.navy },
  footerName: { fontFamily: F.h6, fontSize: 14, color: C.navy2 },
});
