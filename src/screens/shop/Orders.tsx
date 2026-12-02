import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { currentUser } from '../../auth';
import { Icon } from '../../icons';
import { useNav } from '../../nav';
import { useRemote } from '../../remote';
import { payOrder } from '../../pay';
import { cancelOrder, cartCount, Download, myDownloads, myOrders, Order, order as fetchOrder, PAY_STATUS, ORDER_CODE, Product, savedShip, saveShip, phoneOk, Ship, suggestions, taka, trackOrder, Tracked, useCart } from '../../shop';
import { C, F } from '../../theme';
import { Btn, Card, CardTitle, Dialog, Group, Header, Notice, Rise, Row, s } from '../../ui';
import { bnNum, cardWidth, CartButton, Empty, orderDate, ProductCard, SectionTitle, SHOP_PAD, ShopImage, StatusChip, Timeline } from './kit';

/** আমার অর্ডারের তালিকা */
export function Orders() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<Order[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    try {
      setList(await myOrders());
      setError('');
    } catch (e) {
      setError((e as Error).message);
      setList((x) => x ?? []);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  return (
    <View style={s.screen}>
      <Header title="আমার অর্ডার" onBack={nav.back} right={<CartButton />} />
      <Rise>
        {list == null ? (
          <ActivityIndicator color={C.blue} style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            data={list}
            keyExtractor={(o) => o.code}
            contentContainerStyle={{ padding: SHOP_PAD, gap: 12, paddingBottom: insets.bottom + 24 }}
            onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}
            refreshing={refreshing}
            ListHeaderComponent={error ? <Notice tone="error" text={error} /> : undefined}
            ListEmptyComponent={!error ? <Empty icon="box" title="এখনো কোনো অর্ডার নেই" sub="অর্ডার করলে এখানে তার অবস্থা দেখা যাবে।" action={<Btn title="কেনাকাটা শুরু করুন" onPress={() => nav.go({ name: 'shop' })} />} /> : undefined}
            renderItem={({ item: o }) => (
              <Pressable onPress={() => nav.go({ name: 'order', code: o.code })} accessibilityRole="button" accessibilityLabel={'অর্ডার ' + o.code}>
                <Card style={{ gap: 10, padding: 14 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <View>
                      <Text style={st.code}>{o.code}</Text>
                      <Text style={s.muted}>{orderDate(o.createdAt)} · {bnNum(o.items.reduce((a, i) => a + i.qty, 0))}টি জিনিস</Text>
                    </View>
                    <StatusChip s={o.status} />
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {o.items.slice(0, 4).map((i, k) => <ShopImage key={k} uri={i.image} style={st.thumb} />)}
                    {o.items.length > 4 ? <View style={[st.thumb, st.moreThumb]}><Text style={st.moreText}>+{bnNum(o.items.length - 4)}</Text></View> : null}
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={st.total}>{taka(o.total)}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                      <Text style={s.link}>বিস্তারিত</Text>
                      <Icon name="right" size={16} width={2.2} />
                    </View>
                  </View>
                </Card>
              </Pressable>
            )}
          />
        )}
      </Rise>
    </View>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
      <Text style={[st.lineLabel, bold && { fontFamily: F.h6 }]}>{label}</Text>
      <Text style={[st.lineValue, bold && { fontFamily: F.h7, color: C.blue, fontSize: 17 }]}>{value}</Text>
    </View>
  );
}

/** সাপোর্টে কল বা হোয়াটসঅ্যাপ (নম্বর শুধু অঙ্ক, তাই লিংক নিরাপদ) */
function Support() {
  const remote = useRemote();
  if (!remote.phone && !remote.whatsapp) return null;
  const wa = remote.whatsapp.replace(/^\+/, '').replace(/^0/, '880');
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {remote.phone ? (
        <Pressable onPress={() => Linking.openURL('tel:' + remote.phone)} accessibilityRole="button" style={st.support}>
          <Icon name="call" size={18} width={2} />
          <Text style={st.supportText}>কল করুন</Text>
        </Pressable>
      ) : null}
      {remote.whatsapp ? (
        <Pressable onPress={() => Linking.openURL('https://wa.me/' + wa)} accessibilityRole="button" style={st.support}>
          <Icon name="chat" size={18} width={2} />
          <Text style={st.supportText}>হোয়াটসঅ্যাপ</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** একটি অর্ডারের বিস্তারিত: ধাপ, জিনিস, দাম, ঠিকানা, বাতিল; নিচে পণ্যের সাজেশন */
/** ডিজিটাল পণ্যের ডাউনলোড: পেমেন্ট হলে সার্ভার লিংক দেয় */
function Downloads({ code, ready }: { code: string; ready: boolean }) {
  const [list, setList] = useState<Download[] | null>(null);
  useEffect(() => {
    myDownloads(code).then(setList).catch(() => setList([]));
  }, [code, ready]);
  if (!list || list.length === 0) return null;
  return (
    <Card style={{ gap: 10 }}>
      <CardTitle icon="box" title="আপনার ডিজিটাল পণ্য" />
      {list.map((d, i) => (
        <View key={i} style={{ gap: 6 }}>
          <Text style={st.itemTitle}>{d.title}</Text>
          {d.note ? <Text style={s.muted}>{d.note}</Text> : null}
          <Btn title="ডাউনলোড / খুলুন" icon="down" onPress={() => Linking.openURL(d.url).catch(() => {})} />
        </View>
      ))}
    </Card>
  );
}

export function OrderDetail({ code }: { code: string }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [o, setO] = useState<Order | null | undefined>(undefined);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState<Product[]>([]);
  const load = useCallback(async () => {
    try {
      setO(await fetchOrder(code));
      setError('');
    } catch (e) {
      setError((e as Error).message);
      setO((x) => x ?? null);
    }
  }, [code]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!o) return;
    const ids = o.items.map((i) => i.productId).filter((x): x is string => !!x);
    suggestions({ exclude: ids, limit: 6 }).then(setMore).catch(() => {});
  }, [o?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const cw = cardWidth();
  return (
    <View style={s.screen}>
      <Header title="অর্ডারের বিস্তারিত" subtitle={code} onBack={nav.back} right={<CartButton />} />
      {o === undefined ? (
        <ActivityIndicator color={C.blue} style={{ marginTop: 40 }} />
      ) : o === null ? (
        <View style={s.body}>{error ? <Notice tone="error" text={error} /> : <Empty icon="box" title="অর্ডারটি পাওয়া যায়নি" />}</View>
      ) : (
        <Rise>
          <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
            <View style={[s.body, { paddingHorizontal: SHOP_PAD }]}>
              {error ? <Notice tone="error" text={error} /> : null}
              <Card style={{ gap: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <Text style={st.code}>{o.code}</Text>
                    <Text style={s.muted}>{orderDate(o.createdAt)}</Text>
                  </View>
                  <StatusChip s={o.status} />
                </View>
                <Timeline status={o.status} history={o.history} />
              </Card>

              <Card style={{ gap: 12 }}>
                <CardTitle icon="bag" title={'জিনিস (' + bnNum(o.items.reduce((a, i) => a + i.qty, 0)) + ')'} />
                {o.items.map((i, k) => (
                  <Pressable key={k} disabled={!i.productId} onPress={() => i.productId && nav.go({ name: 'product', id: i.productId })} accessibilityRole={i.productId ? 'button' : undefined} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <ShopImage uri={i.image} style={st.item} />
                    <View style={{ flex: 1 }}>
                      <Text style={st.itemTitle} numberOfLines={2}>{i.title}</Text>
                      <Text style={s.muted}>{(i.variant ? i.variant + ' · ' : '') + taka(i.price) + ' × ' + bnNum(i.qty)}</Text>
                    </View>
                    <Text style={st.lineValue}>{taka(i.price * i.qty)}</Text>
                  </Pressable>
                ))}
                <View style={st.hr} />
                <Line label="পণ্যের দাম" value={taka(o.subtotal)} />
                <Line label="ডেলিভারি" value={o.delivery === 0 ? 'ফ্রি' : taka(o.delivery)} />
                <Line label="মোট" value={taka(o.total)} bold />
                <View style={st.payRow}>
                  <Icon name={o.payment === 'eps' ? 'shieldCheck' : 'wallet'} size={16} width={2} color={o.payStatus === 'paid' ? '#15803D' : C.muted} />
                  <Text style={[s.muted, { flex: 1 }]}>পেমেন্ট: {o.payment === 'eps' ? 'অনলাইন (EPS)' : 'ক্যাশ অন ডেলিভারি'}</Text>
                  {o.payment === 'eps' ? <Text style={[st.payChip, o.payStatus === 'paid' ? st.payOk : st.payDue]}>{PAY_STATUS[o.payStatus]}</Text> : null}
                </View>
                {o.payment === 'eps' && o.payStatus !== 'paid' && o.status !== 'cancelled' ? (
                  <Btn
                    title={paying ? 'পেমেন্ট পাতা খোলা হচ্ছে…' : 'এখন পেমেন্ট করুন · ' + taka(o.total)}
                    disabled={paying}
                    onPress={async () => {
                      setPaying(true);
                      await payOrder(code).catch(() => null);
                      setO(await fetchOrder(code).catch(() => o));
                      setPaying(false);
                    }}
                  />
                ) : null}
              </Card>

              <Downloads code={o.code} ready={o.payStatus === 'paid' || o.status === 'delivered'} />

              {o.address ? (
              <Card style={{ gap: 6 }}>
                <CardTitle icon="pin" title="ডেলিভারির ঠিকানা" />
                <Text style={st.itemTitle}>{o.name} · {bnNum(o.phone)}</Text>
                <Text style={st.addr}>{o.address}{o.city ? ', ' + o.city : ''}</Text>
                <Text style={s.muted}>{o.areaName}{o.note ? ' · নির্দেশনা: ' + o.note : ''}</Text>
              </Card>
              ) : null}

              <Support />
              {o.status === 'pending' ? <Btn kind="outline" title="অর্ডার বাতিল করুন" onPress={() => setAsk(true)} /> : null}
            </View>

            {more.length ? (
              <View style={{ gap: 12 }}>
                <SectionTitle title="আপনার জন্য আরও পণ্য" onMore={() => nav.go({ name: 'shop' })} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: SHOP_PAD }}>
                  {more.map((p) => <ProductCard key={p.id} p={p} width={cw} />)}
                </View>
              </View>
            ) : null}
          </ScrollView>
        </Rise>
      )}
      <Dialog visible={ask} onClose={() => setAsk(false)} title="অর্ডার বাতিল করবেন?">
        <Text style={s.muted}>বাতিল করলে আর ফেরানো যাবে না। দরকার হলে নতুন করে অর্ডার করতে হবে।</Text>
        <Btn
          title={busy ? 'বাতিল হচ্ছে…' : 'হ্যাঁ, বাতিল করুন'}
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await cancelOrder(code);
              await load();
            } catch (e) {
              setError((e as Error).message);
            }
            setBusy(false);
            setAsk(false);
          }}
        />
        <Btn kind="outline" title="না, রেখে দিন" onPress={() => setAsk(false)} />
      </Dialog>
    </View>
  );
}

/** অর্ডার ট্র্যাক: কোড ও ফোন নম্বর দিয়ে (অন্য ফোন থেকে অর্ডার করলেও) */
export function Track({ code: first }: { code?: string }) {
  const nav = useNav();
  const [code, setCode] = useState(first ?? '');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [res, setRes] = useState<Tracked | null | undefined>(undefined);
  useEffect(() => {
    savedShip().then((x) => x?.phone && setPhone(x.phone));
  }, []);
  const go = async () => {
    setError('');
    setBusy(true);
    try {
      setRes(await trackOrder(code, phone));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const c = code.trim().toUpperCase();
  return (
    <View style={s.screen}>
      <Header title="অর্ডার ট্র্যাক করুন" onBack={nav.back} />
      <Rise>
        <ScrollView contentContainerStyle={[s.body, { paddingHorizontal: SHOP_PAD }]} keyboardShouldPersistTaps="handled">
          <Card>
            <CardTitle icon="truck" title="অর্ডার কোথায় আছে" />
            <View style={{ gap: 6 }}>
              <Text style={s.label}>অর্ডার কোড</Text>
              <TextInput value={code} onChangeText={(t) => setCode(t.replace(/[^0-9a-zA-Z]/g, '').slice(0, 10).toUpperCase())} autoCapitalize="characters" placeholder="HS1A2B3C4D" accessibilityLabel="অর্ডার কোড" style={[s.input, { letterSpacing: 1.5 }]} />
            </View>
            <View style={{ gap: 6 }}>
              <Text style={s.label}>অর্ডারে দেওয়া মোবাইল নম্বর</Text>
              <TextInput value={phone} onChangeText={(t) => setPhone(t.slice(0, 16))} keyboardType="phone-pad" placeholder="০১XXXXXXXXX" accessibilityLabel="মোবাইল নম্বর" style={s.input} />
            </View>
            <Btn icon="search" loading={busy} title={busy ? 'খোঁজা হচ্ছে…' : 'দেখুন'} disabled={busy || !ORDER_CODE.test(c) || !phoneOk(phone)} onPress={go} />
          </Card>
          {error ? <Notice tone="error" text={error} /> : null}
          {res === null ? <Notice tone="info" text="এই কোড ও নম্বরে কোনো অর্ডার পাওয়া যায়নি। দুটোই আবার মিলিয়ে দেখুন।" /> : null}
          {res ? (
            <Card style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View>
                  <Text style={st.code}>{res.code}</Text>
                  <Text style={s.muted}>{orderDate(res.createdAt)} · {bnNum(res.items)}টি জিনিস · {taka(res.total)}</Text>
                </View>
                <StatusChip s={res.status} />
              </View>
              <Timeline status={res.status} history={res.history} />
            </Card>
          ) : null}
          <Support />
        </ScrollView>
      </Rise>
    </View>
  );
}

/** শপের অ্যাকাউন্ট: পরিচয়, অর্ডার, ট্র্যাক, কার্ট, ঠিকানা, সাপোর্ট */
export function ShopAccount() {
  const nav = useNav();
  const remote = useRemote();
  const n = cartCount(useCart());
  const [user, setUser] = useState<{ email: string } | null>(null);
  const [ship, setShip] = useState<Ship | null>(null);
  const [edit, setEdit] = useState<Ship | null>(null);
  useEffect(() => {
    currentUser().then(setUser);
    savedShip().then(setShip);
  }, []);
  return (
    <View style={s.screen}>
      <Header title="শপ অ্যাকাউন্ট" subtitle={user?.email || undefined} onBack={nav.back} />
      <Rise>
        <ScrollView contentContainerStyle={[s.body, { paddingHorizontal: SHOP_PAD }]}>
          <Group title="কেনাকাটা">
            <Row icon="box" title="আমার অর্ডার" sub="অবস্থা, বিস্তারিত, বাতিল" onPress={() => nav.go({ name: 'orders' })} />
            <Row icon="truck" title="অর্ডার ট্র্যাক করুন" sub="কোড ও মোবাইল নম্বর দিয়ে" onPress={() => nav.go({ name: 'track' })} />
            <Row icon="cart" title="কার্ট" sub={n ? bnNum(n) + 'টি জিনিস' : 'খালি'} onPress={() => nav.go({ name: 'cart' })} last />
          </Group>
          <Group title="ঠিকানা">
            <Row
              icon="pin"
              title={ship ? ship.name + ' · ' + bnNum(ship.phone) : 'ঠিকানা রাখা নেই'}
              sub={ship ? ship.address + (ship.city ? ', ' + ship.city : '') : 'প্রথম অর্ডারের সময় রাখা যায়, বা এখনই যোগ করুন'}
              onPress={() => setEdit(ship ?? { name: '', phone: '', address: '', city: '', area: 'inside' })}
              last
            />
          </Group>
          {remote.phone || remote.whatsapp ? (
            <Group title="সাহায্য">
              {remote.phone ? <Row icon="call" title="কল করুন" sub={bnNum(remote.phone)} onPress={() => Linking.openURL('tel:' + remote.phone)} last={!remote.whatsapp} /> : null}
              {remote.whatsapp ? <Row icon="chat" title="হোয়াটসঅ্যাপে লিখুন" sub={bnNum(remote.whatsapp)} onPress={() => Linking.openURL('https://wa.me/' + remote.whatsapp.replace(/^\+/, '').replace(/^0/, '880'))} last /> : null}
            </Group>
          ) : null}
          <Group>
            <Row icon="settings" title="অ্যাপের সেটিং" onPress={() => nav.go({ name: 'settings' })} last />
          </Group>
        </ScrollView>
      </Rise>
      <Dialog visible={edit != null} onClose={() => setEdit(null)} title="ডেলিভারির ঠিকানা">
        {edit ? (
          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
            <TextInput value={edit.name} onChangeText={(t) => setEdit({ ...edit, name: t.slice(0, 80) })} placeholder="নাম" accessibilityLabel="নাম" style={s.input} />
            <TextInput value={edit.phone} onChangeText={(t) => setEdit({ ...edit, phone: t.slice(0, 16) })} placeholder="মোবাইল নম্বর" keyboardType="phone-pad" accessibilityLabel="মোবাইল নম্বর" style={s.input} />
            <TextInput value={edit.address} onChangeText={(t) => setEdit({ ...edit, address: t.slice(0, 300) })} placeholder="পূর্ণ ঠিকানা" multiline accessibilityLabel="ঠিকানা" style={[s.input, { height: 76, textAlignVertical: 'top', paddingTop: 10 }]} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['inside', 'outside'] as const).map((a) => (
                <Pressable key={a} onPress={() => setEdit({ ...edit, area: a })} accessibilityRole="radio" accessibilityState={{ checked: edit.area === a }} style={[s.chip, { flex: 1, alignItems: 'center' }, edit.area === a && { backgroundColor: C.blue, borderColor: C.blue }]}>
                  <Text style={[s.chipText, edit.area === a && { color: C.white }]}>{a === 'inside' ? 'ঢাকার ভেতরে' : 'ঢাকার বাইরে'}</Text>
                </Pressable>
              ))}
            </View>
            {edit.phone && !phoneOk(edit.phone) ? <Text style={{ fontFamily: F.b5, fontSize: 12, color: '#DC2626' }}>সঠিক মোবাইল নম্বর দিন</Text> : null}
          </ScrollView>
        ) : null}
        <Btn
          title="সংরক্ষণ করুন"
          disabled={!edit || edit.name.trim().length < 2 || !phoneOk(edit.phone) || edit.address.trim().length < 5}
          onPress={async () => {
            if (!edit) return;
            await saveShip(edit);
            setShip(edit);
            setEdit(null);
          }}
        />
      </Dialog>
    </View>
  );
}

const st = StyleSheet.create({
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  payChip: { fontFamily: F.b6, fontSize: 12, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  payOk: { backgroundColor: '#DCFCE7', color: '#15803D' },
  payDue: { backgroundColor: '#FEF3C7', color: '#92400E' },
  code: { fontFamily: F.h7, fontSize: 17, color: C.navy, letterSpacing: 1 },
  thumb: { width: 52, height: 52, borderRadius: 12 },
  moreThumb: { backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontFamily: F.b6, fontSize: 14, color: C.blue },
  total: { fontFamily: F.h7, fontSize: 18, color: C.blue },
  item: { width: 60, height: 60, borderRadius: 12 },
  itemTitle: { fontFamily: F.b5, fontSize: 15, color: C.navy, lineHeight: 21 },
  addr: { fontFamily: F.b4, fontSize: 14, color: C.navy, lineHeight: 21 },
  hr: { height: 1, backgroundColor: C.lineSoft },
  lineLabel: { fontFamily: F.b4, fontSize: 15, color: C.navy },
  lineValue: { fontFamily: F.b6, fontSize: 15, color: C.navy },
  support: { flex: 1, minHeight: 50, borderRadius: 14, backgroundColor: C.sky100, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  supportText: { fontFamily: F.b6, fontSize: 14, color: C.navy },
});
