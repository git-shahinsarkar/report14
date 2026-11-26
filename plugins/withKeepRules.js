/**
 * রিলিজ APK-এ R8 (কোড ছোট ও দুর্বোধ্য করা) চালু থাকে। R8 এমন কিছু ক্লাসের constructor মুছে ফেলে
 * যেগুলো Android নিজে reflection দিয়ে বানায়। expo-background-task-এর WorkManager/Room-এ এটা হলে
 * অ্যাপ খোলার মুহূর্তেই বন্ধ হয়ে যায় ("app has a bug"), React Native চালু হওয়ার আগেই।
 * (expo/expo issue #52173 — SDK 58, এখনো ঠিক হয়নি)
 *
 * এই প্লাগইন android/app/proguard-rules.pro-তে দরকারি keep নিয়মগুলো যোগ করে; R8 চালুই থাকে।
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('@expo/config-plugins');

const MARK = '# --- report-app keep rules ---';
const RULES = `
${MARK}
# WorkManager ও Room: AndroidX Startup reflection দিয়ে বানায়
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
-keep class * extends androidx.work.InputMerger { <init>(); }
-keep class * extends androidx.work.ListenableWorker { <init>(android.content.Context, androidx.work.WorkerParameters); }
-keep class * implements androidx.startup.Initializer { <init>(); }
-keep class androidx.work.WorkerParameters { *; }
-dontwarn androidx.room.paging.**
# Expo-র পেছনের কাজ (task manager / background task)
-keep class expo.modules.taskmanager.** { *; }
-keep class expo.modules.backgroundtask.** { *; }
-keep class expo.modules.apploader.** { *; }
`;

module.exports = function withKeepRules(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const file = path.join(cfg.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (!old.includes(MARK)) fs.writeFileSync(file, old.replace(/\s*$/, '\n') + RULES);
      return cfg;
    },
  ]);
};
