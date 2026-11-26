// app.json-এর ওপর কিছু ঐচ্ছিক জিনিস যোগ করে (থাকলে তবেই):
// - google-services.json: অ্যান্ড্রয়েডে পুশ নোটিফিকেশনের জন্য Firebase (গিটে রাখা হয় না)
// - EAS_PROJECT_ID: Expo-র পুশ সার্ভারের প্রজেক্ট id (eas init দিলে পাওয়া যায়)
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const gs = path.join(__dirname, 'google-services.json');
  if (fs.existsSync(gs)) config.android = { ...config.android, googleServicesFile: './google-services.json' };
  const projectId = process.env.EAS_PROJECT_ID || config.extra?.eas?.projectId;
  if (projectId) config.extra = { ...config.extra, eas: { ...(config.extra?.eas ?? {}), projectId } };
  return config;
};
