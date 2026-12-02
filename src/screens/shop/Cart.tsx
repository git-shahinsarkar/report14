import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { loggedIn } from '../../cloud';
import { Icon, IconName } from '../../icons';
import { useNav } from '../../nav';
import { payOrder } from '../../pay';
import { RemoteConfig, useRemote, Zone } from '../../remote';
import {
  CartLine, clearCart, PayMethod, phoneOk, placeOrder, Product, productsById, savedShip, saveShip, setQty, Ship, taka, updateLine, useCart, Variant, variantsById,
} from '../../shop';
import { PROFILE_KEY, useDoc } from '../../store';
import { C, F } from '../../theme';
import { BottomBar, Btn, Card, Header, Notice, Rise, s } from '../../ui';
import { bnNum, Empty, SHOP_PAD, ShopImage } from './kit';

const EPS_LOGO = require('../../../assets/eps-pay.png');

type Live = { products: Map<string, Product>; variants: Map<string, Variant & { productId: string }> };
/** কার্টের পণ্য ও ভেরিয়েশনের এখনকার দাম ও স্টক সার্ভার থেকে মিলিয়ে নেয় */
function useLive(lines: CartLine[]) {
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState('');
  const ids = lines.map((l) => l.id + ':' + l.variant).sort().join(',');
  useEffect(() => {
    let on = true;
    if (!ids) {
      setLive({ products: new Map(), variants: new Map() });
      return;
    }
    Promise.all([productsById([...new Set(lines.map((l) => l.id))]), variantsById(lines.map((l) => l.variant).filter(Boolean))])
      .then(([products, variants]) => {
        if (!on) return;
        setLive({ products, variants });
        setError('');
        for (const [id, p] of products) updateLine(id, p);
      })
      .catch((e) => on && setError((e as Error).message));
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  return { live, error };
}
const priceOf = (l: CartLine, live: Live | null) => (l.variant ? live?.variants.get(l.variant)?.price : live?.products.get(l.id)?.price) ?? l.price;
const stockOf = (l: CartLine, live: Live | null) => (l.variant ? live?.variants.get(l.variant)?.stock : live?.products.get(l.id)?.stock);

type Issue = 'gone' | 'stock' | null;
function issueOf(l: CartLine, live: Live | null): Issue {
  if (!live) return null;
  const p = live.products.get(l.id);
  if (!p || (l.variant && !live.variants.get(l.variant))) return 'gone';
  if ((stockOf(l, live) ?? 0) < l.qty) return 'stock';
  return null;
}
function fee(subtotal: number, zone: Zone | undefined, cfg: RemoteConfig) {
  if (cfg.freeOver > 0 && subtotal >= cfg.freeOver) return 0;
  return zone?.fee ?? 0;
}

/** কার্ট: পরিমাণ বদলানো, সরানো, স্টক না থাকলে সতর্কতা, মোট হিসাব */
export function Cart() {
  const nav = useNav();
  const remote = useRemote();
  const lines = useCart();
  const { live, error } = useLive(lines);
  const subtotal = lines.reduce((a, l) => a + priceOf(l, live) * l.qty, 0);
  const issues = lines.map((l) => issueOf(l, live));
  const blocked = issues.some(Boolean) || !live;
  const cheapest = remote.zones.reduce<Zone | undefined>((a, z) => (!a || z.fee < a.fee ? z : a), undefined);
  const delivery = fee(subtotal, cheapest, remote);
  const toFree = remote.freeOver > 0 ? Math.max(0, remote.freeOver - subtotal) : 0;

  return (
    <View style={s.screen}>
      <Header title="কার্ট" subtitle={lines.length ? bnNum(lines.reduce((a, l) => a + l.qty, 0)) + 'টি জিনিস' : undefined} onBack={nav.back} />
      {lines.length === 0 ? (
        <Empty icon="cart" title="কার্ট খালি" sub="পছন্দের পণ্য কার্টে যোগ করুন।" action={<Btn title="কেনাকাটা শুরু করুন" onPress={() => nav.go({ name: 'shop' })} />} />
      ) : (
        <>
          <Rise>
            <ScrollView contentContainerStyle={[s.body, { paddingHorizontal: SHOP_PAD }]}>
              {error ? <Notice tone="error" text={error} /> : null}
              {remote.freeOver > 0 ? (
                <View style={st.freeBox}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Icon name="truck" size={18} width={2} color={toFree ? C.blue : '#15803D'} />
                    <Text style={st.freeText}>{toFree ? 'আর ' + taka(toFree) + '-এর কেনাকাটায় ডেলিভারি ফ্রি' : 'অভিনন্দন! ডেলিভারি ফ্রি'}</Text>
                  </View>
                  <View style={st.freeTrack}>
                    <View style={[st.freeFill, { width: `${Math.min(100, (subtotal / remote.freeOver) * 100)}%`, backgroundColor: toFree ? C.sky : '#16A34A' }]} />
                  </View>
                </View>
              ) : null}
              {lines.map((l, i) => {
                const issue = issues[i];
                const stock = stockOf(l, live);
                return (
                  <Card key={l.key} style={{ padding: 12, gap: 10 }}>
                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <Pressable onPress={() => nav.go({ name: 'product', id: l.id })} accessibilityRole="button" accessibilityLabel={l.title}>
                        <ShopImage uri={l.image} style={st.thumb} />
                      </Pressable>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={st.lineTitle} numberOfLines={2}>{l.title}</Text>
                        {l.label ? <Text style={st.variant}>{l.label}</Text> : null}
                        <Text style={st.linePrice}>{taka(priceOf(l, live))}</Text>
                        <View style={st.lineFoot}>
                          <View style={st.qtyBox}>
                            <Pressable onPress={() => setQty(l.key, l.qty - 1)} accessibilityRole="button" accessibilityLabel="কমান" style={st.qtyBtn}>
                              <Icon name={l.qty <= 1 ? 'trash' : 'minus'} size={16} width={2.2} color={l.qty <= 1 ? '#B91C1C' : C.blue} />
                            </Pressable>
                            <Text style={st.qty}>{bnNum(l.qty)}</Text>
                            <Pressable onPress={() => setQty(l.key, Math.min(l.qty + 1, Math.max(1, Math.min(20, stock ?? 20))))} accessibilityRole="button" accessibilityLabel="বাড়ান" style={st.qtyBtn}>
                              <Icon name="plus" size={16} width={2.2} />
                            </Pressable>
                          </View>
                          <Text style={st.lineSum}>{taka(priceOf(l, live) * l.qty)}</Text>
                        </View>
                      </View>
                    </View>
                    {issue ? (
                      <View style={st.issue}>
                        <Text style={st.issueText}>{issue === 'gone' ? 'পণ্যটি এখন আর পাওয়া যাচ্ছে না।' : stock && stock > 0 ? 'স্টকে আছে মাত্র ' + bnNum(stock) + 'টি।' : 'স্টক শেষ।'}</Text>
                        <Pressable onPress={() => setQty(l.key, issue === 'stock' && stock && stock > 0 ? stock : 0)} accessibilityRole="button" hitSlop={8}>
                          <Text style={[s.link, { color: '#B91C1C' }]}>{issue === 'stock' && stock && stock > 0 ? 'পরিমাণ ঠিক করুন' : 'সরিয়ে দিন'}</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </Card>
                );
              })}
              <Card style={{ gap: 10 }}>
                <Row label="পণ্যের দাম" value={taka(subtotal)} />
                <Row label={'ডেলিভারি' + (remote.zones.length > 1 ? ' (শুরু)' : '')} value={delivery === 0 ? 'ফ্রি' : taka(delivery)} />
                <View style={st.hr} />
                <Row label="মোট" value={taka(subtotal + delivery)} bold />
                {remote.zones.length > 1 ? <Text style={s.muted}>এলাকা অনুযায়ী ডেলিভারি চার্জ চেকআউটে ঠিক হবে।</Text> : null}
              </Card>
            </ScrollView>
          </Rise>
          <BottomBar>
            <Btn title={live ? 'চেকআউট করুন · ' + taka(subtotal + delivery) : 'দাম মিলিয়ে নেওয়া হচ্ছে…'} disabled={blocked} onPress={() => nav.go({ name: 'checkout' })} />
          </BottomBar>
        </>
      )}
    </View>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={[st.rowLabel, bold && { fontFamily: F.h6, fontSize: 17 }]}>{label}</Text>
      <Text style={[st.rowValue, bold && { fontFamily: F.h7, fontSize: 19, color: C.blue }]}>{value}</Text>
    </View>
  );
}

function Step({ n, title, icon, done }: { n: number; title: string; icon: IconName; done: boolean }) {
  return (
    <View style={st.stepHead}>
      <View style={[st.stepNum, done && { backgroundColor: '#16A34A' }]}>
        {done ? <Icon name="check" size={14} width={3} color={C.white} /> : <Text style={st.stepNumText}>{bnNum(n)}</Text>}
      </View>
      <Icon name={icon} size={18} width={2} color={C.navy} />
      <Text style={st.stepTitle}>{title}</Text>
    </View>
  );
}

/** চেকআউট: ঠিকানা → ডেলিভারি এলাকা → পেমেন্ট (ক্যাশ অন ডেলিভারি বা EPS অনলাইন) → সারাংশ */
export function Checkout() {
  const nav = useNav();
  const remote = useRemote();
  const lines = useCart();
  const profile = useDoc(PROFILE_KEY);
  const { live } = useLive(lines);
  const zones = remote.zones;
  const [ship, setShip] = useState<Ship>({ name: '', phone: '', address: '', city: '', area: zones[0]?.id ?? 'inside' });
  const [note, setNote] = useState('');
  const [remember, setRemember] = useState(true);
  const methods: PayMethod[] = [...(remote.cod ? (['cod'] as const) : []), ...(remote.eps ? (['eps'] as const) : [])];
  const [pay, setPay] = useState<PayMethod>(methods[0] ?? 'cod');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const [canOrder, setCanOrder] = useState<boolean | null>(null);
  const ready = useRef(false);

  useEffect(() => {
    loggedIn().then(setCanOrder);
    savedShip().then((x) => {
      if (x) setShip((cur) => ({ ...x, area: zones.some((z) => z.id === x.area) ? x.area : cur.area }));
      ready.current = true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (profile?.name && !ship.name) setShip((x) => (x.name ? x : { ...x, name: profile.name }));
  }, [profile?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!zones.some((z) => z.id === ship.area) && zones[0]) setShip((x) => ({ ...x, area: zones[0].id }));
    if (!methods.includes(pay) && methods[0]) setPay(methods[0]);
  }, [zones, methods.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  // শুধু ডিজিটাল পণ্য হলে ঠিকানা ও ডেলিভারি লাগে না
  const digitalOnly = lines.length > 0 && lines.every((l) => l.digital);
  const zone = digitalOnly ? undefined : zones.find((z) => z.id === ship.area);
  const subtotal = lines.reduce((a, l) => a + priceOf(l, live) * l.qty, 0);
  const delivery = digitalOnly ? 0 : fee(subtotal, zone, remote);
  const total = subtotal + delivery;
  const bad = { name: ship.name.trim().length < 2, phone: !phoneOk(ship.phone), address: !digitalOnly && ship.address.trim().length < 5 };
  const invalid = bad.name || bad.phone || bad.address || (!digitalOnly && !zone);
  const addressDone = !bad.name && !bad.phone && !bad.address;

  const submit = async () => {
    setTried(true);
    setError('');
    if (invalid || busy) return;
    setBusy('অর্ডার পাঠানো হচ্ছে…');
    let code = '';
    try {
      code = await placeOrder(lines, digitalOnly ? { ...ship, address: '', city: '', area: '' } : { ...ship, city: '' }, note, pay);
      if (remember && !digitalOnly) await saveShip({ ...ship, name: ship.name.trim(), address: ship.address.trim(), city: '' });
      clearCart();
    } catch (e) {
      setError((e as Error).message);
      setBusy('');
      return;
    }
    if (pay === 'eps') {
      setBusy('পেমেন্ট পাতা খোলা হচ্ছে…');
      const r = await payOrder(code).catch(() => null);
      nav.replace({ name: 'thanks', code, pay: r?.status === 'paid' ? 'paid' : 'unpaid' });
    } else nav.replace({ name: 'thanks', code });
  };

  if (lines.length === 0) {
    return (
      <View style={s.screen}>
        <Header title="চেকআউট" onBack={nav.back} />
        <Empty icon="cart" title="কার্ট খালি" action={<Btn title="শপে যান" onPress={() => nav.go({ name: 'shop' })} />} />
      </View>
    );
  }

  return (
    <View style={s.screen}>
      <Header title="চেকআউট" subtitle={bnNum(lines.reduce((a, l) => a + l.qty, 0)) + 'টি জিনিস · ' + taka(total)} onBack={nav.back} />
      <Rise>
        <ScrollView contentContainerStyle={[s.body, { paddingHorizontal: SHOP_PAD }]} keyboardShouldPersistTaps="handled">
          {canOrder === false ? <Notice tone="info" icon="lock" text="অর্ডার করতে আগে Google দিয়ে লগইন করুন (সেটিং → অ্যাকাউন্ট)।" /> : null}
          <View style={st.progress}>
            {(digitalOnly ? ['তথ্য', 'ডিজিটাল', 'পেমেন্ট'] : ['ঠিকানা', 'ডেলিভারি', 'পেমেন্ট']).map((t, i) => {
              const done = [addressDone, digitalOnly || !!zone, !!pay][i];
              return (
                <React.Fragment key={t}>
                  {i ? <View style={[st.progLine, done && { backgroundColor: '#16A34A' }]} /> : null}
                  <View style={{ alignItems: 'center', gap: 4 }}>
                    <View style={[st.progDot, done && { backgroundColor: '#16A34A', borderColor: '#16A34A' }]}>
                      {done ? <Icon name="check" size={12} width={3} color={C.white} /> : <Text style={st.progN}>{bnNum(i + 1)}</Text>}
                    </View>
                    <Text style={st.progText}>{t}</Text>
                  </View>
                </React.Fragment>
              );
            })}
          </View>

          <Card style={{ gap: 12 }}>
            <Step n={1} icon={digitalOnly ? 'user' : 'pin'} title={digitalOnly ? 'আপনার তথ্য' : 'ডেলিভারির ঠিকানা'} done={addressDone} />
            <Field label="নাম" value={ship.name} onChange={(t) => setShip({ ...ship, name: t })} max={80} icon="user" error={tried && bad.name ? 'নাম লিখুন' : ''} />
            <Field label="মোবাইল নম্বর" value={ship.phone} onChange={(t) => setShip({ ...ship, phone: t })} max={16} keyboard="phone-pad" icon="phone" placeholder="০১XXXXXXXXX" error={tried && bad.phone ? 'সঠিক মোবাইল নম্বর দিন' : ''} />
            {digitalOnly ? null : (
              <>
                <Field label="পূর্ণ ঠিকানা" value={ship.address} onChange={(t) => setShip({ ...ship, address: t })} max={300} multiline icon="pin" placeholder="বাসা/রোড, এলাকা, থানা, জেলা" error={tried && bad.address ? 'পূর্ণ ঠিকানা লিখুন' : ''} />
                <View style={st.switchRow}>
                  <Text style={st.switchText}>পরের বারের জন্য ঠিকানা মনে রাখুন</Text>
                  <Switch value={remember} onValueChange={setRemember} accessibilityLabel="ঠিকানা মনে রাখুন" />
                </View>
              </>
            )}
          </Card>

          {digitalOnly ? (
            <Card style={{ gap: 8 }}>
              <Step n={2} icon="box" title="ডিজিটাল পণ্য" done />
              <Text style={st.optSub}>কোনো ডেলিভারি চার্জ নেই। পেমেন্ট হয়ে গেলে "আমার অর্ডার" পাতায় ডাউনলোডের লিংক পাবেন।</Text>
            </Card>
          ) : (
          <Card style={{ gap: 10 }}>
            <Step n={2} icon="truck" title="ডেলিভারি এলাকা" done={!!zone} />
            {zones.map((z) => {
              const on = ship.area === z.id;
              const f = fee(subtotal, z, remote);
              return (
                <Pressable key={z.id} onPress={() => setShip({ ...ship, area: z.id })} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[st.option, on && st.optionOn]}>
                  <View style={[st.radio, on && st.radioOn]}>{on ? <View style={st.radioDot} /> : null}</View>
                  <View style={{ flex: 1 }}>
                    <Text style={st.optTitle}>{z.name}</Text>
                    {z.note ? <Text style={st.optSub}>{z.note}</Text> : null}
                  </View>
                  <Text style={[st.optFee, f === 0 && { color: '#15803D' }]}>{f === 0 ? 'ফ্রি' : taka(f)}</Text>
                </Pressable>
              );
            })}
          </Card>
          )}

          <Card style={{ gap: 10 }}>
            <Step n={3} icon="wallet" title="পেমেন্ট পদ্ধতি" done={!!pay} />
            {methods.includes('cod') ? (
              <Pressable onPress={() => setPay('cod')} accessibilityRole="radio" accessibilityState={{ checked: pay === 'cod' }} style={[st.option, pay === 'cod' && st.optionOn]}>
                <View style={[st.radio, pay === 'cod' && st.radioOn]}>{pay === 'cod' ? <View style={st.radioDot} /> : null}</View>
                <View style={[st.payIcon, { backgroundColor: '#DCFCE7' }]}>
                  <Icon name="wallet" size={20} width={2} color="#15803D" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={st.optTitle}>ক্যাশ অন ডেলিভারি</Text>
                  <Text style={st.optSub}>পণ্য হাতে পেয়ে টাকা দিন</Text>
                </View>
              </Pressable>
            ) : null}
            {methods.includes('eps') ? (
              <Pressable onPress={() => setPay('eps')} accessibilityRole="radio" accessibilityState={{ checked: pay === 'eps' }} style={[st.option, pay === 'eps' && st.optionOn]}>
                <View style={[st.radio, pay === 'eps' && st.radioOn]}>{pay === 'eps' ? <View style={st.radioDot} /> : null}</View>
                <View style={[st.payIcon, { backgroundColor: C.sky100 }]}>
                  <Icon name="shieldCheck" size={20} width={2} color={C.blue} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={st.optTitle}>অনলাইন পেমেন্ট</Text>
                  <Text style={st.optSub}>বিকাশ, নগদ, রকেট, কার্ড ও ব্যাংক — EPS-এর নিরাপদ পাতায়</Text>
                </View>
              </Pressable>
            ) : null}
            {pay === 'eps' ? <Image source={EPS_LOGO} resizeMode="contain" accessibilityLabel="Pay with EPS" style={st.epsLogo} /> : null}
            <Field label="বিশেষ নির্দেশনা (ঐচ্ছিক)" value={note} onChange={setNote} max={300} multiline placeholder="যেমন: বিকেলে ফোন দেবেন" />
          </Card>

          <Card style={{ gap: 10 }}>
            <Text style={st.sumTitle}>অর্ডারের সারাংশ</Text>
            {lines.map((l) => (
              <View key={l.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <ShopImage uri={l.image} style={st.mini} />
                <View style={{ flex: 1 }}>
                  <Text style={st.rowLabel} numberOfLines={1}>{l.title}</Text>
                  <Text style={st.optSub}>{(l.label ? l.label + ' · ' : '') + bnNum(l.qty) + ' × ' + taka(priceOf(l, live))}</Text>
                </View>
                <Text style={st.rowValue}>{taka(priceOf(l, live) * l.qty)}</Text>
              </View>
            ))}
            <View style={st.hr} />
            <Row label="পণ্যের দাম" value={taka(subtotal)} />
            <Row label={'ডেলিভারি' + (zone ? ' (' + zone.name + ')' : '')} value={delivery === 0 ? 'ফ্রি' : taka(delivery)} />
            <View style={st.hr} />
            <Row label={pay === 'eps' ? 'মোট (এখন পরিশোধ)' : 'মোট (হাতে পেয়ে দিতে হবে)'} value={taka(total)} bold />
            <View style={st.secure}>
              <Icon name="lock" size={14} width={2} color="#15803D" />
              <Text style={st.secureText}>চূড়ান্ত দাম ও স্টক সার্ভার মিলিয়ে নেয়। অনলাইন পেমেন্ট EPS-এর নিরাপদ পাতায় হয়; আপনার কার্ড বা পিন আমরা দেখি না।</Text>
            </View>
          </Card>
          {error ? <Notice tone="error" text={error} /> : null}
        </ScrollView>
      </Rise>
      <BottomBar>
        <Btn
          icon={busy ? undefined : pay === 'eps' ? 'lock' : 'check'}
          loading={!!busy}
          title={busy ? busy : (pay === 'eps' ? 'পেমেন্ট করুন · ' : 'অর্ডার নিশ্চিত করুন · ') + taka(total)}
          disabled={canOrder === false || !methods.length}
          onPress={submit}
        />
      </BottomBar>
    </View>
  );
}

function Field({ label, value, onChange, max, multiline, keyboard, placeholder, error, icon }: { label: string; value: string; onChange: (t: string) => void; max: number; multiline?: boolean; keyboard?: 'phone-pad'; placeholder?: string; error?: string; icon?: IconName }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <View style={[st.inputWrap, multiline && { alignItems: 'flex-start' }, !!error && { borderColor: '#DC2626', borderWidth: 1.5 }]}>
        {icon ? <View style={multiline ? { paddingTop: 12 } : null}><Icon name={icon} size={16} width={2} color={C.muted} /></View> : null}
        <TextInput
          value={value}
          onChangeText={(t) => onChange(t.slice(0, max))}
          maxLength={max}
          multiline={multiline}
          keyboardType={keyboard}
          placeholder={placeholder}
          placeholderTextColor="#8AA3B2"
          accessibilityLabel={label}
          style={[st.inputText, multiline && { height: 76, textAlignVertical: 'top', paddingTop: 10 }]}
        />
      </View>
      {error ? <Text style={st.err}>{error}</Text> : null}
    </View>
  );
}

/** অর্ডার সফল: উজ্জ্বল টিক, অর্ডার কোড, পেমেন্টের অবস্থা, পরের কাজের বোতাম */
export function Thanks({ code, pay }: { code: string; pay?: 'paid' | 'unpaid' }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const remote = useRemote();
  const [state, setState] = useState(pay);
  const [busy, setBusy] = useState(false);
  const a = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.spring(a, { toValue: 1, useNativeDriver: true, damping: 10, stiffness: 140 }),
      Animated.loop(Animated.timing(ring, { toValue: 1, duration: 1600, easing: Easing.out(Easing.cubic), useNativeDriver: true })),
    ]).start();
  }, [a, ring]);
  const unpaid = state === 'unpaid';
  return (
    <View style={[s.screen, { paddingTop: insets.top + 30, paddingBottom: insets.bottom + 20, paddingHorizontal: 22, justifyContent: 'space-between' }]}>
      <View style={{ alignItems: 'center', gap: 16, marginTop: 30 }}>
        <View style={{ width: 140, height: 140, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[st.ring, unpaid && { borderColor: '#F59E0B' }, { opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.6] }) }] }]} />
          <Animated.View style={[st.bigCheck, unpaid && { backgroundColor: '#F59E0B', shadowColor: '#F59E0B' }, { transform: [{ scale: a }] }]}>
            <Icon name={unpaid ? 'clock' : 'check'} size={58} width={3} color={C.white} />
          </Animated.View>
        </View>
        <Text style={st.thanksTitle}>{unpaid ? 'অর্ডার হয়েছে, পেমেন্ট বাকি' : state === 'paid' ? 'ধন্যবাদ! পেমেন্ট সফল' : 'ধন্যবাদ! অর্ডার হয়েছে'}</Text>
        <Text style={[s.muted, { textAlign: 'center', fontSize: 15, lineHeight: 23 }]}>
          {unpaid
            ? 'অনলাইন পেমেন্ট সম্পন্ন হয়নি। নিচের বোতাম চেপে আবার চেষ্টা করুন, অথবা আমাদের প্রতিনিধি ফোন করলে জানিয়ে দিন।'
            : state === 'paid'
              ? 'টাকা পাওয়া গেছে। আমাদের প্রতিনিধি শিগগিরই অর্ডারটি পাঠানোর ব্যবস্থা করবেন।'
              : 'আমাদের প্রতিনিধি শিগগিরই ফোন করে অর্ডারটি নিশ্চিত করবেন। পণ্য হাতে পেয়ে টাকা দেবেন।'}
        </Text>
        <Pressable onPress={() => Share.share({ message: 'আমার অর্ডার কোড: ' + code }).catch(() => {})} accessibilityRole="button" accessibilityLabel={'অর্ডার কোড ' + code + ', শেয়ার করুন'} style={st.codeBox}>
          <Text style={s.label}>অর্ডার কোড</Text>
          <Text style={st.code} selectable>{code}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="share" size={14} width={2} />
            <Text style={s.link}>সংরক্ষণ বা শেয়ার করুন</Text>
          </View>
        </Pressable>
        {remote.phone ? <Text style={s.muted}>প্রয়োজনে কল করুন: {bnNum(remote.phone)}</Text> : null}
      </View>
      <View style={{ gap: 10 }}>
        {unpaid ? (
          <Btn
            title={busy ? 'পেমেন্ট পাতা খোলা হচ্ছে…' : 'আবার পেমেন্ট করুন'}
            disabled={busy}
            onPress={async () => {
              setBusy(true);
              const r = await payOrder(code).catch(() => null);
              if (r?.status === 'paid') setState('paid');
              setBusy(false);
            }}
          />
        ) : null}
        <Btn kind={unpaid ? 'outline' : 'primary'} title="অর্ডারের বিস্তারিত দেখুন" onPress={() => nav.replace({ name: 'order', code })} />
        <Btn kind="outline" title="কেনাকাটা চালিয়ে যান" onPress={() => nav.go({ name: 'shop' })} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  thumb: { width: 84, height: 84, borderRadius: 14 },
  lineTitle: { fontFamily: F.b5, fontSize: 15, color: C.navy, lineHeight: 21 },
  variant: { alignSelf: 'flex-start', fontFamily: F.b6, fontSize: 12, color: C.blue, backgroundColor: C.sky100, paddingHorizontal: 8, paddingVertical: 1, borderRadius: 8, overflow: 'hidden' },
  linePrice: { fontFamily: F.b4, fontSize: 13, color: C.muted },
  lineFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  lineSum: { fontFamily: F.h6, fontSize: 16, color: C.blue },
  qtyBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.ground, borderRadius: 12 },
  qtyBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  qty: { minWidth: 26, textAlign: 'center', fontFamily: F.h6, fontSize: 16, color: C.navy },
  issue: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: '#FDE2E2', borderRadius: 10, padding: 10 },
  issueText: { flex: 1, fontFamily: F.b5, fontSize: 13, color: '#991B1B' },
  freeBox: { gap: 8, padding: 12, borderRadius: 16, backgroundColor: C.white, borderWidth: 1, borderColor: C.lineSoft },
  freeText: { flex: 1, fontFamily: F.b6, fontSize: 13.5, color: C.navy },
  freeTrack: { height: 8, borderRadius: 4, backgroundColor: C.lineSoft, overflow: 'hidden' },
  freeFill: { height: 8, borderRadius: 4 },
  rowLabel: { fontFamily: F.b4, fontSize: 15, color: C.navy },
  rowValue: { fontFamily: F.b6, fontSize: 15, color: C.navy },
  hr: { height: 1, backgroundColor: C.lineSoft },
  progress: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', paddingVertical: 4 },
  progDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: C.line, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  progN: { fontFamily: F.h6, fontSize: 12, color: C.muted },
  progText: { fontFamily: F.b5, fontSize: 12, color: C.navy },
  progLine: { width: 54, height: 2, backgroundColor: C.line, marginTop: 12, marginHorizontal: 6 },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontFamily: F.h6, fontSize: 12, color: C.white },
  stepTitle: { fontFamily: F.h6, fontSize: 16, color: C.navy },
  inputWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 12 },
  inputText: { flex: 1, minHeight: 48, fontFamily: F.b4, fontSize: 16, color: C.navy },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 62, borderRadius: 16, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white },
  optionOn: { borderColor: C.blue, backgroundColor: '#F0FAFE' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: C.blue },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: C.blue },
  optTitle: { fontFamily: F.b6, fontSize: 15, color: C.navy },
  optSub: { fontFamily: F.b4, fontSize: 12.5, color: C.muted },
  optFee: { fontFamily: F.h6, fontSize: 15, color: C.navy },
  payIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  epsLogo: { width: '100%', height: 54 },
  sumTitle: { fontFamily: F.h6, fontSize: 16, color: C.navy },
  secure: { flexDirection: 'row', gap: 8, padding: 10, borderRadius: 12, backgroundColor: '#F0FDF4' },
  secureText: { flex: 1, fontFamily: F.b4, fontSize: 12, lineHeight: 18, color: '#166534' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  switchText: { flex: 1, fontFamily: F.b5, fontSize: 14, color: C.navy },
  mini: { width: 44, height: 44, borderRadius: 10 },
  err: { fontFamily: F.b5, fontSize: 12, color: '#DC2626' },
  ring: { position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 3, borderColor: '#22C55E' },
  bigCheck: { width: 110, height: 110, borderRadius: 55, backgroundColor: '#16A34A', alignItems: 'center', justifyContent: 'center', shadowColor: '#16A34A', shadowOpacity: 0.5, shadowRadius: 20, elevation: 10 },
  thanksTitle: { fontFamily: F.h7, fontSize: 24, color: C.navy, textAlign: 'center' },
  codeBox: { alignItems: 'center', gap: 4, backgroundColor: C.white, borderRadius: 18, borderWidth: 1.5, borderColor: C.line, borderStyle: 'dashed', paddingVertical: 14, paddingHorizontal: 28 },
  code: { fontFamily: F.h7, fontSize: 26, color: C.navy, letterSpacing: 2 },
});
