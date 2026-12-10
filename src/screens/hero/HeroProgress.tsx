import React, { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { addDays, bn, longDate, parseDate, WEEK_SHORT, weekCol } from '../../bn';
import { Icon, IconName } from '../../icons';
import { timeText } from '../../namaz';
import { useNav } from '../../nav';
import { C, F } from '../../theme';
import { TimeWheel } from '../../timewheel';
import { Btn, Card, Dialog, Group, Row, s, useToast } from '../../ui';
import { claimRef, errText, setAlias, whyText } from '../../hero/api';
import { LEVELS, PTS } from '../../hero/engine';
import { syncHeroNotifications } from '../../hero/notify';
import { HeroLog, heroNow, updateHero } from '../../hero/store';
import type { HeroData } from './Hero';
import Svg, { Circle, Polygon } from 'react-native-svg';
import { pentPoints } from '../../pentagon';
import { Chip, H, HeroIcon, hs, MiniRing, Orb, sk, SKY, SkyCard, SkyPill, Stagger, Tint } from './parts';

export function ProgressTab({ H: d }: { H: HeroData }) {
  const nav = useNav();
  return (
    <Stagger>
      <LevelCard H={d} />
      <StreakCard H={d} />
      <Challenge40 H={d} />
      <WeekChart H={d} />
      <Badges H={d} />
      <Habits H={d} />
      <Identity H={d} />
      <Referral H={d} />
      <Group>
        {d.me?.mosque_maker ? <Row icon="mosque" title="মসজিদের ফজর QR" sub="দায়িত্বশীল হিসেবে মসজিদের জন্য QR বানান" onPress={() => nav.go({ name: 'heroMosque' })} /> : null}
        <Row icon="info" title="পয়েন্ট ও নিয়ম" sub="সব নিয়ম এক পাতায়" onPress={() => nav.go({ name: 'heroRules' })} last />
      </Group>
    </Stagger>
  );
}

function LevelCard({ H: d }: { H: HeroData }) {
  const lv = d.extra?.level;
  if (!lv) return null;
  const n = LEVELS.length;
  const fill = Math.min(1, (lv.i + (lv.next ? lv.pct : 0)) / (n - 1));
  return (
    <SkyCard moon={[352, 30]} halo={0.6} mosque={false} glow={0.25}>
      <View style={[hs.row, { paddingRight: 52 }]}>
        <View style={st.crown}>
          <Icon name="crown" size={26} width={2} color={SKY.ink} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={sk.kicker}>
            স্তর {bn(lv.i + 1)}/{bn(n)} · মোট {bn(d.extra?.total ?? 0)} পয়েন্ট
          </Text>
          <Text style={sk.title}>{lv.name}</Text>
          <Text style={sk.body}>{lv.sub}</Text>
        </View>
      </View>
      {/* স্তরের পথ: পার হওয়া স্তর ভরা, এখনকারটি জ্বলজ্বলে, সামনেরগুলো রেখায় */}
      <View style={st.path} accessible accessibilityLabel={'স্তরের পথ: ' + bn(n) + 'টির মধ্যে ' + bn(lv.i + 1) + ' নম্বরে'}>
        <View style={st.pathLine}>
          <View style={[st.pathFill, { width: `${fill * 100}%` }]} />
        </View>
        <View style={st.pathNodes}>
          {LEVELS.map((l, i) => {
            const past = i < lv.i;
            const cur = i === lv.i;
            const z = cur ? 30 : 20;
            return (
              <View key={l.name} style={{ width: 30, alignItems: 'center' }}>
                <Svg width={z} height={z}>
                  {cur ? <Circle cx={z / 2} cy={z / 2 + 1} r={z / 2} fill={SKY.glow} fillOpacity={0.25} /> : null}
                  <Polygon
                    points={pentPoints(z / 2, z / 2 + 1, cur ? z * 0.36 : z * 0.42)}
                    fill={past ? SKY.glow : cur ? SKY.ice : SKY.night}
                    stroke={past || cur ? SKY.ice : 'rgba(255,255,255,0.35)'}
                    strokeWidth={1.4}
                    strokeLinejoin="round"
                  />
                </Svg>
              </View>
            );
          })}
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {LEVELS.map((l, i) => (
          <Text key={l.name} style={[st.pathNum, i === lv.i && { color: SKY.ink, fontFamily: F.h6 }]}>
            {bn(i + 1)}
          </Text>
        ))}
      </View>
      <SkyPill style={st.nextBox}>
        <Icon name="target" size={16} width={2.2} color={SKY.glow} />
        <Text style={[sk.body, { flex: 1 }]}>{lv.next ? 'আর ' + bn(lv.left) + ' পয়েন্ট পরে “' + lv.next.name + '”' : 'সর্বোচ্চ স্তরে পৌঁছেছেন — মাশাআল্লাহ!'}</Text>
      </SkyPill>
    </SkyCard>
  );
}

function StreakCard({ H: d }: { H: HeroData }) {
  const { calc, today } = d;
  if (!calc) return null;
  const strip = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  return (
    <Card>
      <View style={hs.row}>
        <Orb icon="fire" color={H.flame} bg={H.flameSoft} size={54} />
        <View style={{ flex: 1 }}>
          <Text style={hs.label}>ধারা</Text>
          <Text style={hs.h1}>{bn(calc.streak)} দিন</Text>
          <Text style={hs.small}>
            সেরা {bn(calc.best)} দিন · মোট সফল দিন {bn(calc.okDays)}
          </Text>
        </View>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {Array.from({ length: PTS.freezeMax }, (_, i) => (
              <View key={i} style={[st.freeze, i < calc.freezes && st.freezeOn]}>
                <Icon name="snow" size={15} width={2} color={i < calc.freezes ? C.white : C.faint} />
              </View>
            ))}
          </View>
          <Text style={[hs.small, { fontSize: 11 }]}>ফ্রিজ</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {strip.map((x) => {
          const c = calc.by[x];
          const isToday = x === today;
          return (
            <View key={x} style={{ alignItems: 'center', gap: 3 }}>
              <View style={[st.dot, c?.ok ? st.dOk : c?.frozen ? st.dFrozen : st.dNone, isToday && st.dToday]}>
                {c?.frozen ? <Icon name="snow" size={10} width={2.4} color={C.white} /> : null}
              </View>
              <Text style={st.dLabel}>{bn(parseDate(x).getDate())}</Text>
            </View>
          );
        })}
      </View>
      <Text style={hs.small}>
        {calc.freezes >= PTS.freezeMax ? 'দুটি ফ্রিজই জমা — একদিন ছুটে গেলেও ধারা ভাঙবে না।' : 'আরও ' + bn(calc.toFreeze) + 'টি সফল দিনে একটি ফ্রিজ (একদিন ছুটে গেলে ধারা বাঁচায়)।'}
      </Text>
      {calc.comeback ? (
        <Tint tone="accent" style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <Icon name="refresh" size={17} width={2.2} color={H.ink} />
          <Text style={[hs.small, { flex: 1, color: C.navy2 }]}>
            ফিরে আসুন! টানা {bn(PTS.comebackDays)}টি সফল দিনে আগের {bn(calc.comeback.lost)} দিনের ধারার অর্ধেক ({bn(Math.floor(calc.comeback.lost / 2))} দিন) ফেরত — বাকি {bn(calc.comeback.left)} দিন।
          </Text>
        </Tint>
      ) : null}
    </Card>
  );
}

function Challenge40({ H: d }: { H: HeroData }) {
  const { calc, log, today } = d;
  const c = calc?.c40;
  // ৪০ দিন পূর্ণ হলে একবার তালিকায় তোলা
  useEffect(() => {
    if (c?.done && log && !log.c40done.includes(c.done)) updateHero((h) => void h.c40done.push(c.done), { now: true });
  }, [c?.done, log]);
  if (!log) return null;
  const startNow = () => updateHero((h) => void (h.c40 = today), { now: true });
  return (
    <Card style={c?.done ? st.glow : undefined}>
      <View style={hs.row}>
        <Orb icon="crescent" color={H.ink} bg={H.soft} size={46} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={hs.label}>৪০ দিনের ফজর চ্যালেঞ্জ</Text>
          <Text style={hs.h2}>{!c ? 'টানা ৪০ দিন ফজর' : c.done ? 'চ্যালেঞ্জ সম্পূর্ণ!' : c.failed ? 'একদিন ছুটে গেছে' : bn(c.count) + '/৪০ দিন'}</Text>
          <Text style={hs.small}>
            {!c
              ? 'প্রতিদিন ফজরে চেক-ইন বা জামায়াতে/একাকী ফজর। একদিন ছুটলে আবার প্রথম থেকে।'
              : c.done
                ? longDate(c.start) + ' থেকে ' + longDate(c.done) + ' — আল্লাহ কবুল করুন।'
                : c.failed
                  ? longDate(c.failed) + ' ফজর ছুটেছে। আবার শুরু করুন — এবার ইনশাআল্লাহ হবে।'
                  : 'শুরু ' + longDate(c.start) + ' · আর ' + bn(40 - c.count) + ' দিন'}
          </Text>
        </View>
      </View>
      {c ? (
        <View style={{ gap: 6 }}>
          {[0, 1, 2, 3, 4].map((row) => (
            <View key={row} style={{ flexDirection: 'row', gap: 6 }}>
              {Array.from({ length: 8 }, (_, k) => {
                const i = row * 8 + k;
                const on = i < c.count;
                const cur = !c.done && !c.failed && i === c.count;
                return (
                  <View key={i} style={[st.cell, on && st.cellOn, cur && st.cellCur]}>
                    <Text style={[st.cellText, on && { color: C.white }]}>{bn(i + 1)}</Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      ) : null}
      {!c || c.failed || c.done ? <Btn title={c ? 'আবার নতুন করে শুরু' : 'আজ থেকে শুরু করুন'} icon="flag" onPress={startNow} /> : null}
      {log.c40done.length ? <Text style={hs.small}>এ পর্যন্ত {bn(log.c40done.length)} বার ৪০ দিন পূর্ণ হয়েছে।</Text> : null}
    </Card>
  );
}

function WeekChart({ H: d }: { H: HeroData }) {
  const { calc, today } = d;
  if (!calc) return null;
  const max = Math.max(60, ...calc.week.map((w) => w.pts));
  const sum = calc.week.reduce((a, w) => a + w.pts, 0);
  return (
    <Card>
      <View style={[hs.row, { justifyContent: 'space-between' }]}>
        <Text style={hs.h2}>শেষ ৭ দিন</Text>
        <Text style={[hs.h3, { color: H.ink }]}>{bn(sum)} পয়েন্ট</Text>
      </View>
      <View style={st.chart}>
        {calc.week.map((w) => (
          <View key={w.d} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
            <Text style={st.barNum}>{w.pts ? bn(w.pts) : ''}</Text>
            <View style={st.barTrack}>
              <View style={[st.barFill, { height: `${Math.max(3, (w.pts / max) * 100)}%` }, w.ok && { backgroundColor: H.sky }, w.d === today && { backgroundColor: C.blue }]} />
            </View>
            <Text style={[st.dLabel, w.d === today && { color: C.navy, fontFamily: F.b6 }]}>{w.d === today ? 'আজ' : WEEK_SHORT[weekCol(parseDate(w.d))]}</Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Legend color={H.sky} text="সফল দিন" />
        <Legend color={C.blue} text="আজ" />
      </View>
    </Card>
  );
}

function Legend({ color, text }: { color: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <Text style={hs.small}>{text}</Text>
    </View>
  );
}

function Badges({ H: d }: { H: HeroData }) {
  const list = d.extra?.badges ?? [];
  const got = list.filter((b) => b.got).length;
  return (
    <Card>
      <View style={[hs.row, { justifyContent: 'space-between' }]}>
        <Text style={hs.h2}>ব্যাজ</Text>
        <Text style={hs.small}>
          {bn(got)}/{bn(list.length)} অর্জিত
        </Text>
      </View>
      <View style={st.badges}>
        {list.map((b) => (
          <View key={b.id} style={[st.badge, !b.got && { opacity: 0.7 }]} accessible accessibilityLabel={b.name + ': ' + b.sub + (b.got ? ', অর্জিত' : ', ' + bn(Math.round(b.pct * 100)) + '%')}>
            <MiniRing pct={b.pct} size={58} color={b.got ? H.sky : C.sky}>
              <View style={[st.badgeCore, b.got && { backgroundColor: H.soft }]}>
                <Icon name={b.icon as IconName} size={20} width={2} color={b.got ? H.ink : C.faint} />
              </View>
            </MiniRing>
            <Text style={st.badgeName} numberOfLines={2}>{b.name}</Text>
            <Text style={st.badgeSub} numberOfLines={2}>{b.sub}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

const GOALS = [0, 10, 15, 20, 30, 45, 60];

/** অভ্যাসের সেটিং: কুরআনের লক্ষ্য, ঘুমের আগে মনে করানো, ফজর অ্যালার্মের লিংক */
function Habits({ H: d }: { H: HeroData }) {
  const nav = useNav();
  const toast = useToast();
  const { log, namaz, today } = d;
  const [timeOpen, setTimeOpen] = useState(false);
  const [bedDraft, setBedDraft] = useState(22 * 60 + 30);
  if (!log) return null;
  const change = (fn: (h: HeroLog) => void, notify = false) => {
    updateHero((h) => void fn(h), { now: true });
    const cur = heroNow();
    if (notify && cur)
      syncHeroNotifications(cur, namaz, { ask: true })
        .then((ok) => {
          if (!ok && cur.bedOn) toast('নোটিফিকেশনের অনুমতি দিলে মনে করানো আসবে');
        })
        .catch(() => {});
  };
  return (
    <Card>
      <Text style={hs.h2}>অভ্যাসের সেটিং</Text>
      <View style={{ gap: 8 }}>
        <View style={hs.row}>
          <Icon name="target" size={18} width={2} color={C.blue} />
          <Text style={[st.setTitle, { flex: 1 }]}>কুরআন পড়ার দৈনিক লক্ষ্য</Text>
          <Text style={hs.label}>{log.goal ? bn(log.goal) + ' মিনিট' : 'বন্ধ'}</Text>
        </View>
        <View style={st.chips}>
          {GOALS.map((g) => (
            <Chip
              key={g}
              label={g ? bn(g) + ' মি.' : 'বন্ধ'}
              on={log.goal === g}
              onPress={() =>
                change((h) => {
                  h.goal = g;
                  h.gh[today] = g;
                })
              }
            />
          ))}
        </View>
        <Text style={hs.small}>লক্ষ্য পূরণ হলে দিনে +{bn(PTS.goal)}। বদলালে আজ থেকে নতুন লক্ষ্য গোনা হয়।</Text>
      </View>
      <View style={hs.sep} />
      <View style={hs.row}>
        <Icon name="bed" size={18} width={2} color={C.blue} />
        <View style={{ flex: 1 }}>
          <Text style={st.setTitle}>ঘুমের আগে মনে করানো</Text>
          <Text style={hs.small}>{log.bedOn ? 'প্রতিদিন ' + timeText(log.bedAt) + '-এ' : 'তাড়াতাড়ি ঘুমালে ফজরে ওঠা সহজ'}</Text>
        </View>
        <Switch value={log.bedOn} onValueChange={(v) => change((h) => void (h.bedOn = v), true)} accessibilityLabel="ঘুমের আগে মনে করানো" />
      </View>
      {log.bedOn ? (
        <Btn
          kind="soft"
          size="sm"
          icon="clock"
          title={'সময় বদলান · ' + timeText(log.bedAt)}
          onPress={() => {
            setBedDraft(log.bedAt);
            setTimeOpen(true);
          }}
        />
      ) : null}
      <View style={hs.sep} />
      <Pressable onPress={() => nav.go({ name: 'heroAlarm' })} accessibilityRole="button" style={({ pressed }) => [hs.row, pressed && { opacity: 0.7 }]}>
        <HeroIcon name="alarm" size={20} />
        <View style={{ flex: 1 }}>
          <Text style={st.setTitle}>ফজর অ্যালার্ম</Text>
          <Text style={hs.small}>একাধিক অ্যালার্ম, নিজের রিংটোন, স্নুজ</Text>
        </View>
        <Icon name="right" size={18} width={2.2} color={C.muted} />
      </Pressable>
      <Dialog visible={timeOpen} onClose={() => setTimeOpen(false)} title="ঘুমের আগে মনে করানোর সময়">
        <View style={{ gap: 12 }}>
          <TimeWheel value={bedDraft} onChange={setBedDraft} />
          <Btn
            title="ঠিক আছে"
            onPress={() => {
              change((h) => void (h.bedAt = bedDraft), true);
              setTimeOpen(false);
            }}
          />
        </View>
      </Dialog>
    </Card>
  );
}

function Identity({ H: d }: { H: HeroData }) {
  const toast = useToast();
  const { me } = d;
  const [name, setName] = useState(me?.alias ?? '');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (me?.alias) setName(me.alias);
  }, [me?.alias]);
  if (!me) return null;
  const save = async (show = me.show) => {
    setBusy(true);
    try {
      await setAlias(name, show);
      toast('সংরক্ষণ হয়েছে');
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Text style={hs.h2}>লিডারবোর্ডে আমার পরিচয়</Text>
      <Text style={hs.small}>আসল নাম বা ছবি কোথাও দেখায় না — শুধু এই ছদ্মনাম। চাইলে পুরোপুরি লুকিয়ে রাখুন।</Text>
      <TextInput value={name} onChangeText={setName} maxLength={24} placeholder="ছদ্মনাম" placeholderTextColor={C.faint} style={st.input} accessibilityLabel="ছদ্মনাম" />
      <View style={hs.row}>
        <Text style={[st.setTitle, { flex: 1 }]}>লিডারবোর্ডে নাম দেখাবে</Text>
        <Switch value={me.show} onValueChange={(v) => save(v)} disabled={busy} accessibilityLabel="লিডারবোর্ডে নাম দেখাবে" />
      </View>
      {!me.show ? <Text style={hs.small}>অন্যরা আপনাকে “নাম গোপন” দেখবেন; আপনি নিজের অবস্থান দেখতে পাবেন।</Text> : null}
      <Btn kind="outline" title="নাম সংরক্ষণ" icon="check" onPress={() => save()} disabled={busy || name.trim() === me.alias} />
    </Card>
  );
}

function Referral({ H: d }: { H: HeroData }) {
  const toast = useToast();
  const { me } = d;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const share = () => Share.share({ message: 'চলুন একসাথে ফজরের হিরো হই! “ব্যক্তিগত রিপোর্ট” অ্যাপের ফজরের হিরো পাতায় আমার দাওয়াত কোড দিন: ' + me.ref_code }).catch(() => {});
  const claim = async () => {
    setBusy(true);
    try {
      const r = await claimRef(code);
      toast(r.ok ? 'দাওয়াত কোড বসেছে — আপনার ৭টি সফল দিনের পর ' + (r.alias ?? 'দাওয়াতদাতা') + ' +৩০ পাবেন' : r.why === 'bad' ? 'কোডটি সঠিক নয়' : whyText(r.why));
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <View style={hs.row}>
        <Orb icon="heart" color={C.red} bg={C.redBg} size={44} />
        <View style={{ flex: 1 }}>
          <Text style={hs.h2}>দাওয়াত দিন</Text>
          <Text style={hs.small}>আপনার কোডে আসা মানুষটি ৭টি সফল দিন পূর্ণ করলে আপনি +৩০। এ পর্যন্ত {bn(me.refs)} জন।</Text>
        </View>
      </View>
      <Pressable onPress={share} accessibilityRole="button" accessibilityLabel={'দাওয়াত কোড ' + me.ref_code + ', শেয়ার করুন'} style={({ pressed }) => [st.code, pressed && { opacity: 0.8 }]}>
        <Text style={st.codeText}>{me.ref_code}</Text>
        <Icon name="share" size={18} width={2.2} color={C.blue} />
      </Pressable>
      {me.can_claim ? (
        <>
          <Text style={hs.small}>কেউ আপনাকে দাওয়াত দিয়েছেন? তাঁর কোড দিন (যোগ দেওয়ার ৭ দিনের মধ্যে, একবার):</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={code}
              onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              maxLength={6}
              autoCapitalize="characters"
              placeholder="ABC234"
              placeholderTextColor={C.faint}
              style={[st.input, { flex: 1 }]}
              accessibilityLabel="দাওয়াত কোড"
            />
            <Btn title="বসান" onPress={claim} disabled={code.length !== 6} loading={busy} />
          </View>
        </>
      ) : null}
    </Card>
  );
}

const st = StyleSheet.create({
  crown: { width: 54, height: 54, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  path: { height: 32, justifyContent: 'center', marginTop: 4 },
  pathLine: { position: 'absolute', left: 15, right: 15, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.16)' },
  pathFill: { height: 2, borderRadius: 1, backgroundColor: SKY.glow },
  pathNodes: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pathNum: { width: 30, textAlign: 'center', fontFamily: F.b5, fontSize: 11.5, color: SKY.mute, marginTop: -8 },
  nextBox: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 9 },
  glow: { borderColor: H.line, borderWidth: 1.5 },
  freeze: { width: 28, height: 28, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  freezeOn: { backgroundColor: '#5DB8E6', borderColor: '#5DB8E6' },
  dot: { width: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  dOk: { backgroundColor: H.sky },
  dFrozen: { backgroundColor: '#5DB8E6' },
  dNone: { backgroundColor: C.sky100 },
  dToday: { borderWidth: 2, borderColor: C.navy },
  dLabel: { fontFamily: F.b4, fontSize: 10.5, color: C.muted },
  cell: { flex: 1, aspectRatio: 1, borderRadius: 9, backgroundColor: C.ground, borderWidth: 1, borderColor: C.lineSoft, alignItems: 'center', justifyContent: 'center' },
  cellOn: { backgroundColor: H.sky, borderColor: H.sky },
  cellCur: { borderWidth: 1.5, borderColor: H.sky, borderStyle: 'dashed' },
  cellText: { fontFamily: F.b4, fontSize: 11, color: C.muted },
  chart: { flexDirection: 'row', gap: 8, height: 150, alignItems: 'stretch' },
  barNum: { fontFamily: F.b4, fontSize: 10.5, color: C.muted, height: 16 },
  barTrack: { width: '70%', flex: 1, borderRadius: 8, backgroundColor: C.ground, justifyContent: 'flex-end', overflow: 'hidden' },
  barFill: { width: '100%', borderRadius: 8, backgroundColor: '#BFE9FA' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  badge: { width: '33.33%', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  badgeCore: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  badgeName: { fontFamily: F.b6, fontSize: 12.5, color: C.navy, textAlign: 'center', lineHeight: 17 },
  badgeSub: { fontFamily: F.b4, fontSize: 10.5, color: C.muted, textAlign: 'center', lineHeight: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  setTitle: { fontFamily: F.b6, fontSize: 14.5, color: C.navy, lineHeight: 20 },
  input: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 14, fontFamily: F.b5, fontSize: 15.5, color: C.navy },
  code: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, height: 56, borderRadius: 16, borderWidth: 1.5, borderColor: C.line, borderStyle: 'dashed', backgroundColor: C.sky100 },
  codeText: { fontFamily: F.h7, fontSize: 24, letterSpacing: 6, color: C.blue },
});
