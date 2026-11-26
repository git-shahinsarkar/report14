import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/**
 * মানুষের ছবি ছোট করে (৩২০ পিক্সেল, JPEG) data URI বানায়।
 * ছোট ছবি ফোনে কম জায়গা নেয়, Drive ব্যাকআপ ও হস্তান্তরে দ্রুত যায়, আর ছবির ভেতরের লুকানো তথ্য (যেমন GPS) মুছে যায়।
 */
export const PHOTO_MAX = 90_000;
const DATA_URI = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
export const isPhoto = (x: unknown): x is string => typeof x === 'string' && x.length <= PHOTO_MAX && DATA_URI.test(x);

export async function shrink(uri: string, size = 320, max = PHOTO_MAX): Promise<string | null> {
  try {
    const ctx = ImageManipulator.manipulate(uri);
    ctx.resize({ width: size });
    const img = await ctx.renderAsync();
    for (const compress of [0.62, 0.45, 0.3]) {
      const r = await img.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
      const out = r.base64 ? 'data:image/jpeg;base64,' + r.base64 : '';
      if (out.length <= max && DATA_URI.test(out)) return out;
    }
    return null;
  } catch {
    return null;
  }
}

/** বার্তার ছবি: কাটা ছাড়া পুরো ছবি, ১২৮০ বা ৯৬০ পিক্সেল চওড়া, সর্বোচ্চ ~৩০০KB; লুকানো তথ্য (GPS) মুছে যায় */
export const MESSAGE_PHOTO_MAX = 420_000;
export async function pickMessagePhoto(from: 'library' | 'camera' = 'library'): Promise<{ uri: string; width: number; height: number } | null> {
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 0.9, exif: false };
  if (from === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return null;
  }
  const r = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  const a = r.canceled ? null : r.assets?.[0];
  if (!a?.uri) return null;
  const w = a.width || 1280;
  const h = a.height || 1280;
  for (const size of [1280, 960, 720]) {
    const width = Math.min(size, w);
    const out = await shrink(a.uri, width, MESSAGE_PHOTO_MAX);
    if (out) return { uri: out, width, height: Math.round((h / w) * width) };
  }
  return null;
}

/** গ্যালারি বা ক্যামেরা থেকে বর্গাকার ছবি বেছে ছোট করে দেয়; বাতিল হলে null */
export async function pickPhoto(from: 'library' | 'camera' = 'library'): Promise<string | null> {
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8, exif: false };
  if (from === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return null;
  }
  const r = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (r.canceled || !r.assets?.[0]?.uri) return null;
  return shrink(r.assets[0].uri);
}
