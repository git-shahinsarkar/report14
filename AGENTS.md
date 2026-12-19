This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## This project

- Navigation is a small custom stack in `App.tsx` (`src/nav.tsx`), not Expo Router.
- `modules/social-usage` is a local Android-only Expo module that reads social media screen time with `UsageStatsManager`.
- `modules/namaz-widget` is a local Android-only Expo module: an ongoing notification with five prayer circles. Tapping a circle changes that prayer's status without opening the app (`NamazTapReceiver`); pending changes are applied to the daily report by `src/namazWidgetSync.tsx`.
- Quran / Hadith / Seerah live under `src/deen/` (data, offline cache in `documents/deen`, prefs doc `deen`) and `src/screens/deen/`. Quran text & translations come from fawazahmed0/quran-api, hadith from HadeethEnc.com and fawazahmed0/hadith-api, recitation audio from the Islamic Network CDN. Seerah (Rain Drops Media, 70 episodes) is bundled in `src/deen/seerahList.ts` — titles, durations and sizes, audio from the GitHub Release `git-shahinsarkar/seerah-audio` v1 (`SeerahPartN.mp3`); the old `seerah_episodes` table is no longer read. Daily listening seconds stay on the phone (`seerah:listen` → `days`); `src/deen/seerahReport.ts` sends only the total of each finished 15-day period (epoch 2026-12-01) via `seerah_report` (schema section ১৭) for the dashboard's Seerah stats. The Seerah player is not a stack screen: `src/playerHost.tsx` keeps it mounted as an overlay (mounted lazily once a Seerah track plays) and `src/playerCtl.tsx` drives one `playerP` Animated value (0 closed → 1 open, native driver). Opening morphs the mini bar into the player (a replica of the bar fades into the navy sheet, the artwork flies from the bar's thumb on a separate `FlightLayer` above the ScrollView, the rest fades up, the app behind scales to `BG_SCALE`). Closing reverses into the mini bar when one is visible (`addMini` / `findMini`), otherwise slides down. Drag the mini bar up or the player's top bar down to scrub the transition. `nav.go({ name: 'seerahPlayer' })` calls `openPlayer()`; `back()` and the hardware back button close it first. `useAudioPick(selector)` and `useAudioWhen(active)` in `src/audio.ts` avoid re-rendering whole pages on every 500 ms progress tick; the Seerah list is a virtualized FlatList with memo rows. The player supports repeat modes (`setLoop`: one track / whole queue) and alternative bitrate URLs per track (`alt`). One global player lives in `src/audio.ts` (expo-audio, background playback).
- Quran pronunciation is generated on the phone by `src/deen/translit.ts` from the vowelled Tanzil Simple text (`ara-quransimple`) — Bangla or Latin script, with wasl, sun/moon letters, idgham/iqlab and waqf rules. Arabic fonts are loaded lazily from `src/deen/fonts.ts` (only the 400 weight files are bundled). The reader (`QuranRead.tsx`) shows one surah or a whole juz (`juz` route param).
- Daily local notifications (no server): `src/deen/notify.ts` schedules "Today's Quran" (7 am), "Today's Hadith" (11 am) and an after-Isha daily-report reminder for the next 10 days; refreshed on foreground, on settings change and by the background task `deen-notify` (defined in `index.ts`). Tap routing lives in `src/push.ts` (`quran`, `hadith`, `daily`).
- Rijal al-Fajr • Fajr Hero (`src/hero/`, screens in `src/screens/hero/`, Supabase section ১৬ in `schema.sql`): points are recomputed on the phone every time by `engine.ts` from the reports (`fd` = first fill date), signatures, the local log `hero:v1` (reading seconds, Fajr check-ins, 40-day challenge, goal history, reminder settings) and the Seerah listen log (`at` = completion dates). Reading time is counted by `timer.ts` only inside the surah/juz reader, hadith reading pages and while the "today's ayah / hadith" cards are at least half on screen; it stops after 45 s without scroll/touch, when the screen is not on top (`useActive` from `ActiveCtx` in `nav.tsx`) or the app is in the background. Only daily totals (points ≤ 200, success-day bit, Fajr bit) for the last 10 days are sent (`hero_submit`); companion QR (`RF1:` rotating every 30 s, server-awarded 10/10 then 4/10), mosque QR (`RFM:`) and referral points are given only by the server. Leaderboards show aliases, never real names. `HeroSync` (in `App.tsx`) pushes summaries, schedules the bedtime notification (`hero-bed`) and reports Seerah periods. The hero screens use only the app colours (navy / blue / sky, logo red for the streak flame — no yellow/gold): light cards follow the theme, and the headline cards (home card, today summary, level path, podium, QR, rules intro) sit on `SkyCard` — an SVG dawn sky in app colours with twinkling stars, an occasional shooting star, a pentagon-haloed moon and a mosque silhouette (`keep()` colours, so dark mode leaves it alone; animations respect Reduce Motion). They have their own bottom tab bar (`HeroTabBar` in `screens/hero/parts.tsx`); rules live on `heroRules`. Backup restore calls `holdHero()` / `reloadHero()` so the in-memory log never overwrites restored data. The website admin page is `/admin/report/hero`.
- UI language: `src/i18n.ts`. Bangla is the default. In English mode only navigation is English: `useNavT()` (bottom menus, the hero tab bar, Settings header / group / row titles). `useT()` always returns Bangla, so every other text — headers, Quran, Hadith, Seerah, reports — stays Bangla. Deen prefs, sync and notifications are pinned to `lang = 'bn'` (translations, hadith text and Quran/Hadith notifications stay Bangla in English mode). UI copy is short and functional: no explanatory paragraphs or feature lists in screens; one line at most per hint.
- Alarms (`src/alarm.ts`, doc `alarms`): multiple Fajr alarms (`heroAlarm` screen) and the jamaat reminder (Namaz settings) ring through the local Android module `modules/fajr-alarm` (`AlarmManager.setAlarmClock`, a media-playback foreground service with `USAGE_ALARM`, full-screen notification with stop/snooze, reschedule on boot/time change, system or custom ringtone copied to `files/alarm_tones`). iOS falls back to ordinary notifications. `AlarmSync` (in `App.tsx`) re-syncs on change and on foreground.
