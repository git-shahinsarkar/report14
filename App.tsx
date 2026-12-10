import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { Splash, SPLASH_BG } from './src/splash';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AnekBangla_600SemiBold } from '@expo-google-fonts/anek-bangla/600SemiBold';
import { Amiri_400Regular } from '@expo-google-fonts/amiri/400Regular';
import { AnekBangla_700Bold } from '@expo-google-fonts/anek-bangla/700Bold';
import { HindSiliguri_400Regular } from '@expo-google-fonts/hind-siliguri/400Regular';
import { HindSiliguri_500Medium } from '@expo-google-fonts/hind-siliguri/500Medium';
import { HindSiliguri_600SemiBold } from '@expo-google-fonts/hind-siliguri/600SemiBold';
import { Allura_400Regular } from '@expo-google-fonts/allura/400Regular';
import { Caveat_400Regular } from '@expo-google-fonts/caveat/400Regular';
import { DancingScript_400Regular } from '@expo-google-fonts/dancing-script/400Regular';
import { GreatVibes_400Regular } from '@expo-google-fonts/great-vibes/400Regular';
import { KaushanScript_400Regular } from '@expo-google-fonts/kaushan-script/400Regular';
import { Pacifico_400Regular } from '@expo-google-fonts/pacifico/400Regular';
import { Parisienne_400Regular } from '@expo-google-fonts/parisienne/400Regular';
import { Sacramento_400Regular } from '@expo-google-fonts/sacramento/400Regular';
import { Satisfy_400Regular } from '@expo-google-fonts/satisfy/400Regular';
import { Yellowtail_400Regular } from '@expo-google-fonts/yellowtail/400Regular';
import { authConfigured, hasSession, supabase } from './src/auth';
import { syncAutoBackup } from './src/drive';
import { ActiveCtx, Nav, NavCtx, Route, tabNames } from './src/nav';
import { LockProvider } from './src/lock';
import { useIdentity } from './src/sign';
import { useCloudSync } from './src/sync';
import { bump, listReports, useOnForeground } from './src/cloud';
import { PromoGate } from './src/promo';
import { loadCachedRemote, refreshRemote, useRemote } from './src/remote';
import { loadCart } from './src/shop';
import { StoreProvider } from './src/store';
import { C, F } from './src/theme';
import { BlurTargetView } from 'expo-blur';
import { applyPalette, isDark, onPalette } from './src/palette';
import { Backdrop, Btn, Dialog, SavedProvider, TabBar, ToastProvider, useGlass } from './src/ui';
import Daily from './src/screens/Daily';
import Home from './src/screens/Home';
import Login from './src/screens/Login';
import Month from './src/screens/Month';
import NamazSettings from './src/screens/NamazSettings';
import NamazReport from './src/screens/NamazReport';
import Donate from './src/screens/Donate';
import * as Notifications from 'expo-notifications';
import * as WebBrowser from 'expo-web-browser';
import { routeFromData, syncPush } from './src/push';
import { refreshDonation } from './src/donate';
import { Cart, Checkout, Thanks } from './src/screens/shop/Cart';
import { OrderDetail, Orders, ShopAccount, Track } from './src/screens/shop/Orders';
import ProductScreen from './src/screens/shop/Product';
import { ProductList, ShopHome, ShopSearch } from './src/screens/shop/Shop';
import { People, PersonScreen } from './src/screens/Org';
import ProgressScreen from './src/screens/Progress';
import { pingVersion, UpdatePrompt } from './src/update';
import { publishOrg } from './src/org';
import { NamazWidgetSync } from './src/namazWidgetSync';
import { Boundary, CrashInfo, crashText, takeLastCrash } from './src/crash';
import { OrgMessagesScreen, OrgMsgScreen, OrgSendScreen } from './src/screens/OrgMessages';
import { refreshInbox, refreshUnread } from './src/orgmsg';
import { HandoverScreen, JoinScreen, OrgHome, useMembership, PersonForm, PersonView, RequestView, UnitForm, UnitScreen } from './src/screens/OrgUnits';
import YearPlan from './src/screens/YearPlan';
import { Inbox, Review, Send } from './src/screens/Reports';
import { Guide, Welcome } from './src/screens/Onboarding';
import Plan from './src/screens/Plan';
import Profile from './src/screens/Profile';
import Qr from './src/screens/Qr';
import Scan from './src/screens/Scan';
import Settings from './src/screens/Settings';
import Sheet from './src/screens/Sheet';
import SignScreen from './src/screens/Sign';
import Signer from './src/screens/Signer';
import Summary from './src/screens/Summary';
import Table from './src/screens/Table';
import YearStats from './src/screens/YearStats';
import QuranScreen from './src/screens/deen/Quran';
import { SlideIn } from './src/screens/deen/parts';
import { SheetIn } from './src/sheet';
import QuranRead from './src/screens/deen/QuranRead';
import HadithScreen from './src/screens/deen/Hadith';
import { HadithRead, HadithSaved, HadithTopic } from './src/screens/deen/HadithPages';
import HadithBook from './src/screens/deen/HadithBook';
import SeerahScreen from './src/screens/deen/Seerah';
import SeerahPlayer from './src/screens/deen/SeerahPlayer';
import { DeenSync } from './src/screens/deen/sync';
import Hero from './src/screens/hero/Hero';
import HeroQr from './src/screens/hero/HeroQr';
import HeroMosque from './src/screens/hero/HeroMosque';
import HeroAlarm from './src/screens/hero/HeroAlarm';
import HeroRules from './src/screens/hero/HeroRules';
import { AlarmSync } from './src/alarmSync';
import { HeroSync } from './src/hero/sync';

/** কুরআন, হাদীস ও সীরাহর ভেতরের পাতা (খোলার সময় অ্যানিমেশন) */
const DEEN_INNER = new Set<string>(['quranRead', 'hadithTopic', 'hadithRead', 'hadithBook', 'hadithSaved']);
/** নিচ থেকে উঠে আসা পাতা (বন্ধের সময় মসৃণভাবে নামে); নিচের পাতাটি পেছনে দেখা যায় */
const SHEET = new Set<string>(['seerahPlayer']);

function Screen({ route, shopTab, back }: { route: Route; shopTab: boolean; back: () => void }) {
  switch (route.name) {
    case 'home':
      return <Home />;
    case 'month':
      return <Month ym={route.ym} />;
    case 'plan':
      // শপ চালু থাকলে পরিকল্পনা আর মেনুতে নেই; মাস পাতার লিংক থেকে খোলে, তাই পেছনে ফেরার তীর
      return <Plan onBack={shopTab ? back : undefined} />;
    case 'profile':
      return <Profile />;
    case 'daily':
      return <Daily date={route.date} />;
    case 'summary':
      return <Summary ym={route.ym} />;
    case 'yearStats':
      return <YearStats year={route.year} />;
    case 'table':
      return <Table ym={route.ym} remote={route.remote} />;
    case 'sheet':
      return <Sheet ym={route.ym} remote={route.remote} />;
    case 'scan':
      return <Scan />;
    case 'qr':
      return <Qr k={route.k} ym={route.ym} />;
    case 'sign':
      return <SignScreen req={route.req} />;
    case 'settings':
      return <Settings section={route.section} />;
    case 'send':
      return <Send k={route.k} ym={route.ym} />;
    case 'inbox':
      return <Inbox />;
    case 'review':
      return <Review id={route.id} />;
    case 'people':
      return <People />;
    case 'yearPlan':
      return <YearPlan />;
    case 'org':
      return <OrgHome />;
    case 'orgUnit':
      return <UnitScreen key={route.id} id={route.id} />;
    case 'orgUnitForm':
      return <UnitForm parent={route.parent} id={route.id} />;
    case 'orgPerson':
      return <PersonForm unit={route.unit} id={route.id} member={route.member} />;
    case 'progress':
      return <ProgressScreen ym={route.ym} />;
    case 'orgPersonView':
      return <PersonView id={route.id} />;
    case 'orgRequest':
      return <RequestView id={route.id} />;
    case 'orgJoin':
      return <JoinScreen />;
    case 'orgHandover':
      return <HandoverScreen mode={route.mode} />;
    case 'orgSend':
      return <OrgSendScreen unitId={route.unitId} preset={route.preset} prefill={route.prefill} />;
    case 'orgMessages':
      return <OrgMessagesScreen tab={route.tab} />;
    case 'orgMsg':
      return <OrgMsgScreen key={route.id} id={route.id} />;
    case 'person':
      return <PersonScreen title={route.title} info={route.info} />;
    case 'signer':
      return <Signer code={route.code} />;
    case 'namaz':
      return <NamazSettings />;
    case 'namazReport':
      return <NamazReport ym={route.ym} remote={route.remote} />;
    case 'donate':
      return <Donate />;
    case 'shop':
      return <ShopHome onBack={shopTab ? undefined : back} />;
    case 'shopList':
      return <ProductList cat={route.cat} q={route.q} title={route.title} />;
    case 'shopSearch':
      return <ShopSearch />;
    case 'product':
      return <ProductScreen id={route.id} />;
    case 'cart':
      return <Cart />;
    case 'checkout':
      return <Checkout />;
    case 'thanks':
      return <Thanks code={route.code} pay={route.pay} />;
    case 'orders':
      return <Orders />;
    case 'order':
      return <OrderDetail code={route.code} />;
    case 'track':
      return <Track code={route.code} />;
    case 'shopAccount':
      return <ShopAccount />;
    case 'quran':
      return <QuranScreen />;
    case 'quranRead':
      return <QuranRead key={route.surah + ':' + (route.juz ?? '')} surah={route.surah} ayah={route.ayah} juz={route.juz} />;
    case 'hadith':
      return <HadithScreen />;
    case 'hadithTopic':
      return <HadithTopic id={route.id} title={route.title} />;
    case 'hadithRead':
      return <HadithRead key={route.id} id={route.id} />;
    case 'hadithBook':
      return <HadithBook key={route.book + ':' + (route.section ?? '')} book={route.book} section={route.section} />;
    case 'hadithSaved':
      return <HadithSaved />;
    case 'seerah':
      return <SeerahScreen />;
    case 'seerahPlayer':
      return <SeerahPlayer />;
    case 'hero':
      return <Hero tab={route.tab} />;
    case 'heroQr':
      return <HeroQr />;
    case 'heroMosque':
      return <HeroMosque />;
    case 'heroAlarm':
      return <HeroAlarm />;
    case 'heroRules':
      return <HeroRules />;
  }
}

/** আগের বার অ্যাপ হঠাৎ বন্ধ হয়ে থাকলে কারণটি একবার দেখায়, যাতে কপি করে পাঠানো যায় */
function LastCrash() {
  const [c, setC] = useState<CrashInfo | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    takeLastCrash().then(setC);
  }, []);
  if (!c) return null;
  return (
    <Dialog visible onClose={() => setC(null)} title="আগের বার অ্যাপটি হঠাৎ বন্ধ হয়েছিল">
      <Text style={{ fontFamily: F.b4, fontSize: 15, lineHeight: 23, color: C.muted }}>আপনার তথ্য ঠিক আছে। সমস্যাটি ঠিক করতে নিচের বিবরণ কপি করে ডেভেলপারকে পাঠান।</Text>
      <View style={{ backgroundColor: C.ground, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.line }}>
        <Text selectable numberOfLines={6} style={{ fontSize: 12.5, color: C.navy2 }}>{c.message}</Text>
      </View>
      <Btn
        title={copied ? 'কপি হয়েছে ✓' : 'বিবরণ কপি করুন'}
        onPress={() => {
          Clipboard.setStringAsync(crashText(c)).catch(() => {});
          setCopied(true);
        }}
      />
      <Btn kind="outline" title="ঠিক আছে" onPress={() => setC(null)} />
    </Dialog>
  );
}

/** অ্যাপ এখন কোন ধাপে: প্রথমবারের দুই পাতা, লগইন, নাকি মূল অ্যাপ */
type Phase = 'loading' | 'welcome' | 'guide' | 'login' | 'app';
const ONBOARDED = 'onboarded';

let lastStack: Route[] | null = null;

function Main() {
  // পরিচয় কোড অ্যাপ খোলার সময়ই একবার তৈরি হয়ে যায়
  useIdentity();
  // লগইন থাকলে স্থায়ী কোড, নতুন সিগনেচার ও ব্যাকআপ নীরবে মিলিয়ে নেয়
  useCloudSync();
  // কাঠামোতে অনুমোদিত দায়িত্ব প্রোফাইলে নিজে থেকে বসে
  useMembership();
  const glass = useGlass();
  const remote = useRemote();
  const tabs = tabNames(remote.shopTab);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const [fresh, setFresh] = useState(false);
  const target = useRef<React.ComponentRef<typeof View>>(null);
  // থিম বদলে আবার আঁকা হলেও যে পাতায় ছিলেন সেখানেই থাকে
  const [stack, setStack] = useState<Route[]>(() => lastStack ?? [{ name: 'home' }]);
  lastStack = stack;

  // দূরের সেটিং (শপ মেনু, প্রোমো): আগে ফোনে জমা মান, তারপর সার্ভার থেকে টাটকা; অ্যাপ সামনে এলে আবার
  useEffect(() => {
    loadCachedRemote();
    loadCart();
    // প্রতিদিন রাত ১১:৫৫-এর Drive ব্যাকআপের অ্যালার্ম (চালু থাকলে) ঠিক আছে কি না
    syncAutoBackup().catch(() => {});
  }, []);
  useOnForeground(() => {
    refreshRemote().finally(() => setFresh(true));
    refreshDonation();
    refreshUnread().catch(() => {});
    // এই ফোনের সংস্করণ সার্ভারে (অ্যাডমিন দেখেন কে আপডেট করেছেন)
    pingVersion().catch(() => {});
    // কাঠামোর কঙ্কাল (যুক্ত জনশক্তিরা যেন নিজের ঊর্ধ্বতন দায়িত্বশীলদের দেখেন)
    publishOrg().catch(() => {});
  });

  // পুশ নোটিফিকেশন: টোকেন জমা, আর নোটিফিকেশনে চাপলে নির্দিষ্ট পাতায় যাওয়া (অ্যাপ বন্ধ থেকে খুললেও)
  useEffect(() => {
    syncPush().catch(() => {});
    const open = (data: unknown) => {
      const r = routeFromData(data);
      if (!r) return;
      if ('url' in r) WebBrowser.openBrowserAsync(r.url, { toolbarColor: C.navy, controlsColor: C.white }).catch(() => {});
      else nav.go(r);
    };
    Notifications.getLastNotificationResponseAsync().then((res) => res && open(res.notification.request.content.data)).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((res) => open(res.notification.request.content.data));
    // অ্যাপ খোলা অবস্থায় নতুন সাংগঠনিক বার্তা এলে ব্যাজ সঙ্গে সঙ্গে বাড়ে
    const got = Notifications.addNotificationReceivedListener((n) => {
      const action = (n.request.content.data as { action?: string } | undefined)?.action;
      if (action === 'orgmsg') refreshInbox().catch(() => {});
      // নতুন রিপোর্ট বা সিগনেচার এলে ইনবক্স ও ব্যাজ হালনাগাদ
      if (action === 'report' || action === 'signed') listReports().then(() => bump()).catch(() => {});
    });
    return () => {
      sub.remove();
      got.remove();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // দূর থেকে শপ মেনু বন্ধ/চালু হলে যে মেনু-পাতা আর মেনুতে নেই সেখান থেকে হোমে ফেরে
  useEffect(() => {
    setStack((st) => (st.length === 1 && (st[0].name === 'shop' || st[0].name === 'plan') && !tabsRef.current.includes(st[0].name) ? [{ name: 'home' }] : st));
  }, [remote.shopTab]);

  const pop = useCallback(() => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st)), []);
  const stackRef = useRef(stack);
  stackRef.current = stack;
  // ওপরের পাতা নিচ-থেকে-ওঠা হলে আগে নামার অ্যানিমেশন, শেষ হলে স্ট্যাক থেকে সরে
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const back = useCallback(() => {
    const st = stackRef.current;
    if (st.length > 1 && SHEET.has(st[st.length - 1].name)) {
      if (!closingRef.current) {
        closingRef.current = true;
        setClosing(true);
      }
      return;
    }
    pop();
  }, [pop]);
  const closed = useCallback(() => {
    closingRef.current = false;
    setClosing(false);
    pop();
  }, [pop]);
  const nav = useMemo<Nav>(
    () => ({
      // নিচের মেনুর স্ক্রিনে গেলে আগের ইতিহাস মুছে যায়; অন্য স্ক্রিন ওপরে জমা হয়
      go: (r) => setStack((st) => (tabsRef.current.includes(r.name) ? (st.length === 1 && st[0].name === r.name ? st : [r]) : [...st, r])),
      back,
      replace: (r) => setStack((st) => [...st.slice(0, -1), r]),
    }),
    [back]
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 1) {
        back();
        return true;
      }
      if (stack[0].name !== 'home') {
        setStack([{ name: 'home' }]);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack, back]);

  const top = stack[stack.length - 1];
  const onTab = stack.length === 1 && tabs.includes(top.name);
  return (
    <NavCtx.Provider value={nav}>
      <StatusBar style={glass && !isDark() ? 'dark' : 'light'} />
      {/* মেনুর কাচ এই অংশটিকেই ঝাপসা করে দেখায় */}
      <BlurTargetView ref={target} style={{ flex: 1, backgroundColor: C.ground }}>
        {glass ? <Backdrop /> : null}
        {/* নিচের স্ক্রিনগুলো লুকিয়ে রাখা হয়, যাতে ফিরে এলে আগের অবস্থা থাকে */}
        {stack.map((route, i) => {
          const active = i === stack.length - 1;
          const sheet = active && i > 0 && SHEET.has(route.name);
          // নিচ-থেকে-ওঠা পাতার ঠিক নিচের পাতাটি দেখা যায় (ওঠা-নামার সময় পেছনে)
          const under = i === stack.length - 2 && SHEET.has(top.name);
          return (
            <View key={i + ':' + route.name} style={sheet ? StyleSheet.absoluteFill : { flex: 1, display: active || under ? 'flex' : 'none' }}>
              <ActiveCtx.Provider value={active}>
              <Boundary where={route.name} onBack={stack.length > 1 ? back : undefined}>
                {/* কুরআন, হাদীস ও সীরাহর ভেতরের পাতা ডান দিক থেকে আলতো ঢুকে আসে */}
                {sheet ? (
                  <SheetIn closing={closing} onClosed={closed} onClose={back}>
                    <Screen route={route} shopTab={remote.shopTab} back={back} />
                  </SheetIn>
                ) : DEEN_INNER.has(route.name) ? (
                  <SlideIn>
                    <Screen route={route} shopTab={remote.shopTab} back={back} />
                  </SlideIn>
                ) : (
                  <Screen route={route} shopTab={remote.shopTab} back={back} />
                )}
              </Boundary>
              </ActiveCtx.Provider>
            </View>
          );
        })}
      </BlurTargetView>
      {onTab ? <TabBar active={top.name} blurTarget={target} /> : null}
      <PromoGate ready={fresh} />
      {/* নোটিফিকেশনের নামাজ-উইজেটে দেওয়া অবস্থা রিপোর্টে বসায় */}
      <NamazWidgetSync />
      {/* কুরআন/সীরাহর অডিও: অটো ডাউনলোড ও শোনার হিসাব */}
      <DeenSync />
      {/* ফজরের হিরো: সার্ভারে সারাংশ পাঠানো ও ঘুম/ফজরের নোটিফিকেশন */}
      <HeroSync />
      {/* ফজর অ্যালার্ম ও জামাতের রিমাইন্ডার */}
      <AlarmSync />
      <UpdatePrompt />
      <LastCrash />
    </NavCtx.Provider>
  );
}

// ফোনের নিজের প্লেইন স্প্ল্যাশ ধরে রাখা হয়, যতক্ষণ না আমাদের লোগো-অ্যানিমেশন পর্দায় আসে
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [fontsLoaded] = useFonts({
    AnekBangla_600SemiBold,
    Amiri_400Regular,
    AnekBangla_700Bold,
    HindSiliguri_400Regular,
    HindSiliguri_500Medium,
    HindSiliguri_600SemiBold,
    Allura_400Regular,
    Caveat_400Regular,
    DancingScript_400Regular,
    GreatVibes_400Regular,
    KaushanScript_400Regular,
    Pacifico_400Regular,
    Parisienne_400Regular,
    Sacramento_400Regular,
    Satisfy_400Regular,
    Yellowtail_400Regular,
  });
  const [phase, setPhase] = useState<Phase>('loading');
  const [firstRun, setFirstRun] = useState(false);

  useEffect(() => {
    (async () => {
      // ডার্ক মোড বেছে রাখা থাকলে প্রথম পর্দা আঁকার আগেই রং বদলে নেয়
      try {
        const th = JSON.parse((await AsyncStorage.getItem('theme')) ?? '{}');
        if (th?.id === 'dark') applyPalette(true, false);
      } catch {
        /* আগের মতো হালকা রং */
      }
      const onboarded = (await AsyncStorage.getItem(ONBOARDED)) === '1';
      if (!onboarded) {
        setFirstRun(true);
        setPhase('welcome');
      } else if (authConfigured && !(await hasSession())) {
        setPhase('login');
      } else {
        setPhase('app');
      }
    })();
    // লগআউট হলে লগইন পাতায় ফেরে
    const sub = supabase?.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') setPhase('login');
    });
    return () => sub?.data.subscription.unsubscribe();
  }, []);

  const enter = useCallback(async () => {
    await AsyncStorage.setItem(ONBOARDED, '1');
    setFirstRun(false);
    setPhase('app');
  }, []);

  const ready = fontsLoaded && phase !== 'loading';
  // থিম বদলালে (ডার্ক ↔ হালকা) পুরো গাছ নতুন রঙে আবার আঁকা হয়
  const [paint, setPaint] = useState(0);
  useEffect(() => onPalette(() => setPaint((n) => n + 1)), []);
  const [splash, setSplash] = useState(true);
  const splashDone = useCallback(() => setSplash(false), []);

  return (
    <View style={{ flex: 1, backgroundColor: SPLASH_BG }}>
      {ready ? (
    <Boundary key={paint} where="app" full>
    <SafeAreaProvider>
      <LockProvider>
      <StoreProvider>
        <SavedProvider>
        <ToastProvider>
          <StatusBar style="light" />
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.ground }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            {phase === 'welcome' ? (
              <Welcome onNext={() => setPhase('guide')} />
            ) : phase === 'guide' ? (
              <Guide onNext={() => setPhase('login')} onBack={() => setPhase('welcome')} />
            ) : phase === 'login' ? (
              <Login onDone={enter} onGuest={enter} firstRun={firstRun} />
            ) : (
              <Main />
            )}
          </KeyboardAvoidingView>
        </ToastProvider>
        </SavedProvider>
      </StoreProvider>
      </LockProvider>
    </SafeAreaProvider>
    </Boundary>
      ) : null}
      {splash ? (
        <>
          <StatusBar style="light" />
          <Splash ready={ready} onDone={splashDone} />
        </>
      ) : null}
    </View>
  );
}
