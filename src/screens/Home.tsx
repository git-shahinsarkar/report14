import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { addDays, bn, dateKey, longDate, monthTitle, parseDate, WEEK_SHORT, weekCol } from '../bn';
import { dayStatus, filledCount, SLOT_COUNT } from '../calc';
import { gaps, progressOf } from '../progress';
import { DualBar, Ring } from './Progress';
import { usePending } from '../cloud';
import { Icon, IconName } from '../icons';
import { Logo } from '../logo';
import { useNav } from '../nav';
import { unitType, useInbox as useJoinRequests, useOrg, unitOf } from '../org';
import { useInboxMsgs } from '../orgmsg';
import { planKey, useDoc, useMonth, useStore } from '../store';
import { C, F } from '../theme';
import { Btn, Card, Header, HeaderBtn, Rise, s, useTabSpace } from '../ui';

const R = 38;
const LEN = 2 * Math.PI * R;

export default function Home() {
  const nav = useNav();
  const tabSpace = useTabSpace();
  const { months } = useStore();
  const pending = usePending();
  const today = dateKey(new Date());
  const ym = today.slice(0, 7);
  const weekStart = addDays(today, -weekCol(parseDate(today)));
  const week = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(weekStart, i));

  const days = useMonth(ym);
  useMonth(week[0].slice(0, 7));
  useMonth(week[6].slice(0, 7));
  const planDoc = useDoc(planKey(ym));
  const plan = useMemo(() => planDoc ?? {}, [planDoc]);

  const filled = filledCount(days?.[today]);
  const prog = useMemo(() => progressOf(ym, days ?? {}, plan, today), [ym, days, plan, today]);
  const weak = gaps(prog);
  const msgs = useInboxMsgs();
  const inboxCount = pending + msgs.unread;
  // দুর্বলগুলো আগে, তারপর বাকি লক্ষ্যগুলো — মোট ৪টি
  const homeMetrics = [...weak, ...prog.metrics.filter((m) => m.pct != null && !weak.includes(m))].slice(0, 4);

  return (
    <View style={s.screen}>
      <Header
        title="ব্যক্তিগত রিপোর্ট"
        subtitle={longDate(today)}
        left={<View style={st.logo}><Logo size={50} radius={14} /></View>}
        right={
          <View style={{ flexDirection: 'row' }}>
            <View>
              <HeaderBtn icon="inbox" label={'ইনবক্স' + (inboxCount > 0 ? ', ' + bn(inboxCount) + 'টি নতুন' : '')} onPress={() => nav.go({ name: 'inbox' })} />
              {inboxCount > 0 ? <View style={st.badge} pointerEvents="none"><Text style={st.badgeText}>{inboxCount > 9 ? '৯+' : bn(inboxCount)}</Text></View> : null}
            </View>
            <HeaderBtn icon="scan" label="QR স্ক্যান করুন" onPress={() => nav.go({ name: 'scan' })} />
          </View>
        }
      />
      <Rise>
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: tabSpace }]}>
        <InboxAlert pending={pending} onPress={() => nav.go({ name: 'inbox' })} />
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <View accessible accessibilityLabel={bn(SLOT_COUNT) + 'টির মধ্যে ' + bn(filled) + 'টি ঘর পূরণ'}>
            <Svg width={92} height={92} viewBox="0 0 92 92">
              <Circle cx={46} cy={46} r={R} stroke={C.sky100} strokeWidth={9} fill="none" />
              <Circle
                cx={46} cy={46} r={R} stroke={C.sky} strokeWidth={9} fill="none" strokeLinecap="round"
                strokeDasharray={`${(LEN * filled) / SLOT_COUNT} ${LEN}`} transform="rotate(-90 46 46)"
              />
            </Svg>
            <View style={st.ringText}>
              <Text style={st.ringNum}>{bn(filled)}/{bn(SLOT_COUNT)}</Text>
            </View>
          </View>
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={s.muted}>আজকের রিপোর্ট</Text>
            <Text style={st.heroText}>
              {filled === 0 ? 'আজ এখনো কিছু লেখা হয়নি' : bn(SLOT_COUNT) + 'টি ঘরের ' + bn(filled) + 'টি পূরণ হয়েছে'}
            </Text>
            <Pressable onPress={() => nav.go({ name: 'daily', date: today })} accessibilityRole="button" style={st.heroBtn}>
              <Text style={st.heroBtnText}>{filled === 0 ? 'রিপোর্ট লিখুন' : 'বাকিগুলো লিখুন'}</Text>
            </Pressable>
          </View>
        </Card>

        <OrgCard />

        <View style={{ gap: 10 }}>
          <Text style={st.h2}>এই সপ্তাহ</Text>
          <View style={{ flexDirection: 'row' }}>
            {week.map((d, i) => {
              const isToday = d === today;
              const future = d > today;
              const status = dayStatus(months[d.slice(0, 7)]?.[d]);
              const look =
                status === 'full' ? st.dFull : status === 'partial' || isToday ? st.dPartial : st.dNone;
              return (
                <Pressable
                  key={d}
                  disabled={future}
                  onPress={() => nav.go({ name: 'daily', date: d })}
                  accessibilityRole="button"
                  accessibilityLabel={longDate(d)}
                  style={st.weekCell}
                >
                  <Text style={[st.weekName, isToday && { color: C.navy, fontFamily: F.b6 }]}>{isToday ? 'আজ' : WEEK_SHORT[i]}</Text>
                  <View style={[st.dot, look, isToday && st.dToday]}>
                    <Text style={[st.dotText, status === 'full' && { color: C.white }, status === 'none' && !isToday && { color: C.muted }]}>
                      {bn(parseDate(d).getDate())}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Card style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View>
              <Text style={st.h2}>পরিকল্পনা বনাম অর্জন</Text>
              <Text style={s.muted}>{monthTitle(ym)}</Text>
            </View>
            <Pressable onPress={() => nav.go({ name: 'progress', ym })} accessibilityRole="button" style={st.allBtn}>
              <Text style={st.allText}>বিশ্লেষণ</Text>
              <Icon name="right" size={14} width={2.4} color={C.blue} />
            </Pressable>
          </View>
          {prog.hasPlan ? (
            <>
              <Pressable onPress={() => nav.go({ name: 'progress', ym })} accessibilityRole="button" style={st.pvHead}>
                <Ring pct={prog.score} size={86} stroke={9} label={bn(prog.score) + '%'} />
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={st.pvLine}>{bn(prog.withGoal)}টি লক্ষ্যের <Text style={{ fontFamily: F.h6, color: '#15803D' }}>{bn(prog.met)}টি</Text> পূরণ</Text>
                  <View style={[st.pace, { backgroundColor: prog.ahead >= 0 ? '#DCFCE7' : '#FEE2E2' }]}>
                    <Icon name={prog.ahead >= 0 ? 'trend' : 'target'} size={13} width={2.4} color={prog.ahead >= 0 ? '#15803D' : '#B91C1C'} />
                    <Text style={[st.paceText, { color: prog.ahead >= 0 ? '#166534' : '#991B1B' }]}>{prog.ahead >= 0 ? 'সময়ের তুলনায় এগিয়ে' : bn(Math.abs(prog.ahead)) + '% পিছিয়ে'}</Text>
                  </View>
                  <Text style={s.muted}>মাসের বাকি {bn(prog.daysLeft)} দিন</Text>
                </View>
              </Pressable>
              {homeMetrics.map((m) => (
                <DualBar key={m.id} m={m} />
              ))}
            </>
          ) : (
            <>
              <Text style={s.muted}>মাসের পরিকল্পনা দিলে এখানে প্রতিটি কাজের অগ্রগতি, ঘাটতি আর প্রতিদিন কত লাগবে তা দেখাবে।</Text>
              <Btn kind="outline" title="মাসিক পরিকল্পনা ঠিক করুন" onPress={() => nav.go({ name: 'plan' })} />
            </>
          )}
        </Card>

        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Shortcut icon="target" title="মাসিক পরিকল্পনা" onPress={() => nav.go({ name: 'plan' })} />
            <Shortcut icon="trend" title="একনজরে রিপোর্ট" onPress={() => nav.go({ name: 'summary', ym })} />
          </View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Shortcut icon="year" title="বার্ষিক পরিকল্পনা" onPress={() => nav.go({ name: 'yearPlan' })} />
            <Shortcut icon="book" title="বইয়ের ছকে রিপোর্ট" onPress={() => nav.go({ name: 'table', ym })} />
          </View>
        </View>
      </ScrollView>
      </Rise>
    </View>
  );
}

/** ইনবক্সে নতুন কিছু থাকলে একটি ছোট কার্ড (রিপোর্টে সিগনেচার বাকি + না-পড়া সাংগঠনিক বার্তা) */
function InboxAlert({ pending, onPress }: { pending: number; onPress: () => void }) {
  const { list, unread } = useInboxMsgs();
  if (!pending && !unread) return null;
  const last = list.find((m) => !m.readAt);
  const parts = [unread ? bn(unread) + 'টি নতুন বার্তা' : '', pending ? bn(pending) + 'টি রিপোর্টে সিগনেচার বাকি' : ''].filter(Boolean);
  const sub = last ? (last.senderName || 'দায়িত্বশীল') + ': ' + (last.title || last.body || (last.hasPhoto ? 'একটি ছবি' : 'একটি লিংক')) : 'দেখে সিগনেচার দিন';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={'ইনবক্স: ' + parts.join(', ')} style={({ pressed }) => [st.alert, pressed && { opacity: 0.88 }]}>
      <View style={st.alertIcon}>
        <Icon name={unread ? 'megaphone' : 'pen'} size={20} width={2} color={C.white} />
        <View style={st.alertBadge}>
          <Text style={st.alertBadgeText}>{bn(pending + unread)}</Text>
        </View>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.alertTitle} numberOfLines={1}>{parts.join(' · ')}</Text>
        <Text style={st.alertSub} numberOfLines={1}>{sub}</Text>
      </View>
      <Icon name="right" size={18} width={2} color={C.onNavy} />
    </Pressable>
  );
}

/** সাংগঠনিক কাঠামো — হোমে সবচেয়ে চোখে পড়ার মতো জায়গায় */
function OrgCard() {
  const nav = useNav();
  const { org, ready } = useOrg();
  const linked = useDoc('orgmember');
  const root = unitOf(org, org.rootId);
  if (!ready) return null;
  if (!root) {
    const on = linked?.on === '1';
    return (
      <View style={st.orgCta}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={[st.orgIcon, { backgroundColor: C.sky100 }]}>
            <Icon name="tree" size={24} width={2} color={C.blue} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={st.orgCtaTitle}>সাংগঠনিক কাঠামো</Text>
            <Text style={s.muted} numberOfLines={2}>
              {on ? [linked?.duty, linked?.branch].filter(Boolean).join(' · ') || 'আপনি একটি কাঠামোয় যুক্ত আছেন' : 'ইউনিট, দায়িত্বশীল ও জনশক্তি — সব এক জায়গায়, ফোনেই'}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {on ? (
            <>
              <OrgPill icon="inbox" title="বার্তা" onPress={() => nav.go({ name: 'orgMessages', tab: 'in' })} primary />
              <OrgPill icon="tree" title="কাঠামো" onPress={() => nav.go({ name: 'org' })} />
            </>
          ) : (
            <>
              <OrgPill icon="plus" title="তৈরি করুন" onPress={() => nav.go({ name: 'org' })} primary />
              <OrgPill icon="qr" title="কোডে যুক্ত হোন" onPress={() => nav.go({ name: 'orgJoin' })} />
            </>
          )}
        </View>
      </View>
    );
  }
  return <OwnerOrgCard rootName={root.name} rootType={unitType(root)} />;
}

function OwnerOrgCard({ rootName, rootType }: { rootName: string; rootType: string }) {
  const nav = useNav();
  const { org } = useOrg();
  const requests = useJoinRequests();
  const resp = org.people.filter((p) => p.kind === 'resp').length;
  const member = org.people.filter((p) => p.kind === 'member').length;
  const units = Math.max(0, org.units.length - 1);
  const onApp = new Set(org.people.map((p) => p.userId).filter(Boolean)).size;
  return (
    <Pressable onPress={() => nav.go({ name: 'org' })} accessibilityRole="button" accessibilityLabel={'সাংগঠনিক কাঠামো: ' + rootName} style={({ pressed }) => [st.org, pressed && { opacity: 0.92 }]}>
      <View style={st.orgGlow} pointerEvents="none" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={st.orgIcon}>
          <Icon name="tree" size={24} width={2} color={C.navy} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={st.orgKicker}>সাংগঠনিক কাঠামো · {rootType}</Text>
          <Text style={st.orgName} numberOfLines={1}>{rootName}</Text>
        </View>
        {requests.length ? (
          <View style={st.orgReq}>
            <Text style={st.orgReqText}>{bn(requests.length)}টি অনুরোধ</Text>
          </View>
        ) : (
          <Icon name="right" size={20} width={2} color={C.onNavy} />
        )}
      </View>
      <View style={st.orgStats}>
        <OrgStat n={resp} label="দায়িত্বশীল" />
        <View style={st.orgDiv} />
        <OrgStat n={member} label="জনশক্তি" />
        <View style={st.orgDiv} />
        <OrgStat n={units} label="ইউনিট" />
        <View style={st.orgDiv} />
        <OrgStat n={onApp} label="অ্যাপে" />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable onPress={() => nav.go({ name: 'orgSend' })} accessibilityRole="button" style={({ pressed }) => [st.orgAct, st.orgActOn, pressed && { opacity: 0.85 }]}>
          <Icon name="megaphone" size={16} width={2} color={C.navy} />
          <Text style={[st.orgActText, { color: C.navy }]}>বার্তা পাঠান</Text>
        </Pressable>
        <Pressable onPress={() => nav.go({ name: 'org' })} accessibilityRole="button" style={({ pressed }) => [st.orgAct, pressed && { opacity: 0.85 }]}>
          <Icon name="users" size={16} width={2} color={C.white} />
          <Text style={st.orgActText}>{requests.length ? 'অনুরোধ দেখুন' : 'কাঠামো খুলুন'}</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

function OrgStat({ n, label }: { n: number; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text style={st.orgStatN}>{bn(n)}</Text>
      <Text style={st.orgStatL} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function OrgPill({ icon, title, onPress, primary }: { icon: IconName; title: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.pill, primary && st.pillOn, pressed && { opacity: 0.85 }]}>
      <Icon name={icon} size={16} width={2.2} color={primary ? C.white : C.blue} />
      <Text style={[st.pillText, primary && { color: C.white }]} numberOfLines={1}>{title}</Text>
    </Pressable>
  );
}

function Shortcut({ icon, title, onPress }: { icon: IconName; title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.shortcut, pressed && { transform: [{ scale: 0.97 }], opacity: 0.9 }]}>
      <View style={st.shortcutIcon}>
        <Icon name={icon} size={20} width={2} />
      </View>
      <Text style={st.shortcutText} numberOfLines={2}>{title}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  allBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: C.sky100 },
  allText: { fontFamily: F.b6, fontSize: 13, color: C.blue },
  pvHead: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, borderRadius: 18, backgroundColor: C.ground },
  pvLine: { fontFamily: F.b5, fontSize: 15, color: C.navy },
  pace: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  paceText: { fontFamily: F.b6, fontSize: 12 },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.navy, borderRadius: 18, padding: 14 },
  alertIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  alertBadge: { position: 'absolute', top: -6, right: -6, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: C.navy },
  alertBadgeText: { fontFamily: F.b6, fontSize: 10.5, color: C.white },
  alertTitle: { fontFamily: F.h6, fontSize: 15, color: C.white },
  alertSub: { fontFamily: F.b4, fontSize: 13, color: C.onNavy },
  org: { backgroundColor: C.navy, borderRadius: 22, padding: 16, gap: 14, overflow: 'hidden' },
  orgGlow: { position: 'absolute', width: 220, height: 220, borderRadius: 110, right: -80, top: -110, backgroundColor: 'rgba(14,165,233,0.22)' },
  orgIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: C.sky, alignItems: 'center', justifyContent: 'center' },
  orgKicker: { fontFamily: F.b5, fontSize: 12.5, color: C.onNavy },
  orgName: { fontFamily: F.h7, fontSize: 20, color: C.white, lineHeight: 28 },
  orgReq: { backgroundColor: '#F59E0B', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  orgReqText: { fontFamily: F.b6, fontSize: 12, color: C.navy },
  orgStats: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 16, paddingVertical: 12 },
  orgDiv: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.14)' },
  orgStatN: { fontFamily: F.h7, fontSize: 20, color: C.white },
  orgStatL: { fontFamily: F.b5, fontSize: 12, color: C.onNavy },
  orgAct: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 42, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.12)' },
  orgActOn: { backgroundColor: C.sky },
  orgActText: { fontFamily: F.h6, fontSize: 14, color: C.white },
  orgCta: { backgroundColor: C.white, borderRadius: 20, padding: 16, gap: 14, borderWidth: 1, borderColor: C.lineSoft },
  orgCtaTitle: { fontFamily: F.h6, fontSize: 17, color: C.navy },
  pill: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, borderRadius: 13, backgroundColor: C.sky100 },
  pillOn: { backgroundColor: C.blue },
  pillText: { fontFamily: F.h6, fontSize: 14, color: C.blue },
  logo: { marginLeft: 8, marginRight: 4 },
  badge: { position: 'absolute', top: -4, right: 0, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.sky, borderWidth: 2, borderColor: C.navy, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeText: { fontFamily: F.b6, fontSize: 11, color: C.navy, lineHeight: 14 },
  ringText: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  ringNum: { fontFamily: F.h7, fontSize: 21, color: C.navy },
  heroText: { fontFamily: F.h6, fontSize: 18, color: C.navy, lineHeight: 25 },
  heroBtn: { alignSelf: 'flex-start', height: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: C.blue, justifyContent: 'center' },
  heroBtnText: { fontFamily: F.b6, fontSize: 15, color: C.white },
  h2: { fontFamily: F.h6, fontSize: 17, color: C.navy, lineHeight: 24 },
  weekCell: { flex: 1, alignItems: 'center', gap: 6, minHeight: 64 },
  weekName: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  dot: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  dotText: { fontFamily: F.b6, fontSize: 15, color: C.navy },
  dFull: { backgroundColor: C.blue, borderColor: C.blue },
  dPartial: { backgroundColor: C.sky100, borderColor: C.sky, borderWidth: 1.5 },
  dNone: { backgroundColor: C.white, borderColor: C.line },
  dToday: { borderColor: C.navy, borderWidth: 2.5 },
  shortcut: { flex: 1, minHeight: 60, borderRadius: 18, backgroundColor: C.sky100, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  shortcutIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  shortcutText: { flex: 1, fontFamily: F.b6, fontSize: 14, color: C.navy },
});
