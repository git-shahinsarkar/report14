/**
 * হোম স্ক্রিনের আইকন অ্যাপের ভেতর থেকে বদলানোর ব্যবস্থা।
 * app.json-এ: ["./plugins/withAppIcons", { "primary": "navy", "icons": { "navy": { "image": ..., "foreground": ..., "background": "#071a25" }, ... } }]
 *
 * অ্যান্ড্রয়েড: প্রতিটি আইকনের জন্য একটি activity-alias (নাম: <package>.Icon_<id>); শুধু primary চালু থাকে।
 *   MainActivity থেকে LAUNCHER সরানো হয়, নইলে হোম স্ক্রিনে দুটি আইকন দেখাত।
 * আইফোন: primary বাদে বাকিগুলো CFBundleAlternateIcons হিসেবে যোগ হয়।
 * আইকন বদলায় modules/app-icon।
 */
const { withAndroidManifest, withDangerousMod, withInfoPlist, withXcodeProject, IOSConfig } = require('@expo/config-plugins');
const { generateImageAsync } = require('@expo/image-utils');
const fs = require('fs');
const path = require('path');

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const IOS_DIR = 'AppIcons';
const IOS_SIZE = 60;
const IOS_SCALES = [2, 3];

async function png(projectRoot, src, size, name) {
  const { source } = await generateImageAsync(
    { projectRoot, cacheType: 'app-icons' },
    { name, src, width: size, height: size, resizeMode: 'cover', backgroundColor: '#000000', removeTransparency: true }
  );
  return source;
}

function withAliases(config, { icons, primary }) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application[0];
    const main = (app.activity || []).find((a) => a.$['android:name'] === '.MainActivity');
    if (!main) throw new Error('withAppIcons: MainActivity পাওয়া যায়নি');
    // মূল activity-র LAUNCHER ফিল্টার সরিয়ে দিই; আইকন দেখাবে শুধু alias
    main['intent-filter'] = (main['intent-filter'] || []).filter(
      (f) => !(f.category || []).some((c) => c.$['android:name'] === 'android.intent.category.LAUNCHER')
    );
    const pkg = cfg.android.package;
    const others = (app['activity-alias'] || []).filter((a) => !String(a.$['android:name']).startsWith(pkg + '.Icon_'));
    app['activity-alias'] = [
      ...others,
      ...Object.keys(icons).map((id) => ({
        $: {
          'android:name': pkg + '.Icon_' + id,
          'android:enabled': id === primary ? 'true' : 'false',
          'android:exported': 'true',
          'android:icon': '@mipmap/ic_alt_' + id,
          'android:roundIcon': '@mipmap/ic_alt_' + id,
          'android:label': '@string/app_name',
          'android:targetActivity': '.MainActivity',
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
            category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
          },
        ],
      })),
    ];
    return cfg;
  });
}

function withAndroidImages(config, { icons }) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const res = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
      const colors = [];
      fs.mkdirSync(path.join(res, 'mipmap-anydpi-v26'), { recursive: true });
      for (const [id, icon] of Object.entries(icons)) {
        for (const [density, scale] of Object.entries(DENSITIES)) {
          const dir = path.join(res, 'mipmap-' + density);
          fs.mkdirSync(dir, { recursive: true });
          // পুরনো ফোনের জন্য পুরো আইকন, নতুন ফোনের adaptive icon-এর জন্য সামনের স্তর
          fs.writeFileSync(path.join(dir, `ic_alt_${id}.png`), await png(root, icon.image, Math.round(48 * scale), `${id}-${density}.png`));
          fs.writeFileSync(path.join(dir, `ic_alt_${id}_fg.png`), await png(root, icon.foreground, Math.round(108 * scale), `${id}-fg-${density}.png`));
        }
        fs.writeFileSync(
          path.join(res, 'mipmap-anydpi-v26', `ic_alt_${id}.xml`),
          `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_alt_${id}_bg"/>\n    <foreground android:drawable="@mipmap/ic_alt_${id}_fg"/>\n</adaptive-icon>\n`
        );
        colors.push(`    <color name="ic_alt_${id}_bg">${icon.background}</color>`);
      }
      fs.mkdirSync(path.join(res, 'values'), { recursive: true });
      fs.writeFileSync(path.join(res, 'values', 'app_icon_colors.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${colors.join('\n')}\n</resources>\n`);
      return cfg;
    },
  ]);
}

const iosName = (id, scale) => `${id}-Icon-${IOS_SIZE}x${IOS_SIZE}` + (scale ? `@${scale}x.png` : '');

function withIos(config, { icons, primary }) {
  const alternates = Object.entries(icons).filter(([id]) => id !== primary);

  config = withInfoPlist(config, (cfg) => {
    const alt = {};
    for (const [id] of alternates) alt[id] = { CFBundleIconFiles: [iosName(id)], UIPrerenderedIcon: false };
    for (const key of ['CFBundleIcons', 'CFBundleIcons~ipad']) {
      const current = cfg.modResults[key] && typeof cfg.modResults[key] === 'object' ? cfg.modResults[key] : {};
      cfg.modResults[key] = { ...current, CFBundleAlternateIcons: alt };
    }
    return cfg;
  });

  config = withXcodeProject(config, (cfg) => {
    const groupPath = `${cfg.modRequest.projectName}/${IOS_DIR}`;
    const group = IOSConfig.XcodeUtils.ensureGroupRecursively(cfg.modResults, groupPath);
    for (const [id] of alternates) {
      for (const scale of IOS_SCALES) {
        const file = iosName(id, scale);
        if ((group.children || []).some((c) => c.comment === file)) continue;
        cfg.modResults = IOSConfig.XcodeUtils.addResourceFileToGroup({
          filepath: path.join(groupPath, file),
          groupName: groupPath,
          project: cfg.modResults,
          isBuildFile: true,
          verbose: true,
        });
      }
    }
    return cfg;
  });

  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const dir = path.join(cfg.modRequest.platformProjectRoot, cfg.modRequest.projectName, IOS_DIR);
      fs.mkdirSync(dir, { recursive: true });
      for (const [id, icon] of alternates) {
        for (const scale of IOS_SCALES) {
          fs.writeFileSync(path.join(dir, iosName(id, scale)), await png(cfg.modRequest.projectRoot, icon.image, IOS_SIZE * scale, iosName(id, scale)));
        }
      }
      return cfg;
    },
  ]);
}

module.exports = function withAppIcons(config, props) {
  if (!props || !props.icons || !props.icons[props.primary]) throw new Error('withAppIcons: icons ও primary দিন');
  config = withAliases(config, props);
  config = withAndroidImages(config, props);
  config = withIos(config, props);
  return config;
};
