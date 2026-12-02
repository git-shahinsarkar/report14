import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, Dimensions, Easing, FlatList, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Icon, IconName } from '../../icons';
import { useLock } from '../../lock';
import { Logo } from '../../logo';
import { useNav } from '../../nav';
import * as WebBrowser from 'expo-web-browser';
import { Banner, useRemote } from '../../remote';
import { addRecent, categories, Category, clearRecent, offPct, Product, recentSearches, search, Sort, SORTS, taka } from '../../shop';
import { C, F } from '../../theme';
import { Btn, Dialog, Header, Notice, Rise, s, useGlass, useTabSpace } from '../../ui';
import { bnNum, CartButton, Empty, HeadIcon, ProductGrid, ProductRail, SectionTitle, SHOP_PAD, ShopImage, SkeletonGrid } from './kit';

const PAGE = 20;

export type Rect = { x: number; y: number; w: number; h: number };

/** হেডারের খোঁজার ঘর: ভেতরে ক্যাটাগরির নাম পালা করে ভেসে ওঠে; চাপলে ঘরটি নিজেই ওপরে উঠে খোঁজার পাতা হয় */
function SearchBar({ onOpen, hints }: { onOpen: (r: Rect) => void; hints: string[] }) {
  const glass = useGlass();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [i, setI] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;
  const list = hints.length ? hints : ['বই', 'আতর', 'টুপি', 'উপহার'];
  useEffect(() => {
    const t = setInterval(() => {
      Animated.timing(fade, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => {
        setI((x) => (x + 1) % list.length);
        Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
      });
    }, 2600);
    return () => clearInterval(t);
  }, [list.length, fade]);
  return (
    <Pressable
      ref={ref}
      onPress={() => ref.current?.measureInWindow((x, y, w, h) => onOpen({ x, y, w, h }))}
      accessibilityRole="search"
      accessibilityLabel="পণ্য খুঁজুন"
      style={({ pressed }) => [st.searchBar, glass && st.gSearchBar, pressed && { transform: [{ scale: 0.985 }] }]}
    >
      <Icon name="search" size={18} width={2.2} color={C.blue} />
      <Text style={st.searchHint}>খুঁজুন: </Text>
      <Animated.Text style={[st.searchHint, { flex: 1, color: C.navy, fontFamily: F.b5, opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [5, 0] }) }] }]} numberOfLines={1}>
        {list[i % list.length]}
      </Animated.Text>
    </Pressable>
  );
}

/** ওপরের বড় স্লাইডার: বিশেষ পণ্যগুলো পালা করে আসে (নিজে সরে, আঙুলেও সরানো যায়) */
function Hero({ items }: { items: Product[] }) {
  const nav = useNav();
  const width = Math.min(Dimensions.get('window').width, 700) - SHOP_PAD * 2;
  const step = width + 10;
  const list = useRef<FlatList<Product>>(null);
  const x = useRef(new Animated.Value(0)).current;
  const at = useRef(0);
  const held = useRef(false);
  useEffect(() => {
    if (items.length < 2) return;
    const t = setInterval(() => {
      if (held.current) return;
      at.current = (at.current + 1) % items.length;
      list.current?.scrollToOffset({ offset: at.current * step, animated: true });
    }, 4500);
    return () => clearInterval(t);
  }, [items.length, step]);
  if (!items.length) return null;
  return (
    <View style={{ gap: 10 }}>
      <Animated.FlatList
        ref={list}
        horizontal
        data={items}
        keyExtractor={(p) => p.id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: SHOP_PAD, gap: 10 }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => (held.current = true)}
        onMomentumScrollEnd={(e) => {
          at.current = Math.round(e.nativeEvent.contentOffset.x / step);
          held.current = false;
        }}
        renderItem={({ item: p }) => {
          const off = offPct(p);
          return (
            <Pressable onPress={() => nav.go({ name: 'product', id: p.id })} accessibilityRole="button" accessibilityLabel={p.title + ', ' + taka(p.price)} style={({ pressed }) => [st.hero, { width }, pressed && { opacity: 0.94 }]}>
              <View pointerEvents="none" style={st.heroGlow} />
              <View style={{ flex: 1, gap: 6, justifyContent: 'center' }}>
                <View style={st.heroTag}>
                  <Icon name="sparkle" size={12} width={2.2} color="#FDE68A" />
                  <Text style={st.heroTagText}>{off > 0 ? bnNum(off) + '% ছাড়' : 'বিশেষ পণ্য'}</Text>
                </View>
                <Text style={st.heroTitle} numberOfLines={2}>{p.title}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                  <Text style={st.heroPrice}>{taka(p.price)}</Text>
                  {p.compare && p.compare > p.price ? <Text style={st.heroCompare}>{taka(p.compare)}</Text> : null}
                </View>
                <View style={st.heroCta}>
                  <Text style={st.heroCtaText}>এখনই দেখুন</Text>
                  <Icon name="right" size={14} width={2.6} color={C.navy} />
                </View>
              </View>
              <ShopImage uri={p.images[0]} style={st.heroImg} />
            </Pressable>
          );
        }}
      />
      {items.length > 1 ? (
        <View style={st.dots}>
          {items.map((p, i) => (
            <Animated.View
              key={p.id}
              style={[
                st.dot,
                {
                  opacity: x.interpolate({ inputRange: [(i - 1) * step, i * step, (i + 1) * step], outputRange: [0.35, 1, 0.35], extrapolate: 'clamp' }),
                  transform: [{ scaleX: x.interpolate({ inputRange: [(i - 1) * step, i * step, (i + 1) * step], outputRange: [1, 2.6, 1], extrapolate: 'clamp' }) }],
                },
              ]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** অ্যাডমিন প্যানেল থেকে দেওয়া ব্যানার: ছবি, শিরোনাম, চাপলে পণ্য/ক্যাটাগরি/তালিকা/ওয়েবসাইট */
function Banners({ items }: { items: Banner[] }) {
  const nav = useNav();
  const width = Math.min(Dimensions.get('window').width, 700) - SHOP_PAD * 2;
  const step = width + 10;
  const list = useRef<FlatList<Banner>>(null);
  const [at, setAt] = useState(0);
  const held = useRef(false);
  useEffect(() => {
    if (items.length < 2) return;
    const t = setInterval(() => {
      if (held.current) return;
      setAt((a) => {
        const n = (a + 1) % items.length;
        list.current?.scrollToOffset({ offset: n * step, animated: true });
        return n;
      });
    }, 5000);
    return () => clearInterval(t);
  }, [items.length, step]);
  const open = (b: Banner) => {
    if (b.action === 'product') nav.go({ name: 'product', id: b.target });
    else if (b.action === 'category') nav.go({ name: 'shopList', cat: b.target, title: b.title || undefined });
    else if (b.action === 'list') nav.go({ name: 'shopList', title: b.target === 'offers' ? 'অফারে আছে' : b.target === 'popular' ? 'সবচেয়ে বেশি বিক্রি' : 'সব পণ্য' });
    else if (b.action === 'url' && b.target) WebBrowser.openBrowserAsync(b.target, { toolbarColor: C.navy, controlsColor: C.white }).catch(() => {});
  };
  return (
    <View style={{ gap: 10 }}>
      <FlatList
        ref={list}
        horizontal
        data={items}
        keyExtractor={(b) => b.id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: SHOP_PAD, gap: 10 }}
        onScrollBeginDrag={() => (held.current = true)}
        onMomentumScrollEnd={(e) => {
          setAt(Math.round(e.nativeEvent.contentOffset.x / step));
          held.current = false;
        }}
        renderItem={({ item: b }) => (
          <Pressable onPress={() => open(b)} disabled={b.action === 'none'} accessibilityRole="button" accessibilityLabel={b.title || 'ব্যানার'} style={({ pressed }) => [st.banner, { width }, pressed && { opacity: 0.94 }]}>
            <ShopImage uri={b.image} style={st.bannerImg} />
            {b.title || b.sub ? (
              <View style={st.bannerShade}>
                {b.title ? <Text style={st.bannerTitle} numberOfLines={2}>{b.title}</Text> : null}
                {b.sub ? <Text style={st.bannerSub} numberOfLines={2}>{b.sub}</Text> : null}
              </View>
            ) : null}
          </Pressable>
        )}
      />
      {items.length > 1 ? (
        <View style={st.dots}>
          {items.map((b, i) => (
            <View key={b.id} style={[st.dot, { opacity: i === at ? 1 : 0.35, width: i === at ? 18 : 7 }]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** শপ খুললে পুরো পর্দা জুড়ে ব্যানার (অ্যাডমিন প্যানেল → শপের সাজ → পুরো পর্দার ব্যানার) */
function ShopPopup() {
  const nav = useNav();
  const remote = useRemote();
  const b = remote.shopPopup;
  const insets = useSafeAreaInsets();
  const [show, setShow] = useState(false);
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!b) return;
    const today = new Date().toDateString();
    AsyncStorage.getItem('shop_popup_seen')
      .then((raw) => {
        const j = raw ? JSON.parse(raw) : null;
        const seen = j && j.id === b.id;
        setShow(b.every === 'open' || !seen || (b.every === 'day' && j.day !== today));
      })
      .catch(() => setShow(true));
  }, [b?.id, b?.every]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (show) Animated.spring(a, { toValue: 1, useNativeDriver: true, damping: 16, stiffness: 180 }).start();
  }, [show, a]);
  if (!b || !show) return null;
  const close = () => {
    AsyncStorage.setItem('shop_popup_seen', JSON.stringify({ id: b.id, day: new Date().toDateString() })).catch(() => {});
    Animated.timing(a, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => setShow(false));
  };
  const go = () => {
    close();
    if (b.action === 'product') nav.go({ name: 'product', id: b.target });
    else if (b.action === 'category') nav.go({ name: 'shopList', cat: b.target, title: b.title || undefined });
    else if (b.action === 'list') nav.go({ name: 'shopList', title: b.target === 'offers' ? 'অফারে আছে' : b.target === 'popular' ? 'সবচেয়ে বেশি বিক্রি' : 'সব পণ্য' });
    else if (b.action === 'url' && b.target) WebBrowser.openBrowserAsync(b.target, { toolbarColor: '#0B2434', controlsColor: '#FFFFFF' }).catch(() => {});
  };
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      <Animated.View style={[st.popBack, { opacity: a }]}>
        <Animated.View style={[st.popBox, { marginTop: insets.top + 16, marginBottom: insets.bottom + 16, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}>
          <Pressable onPress={go} disabled={b.action === 'none'} accessibilityRole={b.action === 'none' ? undefined : 'button'} accessibilityLabel={b.title || 'ব্যানার'} style={{ flex: 1 }}>
            <ShopImage uri={b.image} style={StyleSheet.absoluteFill} fit="cover" />
            {b.title || b.sub ? (
              <View style={st.popText}>
                {b.title ? <Text style={st.popTitle} numberOfLines={2}>{b.title}</Text> : null}
                {b.sub ? <Text style={st.popSub} numberOfLines={3}>{b.sub}</Text> : null}
                {b.action !== 'none' ? (
                  <View style={st.popBtn}>
                    <Text style={st.popBtnText}>দেখুন</Text>
                    <Icon name="right" size={16} width={2.4} color="#0B2434" />
                  </View>
                ) : null}
              </View>
            ) : null}
          </Pressable>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="বন্ধ করুন" hitSlop={10} style={st.popClose}>
            <Icon name="close" size={20} width={2.4} color="#FFFFFF" />
          </Pressable>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

/** শপের প্রথম পাতা: স্লাইডার, ভরসার সারি, ক্যাটাগরি, অফার, বেশি বিক্রি, তারপর নতুন পণ্যের অফুরন্ত তালিকা */
export function ShopHome({ onBack }: { onBack?: () => void }) {
  const nav = useNav();
  const remote = useRemote();
  const tabSpace = useTabSpace();
  const [searchFrom, setSearchFrom] = useState<Rect | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [featured, setFeatured] = useState<Product[]>([]);
  const [deals, setDeals] = useState<Product[]>([]);
  const [popular, setPopular] = useState<Product[]>([]);
  const [items, setItems] = useState<Product[] | null>(null);
  const [more, setMore] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [c, f, d, p, n] = await Promise.all([
        categories(),
        search({ featured: true, limit: 8 }),
        search({ sort: 'discount', inStock: true, limit: 10 }),
        search({ sort: 'popular', inStock: true, limit: 10 }),
        search({ sort: 'new', limit: PAGE }),
      ]);
      setCats(c);
      setFeatured(f);
      setDeals(d.filter((x) => offPct(x) > 0));
      setPopular(p);
      setItems(n);
      setMore(n.length === PAGE);
    } catch (e) {
      setError((e as Error).message);
      setItems((x) => x ?? []);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const next = async () => {
    if (!items || !more || busy) return;
    setBusy(true);
    try {
      const n = await search({ sort: 'new', limit: PAGE, offset: items.length });
      setItems((x) => [...(x ?? []), ...n.filter((p) => !(x ?? []).some((y) => y.id === p.id))]);
      setMore(n.length === PAGE);
    } catch {
      setMore(false);
    }
    setBusy(false);
  };

  const newSec = remote.sections.find((x) => x.id === 'new' && x.on);
  const header = (
    <View style={{ gap: 20, paddingTop: 14, paddingBottom: 4 }}>
      {remote.notice ? (
        <View style={{ paddingHorizontal: SHOP_PAD }}>
          <View style={st.notice}>
            <View style={st.noticeIcon}><Icon name="sparkle" size={14} width={2.2} color="#B45309" /></View>
            <Text style={st.noticeText}>{remote.notice}</Text>
          </View>
        </View>
      ) : null}
      {error ? (
        <View style={{ paddingHorizontal: SHOP_PAD, gap: 8 }}>
          <Notice tone="error" text={error} />
          <Btn kind="outline" icon="refresh" title="আবার চেষ্টা করুন" onPress={load} />
        </View>
      ) : null}
      {remote.sections.filter((x) => x.on).map((sec) => {
        if (sec.id === 'banners') return <View key="b" style={{ gap: 20 }}>{remote.banners.length ? <Banners items={remote.banners} /> : <Hero items={featured} />}</View>;
        if (sec.id === 'categories')
          return cats.length ? (
            <View key="c" style={{ gap: 10 }}>
              <SectionTitle title={sec.title} sub={sec.sub || undefined} icon="grid" onMore={() => nav.go({ name: 'shopList' })} />
              <FlatList
                horizontal
                data={[{ id: '', name: 'সব', image: '' }, ...cats]}
                keyExtractor={(c) => c.id || 'all'}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 10, paddingHorizontal: SHOP_PAD }}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => (item.id ? nav.go({ name: 'shopList', cat: item.id, title: item.name }) : nav.go({ name: 'shopList', title: 'সব পণ্য' }))}
                    accessibilityRole="button"
                    style={({ pressed }) => [st.cat, pressed && { transform: [{ scale: 0.95 }] }]}
                  >
                    {item.id ? (
                      <ShopImage uri={item.image} style={st.catImg} />
                    ) : (
                      <View style={[st.catImg, st.catAll]}><Icon name="grid" size={24} width={2} color={C.white} /></View>
                    )}
                    <Text style={st.catName} numberOfLines={1}>{item.name}</Text>
                  </Pressable>
                )}
              />
            </View>
          ) : null;
        if (sec.id === 'offers') return <ProductRail key="o" title={sec.title} sub={sec.sub || undefined} icon="tag" items={deals} onMore={() => nav.go({ name: 'shopList', title: 'অফারে আছে' })} />;
        if (sec.id === 'popular') return <ProductRail key="p" title={sec.title} sub={sec.sub || undefined} icon="fire" ranked items={popular} onMore={() => nav.go({ name: 'shopList', title: 'সবচেয়ে বেশি বিক্রি' })} />;
        if (sec.id === 'featured') return <ProductRail key="f" title={sec.title} sub={sec.sub || undefined} icon="star" items={featured} onMore={() => nav.go({ name: 'shopList', title: 'সব পণ্য' })} />;
        return null;
      })}
      {newSec && items && items.length ? <SectionTitle title={newSec.title} sub={newSec.sub || undefined} icon="sparkle" onMore={() => nav.go({ name: 'shopList', title: 'সব পণ্য' })} /> : null}
      {!items ? <SkeletonGrid /> : null}
    </View>
  );

  return (
    <View style={s.screen}>
      <ShopPopup />
      <Header
        title={remote.shopTitle}
        subtitle={remote.tagline}
        onBack={onBack}
        left={<Logo size={38} radius={12} />}
        right={
          <View style={{ flexDirection: 'row' }}>
            <HeadIcon icon="box" label="আমার অর্ডার" onPress={() => nav.go({ name: 'shopAccount' })} />
            <CartButton />
          </View>
        }
      >
        <SearchBar onOpen={setSearchFrom} hints={cats.slice(0, 8).map((c) => c.name)} />
      </Header>
      <Rise>
        <ProductGrid
          items={newSec ? items ?? [] : []}
          header={header}
          onEnd={next}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
          refreshing={refreshing}
          bottom={tabSpace + 16}
          footer={busy ? <ActivityIndicator color={C.blue} style={{ marginVertical: 16 }} /> : null}
          empty={items && !error ? <Empty icon="shopBag" title="এখনো কোনো পণ্য নেই" sub="শিগগিরই নতুন পণ্য আসছে।" /> : null}
        />
      </Rise>
      {searchFrom ? <SearchPanel from={searchFrom} onClose={() => setSearchFrom(null)} /> : null}
    </View>
  );
}

const RANGES: { name: string; min: number | null; max: number | null }[] = [
  { name: '৫০০ পর্যন্ত', min: null, max: 500 },
  { name: '৫০০–১০০০', min: 500, max: 1000 },
  { name: '১০০০–২০০০', min: 1000, max: 2000 },
  { name: '২০০০+', min: 2000, max: null },
];
const toNum = (t: string) => {
  const n = Number(t.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** পণ্যের তালিকা: ক্যাটাগরি বা খোঁজের ফল, সাজানো ও ছাঁকার ব্যবস্থাসহ */
export function ProductList({ cat: firstCat, q, title }: { cat?: string; q?: string; title?: string }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [cats, setCats] = useState<Category[]>([]);
  const [cat, setCat] = useState<string | null>(firstCat ?? null);
  const [sort, setSort] = useState<Sort>(title === 'সবচেয়ে বেশি বিক্রি' ? 'popular' : title === 'অফারে আছে' ? 'discount' : 'new');
  const [min, setMin] = useState<number | null>(null);
  const [max, setMax] = useState<number | null>(null);
  const [inStock, setInStock] = useState(false);
  const [items, setItems] = useState<Product[] | null>(null);
  const [more, setMore] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sortOpen, setSortOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  // ছাঁকনির জানালায় লেখা মান (দেখুন চাপলে তবেই বসে)
  const [draft, setDraft] = useState({ cat: null as string | null, min: '', max: '', inStock: false });
  const req = useRef(0);

  useEffect(() => {
    categories().then(setCats).catch(() => {});
  }, []);

  useEffect(() => {
    const id = ++req.current;
    setItems(null);
    setError('');
    setMore(true);
    search({ q, cat, sort, min, max, inStock, limit: PAGE })
      .then((n) => {
        if (id !== req.current) return;
        setItems(n);
        setMore(n.length === PAGE);
      })
      .catch((e) => {
        if (id !== req.current) return;
        setError((e as Error).message);
        setItems([]);
      });
  }, [q, cat, sort, min, max, inStock]);

  const next = async () => {
    if (!items || !more || busy) return;
    const id = req.current;
    setBusy(true);
    try {
      const n = await search({ q, cat, sort, min, max, inStock, limit: PAGE, offset: items.length });
      if (id === req.current) {
        setItems((x) => [...(x ?? []), ...n.filter((p) => !(x ?? []).some((y) => y.id === p.id))]);
        setMore(n.length === PAGE);
      }
    } catch {
      setMore(false);
    }
    setBusy(false);
  };

  const catName = cats.find((c) => c.id === cat)?.name;
  const heading = q ? '“' + q + '”' : title && !cat ? title : catName ?? title ?? 'সব পণ্য';
  const active = (cat && cat !== firstCat ? 1 : 0) + (min != null || max != null ? 1 : 0) + (inStock ? 1 : 0);

  return (
    <View style={s.screen}>
      <Header title={heading} subtitle={q ? 'খোঁজের ফল' : undefined} onBack={nav.back} right={<CartButton />} />
      <View style={st.bar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: SHOP_PAD }}>
          <Pressable onPress={() => setSortOpen(true)} accessibilityRole="button" style={st.pill}>
            <Icon name="list" size={16} width={2} />
            <Text style={st.pillText}>{SORTS.find((x) => x.id === sort)?.name}</Text>
            <Icon name="down" size={14} width={2.2} />
          </Pressable>
          <Pressable
            onPress={() => {
              setDraft({ cat, min: min ? String(min) : '', max: max ? String(max) : '', inStock });
              setFilterOpen(true);
            }}
            accessibilityRole="button"
            style={[st.pill, active > 0 && st.pillOn]}
          >
            <Icon name="filter" size={16} width={2} color={active ? C.white : C.blue} />
            <Text style={[st.pillText, active > 0 && { color: C.white }]}>ফিল্টার{active ? ' · ' + bnNum(active) : ''}</Text>
          </Pressable>
          <Pressable onPress={() => setInStock(!inStock)} accessibilityRole="switch" accessibilityState={{ checked: inStock }} style={[st.pill, inStock && st.pillOn]}>
            <Text style={[st.pillText, inStock && { color: C.white }]}>স্টকে আছে</Text>
          </Pressable>
          {RANGES.map((r) => {
            const on = min === r.min && max === r.max;
            return (
              <Pressable key={r.name} onPress={() => (on ? (setMin(null), setMax(null)) : (setMin(r.min), setMax(r.max)))} accessibilityRole="button" accessibilityState={{ selected: on }} style={[st.pill, on && st.pillOn]}>
                <Text style={[st.pillText, on && { color: C.white }]}>৳{r.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <Rise key={[q, cat, sort, min, max, inStock].join('|')}>
        {items == null ? (
          <View style={{ paddingTop: 14 }}><SkeletonGrid n={6} /></View>
        ) : (
          <ProductGrid
            items={items}
            header={<View style={{ minHeight: 14 }}>{error ? <Notice tone="error" text={error} /> : null}</View>}
            onEnd={next}
            bottom={insets.bottom + 24}
            footer={busy ? <ActivityIndicator color={C.blue} style={{ marginVertical: 16 }} /> : null}
            empty={
              !error ? (
                <Empty
                  icon="search"
                  title="কিছু পাওয়া যায়নি"
                  sub={active ? 'ফিল্টার একটু বদলে দেখুন।' : 'অন্য শব্দ দিয়ে খুঁজে দেখুন।'}
                  action={active ? <Btn kind="outline" title="ফিল্টার মুছুন" onPress={() => { setCat(firstCat ?? null); setMin(null); setMax(null); setInStock(false); }} /> : null}
                />
              ) : null
            }
          />
        )}
      </Rise>

      <Dialog visible={sortOpen} onClose={() => setSortOpen(false)} title="সাজান">
        {SORTS.map((x) => {
          const on = x.id === sort;
          return (
            <Pressable key={x.id} onPress={() => { setSort(x.id); setSortOpen(false); }} accessibilityRole="radio" accessibilityState={{ checked: on }} style={st.radio}>
              <View style={[st.radioDot, on && { borderColor: C.blue }]}>{on ? <View style={st.radioIn} /> : null}</View>
              <Text style={st.radioText}>{x.name}</Text>
            </Pressable>
          );
        })}
      </Dialog>

      <Dialog visible={filterOpen} onClose={() => setFilterOpen(false)} title="ফিল্টার">
        <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={{ gap: 14 }} keyboardShouldPersistTaps="handled">
          <Text style={s.label}>ক্যাটাগরি</Text>
          <View style={s.chips}>
            {[{ id: null as string | null, name: 'সব' }, ...cats].map((c) => {
              const on = draft.cat === c.id;
              return (
                <Pressable key={c.id ?? 'all'} onPress={() => setDraft({ ...draft, cat: c.id })} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[s.chip, on && { backgroundColor: C.blue, borderColor: C.blue }]}>
                  <Text style={[s.chipText, on && { color: C.white }]}>{c.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={s.label}>দাম (টাকা)</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TextInput value={draft.min} onChangeText={(t) => setDraft({ ...draft, min: t })} placeholder="সর্বনিম্ন" keyboardType="number-pad" maxLength={8} accessibilityLabel="সর্বনিম্ন দাম" style={[s.input, { flex: 1 }]} />
            <Text style={s.muted}>–</Text>
            <TextInput value={draft.max} onChangeText={(t) => setDraft({ ...draft, max: t })} placeholder="সর্বোচ্চ" keyboardType="number-pad" maxLength={8} accessibilityLabel="সর্বোচ্চ দাম" style={[s.input, { flex: 1 }]} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
            <Text style={[s.checkText, { paddingLeft: 0 }]}>শুধু স্টকে থাকা পণ্য</Text>
            <Switch value={draft.inStock} onValueChange={(v) => setDraft({ ...draft, inStock: v })} accessibilityLabel="শুধু স্টকে থাকা পণ্য" />
          </View>
        </ScrollView>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Btn kind="outline" title="রিসেট" onPress={() => setDraft({ cat: firstCat ?? null, min: '', max: '', inStock: false })} />
          </View>
          <View style={{ flex: 1 }}>
            <Btn
              title="দেখুন"
              onPress={() => {
                let a = toNum(draft.min);
                let b = toNum(draft.max);
                if (a != null && b != null && a > b) [a, b] = [b, a];
                setCat(draft.cat);
                setMin(a);
                setMax(b);
                setInStock(draft.inStock);
                setFilterOpen(false);
              }}
            />
          </View>
        </View>
      </Dialog>
    </View>
  );
}

/** খোঁজার শব্দটি নামের যেখানে মেলে সেটুকু গাঢ় করে */
function Highlight({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <Text style={st.sugTitle} numberOfLines={2}>{text}</Text>;
  return (
    <Text style={st.sugTitle} numberOfLines={2}>
      {text.slice(0, i)}
      <Text style={{ fontFamily: F.b6, color: C.blue }}>{text.slice(i, i + q.length)}</Text>
      {text.slice(i + q.length)}
    </Text>
  );
}

/** খোঁজার পাতা সরাসরি খোলা হলে (রুট থেকে) */
export function ShopSearch() {
  const nav = useNav();
  return <SearchPanel from={null} onClose={nav.back} />;
}

/**
 * স্মার্ট খোঁজ: হেডারের ঘরটি জায়গা থেকে ওপরে উঠে পুরো চওড়া হয় (মর্ফ), পেছনে পর্দা ভরে ওঠে,
 * তারপর নিচ থেকে সাজেশন ভেসে আসে। লিখতে লিখতে পণ্য ও ক্যাটাগরির সাজেশন (মেলা অংশ গাঢ়),
 * আগের খোঁজ, জনপ্রিয় পণ্য। বন্ধ করলে উল্টো পথে ফিরে যায়।
 */
function SearchPanel({ from, onClose }: { from: Rect | null; onClose: () => void }) {
  const nav = useNav();
  const { locked } = useLock();
  const insets = useSafeAreaInsets();
  const { width } = Dimensions.get('window');
  const [q, setQ] = useState('');
  const [sug, setSug] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [cats, setCats] = useState<Category[]>([]);
  const [hot, setHot] = useState<Product[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const req = useRef(0);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const p = useRef(new Animated.Value(from ? 0 : 1)).current;
  const closing = useRef(false);

  // শেষ অবস্থানের ঘর: ওপরে, পেছনের বোতামের পাশে
  const to: Rect = { x: 60, y: insets.top + 10, w: width - 60 - SHOP_PAD, h: 44 };
  const start = from ?? to;

  useEffect(() => {
    categories().then(setCats).catch(() => {});
    recentSearches().then(setRecent);
    search({ sort: 'popular', inStock: true, limit: 6 }).then(setHot).catch(() => {});
    Animated.spring(p, { toValue: 1, useNativeDriver: true, damping: 20, stiffness: 190, mass: 0.9 }).start(() => input.current?.focus());
    if (from) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    input.current?.blur();
    if (!from) return onClose();
    Animated.timing(p, { toValue: 0, duration: 240, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start(() => onClose());
  };

  useEffect(() => {
    const t = q.trim();
    const id = ++req.current;
    if (!t) {
      setSug([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    // লেখা থামার পর একটু অপেক্ষা করে খোঁজে, প্রতিটি অক্ষরে সার্ভারে যায় না
    const timer = setTimeout(() => {
      search({ q: t, sort: 'popular', limit: 6 })
        .then((list) => id === req.current && setSug(list))
        .catch(() => id === req.current && setSug([]))
        .finally(() => id === req.current && setLoading(false));
    }, 240);
    return () => clearTimeout(timer);
  }, [q]);

  const go = async (term: string) => {
    const t = term.trim();
    if (!t) return;
    await addRecent(t);
    onClose();
    nav.go({ name: 'shopList', q: t });
  };
  const openProduct = (id: string) => {
    if (q.trim()) addRecent(q.trim());
    onClose();
    nav.go({ name: 'product', id });
  };
  const openCat = (c: Category) => {
    onClose();
    nav.go({ name: 'shopList', cat: c.id, title: c.name });
  };
  const t = q.trim();
  const catHits = t ? cats.filter((c) => c.name.toLowerCase().includes(t.toLowerCase())).slice(0, 3) : [];

  // ঘরের মর্ফ: শুরুর জায়গা থেকে শেষের জায়গায় (নেটিভ থ্রেডে সরানো আর চওড়া হওয়া)
  const barStyle = {
    left: to.x,
    top: to.y,
    width: to.w,
    height: to.h,
    transform: [
      { translateX: p.interpolate({ inputRange: [0, 1], outputRange: [start.x + start.w / 2 - (to.x + to.w / 2), 0] }) },
      { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [start.y + start.h / 2 - (to.y + to.h / 2), 0] }) },
      { scaleX: p.interpolate({ inputRange: [0, 1], outputRange: [start.w / to.w, 1] }) },
      { scaleY: p.interpolate({ inputRange: [0, 1], outputRange: [start.h / to.h, 1] }) },
    ],
  };
  const fadeIn = p.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0, 0, 1] });

  const body = (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* পেছনের পর্দা ভরে ওঠে */}
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: C.ground, opacity: p }]} />
      <Animated.View style={[st.morphBar, barStyle]} />
      <Animated.View style={[st.panelTop, { paddingTop: insets.top + 10, opacity: fadeIn }]}>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="পেছনে যান" style={st.backBtn}>
          <Icon name="left" size={24} width={2} color={C.navy} />
        </Pressable>
        <View style={[st.searchBox, { width: to.w }]}>
          <Icon name="search" size={20} width={2} color={C.blue} />
          <TextInput
            ref={input}
            value={q}
            onChangeText={(x) => setQ(x.slice(0, 60))}
            placeholder="কী খুঁজছেন?"
            placeholderTextColor={C.muted}
            returnKeyType="search"
            onSubmitEditing={() => go(q)}
            accessibilityLabel="পণ্য খুঁজুন"
            style={st.searchInput}
          />
          {loading ? <ActivityIndicator size="small" color={C.blue} /> : q ? (
            <Pressable onPress={() => setQ('')} accessibilityRole="button" accessibilityLabel="মুছুন" hitSlop={8} style={st.clear}>
              <Icon name="close" size={14} width={2.6} color={C.white} />
            </Pressable>
          ) : null}
        </View>
      </Animated.View>
      <Animated.View style={{ flex: 1, opacity: fadeIn, transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] }}>
        <ScrollView style={{ marginTop: insets.top + 66 }} contentContainerStyle={{ padding: SHOP_PAD, gap: 6, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
          {!t ? (
            <>
              {recent.length ? (
                <View style={{ gap: 10, marginBottom: 16 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={st.groupHead}>আগের খোঁজ</Text>
                    <Pressable onPress={() => { clearRecent(); setRecent([]); }} accessibilityRole="button" hitSlop={8}>
                      <Text style={s.link}>মুছে ফেলুন</Text>
                    </Pressable>
                  </View>
                  <View style={s.chips}>
                    {recent.map((r) => (
                      <Pressable key={r} onPress={() => go(r)} accessibilityRole="button" style={st.recent}>
                        <Icon name="clock" size={14} width={2} color={C.muted} />
                        <Text style={st.recentText}>{r}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
              {cats.length ? (
                <View style={{ gap: 10, marginBottom: 16 }}>
                  <Text style={st.groupHead}>ক্যাটাগরি</Text>
                  <View style={s.chips}>
                    {cats.slice(0, 12).map((c) => (
                      <Pressable key={c.id} onPress={() => openCat(c)} accessibilityRole="button" style={st.recent}>
                        <Text style={st.recentText}>{c.name}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
              {hot.length ? (
                <View style={{ gap: 4 }}>
                  <Text style={st.groupHead}>জনপ্রিয় এখন</Text>
                  {hot.map((x, n) => (
                    <Pressable key={x.id} onPress={() => openProduct(x.id)} accessibilityRole="button" style={st.sugRow}>
                      <Text style={st.rank}>{bnNum(n + 1)}</Text>
                      <ShopImage uri={x.images[0]} style={st.sugImg} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={st.sugTitle} numberOfLines={1}>{x.title}</Text>
                        <Text style={st.sugPrice}>{taka(x.price)}</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </>
          ) : (
            <>
              <Pressable onPress={() => go(q)} accessibilityRole="button" style={st.sugRow}>
                <View style={st.sugIcon}><Icon name="search" size={18} width={2} /></View>
                <Text style={[st.sugTitle, { fontFamily: F.b6 }]} numberOfLines={1}>“{t}” এর সব ফল দেখুন</Text>
                <Icon name="right" size={16} width={2} color={C.muted} />
              </Pressable>
              {catHits.map((c) => (
                <Pressable key={c.id} onPress={() => openCat(c)} accessibilityRole="button" style={st.sugRow}>
                  <View style={st.sugIcon}><Icon name="grid" size={18} width={2} /></View>
                  <View style={{ flex: 1 }}>
                    <Highlight text={c.name} q={t} />
                    <Text style={s.muted}>ক্যাটাগরি</Text>
                  </View>
                </Pressable>
              ))}
              {sug.map((x) => (
                <Pressable key={x.id} onPress={() => openProduct(x.id)} accessibilityRole="button" style={st.sugRow}>
                  <ShopImage uri={x.images[0]} style={st.sugImg} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Highlight text={x.title} q={t} />
                    <Text style={st.sugPrice}>{taka(x.price)}{x.stock <= 0 ? ' · স্টক শেষ' : ''}</Text>
                  </View>
                </Pressable>
              ))}
              {!loading && sug.length === 0 && catHits.length === 0 ? <Text style={[s.muted, { padding: 8 }]}>কোনো সাজেশন নেই। “সব ফল দেখুন” চাপলে সব মিল দেখাবে।</Text> : null}
            </>
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );
  // ঘর থেকে খুললে পুরো পর্দার ওপরে (নিচের মেনুসহ ঢেকে); লক থাকলে লুকায়
  if (!from) return body;
  return (
    <Modal visible={!locked} transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      {body}
    </Modal>
  );
}

const st = StyleSheet.create({
  popBack: { flex: 1, backgroundColor: 'rgba(5,15,22,0.82)', paddingHorizontal: 16 },
  popBox: { flex: 1, borderRadius: 28, overflow: 'hidden', backgroundColor: '#0B2434' },
  popText: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 22, paddingTop: 60, gap: 6, backgroundColor: 'rgba(5,15,22,0.55)' },
  popTitle: { fontFamily: F.h7, fontSize: 26, lineHeight: 34, color: '#FEFEFE' },
  popSub: { fontFamily: F.b4, fontSize: 15, lineHeight: 22, color: '#DCEFF8' },
  popBtn: { marginTop: 8, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, height: 46, borderRadius: 23, backgroundColor: '#FFFFFF' },
  popBtnText: { fontFamily: F.b6, fontSize: 15, color: '#0B2434' },
  popClose: { position: 'absolute', top: 14, right: 14, width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  banner: { height: 168, borderRadius: 22, overflow: 'hidden', backgroundColor: C.navy },
  bannerImg: { width: '100%', height: '100%' },
  bannerShade: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 14, paddingTop: 30, backgroundColor: 'rgba(11,36,52,0.55)' },
  bannerTitle: { fontFamily: F.h7, fontSize: 19, color: C.white },
  bannerSub: { fontFamily: F.b5, fontSize: 13, color: '#E0F2FE' },
  searchBar: { height: 42, borderRadius: 21, backgroundColor: C.white, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14, paddingRight: 14, elevation: 3, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  gSearchBar: { backgroundColor: 'rgba(255,255,255,0.9)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.95)' },
  searchHint: { fontFamily: F.b4, fontSize: 14, color: C.muted, lineHeight: 19 },
  searchKey: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.ground, alignItems: 'center', justifyContent: 'center' },
  hero: { height: 168, borderRadius: 24, backgroundColor: C.navy, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, paddingLeft: 18, overflow: 'hidden' },
  heroGlow: { position: 'absolute', width: 240, height: 240, borderRadius: 120, backgroundColor: C.blue, opacity: 0.45, right: -70, top: -90 },
  heroTag: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', height: 22, paddingHorizontal: 9, borderRadius: 11, backgroundColor: 'rgba(253,230,138,0.16)' },
  heroTagText: { fontFamily: F.b6, fontSize: 11, color: '#FDE68A', lineHeight: 15 },
  heroTitle: { fontFamily: F.h6, fontSize: 16.5, color: C.white, lineHeight: 23 },
  heroPrice: { fontFamily: F.h7, fontSize: 19, color: C.white, lineHeight: 25 },
  heroCompare: { fontFamily: F.b4, fontSize: 12.5, color: C.onNavy, textDecorationLine: 'line-through' },
  heroCta: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', height: 30, paddingLeft: 12, paddingRight: 8, borderRadius: 15, backgroundColor: C.white, marginTop: 2 },
  heroCtaText: { fontFamily: F.b6, fontSize: 12.5, color: C.navy },
  heroImg: { width: 128, height: 128, borderRadius: 22 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.navy },
  trust: { flexDirection: 'row', backgroundColor: C.white, borderRadius: 18, paddingVertical: 10, paddingHorizontal: 4 },
  trustItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 7 },
  trustLine: { borderLeftWidth: 1, borderLeftColor: C.lineSoft },
  trustIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  trustA: { fontFamily: F.b6, fontSize: 12, color: C.navy, lineHeight: 16 },
  trustB: { fontFamily: F.b4, fontSize: 10.5, color: C.muted, lineHeight: 14 },
  morphBar: { position: 'absolute', borderRadius: 22, backgroundColor: C.white, elevation: 4, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  panelTop: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center', paddingLeft: 8, gap: 8 },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  clear: { width: 22, height: 22, borderRadius: 11, backgroundColor: C.muted, alignItems: 'center', justifyContent: 'center' },
  rank: { width: 22, fontFamily: F.h7, fontSize: 16, color: C.blue, textAlign: 'center' },
  notice: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: '#FFF7E6', borderRadius: 16, paddingVertical: 9, paddingHorizontal: 10, borderWidth: 1, borderColor: '#FCE3B0' },
  noticeIcon: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#FDEBC8', alignItems: 'center', justifyContent: 'center' },
  noticeText: { flex: 1, fontFamily: F.b5, fontSize: 13, color: '#7A4A06', lineHeight: 19 },
  cat: { width: 72, alignItems: 'center', gap: 6, backgroundColor: C.white, borderRadius: 20, paddingTop: 8, paddingBottom: 8 },
  catImg: { width: 52, height: 52, borderRadius: 18 },
  catAll: { backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' },
  catName: { fontFamily: F.b5, fontSize: 12, color: C.navy, textAlign: 'center', lineHeight: 16, paddingHorizontal: 4 },
  bar: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  pill: { height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  pillOn: { backgroundColor: C.blue, borderColor: C.blue },
  pillText: { fontFamily: F.b6, fontSize: 13, color: C.navy },
  radio: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  radioDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  radioIn: { width: 11, height: 11, borderRadius: 6, backgroundColor: C.blue },
  radioText: { fontFamily: F.b5, fontSize: 15, color: C.navy },
  searchBox: { height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  searchInput: { flex: 1, height: 44, fontFamily: F.b4, fontSize: 16, color: C.navy, padding: 0 },
  groupHead: { fontFamily: F.h6, fontSize: 16, color: C.navy },
  recent: { minHeight: 40, borderRadius: 20, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  recentText: { fontFamily: F.b5, fontSize: 14, color: C.navy },
  sugRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.lineSoft },
  sugIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: C.sky100, alignItems: 'center', justifyContent: 'center' },
  sugImg: { width: 48, height: 48, borderRadius: 14 },
  sugTitle: { flex: 1, fontFamily: F.b4, fontSize: 15, color: C.navy, lineHeight: 21 },
  sugPrice: { fontFamily: F.b6, fontSize: 13, color: C.blue },
});
