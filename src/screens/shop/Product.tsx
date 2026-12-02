import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Dimensions, NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../icons';
import { useNav } from '../../nav';
import { useRemote } from '../../remote';
import { addToCart, cachedProduct, offPct, product as fetchProduct, Product, suggestions, taka, Variant, variantsOf } from '../../shop';
import { C, F } from '../../theme';
import { BottomBar, Btn, Card, Header, Notice, Rise, s, useToast } from '../../ui';
import { bnNum, CartButton, Empty, HeadIcon, Price, ProductCard, SectionTitle, SHOP_PAD, ShopImage, cardWidth } from './kit';

/** পণ্যের বিস্তারিত: ছবির গ্যালারি, দাম, স্টক, পরিমাণ, বিবরণ, ডেলিভারি তথ্য, নিচে সাজেশন */
export default function ProductScreen({ id }: { id: string }) {
  const nav = useNav();
  const toast = useToast();
  const remote = useRemote();
  const [p, setP] = useState<Product | null | undefined>(cachedProduct(id));
  const [error, setError] = useState('');
  const [qty, setQty] = useState(1);
  const [page, setPage] = useState(0);
  const [long, setLong] = useState(false);
  const [more, setMore] = useState<Product[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [pick, setPick] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const width = Math.min(Dimensions.get('window').width, 700);

  useEffect(() => {
    let live = true;
    fetchProduct(id)
      .then((x) => live && setP(x))
      .catch((e) => live && (setError((e as Error).message), setP((v) => v ?? null)));
    return () => {
      live = false;
    };
  }, [id]);

  useEffect(() => {
    if (!p || !p.options.length) return;
    variantsOf(p).then(setVariants).catch(() => {});
  }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!p) return;
    suggestions({ exclude: [p.id], cat: p.categoryId, limit: 8 }).then(setMore).catch(() => {});
  }, [p?.id, p?.categoryId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (p === undefined) {
    return (
      <View style={s.screen}>
        <Header title="পণ্য" onBack={nav.back} right={<CartButton />} />
        <ActivityIndicator color={C.blue} style={{ marginTop: 40 }} />
      </View>
    );
  }
  if (p === null) {
    return (
      <View style={s.screen}>
        <Header title="পণ্য" onBack={nav.back} right={<CartButton />} />
        {error ? <View style={s.body}><Notice tone="error" text={error} /></View> : <Empty icon="box" title="পণ্যটি পাওয়া যায়নি" sub="এটি হয়তো সরিয়ে নেওয়া হয়েছে।" />}
      </View>
    );
  }

  const hasVar = p.options.length > 0 && variants.length > 0;
  const chosen = hasVar && pick.length === p.options.length && pick.every(Boolean) ? variants.find((v) => v.combo.every((x, i) => x === pick[i])) ?? null : null;
  /** এই মানটি বাছলে কোনো স্টকওয়ালা ভেরিয়েশন থাকে কি না */
  const possible = (oi: number, val: string) => variants.some((v) => v.stock > 0 && v.combo[oi] === val && v.combo.every((x, i) => i === oi || !pick[i] || pick[i] === x));
  const price = chosen ? chosen.price : p.price;
  const compare = chosen ? chosen.compare : p.compare;
  const stock = chosen ? chosen.stock : hasVar ? variants.reduce((a, v) => a + v.stock, 0) : p.stock;
  const off = compare && compare > price ? Math.round(((compare - price) / compare) * 100) : offPct(p);
  const out = stock <= 0;
  const maxQty = Math.max(1, Math.min(20, stock));
  const imgs = chosen?.image ? [chosen.image, ...p.images.filter((x) => x !== chosen.image)] : p.images.length ? p.images : [''];
  const needPick = hasVar && !chosen;
  const add = (go: boolean) => {
    if (needPick) {
      setTried(true);
      toast('আগে ' + p.options.map((o) => o.name).join(' ও ') + ' বেছে নিন');
      return;
    }
    addToCart(p, qty, chosen);
    if (go) nav.go({ name: 'checkout' });
    else toast(bnNum(qty) + 'টি কার্টে যোগ হয়েছে');
  };
  const onPage = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / width));
  const cw = cardWidth();

  return (
    <View style={s.screen}>
      <Header
        title="পণ্যের বিস্তারিত"
        onBack={nav.back}
        right={
          <View style={{ flexDirection: 'row' }}>
            <HeadIcon icon="share" label="শেয়ার করুন" onPress={() => Share.share({ message: p.title + ' — ' + taka(p.price) }).catch(() => {})} />
            <CartButton />
          </View>
        }
      />
      <Rise>
        <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
          <View>
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onPage}>
              {imgs.map((u, i) => (
                <ShopImage key={i} uri={u || undefined} style={{ width, height: width }} fit="contain" />
              ))}
            </ScrollView>
            {imgs.length > 1 ? (
              <View style={st.dots}>
                {imgs.map((_, i) => <View key={i} style={[st.dot, i === page && st.dotOn]} />)}
              </View>
            ) : null}
            {off > 0 ? <View style={st.off}><Text style={st.offText}>{bnNum(off)}% ছাড়</Text></View> : null}
          </View>

          <View style={{ padding: SHOP_PAD, gap: 12 }}>
            <Text style={st.title}>{p.title}</Text>
            <Price price={price} compare={compare} big />
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {p.digital ? (
                <View style={[st.stock, { backgroundColor: '#EDE9FE' }]}>
                  <Text style={[st.stockText, { color: '#6D28D9' }]}>ডিজিটাল পণ্য · পেমেন্টের পরই ডাউনলোড</Text>
                </View>
              ) : (
              <View style={[st.stock, out ? st.stockOut : stock <= 5 ? st.stockLow : null]}>
                <Text style={[st.stockText, out ? { color: '#B91C1C' } : stock <= 5 ? { color: '#92400E' } : null]}>
                  {out ? 'স্টক শেষ' : stock <= 5 ? 'মাত্র ' + bnNum(stock) + 'টি বাকি' : 'স্টকে আছে'}
                </Text>
              </View>
              )}
              {p.sold > 0 ? (
                <View style={st.stock}><Text style={st.stockText}>{bnNum(p.sold)}টি বিক্রি হয়েছে</Text></View>
              ) : null}
            </View>

            {hasVar
              ? p.options.map((o, oi) => (
                  <View key={o.name} style={{ gap: 8 }}>
                    <Text style={st.qtyLabel}>
                      {o.name}
                      {pick[oi] ? <Text style={{ fontFamily: F.b4, color: C.muted }}>: {pick[oi]}</Text> : tried ? <Text style={{ color: '#DC2626', fontFamily: F.b5, fontSize: 13 }}>  ← বেছে নিন</Text> : null}
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {o.values.map((val) => {
                        const on = pick[oi] === val;
                        const ok = possible(oi, val);
                        return (
                          <Pressable
                            key={val}
                            onPress={() => {
                              const next = [...pick];
                              next[oi] = on ? '' : val;
                              setPick(next);
                              setQty(1);
                            }}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: on, disabled: !ok }}
                            style={[st.opt, on && st.optOn, !ok && !on && st.optOff]}
                          >
                            <Text style={[st.optText, on && { color: C.white }, !ok && !on && { textDecorationLine: 'line-through', color: C.muted }]}>{val}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))
              : null}

            {!out && !p.digital ? (
              <View style={st.qtyRow}>
                <Text style={st.qtyLabel}>পরিমাণ</Text>
                <View style={st.qtyBox}>
                  <Pressable onPress={() => setQty(Math.max(1, qty - 1))} disabled={qty <= 1} accessibilityRole="button" accessibilityLabel="কমান" style={[s.iconBtn, qty <= 1 && { opacity: 0.35 }]}>
                    <Icon name="minus" size={18} width={2.4} />
                  </Pressable>
                  <Text style={st.qty} accessibilityLabel={'পরিমাণ ' + bnNum(qty)}>{bnNum(qty)}</Text>
                  <Pressable onPress={() => setQty(Math.min(maxQty, qty + 1))} disabled={qty >= maxQty} accessibilityRole="button" accessibilityLabel="বাড়ান" style={[s.iconBtn, qty >= maxQty && { opacity: 0.35 }]}>
                    <Icon name="plus" size={18} width={2.4} />
                  </Pressable>
                </View>
              </View>
            ) : null}

            <Card style={{ gap: 10 }}>
              <View style={st.infoRow}>
                <Icon name={p.digital ? 'box' : 'truck'} size={20} width={1.8} />
                <Text style={st.infoText}>{p.digital ? 'ডেলিভারি চার্জ নেই — পেমেন্টের পর "আমার অর্ডার" পাতায় ডাউনলোডের লিংক' : remote.zones.map((z) => z.name + ' ' + (z.fee ? taka(z.fee) : 'ফ্রি')).join(', ') + (remote.freeOver > 0 ? ' · ' + taka(remote.freeOver) + '-এর বেশি অর্ডারে ফ্রি' : '')}</Text>
              </View>
              <View style={st.infoRow}>
                <Icon name="wallet" size={20} width={1.8} />
                <Text style={st.infoText}>{[remote.cod ? 'পণ্য হাতে পেয়ে টাকা দিন' : '', remote.eps ? 'অথবা বিকাশ, নগদ, কার্ডে অনলাইন পেমেন্ট' : ''].filter(Boolean).join(' ')}</Text>
              </View>
            </Card>

            {p.description ? (
              <Card style={{ gap: 8 }}>
                <Text style={st.h3}>বিবরণ</Text>
                <Text style={st.desc} numberOfLines={long ? undefined : 6}>{p.description}</Text>
                {p.description.length > 260 ? (
                  <Pressable onPress={() => setLong(!long)} accessibilityRole="button" hitSlop={8}>
                    <Text style={s.link}>{long ? 'কম দেখান' : 'আরও পড়ুন'}</Text>
                  </Pressable>
                ) : null}
              </Card>
            ) : null}

            {p.tags.length ? (
              <View style={s.chips}>
                {p.tags.map((t) => (
                  <Pressable key={t} onPress={() => nav.go({ name: 'shopList', q: t })} accessibilityRole="button" style={st.tag}>
                    <Icon name="tag" size={14} width={2} />
                    <Text style={st.tagText}>{t}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>

          {more.length ? (
            <View style={{ gap: 12, marginTop: 6 }}>
              <SectionTitle title="আপনার পছন্দ হতে পারে" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: SHOP_PAD }}>
                {more.map((x) => <ProductCard key={x.id} p={x} width={cw} />)}
              </View>
            </View>
          ) : null}
        </ScrollView>
      </Rise>
      {!out ? (
        <BottomBar>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Btn kind="outline" icon="cart" title="কার্টে যোগ" onPress={() => add(false)} />
            </View>
            <View style={{ flex: 1 }}>
              <Btn icon="shopBag" title="এখনই কিনুন" onPress={() => add(true)} />
            </View>
          </View>
        </BottomBar>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  dots: { position: 'absolute', bottom: 12, alignSelf: 'center', flexDirection: 'row', gap: 6, backgroundColor: 'rgba(11,36,52,0.35)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 5 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.55)' },
  dotOn: { width: 18, backgroundColor: C.white },
  off: { position: 'absolute', top: 14, left: 14, backgroundColor: '#E11D48', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  offText: { fontFamily: F.b6, fontSize: 13, color: C.white },
  title: { fontFamily: F.h6, fontSize: 21, color: C.navy, lineHeight: 30 },
  stock: { backgroundColor: '#DCFCE7', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 3 },
  stockLow: { backgroundColor: '#FEF3C7' },
  stockOut: { backgroundColor: '#FDE2E2' },
  stockText: { fontFamily: F.b6, fontSize: 13, color: '#166534' },
  qtyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  qtyLabel: { fontFamily: F.b6, fontSize: 15, color: C.navy },
  qtyBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.white, borderRadius: 14, borderWidth: 1, borderColor: C.line },
  qty: { minWidth: 36, textAlign: 'center', fontFamily: F.h6, fontSize: 18, color: C.navy },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  infoText: { flex: 1, fontFamily: F.b4, fontSize: 14, color: C.navy, lineHeight: 21 },
  h3: { fontFamily: F.h6, fontSize: 16, color: C.navy },
  desc: { fontFamily: F.b4, fontSize: 15, color: C.navy, lineHeight: 24 },
  opt: { minWidth: 48, paddingHorizontal: 14, height: 40, borderRadius: 12, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  optOn: { backgroundColor: C.navy, borderColor: C.navy },
  optOff: { borderStyle: 'dashed', opacity: 0.6 },
  optText: { fontFamily: F.b6, fontSize: 14, color: C.navy },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34, borderRadius: 17, backgroundColor: C.sky100, paddingHorizontal: 12 },
  tagText: { fontFamily: F.b5, fontSize: 13, color: C.navy },
});
