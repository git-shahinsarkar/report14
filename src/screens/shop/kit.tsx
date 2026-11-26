import React, { useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Animated, Dimensions, FlatList, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Icon, IconName } from '../../icons';
import { useNav } from '../../nav';
import { addToCart, cartCount, offPct, Product, Status, STATUS, STEPS, taka, useCart } from '../../shop';
import { C, F } from '../../theme';
import { useGlass, useToast } from '../../ui';

/** শপের যৌথ অংশ: ছবি, দাম, পণ্যের কার্ড, তালিকা, কার্টের বোতাম, অর্ডারের অবস্থা */

const DIGITS = '০১২৩৪৫৬৭৮৯';
export const bnNum = (n: number | string) => String(n).replace(/[0-9]/g, (d) => DIGITS[Number(d)]);
export const SHOP_PAD = 14;
export const cardWidth = () => (Math.min(Dimensions.get('window').width, 700) - SHOP_PAD * 2 - 12) / 2;

/** নেট থেকে ছবি (ফোনে জমা থাকে); ঠিকানা না থাকলে বাক্সের আইকন */
export function ShopImage({ uri, style, fit = 'cover' }: { uri?: string; style: ViewStyle | ViewStyle[]; fit?: 'cover' | 'contain' }) {
  if (!uri) {
    return (
      <View style={[style, st.noImage]}>
        <Icon name="box" size={28} color={C.line} width={1.6} />
      </View>
    );
  }
  return <Image source={{ uri }} style={[style, { backgroundColor: C.sky100 }] as never} contentFit={fit} transition={180} cachePolicy="memory-disk" recyclingKey={uri} accessibilityIgnoresInvertColors />;
}

export function Price({ price, compare, big }: { price: number; compare?: number | null; big?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
      <Text style={[st.price, big && { fontSize: 24, lineHeight: 32 }]}>{taka(price)}</Text>
      {compare && compare > price ? <Text style={[st.compare, big && { fontSize: 15 }]}>{taka(compare)}</Text> : null}
    </View>
  );
}

/** কার্টে যোগের বোতাম: চাপলে টুপ করে লাফায়, হালকা কাঁপে, কিছুক্ষণ টিক দেখায় */
function AddButton({ p, size = 36 }: { p: Product; size?: number }) {
  const toast = useToast();
  const [added, setAdded] = useState(false);
  const pop = useRef(new Animated.Value(1)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <Pressable
      onPress={() => {
        addToCart(p);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        toast('কার্টে যোগ হয়েছে');
        setAdded(true);
        pop.setValue(0.7);
        Animated.spring(pop, { toValue: 1, useNativeDriver: true, damping: 7, stiffness: 260 }).start();
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setAdded(false), 1300);
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={p.title + ' কার্টে যোগ করুন'}
    >
      <Animated.View style={[st.quick, { width: size, height: size, borderRadius: size / 2, transform: [{ scale: pop }] }, added && { backgroundColor: '#16A34A' }]}>
        <Icon name={added ? 'check' : 'plus'} size={size * 0.5} width={2.6} color={C.white} />
      </Animated.View>
    </Pressable>
  );
}

/** পণ্যের কার্ড: ছবি, ছাড় ও স্টকের ব্যাজ, নাম, বিক্রির সংখ্যা, দাম, আর এক চাপে কার্টে যোগ */
export function ProductCard({ p, width, rank }: { p: Product; width: number; rank?: number }) {
  const nav = useNav();
  const glass = useGlass();
  const off = offPct(p);
  const out = p.stock <= 0;
  const low = !out && p.stock <= 3;
  const img = width - 12;
  return (
    <Pressable
      onPress={() => nav.go({ name: 'product', id: p.id })}
      accessibilityRole="button"
      accessibilityLabel={p.title + ', ' + taka(p.price) + (out ? ', স্টক শেষ' : '')}
      style={({ pressed }) => [st.card, glass && st.gCard, { width }, pressed && { transform: [{ scale: 0.975 }] }]}
    >
      <View style={{ padding: 6 }}>
        <ShopImage uri={p.images[0]} style={[st.cardImg, { height: img }]} />
        {off > 0 ? (
          <View style={st.off}>
            <Text style={st.offText}>{bnNum(off)}% ছাড়</Text>
          </View>
        ) : null}
        {rank ? (
          <View style={st.rank}>
            <Text style={st.rankText}>#{bnNum(rank)}</Text>
          </View>
        ) : null}
        {low ? (
          <View style={st.low}>
            <Text style={st.lowText}>মাত্র {bnNum(p.stock)}টি বাকি</Text>
          </View>
        ) : null}
        {out ? (
          <View style={st.outCover}>
            <Text style={st.outText}>স্টক শেষ</Text>
          </View>
        ) : null}
      </View>
      <View style={st.cardBody}>
        <Text style={st.cardTitle} numberOfLines={2}>{p.title}</Text>
        {p.sold >= 10 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Icon name="fire" size={12} width={2} color="#EA580C" />
            <Text style={st.sold}>{bnNum(p.sold >= 100 ? Math.floor(p.sold / 10) * 10 + '+' : p.sold)} বিক্রি</Text>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 4 }}>
          <View style={{ flex: 1 }}>
            <Price price={p.price} compare={p.compare} />
          </View>
          {!out ? <AddButton p={p} size={width < 160 ? 32 : 36} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

/** দুই কলামের পণ্যের গ্রিড। নিচে পৌঁছালে onEnd ডাকে (আরও আনার জন্য) */
export function ProductGrid({ items, header, footer, onEnd, onRefresh, refreshing, bottom = 24, empty }: { items: Product[]; header?: React.ReactElement; footer?: React.ReactElement | null; onEnd?: () => void; onRefresh?: () => void; refreshing?: boolean; bottom?: number; empty?: React.ReactElement | null }) {
  const w = cardWidth();
  return (
    <FlatList
      data={items}
      keyExtractor={(p) => p.id}
      numColumns={2}
      columnWrapperStyle={{ gap: 12, paddingHorizontal: SHOP_PAD }}
      contentContainerStyle={{ gap: 12, paddingBottom: bottom }}
      renderItem={({ item }) => <ProductCard p={item} width={w} />}
      ListHeaderComponent={header}
      ListFooterComponent={footer ?? undefined}
      ListEmptyComponent={empty ?? undefined}
      onEndReached={onEnd}
      onEndReachedThreshold={0.6}
      onRefresh={onRefresh}
      refreshing={!!refreshing}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={6}
      windowSize={7}
      removeClippedSubviews
    />
  );
}

/** পাশাপাশি সরানো পণ্যের সারি (ranked হলে ১, ২, ৩… নম্বর) */
export function ProductRail({ title, sub, items, onMore, ranked, icon }: { title: string; sub?: string; items: Product[]; onMore?: () => void; ranked?: boolean; icon?: IconName }) {
  if (!items.length) return null;
  const w = Math.min(cardWidth(), 158);
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle title={title} sub={sub} onMore={onMore} icon={icon} />
      <FlatList
        horizontal
        data={items}
        keyExtractor={(p) => p.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 10, paddingHorizontal: SHOP_PAD, paddingBottom: 4 }}
        renderItem={({ item, index }) => <ProductCard p={item} width={w} rank={ranked ? index + 1 : undefined} />}
      />
    </View>
  );
}

export function SectionTitle({ title, sub, onMore, icon }: { title: string; sub?: string; onMore?: () => void; icon?: IconName }) {
  return (
    <View style={st.sectionRow}>
      {icon ? (
        <View style={st.sectionIcon}>
          <Icon name={icon} size={16} width={2.2} color={C.blue} />
        </View>
      ) : (
        <View style={st.sectionMark} />
      )}
      <View style={{ flex: 1 }}>
        <Text style={st.sectionTitle}>{title}</Text>
        {sub ? <Text style={st.sectionSub}>{sub}</Text> : null}
      </View>
      {onMore ? (
        <Pressable onPress={onMore} accessibilityRole="button" hitSlop={8} style={st.morePill}>
          <Text style={st.more}>সব দেখুন</Text>
          <Icon name="right" size={14} width={2.4} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** হেডারের কার্ট বোতাম, ওপরে কয়টি জিনিস তার সংখ্যা */
export function CartButton() {
  const nav = useNav();
  const glass = useGlass();
  const n = cartCount(useCart());
  return (
    <Pressable onPress={() => nav.go({ name: 'cart' })} accessibilityRole="button" accessibilityLabel={'কার্ট, ' + bnNum(n) + 'টি জিনিস'} style={[st.headBtn, glass && st.gHeadBtn]}>
      <Icon name="cart" size={22} width={2} color={glass ? C.navy : C.white} />
      {n > 0 ? (
        <View style={st.badge}>
          <Text style={st.badgeText}>{bnNum(n > 99 ? '99+' : n)}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function HeadIcon({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const glass = useGlass();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[st.headBtn, glass && st.gHeadBtn]}>
      <Icon name={icon} size={22} width={2} color={glass ? C.navy : C.white} />
    </Pressable>
  );
}

export function Empty({ icon, title, sub, action }: { icon: IconName; title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <View style={st.empty}>
      <View style={st.emptyIcon}>
        <Icon name={icon} size={36} width={1.6} />
      </View>
      <Text style={st.emptyTitle}>{title}</Text>
      {sub ? <Text style={st.emptySub}>{sub}</Text> : null}
      {action}
    </View>
  );
}

/** লোড হওয়ার সময় ধূসর কাঠামো, আলতো করে জ্বলে-নেভে */
export function SkeletonGrid({ n = 4 }: { n?: number }) {
  const a = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const l = Animated.loop(Animated.sequence([Animated.timing(a, { toValue: 1, duration: 600, useNativeDriver: true }), Animated.timing(a, { toValue: 0.5, duration: 600, useNativeDriver: true })]));
    l.start();
    return () => l.stop();
  }, [a]);
  const w = cardWidth();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: SHOP_PAD }}>
      {Array.from({ length: n }, (_, i) => (
        <Animated.View key={i} style={{ width: w, opacity: a, gap: 8 }}>
          <View style={{ width: w, height: w, borderRadius: 16, backgroundColor: C.lineSoft }} />
          <View style={{ width: w * 0.8, height: 12, borderRadius: 6, backgroundColor: C.lineSoft }} />
          <View style={{ width: w * 0.4, height: 14, borderRadius: 7, backgroundColor: C.lineSoft }} />
        </Animated.View>
      ))}
    </View>
  );
}

const STATUS_LOOK: Record<Status, { bg: string; fg: string }> = {
  pending: { bg: '#FEF3C7', fg: '#92400E' },
  confirmed: { bg: C.sky100, fg: C.blue },
  packed: { bg: '#EDE9FE', fg: '#5B21B6' },
  shipped: { bg: '#DBEAFE', fg: '#1D4ED8' },
  delivered: { bg: '#DCFCE7', fg: '#166534' },
  cancelled: { bg: '#FDE2E2', fg: '#B91C1C' },
};
export function StatusChip({ s }: { s: Status }) {
  const l = STATUS_LOOK[s];
  return (
    <View style={[st.chip, { backgroundColor: l.bg }]}>
      <Text style={[st.chipText, { color: l.fg }]}>{STATUS[s]}</Text>
    </View>
  );
}

function when(at: string): string {
  const d = new Date(at);
  if (isNaN(d.getTime())) return '';
  const h = d.getHours() % 12 || 12;
  const m = d.getMinutes();
  return bnNum(d.getDate()) + '/' + bnNum(d.getMonth() + 1) + ' · ' + bnNum(h) + ':' + bnNum(m < 10 ? '0' + m : m) + (d.getHours() >= 12 ? ' PM' : ' AM');
}
export const orderDate = (at: string) => {
  const d = new Date(at);
  return isNaN(d.getTime()) ? '' : bnNum(d.getDate()) + '/' + bnNum(d.getMonth() + 1) + '/' + bnNum(d.getFullYear());
};

/** অর্ডারের ধাপ: অপেক্ষমাণ → নিশ্চিত → প্যাক → পথে → পৌঁছেছে; বাতিল হলে আলাদা */
export function Timeline({ status, history }: { status: Status; history: { s: Status; at: string }[] }) {
  const at = (s: Status) => history.find((h) => h.s === s)?.at;
  if (status === 'cancelled') {
    return (
      <View style={st.cancelBox}>
        <Icon name="close" size={22} width={2.4} color="#B91C1C" />
        <View style={{ flex: 1 }}>
          <Text style={[st.stepName, { color: '#B91C1C' }]}>অর্ডারটি বাতিল হয়েছে</Text>
          {at('cancelled') ? <Text style={st.stepTime}>{when(at('cancelled')!)}</Text> : null}
        </View>
      </View>
    );
  }
  const reached = STEPS.indexOf(status);
  return (
    <View>
      {STEPS.map((s, i) => {
        const done = i <= reached;
        const now = i === reached;
        return (
          <View key={s} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ alignItems: 'center', width: 26 }}>
              <View style={[st.stepDot, done && { backgroundColor: C.blue, borderColor: C.blue }, now && st.stepNow]}>
                {done ? <Icon name="check" size={14} width={3} color={C.white} /> : null}
              </View>
              {i < STEPS.length - 1 ? <View style={[st.stepLine, i < reached && { backgroundColor: C.blue }]} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: 16 }}>
              <Text style={[st.stepName, !done && { color: C.muted, fontFamily: F.b4 }]}>{STATUS[s]}</Text>
              {done && at(s) ? <Text style={st.stepTime}>{when(at(s)!)}</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  noImage: { backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  price: { fontFamily: F.h7, fontSize: 16, color: C.navy, lineHeight: 22 },
  compare: { fontFamily: F.b4, fontSize: 12, color: C.muted, textDecorationLine: 'line-through' },
  card: { backgroundColor: C.white, borderRadius: 22, overflow: 'hidden', shadowColor: C.navy, shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  gCard: { backgroundColor: 'rgba(255,255,255,0.7)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.95)', borderRadius: 22 },
  cardImg: { width: '100%', borderRadius: 17 },
  cardBody: { paddingHorizontal: 11, paddingBottom: 11, paddingTop: 2, gap: 4 },
  cardTitle: { fontFamily: F.b5, fontSize: 13.5, color: C.navy, lineHeight: 19, minHeight: 38 },
  sold: { fontFamily: F.b4, fontSize: 11.5, color: C.muted, lineHeight: 15 },
  off: { position: 'absolute', top: 12, left: 12, backgroundColor: '#E11D48', borderRadius: 9, paddingHorizontal: 7, paddingVertical: 1 },
  offText: { fontFamily: F.b6, fontSize: 11, color: C.white, lineHeight: 17 },
  rank: { position: 'absolute', top: 12, right: 12, minWidth: 30, height: 24, borderRadius: 12, backgroundColor: 'rgba(11,36,52,0.82)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7 },
  rankText: { fontFamily: F.h7, fontSize: 12, color: '#FDE68A', lineHeight: 16 },
  low: { position: 'absolute', left: 12, bottom: 12, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 9, paddingHorizontal: 7, paddingVertical: 1 },
  lowText: { fontFamily: F.b6, fontSize: 10.5, color: '#C2410C', lineHeight: 16 },
  outCover: { position: 'absolute', left: 6, right: 6, top: 6, bottom: 6, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.6)', alignItems: 'center', justifyContent: 'center' },
  outText: { fontFamily: F.b6, fontSize: 13, color: C.navy, backgroundColor: C.white, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' },
  quick: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: SHOP_PAD },
  sectionMark: { width: 4, height: 22, borderRadius: 2, backgroundColor: C.sky },
  sectionIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontFamily: F.h6, fontSize: 17.5, color: C.navy, lineHeight: 24 },
  sectionSub: { fontFamily: F.b4, fontSize: 12, color: C.muted, lineHeight: 16 },
  morePill: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 30, paddingLeft: 12, paddingRight: 8, borderRadius: 15, backgroundColor: C.sky100 },
  more: { fontFamily: F.b6, fontSize: 12.5, color: C.blue },
  headBtn: { width: 46, height: 46, borderRadius: 16, backgroundColor: C.navy2, borderWidth: 1, borderColor: '#2C5D7A', alignItems: 'center', justifyContent: 'center', marginLeft: 6 },
  gHeadBtn: { borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.78)', borderColor: 'rgba(255,255,255,0.95)' },
  badge: { position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#E11D48', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 1.5, borderColor: C.white },
  badgeText: { fontFamily: F.b6, fontSize: 11, color: C.white, lineHeight: 15 },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 48, paddingHorizontal: 24 },
  emptyIcon: { width: 80, height: 80, borderRadius: 28, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  emptyTitle: { fontFamily: F.h6, fontSize: 18, color: C.navy, textAlign: 'center' },
  emptySub: { fontFamily: F.b4, fontSize: 14, color: C.muted, textAlign: 'center', lineHeight: 21 },
  chip: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  chipText: { fontFamily: F.b6, fontSize: 12, lineHeight: 18 },
  stepDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: C.line, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  stepNow: { shadowColor: C.sky, shadowOpacity: 0.6, shadowRadius: 8, elevation: 4 },
  stepLine: { width: 2, flex: 1, backgroundColor: C.line, marginVertical: 2 },
  stepName: { fontFamily: F.b6, fontSize: 15, color: C.navy, lineHeight: 22 },
  stepTime: { fontFamily: F.b4, fontSize: 12, color: C.muted },
  cancelBox: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FDE2E2', borderRadius: 14, padding: 14 },
});
