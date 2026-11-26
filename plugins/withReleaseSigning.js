/**
 * রিলিজ APK নিজের গোপন চাবি (keystore) দিয়ে সই করার ব্যবস্থা।
 *
 * কেন দরকার: Expo-র তৈরি প্রজেক্ট ডিফল্টে রিলিজ APK-ও "debug" চাবি দিয়ে সই করে। সেই চাবি সবার জানা,
 * তাই যে কেউ একই সই দিয়ে নকল "আপডেট" বানাতে পারে, যা ফোনে আসল অ্যাপের ওপর বসে তার তথ্য পড়তে পারবে।
 * নিজের চাবি দিয়ে সই করলে শুধু আপনিই আপডেট দিতে পারেন।
 *
 * বিল্ডের সময় এই চারটি পরিবেশ-মান (environment variable) থাকলে সেগুলো দিয়ে সই হয়:
 *   RELEASE_STORE_FILE (keystore ফাইলের পথ), RELEASE_STORE_PASSWORD, RELEASE_KEY_ALIAS, RELEASE_KEY_PASSWORD
 * না থাকলে আগের মতো debug চাবি দিয়ে সই হয় (শুধু নিজের পরীক্ষার জন্য; বিলি করার জন্য নয়)।
 * চাবি বা পাসওয়ার্ড কখনো কোডে বা গিটে থাকে না।
 */
const { withAppBuildGradle } = require('@expo/config-plugins');

const RELEASE_CONFIG = `
        release {
            if (System.getenv("RELEASE_STORE_FILE")) {
                storeFile file(System.getenv("RELEASE_STORE_FILE"))
                storePassword System.getenv("RELEASE_STORE_PASSWORD")
                keyAlias System.getenv("RELEASE_KEY_ALIAS")
                keyPassword System.getenv("RELEASE_KEY_PASSWORD")
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (src.includes('RELEASE_STORE_FILE')) return cfg;

    // ১. signingConfigs-এর ভেতরে release ঘর যোগ
    const signing = /signingConfigs\s*\{/.exec(src);
    if (!signing) throw new Error('withReleaseSigning: signingConfigs পাওয়া যায়নি');
    const at = signing.index + signing[0].length;
    src = src.slice(0, at) + RELEASE_CONFIG + src.slice(at);

    // ২. buildTypes → release-এর signingConfig বদল
    const types = src.indexOf('buildTypes');
    const release = src.indexOf('release {', types);
    const line = /signingConfig\s+signingConfigs\.debug/.exec(src.slice(release));
    if (types < 0 || release < 0 || !line) throw new Error('withReleaseSigning: release buildType পাওয়া যায়নি');
    const start = release + line.index;
    src = src.slice(0, start) + 'signingConfig System.getenv("RELEASE_STORE_FILE") ? signingConfigs.release : signingConfigs.debug' + src.slice(start + line[0].length);

    cfg.modResults.contents = src;
    return cfg;
  });
};
