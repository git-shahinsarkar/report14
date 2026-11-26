import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, LayoutAnimation, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { addDays, bn, dateKey, longDate, minutesText } from '../bn';
import { DAILY_GROUPS, WAQT_NAMES, WAQT_STATUS } from '../forms';
import { Icon } from '../icons';
import { useNav } from '../nav';
import { hasSocialPermission, openSocialSettings, readSocialUsage, SOCIAL_APPS, SOCIAL_LOOKBACK_DAYS, socialSupported } from '../social';
import { ALONE, FORCED, forcedList, KAZA, NAMAZ_KEY, outsideTime, REASON_LOOK, ReasonItem, reasonItems, ReasonKind } from '../namaz';
import { Day, emptyDay, useDoc, useMonth, useStore, Waqt } from '../store';
import { C, F } from '../theme';
import { BottomBar, Btn, Card, CardTitle, Dialog, Header, Rise, s, Stepper, Switcher, useSaved } from '../ui';

export default function Daily({ date: first }: { date: string }) {
  const nav = useNav();
  const [date, setDate] = useState(first);
  const today = dateKey(new Date());
  const days = useMonth(date.slice(0, 7));

  return (
    <View style={s.screen}>
      <Header title="দৈনিক রিপোর্ট" onBack={nav.back}>
        <Switcher
          label={longDate(date)}
          onPrev={() => setDate(addDays(date, -1))}
          onNext={() => setDate(addDays(date, 1))}
          nextDisabled={date >= today}
        />
      </Header>
      {days ? <Form key={date} date={date} saved={days[date]} /> : null}
    </View>
  );
}

const WAQT_LOOK = [
  { bg: C.white, fg: C.muted, bd: C.line },
  { bg: C.blue, fg: C.white, bd: C.blue },
  { bg: C.sky100, fg: C.navy, bd: C.sky },
  { bg: C.amberBg, fg: C.amberText, bd: C.amberLine },
];

/**
 * নামাজের আইকন: কোণে যেগুলোর কারণ এখনো লেখা হয়নি তাদের সংখ্যা।
 * কমলা = জোরপূর্বক জামায়াত (আইকন আর সংখ্যা পালা করে বড়-ছোট), লাল = কাযা (লাফ আর ঢেউ),
 * বেগুনি = একাকী (আলতো করে ওঠানামা)। কারণ জমা দিলে সংখ্যা কমে, শূন্য হলে চিহ্ন মিলিয়ে যায়।
 */
function NamazMark({ forced, alone, kaza }: { forced: number; alone: number; kaza: number }) {
  const f = useRef(new Animated.Value(0)).current;
  const k = useRef(new Animated.Value(0)).current;
  const a = useRef(new Animated.Value(0)).current;
  const hasF = forced > 0;
  const hasK = kaza > 0;
  const hasA = alone > 0;
  useEffect(() => {
    const loops: Animated.CompositeAnimation[] = [];
    const loop = (v: Animated.Value, on: boolean, steps: Animated.CompositeAnimation[]) => {
      if (!on) return v.setValue(0);
      const l = Animated.loop(Animated.sequence(steps));
      l.start();
      loops.push(l);
    };
    loop(f, hasF, [
      Animated.timing(f, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(f, { toValue: 0, duration: 650, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]);
    loop(k, hasK, [
      Animated.timing(k, { toValue: 1, duration: 380, easing: Easing.out(Easing.back(3)), useNativeDriver: true }),
      Animated.timing(k, { toValue: 0, duration: 320, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      Animated.delay(700),
    ]);
    loop(a, hasA, [
      Animated.timing(a, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(a, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]);
    return () => loops.forEach((l) => l.stop());
  }, [hasF, hasK, hasA, f, k, a]);

  const iconScale = f.interpolate({ inputRange: [0, 1], outputRange: [1, 0.84] });
  const iconTurn = k.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-9deg'] });
  const any = hasF || hasK || hasA;
  const tint = hasF ? '#FEF3C7' : hasK ? '#FFE4E9' : '#E0E7FF';
  const ink = hasF ? '#B45309' : hasK ? KAZA : hasA ? ALONE : C.blue;
  return (
    <View style={st.markBox}>
      <Animated.View style={[st.markIcon, any && { backgroundColor: tint }, { transform: [{ scale: iconScale }, { rotate: iconTurn }] }]}>
        <Icon name="namaz" size={22} width={2} color={ink} />
      </Animated.View>
      {hasF ? (
        <Animated.View style={[st.badge, st.badgeTop, { backgroundColor: FORCED, transform: [{ scale: f.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1.22] }) }] }]}>
          <Text style={[st.badgeText, { color: '#3B1D00' }]}>{bn(forced)}</Text>
        </Animated.View>
      ) : null}
      {hasA ? (
        <Animated.View style={[st.badge, st.badgeLeft, { backgroundColor: ALONE, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) }] }]}>
          <Text style={[st.badgeText, { color: C.white }]}>{bn(alone)}</Text>
        </Animated.View>
      ) : null}
      {hasK ? (
        <View style={[st.badgeBottom, { position: 'absolute' }]}>
          <Animated.View style={[st.wave, { borderColor: KAZA, opacity: k.interpolate({ inputRange: [0, 1], outputRange: [0, 0.7] }), transform: [{ scale: k.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }] }]} />
          <Animated.View style={[st.badge, { position: 'relative', backgroundColor: KAZA, transform: [{ translateY: k.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) }, { scale: k.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) }] }]}>
            <Text style={[st.badgeText, { color: C.white }]}>{bn(kaza)}</Text>
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

/** একটি কারণের ঘর: শুধু লেখার জায়গা; নিচের "ঠিক আছে" চাপলে সব একসাথে জমা হয় */
function ReasonRow({ item, value, onChange }: { item: ReasonItem; value: string; onChange: (text: string) => void }) {
  const look = REASON_LOOK[item.kind];
  return (
    <View style={{ gap: 6 }}>
      <Text style={[st.reasonTitle, { color: look.ink }]}>{WAQT_NAMES[item.i]} · {look.name}</Text>
      <TextInput value={value} onChangeText={(t) => onChange(t.slice(0, 200))} placeholder={look.hint} accessibilityLabel={WAQT_NAMES[item.i] + ' ' + look.name + ' কারণ'} maxLength={200} multiline style={[s.input, st.reasonInput, { borderColor: look.color }]} />
    </View>
  );
}

const TOGGLES: { k: 'paper' | 'body' | 'self'; label: string }[] = [
  { k: 'paper', label: 'পত্রিকা পাঠ' },
  { k: 'body', label: 'শরীরচর্চা' },
  { k: 'self', label: 'আত্মসমালোচনা' },
];

function Form({ date, saved }: { date: string; saved: Day | undefined }) {
  const nav = useNav();
  const { saveDay } = useStore();
  const saved$ = useSaved();
  const [day, setDay] = useState<Day>(saved ?? emptyDay());
  const [perm, setPerm] = useState(false);
  const namazDoc = useDoc(NAMAZ_KEY) ?? {};
  const [reasons, setReasons] = useState(false);

  const today = dateKey(new Date());
  const readable = date <= today && date > addDays(today, -SOCIAL_LOOKBACK_DAYS);

  /** ফোনের স্ক্রিন টাইম থেকে এই দিনের সোশ্যাল মিডিয়ার সময় আনে */
  const refreshSocial = useCallback(() => {
    if (!socialSupported) return;
    const ok = hasSocialPermission();
    setPerm(ok);
    if (!ok || !readable) return;
    readSocialUsage(date).then((u) => {
      if (u) setDay((d) => ({ ...d, soc: u }));
    });
  }, [date, readable]);

  useEffect(() => {
    refreshSocial();
    // সেটিংস থেকে অনুমতি দিয়ে ফিরলে আবার পড়ে
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshSocial();
    });
    return () => sub.remove();
  }, [refreshSocial]);

  const setV = (k: string, v: number) => setDay((d) => ({ ...d, v: { ...d.v, [k]: v } }));
  /**
   * ওয়াক্তের অবস্থা বদলায়। জামায়াত না থাকলে জোরপূর্বক চিহ্ন ও তার কারণ মুছে যায়,
   * কাজা না থাকলে কাজার কারণও মুছে যায়।
   */
  const setWaqt = (i: number, value: Waqt, forced: boolean) =>
    setDay((d) => {
      const namaz = d.namaz.slice();
      namaz[i] = value;
      const why: Record<string, string> = { ...(d.why ?? {}) };
      const kz: Record<string, string> = { ...(d.kz ?? {}) };
      const al: Record<string, string> = { ...(d.al ?? {}) };
      if (value === 1 && forced) why[i] = why[i] ?? '';
      else delete why[i];
      if (value !== 3) delete kz[i];
      if (value !== 2) delete al[i];
      return { ...d, namaz, why, kz, al };
    });

  /**
   * মসজিদের জামায়াতের সময় চালু থাকলে: সময়ের ভেতরে চাপলে সরাসরি জামায়াত।
   * সময়ের বাইরে হলে আগে একাকী, তারপর কাজা, তারপর জামায়াত — সেই জামায়াত "জোরপূর্বক" হিসেবে
   * নামাজের আইকনে গোনা হয়; কোনো জানালা খোলে না, কারণ পরে ইচ্ছা হলে লেখা যায়।
   */
  const tapWaqt = (i: number) => {
    const outside = outsideTime(namazDoc, i, date, today, new Date());
    const order: Waqt[] = outside ? [0, 2, 3, 1] : [0, 1, 2, 3];
    const next = order[(order.indexOf(day.namaz[i]) + 1) % 4];
    setWaqt(i, next, outside);
  };
  const forced = forcedList(day);
  const items = reasonItems(day);
  const pending = items.filter((x) => !x.text);
  const done = items.filter((x) => x.text);
  const count = (k: ReasonKind) => pending.filter((x) => x.kind === k).length;
  const [editing, setEditing] = useState<string | null>(null);
  /** লেখা চলছে এমন কারণগুলো; "ঠিক আছে" বা জানালা বন্ধ করলেই সব একসাথে ফোনে রাখা হয় */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draftOf = (x: ReasonItem) => drafts[x.kind + x.i] ?? x.text ?? '';
  const setDraft = (x: ReasonItem, t: string) => setDrafts((d) => ({ ...d, [x.kind + x.i]: t }));
  const closeReasons = () => {
    let next = day;
    let changed = false;
    for (const x of items) {
      const key = x.kind + x.i;
      if (!(key in drafts)) continue;
      const t = drafts[key].trim().slice(0, 200);
      if (t === (x.text ?? '')) continue;
      const bag = { ...(next[x.kind] ?? {}) } as Record<number, string>;
      if (t) bag[x.i] = t; else delete bag[x.i];
      next = { ...next, [x.kind]: bag };
      changed = true;
    }
    if (changed) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setDay(next);
      saveDay(date, stamp(next));
    }
    setDrafts({});
    setEditing(null);
    setReasons(false);
  };
  /** সংরক্ষণের সময় সেই দিনের নামাজ-সেটিং ও প্রথম পূরণের তারিখ জুড়ে দেয় */
  const stamp = (d: Day): Day => ({
    ...d,
    ns: { on: namazDoc.on === '1' ? 1 : 0, free: namazDoc.free === '1' ? 1 : 0 },
    fd: d.fd ?? saved?.fd ?? today,
  });

  const jamaat = day.namaz.filter((w) => w === 1).length;
  const kaza = day.namaz.filter((w) => w === 3).length;
  const apps = Object.entries(day.soc?.apps ?? {}).sort((a, b) => b[1] - a[1]);

  const save = async () => {
    await saveDay(date, stamp(day));
    saved$();
    nav.back();
  };

  return (
    <>
      <Rise>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Card>
          <View style={s.cardTitleRow}>
            <Pressable
              onPress={() => setReasons(true)}
              disabled={items.length === 0}
              accessibilityRole="button"
              accessibilityLabel={'নামাজ' + (pending.length ? ', কারণ বাকি ' + bn(pending.length) + 'টি' : '') + (items.length ? ', কারণ লিখতে চাপুন' : '')}
              style={st.namazHead}
            >
              <NamazMark forced={count('why')} alone={count('al')} kaza={count('kz')} />
              <Text style={s.cardTitle}>নামাজ</Text>
            </Pressable>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text style={s.muted}>জামায়াত {bn(jamaat)} · কাজা {bn(kaza)}</Text>
                <Pressable
                  onPress={() => nav.go({ name: 'namaz' })}
                  accessibilityRole="button"
                  accessibilityLabel="নামাজের সেটিং"
                  style={st.gear}
                >
                  <Icon name="settings" size={20} width={2} />
                </Pressable>
            </View>
          </View>
          <View style={{ flexDirection: 'row' }}>
            {WAQT_NAMES.map((name, i) => {
              const look = WAQT_LOOK[day.namaz[i]];
              const isForced = forced.includes(i);
              return (
                <Pressable
                  key={name}
                  onPress={() => tapWaqt(i)}
                  accessibilityRole="button"
                  accessibilityLabel={name + ': ' + WAQT_STATUS[day.namaz[i]]}
                  style={st.waqt}
                >
                  <View style={[st.waqtDot, { backgroundColor: look.bg, borderColor: isForced ? FORCED : look.bd }, isForced && { borderWidth: 2.5 }]}>
                    <Text style={[st.waqtName, { color: look.fg }]}>{name}</Text>
                  </View>
                  <Text style={st.waqtStatus}>{WAQT_STATUS[day.namaz[i]]}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={s.muted}>
            {namazDoc.on === '1' && namazDoc.free !== '1'
              ? 'জামায়াতের সময়ের ভেতরে চাপলে জামায়াত; সময়ের বাইরে একাকী → কাজা → জোরপূর্বক জামায়াত'
              : 'চাপ দিলে বদলাবে: জামায়াত → একাকী → কাজা'}
          </Text>
          {pending.map((x) => (
            <Pressable key={x.kind + x.i} onPress={() => setReasons(true)} accessibilityRole="button" style={[st.alert, { borderLeftColor: REASON_LOOK[x.kind].color }]}>
              <Text style={[st.alertText, { color: REASON_LOOK[x.kind].ink }]}>{WAQT_NAMES[x.i]} · {REASON_LOOK[x.kind].name}</Text>
              <Text style={st.alertHint}>কারণ লিখুন</Text>
              <Icon name="right" size={16} width={2} color={REASON_LOOK[x.kind].ink} />
            </Pressable>
          ))}
          {done.length ? (
            <Pressable onPress={() => setReasons(true)} accessibilityRole="button" hitSlop={6}>
              <Text style={s.muted}>✓ কারণ দেওয়া হয়েছে {bn(done.length)}টি · দেখুন বা বদলান</Text>
            </Pressable>
          ) : null}
        </Card>

        {DAILY_GROUPS.map((g) => (
          <Card key={g.title}>
            <CardTitle icon={g.icon} title={g.title} />
            <View style={s.grid}>
              {g.fields.map((f) => (
                <Stepper key={f.k} label={f.label} step={f.step} value={day.v[f.k] || 0} onChange={(v) => setV(f.k, v)} />
              ))}
            </View>
          </Card>
        ))}

        <Card>
          <CardTitle icon="phone" title="সোশ্যাল মিডিয়া" />
          {!socialSupported ? (
            <>
              <Text style={s.muted}>এই ফোনে স্ক্রিন টাইম নিজে নিজে পড়া যায় না, তাই সময়টি হাতে লিখুন।</Text>
              <View style={s.grid}>
                <Stepper label="সময় · ঘণ্টা" step={0.5} value={day.v.soc || 0} onChange={(v) => setV('soc', v)} />
              </View>
            </>
          ) : !perm && !day.soc ? (
            <>
              <Text style={s.muted}>
                এই ঘরটি হাতে লেখা যায় না। ফোনের স্ক্রিন টাইম থেকে সময় নিজে নিজে আসবে — তার জন্য একবার "Usage access" অনুমতি চালু করুন।
              </Text>
              <Btn kind="outline" title="অনুমতি দিন" onPress={openSocialSettings} />
            </>
          ) : (
            <>
              <View style={st.socBox} accessible accessibilityLabel={'সোশ্যাল মিডিয়া মোট ' + minutesText(day.soc?.total ?? 0) + ', বদলানো যায় না'}>
                <Text style={st.socTotal}>{day.soc ? minutesText(day.soc.total) : '—'}</Text>
                <View style={st.lockRow}>
                  <Icon name="lock" size={16} color={C.muted} />
                  <Text style={s.muted}>স্ক্রিন টাইম থেকে নিজে আসে · বদলানো যায় না</Text>
                </View>
              </View>
              {!day.soc ? <Text style={s.muted}>এই দিনের স্ক্রিন টাইম ফোনে আর পাওয়া যাচ্ছে না।</Text> : null}
              {day.soc && apps.length === 0 ? <Text style={s.muted}>এই দিনে কোনো সোশ্যাল মিডিয়া ব্যবহার পাওয়া যায়নি।</Text> : null}
              {apps.map(([pkg, min]) => (
                <View key={pkg} style={st.appRow}>
                  <Text style={st.appName}>{SOCIAL_APPS[pkg] ?? pkg}</Text>
                  <Text style={st.appMin}>{minutesText(min)}</Text>
                </View>
              ))}
            </>
          )}
        </Card>

        <Card>
          <CardTitle icon="moon" title="ঘুম" />
          <View style={s.grid}>
            <Stepper label="ঘুম · ঘণ্টা" step={0.5} value={day.v.slp || 0} onChange={(v) => setV('slp', v)} />
          </View>
        </Card>

        <Card style={{ gap: 10 }}>
          <CardTitle icon="check" title="আজ করেছি" />
          {TOGGLES.map((t) => {
            const on = day[t.k];
            return (
              <Pressable
                key={t.k}
                onPress={() => setDay((d) => ({ ...d, [t.k]: !on }))}
                accessibilityRole="switch"
                accessibilityState={{ checked: on }}
                style={[st.toggle, on && { backgroundColor: C.blue, borderColor: C.blue }]}
              >
                <Text style={[st.toggleText, on && { color: C.white }]}>{t.label}</Text>
                <Text style={[st.toggleState, on && { color: C.white }]}>{on ? 'হয়েছে' : 'হয়নি'}</Text>
              </Pressable>
            );
          })}
        </Card>
      </ScrollView>
      </Rise>
      <BottomBar>
        <Btn title="সংরক্ষণ করুন" onPress={save} />
      </BottomBar>

      <Dialog visible={reasons} onClose={closeReasons} title="নামাজের কারণ">
        <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 14 }} keyboardShouldPersistTaps="handled">
          {pending.length ? <Text style={s.muted}>কারণ লিখে নিচের "ঠিক আছে" চাপুন, সব একসাথে জমা হবে। না লিখলেও রিপোর্ট জমা দেওয়া যায়।</Text> : <Text style={[s.muted, { color: '#166534' }]}>সব কারণ জমা দেওয়া হয়েছে।</Text>}
          {pending.map((x) => (
            <ReasonRow key={x.kind + x.i} item={x} value={draftOf(x)} onChange={(t) => setDraft(x, t)} />
          ))}
          {done.length ? (
            <View style={{ gap: 8 }}>
              <Text style={st.doneHead}>জমা দেওয়া কারণ</Text>
              {done.map((x) =>
                editing === x.kind + x.i ? (
                  <ReasonRow key={x.kind + x.i} item={x} value={draftOf(x)} onChange={(t) => setDraft(x, t)} />
                ) : (
                  <Pressable key={x.kind + x.i} onPress={() => setEditing(x.kind + x.i)} accessibilityRole="button" accessibilityLabel="বদলান" style={[st.doneRow, { borderLeftColor: REASON_LOOK[x.kind].color }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[st.reasonTitle, { color: REASON_LOOK[x.kind].ink, fontSize: 13 }]}>{WAQT_NAMES[x.i]} · {REASON_LOOK[x.kind].name}</Text>
                      <Text style={st.reasonLine}>{x.text}</Text>
                    </View>
                    <Icon name="pen" size={16} width={2} />
                  </Pressable>
                )
              )}
            </View>
          ) : null}
        </ScrollView>
        <Btn title="ঠিক আছে" onPress={closeReasons} />
      </Dialog>
    </>
  );
}

const st = StyleSheet.create({
  namazHead: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  reasonBox: { backgroundColor: C.ground, borderRadius: 12, padding: 12, gap: 4 },
  reasonLine: { fontFamily: F.b4, fontSize: 13, color: C.navy, lineHeight: 20 },
  reasonTitle: { fontFamily: F.b6, fontSize: 14 },
  reasonInput: { height: 72, textAlignVertical: 'top', paddingTop: 10, borderWidth: 1.5 },
  markBox: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  markIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: C.white },
  badgeTop: { top: -4, right: -6 },
  badgeLeft: { top: -4, left: -6 },
  submit: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.ground, borderRadius: 12, borderLeftWidth: 4, paddingVertical: 10, paddingHorizontal: 12 },
  alertText: { flex: 1, fontFamily: F.b6, fontSize: 14 },
  alertHint: { fontFamily: F.b5, fontSize: 13, color: C.muted },
  doneHead: { fontFamily: F.b6, fontSize: 13, color: '#166534' },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.ground, borderRadius: 12, borderLeftWidth: 4, padding: 10 },
  badgeBottom: { bottom: -4, right: -6, width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  wave: { position: 'absolute', width: 20, height: 20, borderRadius: 10, borderWidth: 2 },
  badgeText: { fontFamily: F.b6, fontSize: 11, lineHeight: 15 },
  gear: { width: 44, height: 44, borderRadius: 14, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  waqt: { flex: 1, alignItems: 'center', gap: 6 },
  waqtDot: { width: 52, height: 52, borderRadius: 26, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  waqtName: { fontFamily: F.b6, fontSize: 13 },
  waqtStatus: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  socBox: { backgroundColor: C.ground, borderRadius: 12, padding: 14, gap: 4 },
  socTotal: { fontFamily: F.h7, fontSize: 24, color: C.navy, lineHeight: 32 },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  appRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 36, borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  appName: { fontFamily: F.b5, fontSize: 15, color: C.navy },
  appMin: { fontFamily: F.b4, fontSize: 14, color: C.muted },
  toggle: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggleText: { fontFamily: F.b5, fontSize: 15, color: C.navy },
  toggleState: { fontFamily: F.b4, fontSize: 13, color: C.muted },
});
