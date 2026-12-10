import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { bn } from '../../bn';
import { Icon, IconName } from '../../icons';
import { useNav } from '../../nav';
import { C, F } from '../../theme';
import { Card, Header, s } from '../../ui';
import { LEVELS, PTS } from '../../hero/engine';
import { H, HeroIcon, HeroIconName, hs, sk, SKY, SkyCard, SkyPill } from './parts';

type Line = { icon: IconName; title: string; rule: string; pts: string };

const DAILY: Line[] = [
  { icon: 'pen', title: 'রিপোর্ট লেখা', rule: 'সেদিনই লিখলে পুরো, পরদিন লিখলে অর্ধেক, তার পরে ০', pts: '+২০ / +১০' },
  { icon: 'sun', title: 'ফজরের চেক-ইন', rule: 'ভোর ৩:৩০ থেকে ফজরের জামাত শেষের ৪৫ মিনিট পর পর্যন্ত', pts: '+১৫' },
  { icon: 'namaz', title: 'পাঁচ ওয়াক্ত পূর্ণ', rule: 'রিপোর্টে পাঁচ ওয়াক্তই জামায়াত বা একাকী', pts: '+১০' },
  { icon: 'quran', title: 'কুরআন পড়া', rule: 'প্রতি ৫ মিনিটে ২ · দিনে সর্বোচ্চ ২০', pts: 'সর্বোচ্চ ২০' },
  { icon: 'hadis', title: 'হাদীস পড়া', rule: 'প্রতি ৫ মিনিটে ২ · দিনে সর্বোচ্চ ১০', pts: 'সর্বোচ্চ ১০' },
  { icon: 'headphones', title: 'সীরাহ শোনা', rule: 'প্রতি ১০ মিনিটে ২ (সর্বোচ্চ ২০) + পর্ব শুনে শেষ করলে ৫', pts: 'সর্বোচ্চ ৪০' },
  { icon: 'target', title: 'কুরআনের নিজের লক্ষ্য', rule: '"অগ্রগতি" ট্যাবে দৈনিক মিনিট ঠিক করুন', pts: '+৫' },
];

const SERVER: Line[] = [
  { icon: 'users', title: 'ফজর সাথী', rule: 'ভোরে একে অন্যের QR স্ক্যান', pts: '+১০ / +৪' },
  { icon: 'mosque', title: 'মসজিদের QR', rule: 'ভোরে মসজিদের QR স্ক্যান · দিনে একবার', pts: '+১০' },
  { icon: 'heart', title: 'দাওয়াত', rule: 'আপনার কোডে আসা মানুষটি ৭টি সফল দিন পূর্ণ করলে', pts: '+৩০' },
];

/** পয়েন্ট ও নিয়ম — সহজ ভাষায়, ভাগ করে */
export default function HeroRules() {
  const nav = useNav();
  return (
    <View style={{ flex: 1 }}>
      <Header title="পয়েন্ট ও নিয়ম" subtitle="রিজালুল ফজর • ফজরের হিরো" onBack={nav.back} />
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: 40 }]}>
        <SkyCard moon={[346, 34]} halo={0.75} glow={0.55}>
          <View style={[hs.row, { paddingRight: 56 }]}>
            <View style={st.badge}>
              <HeroIcon name="sunrise" size={30} color={SKY.ink} soft={SKY.glow} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={sk.kicker}>রিজালুল ফজর</Text>
              <Text style={sk.title}>এক নজরে</Text>
            </View>
          </View>
          <Text style={sk.body}>প্রতিদিন ফজরে জাগুন, রিপোর্ট লিখুন, কুরআন-হাদীস পড়ুন — প্রতিটি কাজে পয়েন্ট। টানা সফল দিনে ধারা বাড়ে, ধারা বাড়লে বোনাস।</Text>
          <SkyPill style={{ padding: 12, marginBottom: 8 }}>
            <Text style={[sk.body, { color: SKY.ink }]}>নিয়ত শুধু আল্লাহর সন্তুষ্টি। পয়েন্ট কেবল ভালো অভ্যাস ধরে রাখার সহায়ক — কারও সাথে প্রতিযোগিতা নয়।</Text>
          </SkyPill>
        </SkyCard>

        <Section hero="today" title="সফল দিন" sub="এই তিনটি হলে দিনটি সফল — ধারা ও লিডারবোর্ড এর ওপরই চলে">
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pill3 icon="sun" title="ফজর" sub="চেক-ইন বা রিপোর্টে ফজর" />
            <Pill3 icon="pen" title="রিপোর্ট" sub="সেদিন বা পরদিন" />
            <Pill3 icon="quran" title="কুরআন" sub="অন্তত ৫ মিনিট" />
          </View>
        </Section>

        <Section hero="progress" title="প্রতিদিনের পয়েন্ট" sub="ফোনেই হিসাব হয়, ইন্টারনেট ছাড়াও">
          {DAILY.map((l, i) => (
            <LineRow key={l.title} l={l} last={i === DAILY.length - 1} />
          ))}
        </Section>

        <Section hero="pal" title="সার্ভারের পয়েন্ট" sub="এগুলো সার্ভার যাচাই করে দেয় — লগইন ও ইন্টারনেট লাগে">
          {SERVER.map((l, i) => (
            <LineRow key={l.title} l={l} last={i === SERVER.length - 1} />
          ))}
        </Section>

        <Section hero="pal" title="ফজর সাথী কীভাবে" sub="ভোর ৩:৩০ – ৭:৩০">
          <Step n={1} text="একজন “আমার QR” খুলবেন — QR প্রতি ৩০ সেকেন্ডে বদলায়, ছবি তুলে পাঠালে চলে না।" />
          <Step n={2} text="অন্যজন “স্ক্যান” করবেন। দুজনের আজকের প্রথম স্ক্যান হলে দুজনেই +১০।" />
          <Step n={3} text="যিনি একবার ১০ পেয়েছেন, সেদিন তাঁর QR আর চলে না। তিনি নতুনদের QR স্ক্যান করে প্রতিজনে +৪ পান (দিনে ১০ জন পর্যন্ত), আর নতুনজন পান +১০।" />
        </Section>

        <Section hero="board" title="বোনাস ও গুণক">
          <LineRow l={{ icon: 'shieldCheck', title: 'দায়িত্বশীলের সিগনেচার', rule: 'সিগনেচার পাওয়া মাসের দিনগুলো (সিগনেচারের তারিখ পর্যন্ত)', pts: '×১.২' }} />
          <LineRow l={{ icon: 'fire', title: 'ধারার বোনাস', rule: 'সফল দিনে ধারা ৭ বা তার বেশি', pts: '×১.১০' }} />
          <LineRow l={{ icon: 'fire', title: 'বড় ধারার বোনাস', rule: 'সফল দিনে ধারা ৩০ বা তার বেশি', pts: '×১.২৫' }} last />
          <Text style={hs.small}>সব মিলিয়ে একদিনে সর্বোচ্চ প্রায় ১৮০ পয়েন্ট হয়।</Text>
        </Section>

        <Section icon="snow" title="ধারা, ফ্রিজ ও ফিরে আসা">
          <View style={st.dots}>
            {[1, 1, 1, 1, 1, 1, 1, 2, 1, 1].map((x, i) => (
              <View key={i} style={[st.dot, x === 2 ? st.dotFreeze : st.dotOk]}>{x === 2 ? <Icon name="snow" size={11} width={2.4} color={C.white} /> : null}</View>
            ))}
          </View>
          <Bullet text={'প্রতিটি টানা সফল দিনে ধারা ১ বাড়ে।'} />
          <Bullet text={'প্রতি ' + bn(PTS.freezeEvery) + 'টি সফল দিনে ১টি ফ্রিজ (সর্বোচ্চ ' + bn(PTS.freezeMax) + 'টি) — একদিন ছুটে গেলে ফ্রিজ নিজে খরচ হয়ে ধারা বাঁচায়।'} />
          <Bullet text={'ধারা ভাঙলে ' + bn(PTS.comebackWithin) + ' দিনের মধ্যে টানা ' + bn(PTS.comebackDays) + 'টি সফল দিন করলে আগের ধারার অর্ধেক ফেরত।'} />
          <Bullet text="আজকের দিন শেষ না হওয়া পর্যন্ত আজ ছুটে গেছে ধরা হয় না।" />
        </Section>

        <Section icon="crescent" title="৪০ দিনের ফজর চ্যালেঞ্জ">
          <Bullet text="শুরু করার দিন থেকে টানা ৪০ দিন ফজর (চেক-ইন বা রিপোর্টে ফজর আদায়)।" />
          <Bullet text="একদিন ছুটলে আবার প্রথম থেকে। পূর্ণ হলে “চল্লিশের বিজয়ী” ব্যাজ।" />
        </Section>

        <Section icon="book" title="পড়ার সময় কীভাবে গোনা হয়">
          <Bullet text="শুধু সূরা বা পারার ভেতরে, হাদীস পড়ার পাতায়, আর “আজকের আয়াত / আজকের হাদীস” পর্দায় অন্তত অর্ধেক দেখা গেলে।" />
          <Bullet text="৪৫ সেকেন্ড স্ক্রল বা ছোঁয়া না থাকলে গোনা থেমে যায়; আবার স্ক্রল করলে চলে।" />
          <Bullet text="অন্য পাতায় গেলে বা অ্যাপ পেছনে গেলে গোনা হয় না। সীরাহ গোনা হয় অডিও শোনার সময় থেকে।" />
        </Section>

        <Section hero="progress" title="স্তর" sub="মোট পয়েন্ট অনুযায়ী">
          {LEVELS.map((l, i) => (
            <View key={l.name} style={[st.level, i === LEVELS.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={[st.levelNum, i === LEVELS.length - 1 && { backgroundColor: H.soft }]}>
                <Text style={st.levelNumText}>{bn(i + 1)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.lineTitle}>{l.name}</Text>
                <Text style={hs.small}>{l.sub}</Text>
              </View>
              <Text style={st.levelMin}>{bn(l.min)}+</Text>
            </View>
          ))}
        </Section>

        <Section hero="board" title="লিডারবোর্ড">
          <Bullet text="ক্রম: আগে সফল দিনের সংখ্যা, সমান হলে পয়েন্ট।" />
          <Bullet text="ইউনিট, পুরো সংগঠন ও সারা দেশ — এই সপ্তাহ, এই মাস ও সর্বকালের। সাপ্তাহিক বোর্ড প্রতি শনিবার নতুন।" />
          <Bullet text="আসল নাম বা ছবি কোথাও দেখায় না — শুধু ছদ্মনাম; চাইলে “নাম গোপন”।" />
          <Bullet text="ইউনিটের ফজর-হার = সপ্তাহে মোট ফজর ÷ (সদস্য × পেরোনো দিন)। লক্ষ্য ৭০%।" />
        </Section>

        <Section icon="shieldCheck" title="ন্যায্যতা">
          <Bullet text="সার্ভারে যায় শুধু দিনের মোট পয়েন্ট, সফল দিন আর ফজর — রিপোর্টের লেখা কখনো নয়।" />
          <Bullet text="একদিনে ২০০-এর বেশি পয়েন্ট নেওয়া হয় না; শুধু শেষ ১০ দিনের হিসাব জমা হয়।" />
          <Bullet text="অস্বাভাবিক পয়েন্ট দেখলে অ্যাডমিন যাচাই করেন।" />
        </Section>
      </ScrollView>
    </View>
  );
}

function Section({ title, sub, hero, icon, children }: { title: string; sub?: string; hero?: HeroIconName; icon?: IconName; children: React.ReactNode }) {
  return (
    <Card style={{ gap: 10 }}>
      <View style={hs.row} accessibilityRole="header">
        <View style={st.secIcon}>{hero ? <HeroIcon name={hero} size={22} /> : icon ? <Icon name={icon} size={19} width={2} color={C.blue} /> : null}</View>
        <View style={{ flex: 1 }}>
          <Text style={hs.h2}>{title}</Text>
          {sub ? <Text style={hs.small}>{sub}</Text> : null}
        </View>
      </View>
      {children}
    </Card>
  );
}

function LineRow({ l, last }: { l: Line; last?: boolean }) {
  return (
    <View style={[st.line, last && { borderBottomWidth: 0 }]} accessible accessibilityLabel={l.title + ', ' + l.rule + ', ' + l.pts}>
      <Icon name={l.icon} size={18} width={2} color={H.ink} />
      <View style={{ flex: 1 }}>
        <Text style={st.lineTitle}>{l.title}</Text>
        <Text style={hs.small}>{l.rule}</Text>
      </View>
      <Text style={st.pts}>{l.pts}</Text>
    </View>
  );
}

function Pill3({ icon, title, sub }: { icon: IconName; title: string; sub: string }) {
  return (
    <View style={st.p3}>
      <View style={st.p3Dot}>
        <Icon name={icon} size={16} width={2.2} color={C.green} />
      </View>
      <Text style={st.lineTitle}>{title}</Text>
      <Text style={[hs.small, { textAlign: 'center' }]}>{sub}</Text>
    </View>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <View style={st.stepNum}>
        <Text style={st.stepNumText}>{bn(n)}</Text>
      </View>
      <Text style={[hs.p, { flex: 1, color: C.navy2 }]}>{text}</Text>
    </View>
  );
}

function Bullet({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <View style={st.bullet} />
      <Text style={[hs.p, { flex: 1, color: C.navy2 }]}>{text}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  badge: { width: 54, height: 54, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  secIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  lineTitle: { fontFamily: F.b6, fontSize: 14.5, color: C.navy, lineHeight: 20 },
  pts: { fontFamily: F.h6, fontSize: 13, color: H.ink, backgroundColor: H.soft, borderColor: H.line, borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden', textAlign: 'center' },
  p3: { flex: 1, alignItems: 'center', gap: 4, padding: 10, borderRadius: 14, backgroundColor: H.greenSoft, borderWidth: 1, borderColor: C.greenLine },
  p3Dot: { width: 30, height: 30, borderRadius: 15, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  stepNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepNumText: { fontFamily: F.h6, fontSize: 13, color: C.white },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: H.sky, marginTop: 8 },
  dots: { flexDirection: 'row', gap: 6, paddingVertical: 2 },
  dot: { flex: 1, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  dotOk: { backgroundColor: H.sky },
  dotFreeze: { backgroundColor: '#7CC7EA' },
  level: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  levelNum: { width: 30, height: 30, borderRadius: 10, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  levelNumText: { fontFamily: F.h6, fontSize: 14, color: C.blue },
  levelMin: { fontFamily: F.h6, fontSize: 14, color: C.navy },
});
