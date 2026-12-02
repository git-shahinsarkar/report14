/**
 * APK ছোট করা (আগে ~১০৮ MB):
 *  • শুধু আসল ফোনের দুই ধরনের প্রসেসর (arm64-v8a — প্রায় সব নতুন ফোন, armeabi-v7a — পুরনো ফোন);
 *    x86/x86_64 শুধু কম্পিউটারের এমুলেটরে লাগে, তাই বাদ।
 *  • প্রতিটি প্রসেসরের জন্য আলাদা APK (split): একটি ফোনে অন্য প্রসেসরের কোড আর যায় না।
 *  • নেটিভ লাইব্রেরি (.so) APK-এর ভেতরে সংকুচিত (legacy packaging) — নামানোর আকার অনেক কমে।
 *  • ডেভেলপমেন্টের নেটওয়ার্ক-ইন্সপেক্টর বন্ধ।
 * R8 (কোড ছোট করা) আগে থেকেই চালু; keep নিয়ম withKeepRules প্লাগইনে।
 */
const { withAppBuildGradle, withGradleProperties } = require('@expo/config-plugins');

const PROPS = {
  reactNativeArchitectures: 'armeabi-v7a,arm64-v8a',
  'expo.useLegacyPackaging': 'true',
  'android.enableMinifyInReleaseBuilds': 'true',
  'android.enablePngCrunchInReleaseBuilds': 'true',
  EX_DEV_CLIENT_NETWORK_INSPECTOR: 'false',
};

const MARK = '// --- report-app: ABI split ---';
const SPLITS = `
    ${MARK}
    splits {
        abi {
            enable true
            reset()
            include "arm64-v8a", "armeabi-v7a"
            universalApk false
        }
    }
`;

module.exports = function withSmallApk(config) {
  config = withGradleProperties(config, (cfg) => {
    for (const [key, value] of Object.entries(PROPS)) {
      const i = cfg.modResults.findIndex((x) => x.type === 'property' && x.key === key);
      if (i >= 0) cfg.modResults[i].value = value;
      else cfg.modResults.push({ type: 'property', key, value });
    }
    return cfg;
  });
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes(MARK)) src = src.replace(/\nandroid\s*\{\n/, (m) => m + SPLITS);
    cfg.modResults.contents = src;
    return cfg;
  });
};
