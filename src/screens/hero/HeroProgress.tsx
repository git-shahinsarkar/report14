import React, { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { addDays, bn, longDate, parseDate, WEEK_SHORT, weekCol } from '../../bn';
import { Icon, IconName } from '../../icons';
import { timeText, waqtRange } from '../../namaz';
import { useNav } from '../../nav';
import { useToast } from '../../ui';
import { claimRef, errText, setAlias, whyText } from '../../hero/api';
import { LEVELS, PTS } from '../../hero/engine';
import { syncHeroNotifications } from '../../hero/notify';
import { HeroLog, heroNow, updateHero } from '../../hero/store';
import type { HeroData } from './Hero';
import { Bar, Chip, D, GhostBtn, Glass, GoldBtn, hs, MiniRing, Orb } from './parts';

export function ProgressTab({ H }: { H: HeroData }) {
  return (
    <>
      <LevelCard H={H} />
      <StreakCard H={H} />
      <Challenge40 H={H} />
      <WeekChart H={H} />
      <Badges H={H} />
      <Habits H={H} />
      <Identity H={H} />
      <Referral H={H} />
      <MosqueLink H={H} />
      <Rules />
    </>
  );
}

function LevelCard({ H }: { H: HeroData }) {
  const lv = H.extra?.level;
  if (!lv) return null;
  return (
    <Glass>
      <View style={hs.row}>
        <MiniRing pct={lv.pct} size={64}>
          <Icon name="crown" size={24} width={2} color={D.gold} />
        </MiniRing>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={hs.label}>স্তর {bn(lv.i + 1)}/{bn(LEVELS.length)}</Text>
          <Text style={hs.h1}>{lv.name}</Text>
          <Text style={hs.small}>{lv.sub} · মোট {bn(H.extra?.total ?? 0)} পয়েন্ট</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {LEVELS.map((l, i) => (
          <View key={l.name} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= lv.i ? D.gold : D.line }} />
        ))}
      </View>
      <Text style={hs.small}>{lv.next ? 'আর ' + bn(lv.left) + ' পয়েন্ট পরে “' + lv.next.name + '”' : 'সর্বোচ্চ স্তরে পৌঁছেছেন — মাশাআল্লাহ!'}</Text>
    </Glass>
  );
}

function StreakCard({ H }: { H: HeroData }) {
  const { calc, today } = H;
  if (!calc) return null;
  const strip = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  return (
    <Glass>
      <View style={hs.row}>
        <View style={st.flame}>
          <Icon name="fire" size={30} width={2} color={D.coral} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={hs.label}>ধারা</Text>
          <Text style={hs.h1}>{bn(calc.streak)} দিন</Text>
          <Text style={hs.small}>সেরা ধারা {bn(calc.best)} দিন · মোট সফল দিন {bn(calc.okDays)}</Text>
        </View>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {Array.from({ length: PTS.freezeMax }, (_, i) => (
              <View key={i} style={[st.freeze, i < calc.freezes && st.freezeOn]}>
                <Icon name="snow" size={15} width={2} color={i < calc.freezes ? D.night : D.mute} />
              </View>
            ))}
          </View>
          <Text style={[hs.small, { fontSize: 11 }]}>ফ্রিজ</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {strip.map((d) => {
          const c = calc.by[d];
          const isToday = d === today;
          const look = c?.ok ? st.dOk : c?.frozen ? st.dFrozen : st.dNone;
          return (
            <View key={d} style={{ alignItems: 'center', gap: 3 }}>
              <View style={[st.dot, look, isToday && st.dToday]}>{c?.frozen ? <Icon name="snow" size={10} width={2.4} color={D.night} /> : null}</View>
              <Text style={st.dLabel}>{bn(parseDate(d).getDate())}</Text>
            </View>
          );
        })}
      </View>
      <Text style={hs.small}>
        {calc.freezes >= PTS.freezeMax
          ? 'দুটি ফ্রিজই জমা — একদিন ছুটে গেলেও ধারা ভাঙবে না।'
          : 'আরও ' + bn(calc.toFreeze) + 'টি সফল দিনে একটি ফ্রিজ পাবেন (একদিন ছুটে গেলে ধারা বাঁচায়)।'}
      </Text>
      {calc.comeback ? (
        <View style={st.comeback}>
          <Icon name="refresh" size={18} width={2.2} color={D.gold} />
          <Text style={[hs.small, { flex: 1, color: D.sub }]}>
            ফিরে আসুন! টানা {bn(PTS.comebackDays)}টি সফল দিনে আগের {bn(calc.comeback.lost)} দিনের ধারার অর্ধেক ({bn(Math.floor(calc.comeback.lost / 2))} দিন) ফেরত পাবেন — বাকি {bn(calc.comeback.left)} দিন।
          </Text>
        </View>
      ) : null}
    </Glass>
  );
}

function Challenge40({ H }: { H: HeroData }) {
  const { calc, log, today } = H;
  const c = calc?.c40;
  // ৪০ দিন পূর্ণ হলে একবার তালিকায় তোলা
  useEffect(() => {
    if (c?.done && log && !log.c40done.includes(c.done)) updateHero((h) => void h.c40done.push(c.done));
  }, [c?.done, log]);
  if (!log) return null;
  const startNow = () => updateHero((h) => void (h.c40 = today));
  return (
    <Glass glow={!!c?.done}>
      <View style={hs.row}>
        <Orb icon="crescent" size={46} />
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
                    <Text style={[st.cellText, on && { color: D.night }]}>{bn(i + 1)}</Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      ) : null}
      {!c || c.failed || c.done ? <GoldBtn title={c ? 'আবার নতুন করে শুরু' : 'আজ থেকে শুরু করুন'} icon="crescent" onPress={startNow} /> : null}
      {log.c40done.length ? <Text style={hs.small}>এ পর্যন্ত {bn(log.c40done.length)} বার ৪০ দিন পূর্ণ হয়েছে।</Text> : null}
    </Glass>
  );
}

function WeekChart({ H }: { H: HeroData }) {
  const { calc, today } = H;
  if (!calc) return null;
  const max = Math.max(60, ...calc.week.map((w) => w.pts));
  const sum = calc.week.reduce((a, w) => a + w.pts, 0);
  return (
    <Glass>
      <View style={[hs.row, { justifyContent: 'space-between' }]}>
        <Text style={hs.h2}>শেষ ৭ দিন</Text>
        <Text style={[hs.h3, { color: D.gold }]}>{bn(sum)} পয়েন্ট</Text>
      </View>
      <View style={st.chart}>
        {calc.week.map((w) => (
          <View key={w.d} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
            <Text style={st.barNum}>{w.pts ? bn(w.pts) : ''}</Text>
            <View style={st.barTrack}>
              <View style={[st.barFill, { height: `${Math.max(3, (w.pts / max) * 100)}%` }, w.ok && { backgroundColor: D.gold }, w.d === today && { backgroundColor: D.coral }]} />
            </View>
            <Text style={[st.dLabel, w.d === today && { color: D.ink }]}>{w.d === today ? 'আজ' : WEEK_SHORT[weekCol(parseDate(w.d))]}</Text>
          </View>
        ))}
      </View>
      <Text style={hs.small}>সোনালি = সফল দিন</Text>
    </Glass>
  );
}

function Badges({ H }: { H: HeroData }) {
  const list = H.extra?.badges ?? [];
  const got = list.filter((b) => b.got).length;
  return (
    <Glass>
      <View style={[hs.row, { justifyContent: 'space-between' }]}>
        <Text style={hs.h2}>ব্যাজ</Text>
        <Text style={hs.small}>{bn(got)}/{bn(list.length)} অর্জিত</Text>
      </View>
      <View style={st.badges}>
        {list.map((b) => (
          <View key={b.id} style={[st.badge, !b.got && { opacity: 0.62 }]} accessible accessibilityLabel={b.name + ': ' + b.sub + (b.got ? ', অর্জিত' : ', ' + bn(Math.round(b.pct * 100)) + '%')}>
            <MiniRing pct={b.pct} size={58} color={b.got ? D.gold : D.amber}>
              <View style={[st.badgeCore, b.got && { backgroundColor: D.gold }]}>
                <Icon name={b.icon as IconName} size={20} width={2} color={b.got ? D.night : D.mute} />
              </View>
            </MiniRing>
            <Text style={st.badgeName} numberOfLines={2}>{b.name}</Text>
            <Text style={st.badgeSub} numberOfLines={2}>{b.sub}</Text>
          </View>
        ))}
      </View>
    </Glass>
  );
}

const GOALS = [0, 10, 15, 20, 30, 45, 60];
const BEDS = [21 * 60 + 30, 22 * 60, 22 * 60 + 30, 23 * 60, 23 * 60 + 30];

function Habits({ H }: { H: HeroData }) {
  const { log, namaz, today } = H;
  if (!log) return null;
  const fajrAt = waqtRange(namaz ?? {}, 0)[0];
  const change = (fn: (h: HeroLog) => void, notify = false) => {
    updateHero((h) => void fn(h), { now: true });
    const cur = heroNow();
    if (notify && cur) syncHeroNotifications(cur, namaz, { ask: true }).catch(() => {});
  };
  return (
    <Glass>
      <Text style={hs.h2}>অভ্যাসের সেটিং</Text>
      <View style={{ gap: 8 }}>
        <View style={hs.row}>
          <Icon name="target" size={18} width={2} color={D.gold} />
          <Text style={[hs.h3, { flex: 1 }]}>কুরআন পড়ার দৈনিক লক্ষ্য</Text>
        </View>
        <View style={st.chips}>
          {GOALS.map((g) => (
            <Chip
              key={g}
              label={g ? bn(g) + ' মিনিট' : 'বন্ধ'}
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
        <Text style={hs.small}>লক্ষ্য পূরণ হলে +{bn(PTS.goal)}। বদলালে আজ থেকে নতুন লক্ষ্য।</Text>
      </View>
      <View style={st.sep} />
      <View style={hs.row}>
        <Icon name="bed" size={18} width={2} color={D.gold} />
        <View style={{ flex: 1 }}>
          <Text style={hs.h3}>ঘুমের আগে মনে করানো</Text>
          <Text style={hs.small}>তাড়াতাড়ি ঘুমালে ফজরে ওঠা সহজ</Text>
        </View>
        <Switch
          value={log.bedOn}
          onValueChange={(v) => change((h) => void (h.bedOn = v), true)}
          trackColor={{ true: D.gold, false: 'rgba(255,255,255,0.2)' }}
          thumbColor={D.ink}
          accessibilityLabel="ঘুমের আগে মনে করানো"
        />
      </View>
      {log.bedOn ? (
        <View style={st.chips}>
          {BEDS.map((b) => (
            <Chip key={b} label={timeText(b)} on={log.bedAt === b} onPress={() => change((h) => void (h.bedAt = b), true)} />
          ))}
        </View>
      ) : null}
      <View style={st.sep} />
      <View style={hs.row}>
        <Icon name="alarm" size={18} width={2} color={D.gold} />
        <View style={{ flex: 1 }}>
          <Text style={hs.h3}>ফজরে জাগানোর নোটিফিকেশন</Text>
          <Text style={hs.small}>{timeText(fajrAt)} — নামাজের সেটিংয়ের ফজরের সময়</Text>
        </View>
        <Switch
          value={log.wakeOn}
          onValueChange={(v) => change((h) => void (h.wakeOn = v), true)}
          trackColor={{ true: D.gold, false: 'rgba(255,255,255,0.2)' }}
          thumbColor={D.ink}
          accessibilityLabel="ফজরে জাগানোর নোটিফিকেশন"
        />
      </View>
    </Glass>
  );
}

function Identity({ H }: { H: HeroData }) {
  const toast = useToast();
  const { me } = H;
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
    <Glass>
      <Text style={hs.h2}>লিডারবোর্ডে আমার পরিচয়</Text>
      <Text style={hs.small}>আসল নাম বা ছবি কোথাও দেখায় না — শুধু এই ছদ্মনাম। চাইলে পুরোপুরি লুকিয়ে রাখুন।</Text>
      <TextInput value={name} onChangeText={setName} maxLength={24} placeholder="ছদ্মনাম" placeholderTextColor={D.mute} style={hs.input} accessibilityLabel="ছদ্মনাম" />
      <View style={hs.row}>
        <Text style={[hs.h3, { flex: 1 }]}>লিডারবোর্ডে নাম দেখাবে</Text>
        <Switch value={me.show} onValueChange={(v) => save(v)} disabled={busy} trackColor={{ true: D.gold, false: 'rgba(255,255,255,0.2)' }} thumbColor={D.ink} accessibilityLabel="লিডারবোর্ডে নাম দেখাবে" />
      </View>
      {!me.show ? <Text style={hs.small}>অন্যরা আপনাকে “নাম গোপন” হিসেবে দেখবেন; আপনি নিজের অবস্থান দেখতে পাবেন।</Text> : null}
      <GhostBtn title="নাম সংরক্ষণ" icon="check" onPress={() => save()} disabled={busy || name.trim() === me.alias} />
    </Glass>
  );
}

function Referral({ H }: { H: HeroData }) {
  const toast = useToast();
  const { me } = H;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const share = () =>
    Share.share({ message: 'চলুন একসাথে ফজরের হিরো হই! “ব্যক্তিগত রিপোর্ট” অ্যাপের ফজরের হিরো পাতায় আমার দাওয়াত কোড দিন: ' + me.ref_code }).catch(() => {});
  const claim = async () => {
    setBusy(true);
    try {
      const r = await claimRef(code);
      toast(r.ok ? 'দাওয়াত কোড বসেছে — ' + (r.alias ?? '') + ' আপনার ৭টি সফল দিনের পর ৩০ পয়েন্ট পাবেন' : r.why === 'bad' ? 'কোডটি সঠিক নয়' : whyText(r.why));
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Glass>
      <View style={hs.row}>
        <Orb icon="heart" size={44} />
        <View style={{ flex: 1 }}>
          <Text style={hs.h2}>দাওয়াত দিন</Text>
          <Text style={hs.small}>আপনার কোডে যোগ দেওয়া মানুষটি ৭টি সফল দিন পূর্ণ করলে আপনি +৩০ পাবেন। এ পর্যন্ত {bn(me.refs)} জন।</Text>
        </View>
      </View>
      <Pressable onPress={share} accessibilityRole="button" accessibilityLabel={'দাওয়াত কোড ' + me.ref_code + ', শেয়ার করুন'} style={st.code}>
        <Text style={st.codeText}>{me.ref_code}</Text>
        <Icon name="share" size={18} width={2.2} color={D.gold} />
      </Pressable>
      {me.can_claim ? (
        <>
          <Text style={hs.small}>কেউ আপনাকে দাওয়াত দিয়েছেন? তাঁর কোড দিন (যোগ দেওয়ার ৭ দিনের মধ্যে, একবার):</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={code} onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, ''))} maxLength={6} autoCapitalize="characters" placeholder="ABC234" placeholderTextColor={D.mute} style={[hs.input, { flex: 1 }]} accessibilityLabel="দাওয়াত কোড" />
            <GoldBtn title="বসান" onPress={claim} disabled={code.length !== 6} loading={busy} />
          </View>
        </>
      ) : null}
    </Glass>
  );
}

function MosqueLink({ H }: { H: HeroData }) {
  const nav = useNav();
  if (!H.me?.mosque_maker) return null;
  return (
    <Glass>
      <View style={hs.row}>
        <Orb icon="mosque" size={44} />
        <View style={{ flex: 1 }}>
          <Text style={hs.h2}>মসজিদের ফজর QR</Text>
          <Text style={hs.small}>দায়িত্বশীল হিসেবে মসজিদের জন্য QR বানান — ছাপিয়ে মসজিদে রাখুন। ভোরে স্ক্যান করলে +১০।</Text>
        </View>
      </View>
      <GhostBtn title="মসজিদের QR বানান ও দেখুন" icon="qr" onPress={() => nav.go({ name: 'heroMosque' })} />
    </Glass>
  );
}

function Rules() {
  const [open, setOpen] = useState(false);
  const lines: [string, string][] = [
    ['সেদিনই রিপোর্ট লেখা', '+২০ (পরদিন লিখলে +১০)'],
    ['ফজরের চেক-ইন', '+১৫'],
    ['পাঁচ ওয়াক্ত পূর্ণ', '+১০'],
    ['কুরআন পড়া', 'প্রতি ৫ মিনিটে +২ (দিনে ২০)'],
    ['হাদীস পড়া', 'প্রতি ৫ মিনিটে +২ (দিনে ১০)'],
    ['সীরাহ শোনা', 'প্রতি ১০ মিনিটে +২ (দিনে ২০), পর্ব শেষে +৫'],
    ['কুরআনের নিজের লক্ষ্য', '+৫'],
    ['ফজর সাথী', 'প্রথম স্ক্যানে দুজনেই +১০; পরে নতুন সাথীতে +৪'],
    ['মসজিদের QR', '+১০ (দিনে একবার)'],
    ['দাওয়াত', '+৩০ (নতুনজনের ৭টি সফল দিনের পর)'],
    ['দায়িত্বশীলের সিগনেচার', 'সেই মাসের দিনগুলো ×১.২'],
    ['ধারার বোনাস', '৭+ দিনে ×১.১০, ৩০+ দিনে ×১.২৫'],
  ];
  return (
    <Glass>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={[hs.row, { justifyContent: 'space-between' }]}>
        <Text style={hs.h2}>পয়েন্ট ও নিয়ম</Text>
        <Icon name={open ? 'up' : 'down'} size={18} width={2.2} color={D.sub} />
      </Pressable>
      {open ? (
        <View style={{ gap: 8 }}>
          {lines.map(([a, b]) => (
            <View key={a} style={[hs.row, { alignItems: 'flex-start' }]}>
              <Text style={[hs.p, { flex: 1, color: D.ink }]}>{a}</Text>
              <Text style={[hs.p, { flex: 1.2, textAlign: 'right', color: D.gold }]}>{b}</Text>
            </View>
          ))}
          <Text style={hs.small}>
            সফল দিন = ফজর + সেদিনের রিপোর্ট (পরদিনের মধ্যে) + অন্তত ৫ মিনিট কুরআন। পড়ার সময় গোনা হয় শুধু সূরা/হাদীস পড়ার পাতায় আর “আজকের আয়াত/হাদীস” পর্দায় থাকলে; ৪৫ সেকেন্ড স্ক্রল না করলে গোনা থেমে যায়। লিডারবোর্ডে আগে সফল দিনের সংখ্যা, তারপর পয়েন্ট। সাপ্তাহিক বোর্ড প্রতি শনিবার নতুন করে শুরু।
          </Text>
          <Text style={hs.small}>নিয়ত শুধু আল্লাহর সন্তুষ্টি — পয়েন্ট কেবল ভালো অভ্যাসের সহায়ক।</Text>
        </View>
      ) : null}
    </Glass>
  );
}

const st = StyleSheet.create({
  flame: { width: 56, height: 56, borderRadius: 20, backgroundColor: 'rgba(240,138,93,0.16)', alignItems: 'center', justifyContent: 'center' },
  freeze: { width: 28, height: 28, borderRadius: 10, borderWidth: 1, borderColor: D.line, alignItems: 'center', justifyContent: 'center' },
  freezeOn: { backgroundColor: keepIce(), borderColor: keepIce() },
  dot: { width: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  dOk: { backgroundColor: D.gold },
  dFrozen: { backgroundColor: keepIce() },
  dNone: { backgroundColor: 'rgba(255,255,255,0.1)' },
  dToday: { borderWidth: 2, borderColor: D.ink },
  dLabel: { fontFamily: hs.small.fontFamily, fontSize: 10.5, color: D.mute },
  comeback: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: D.goldSoft, borderRadius: 14, padding: 10 },
  cell: { flex: 1, aspectRatio: 1, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  cellOn: { backgroundColor: D.gold },
  cellCur: { borderWidth: 1.5, borderColor: D.gold, borderStyle: 'dashed' },
  cellText: { fontFamily: hs.small.fontFamily, fontSize: 11, color: D.mute },
  chart: { flexDirection: 'row', gap: 8, height: 150, alignItems: 'stretch' },
  barNum: { fontFamily: hs.small.fontFamily, fontSize: 10.5, color: D.sub, height: 16 },
  barTrack: { width: '70%', flex: 1, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.06)', justifyContent: 'flex-end', overflow: 'hidden' },
  barFill: { width: '100%', borderRadius: 8, backgroundColor: 'rgba(244,201,93,0.45)' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  badge: { width: '33.33%', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  badgeCore: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.07)', alignItems: 'center', justifyContent: 'center' },
  badgeName: { fontFamily: hs.h3.fontFamily, fontSize: 12.5, color: D.ink, textAlign: 'center', lineHeight: 17 },
  badgeSub: { fontFamily: hs.small.fontFamily, fontSize: 10.5, color: D.mute, textAlign: 'center', lineHeight: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sep: { height: 1, backgroundColor: D.line },
  code: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, height: 56, borderRadius: 16, borderWidth: 1.5, borderColor: 'rgba(244,201,93,0.5)', borderStyle: 'dashed', backgroundColor: 'rgba(244,201,93,0.06)' },
  codeText: { fontFamily: hs.h1.fontFamily, fontSize: 24, letterSpacing: 6, color: D.gold },
});

function keepIce() {
  return '#9BD8F5FE';
}
