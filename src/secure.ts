import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

/**
 * গোপন তথ্যের নিরাপদ ভাণ্ডার।
 * লগইনের টোকেন ও Drive-এর টোকেন ফোনের সুরক্ষিত ভাণ্ডারে থাকে
 * (অ্যান্ড্রয়েডে Keystore দিয়ে এনক্রিপ্ট করা, আইফোনে Keychain) — সাধারণ ফাইলে নয়।
 * এই ফাইলটি auth.ts সবার আগে লোড করে, কারণ নিচের crypto অংশটি লগইনের আগে বসা দরকার।
 */

// ---- নিরাপদ এলোমেলো সংখ্যা ও SHA-256 ----
// লগইনের PKCE ধাপে এগুলো লাগে; না থাকলে লাইব্রেরি দুর্বল Math.random ও "plain" পদ্ধতিতে নেমে যায়।
type WebCryptoLike = { getRandomValues?: unknown; subtle?: unknown };
const g = globalThis as unknown as { crypto?: WebCryptoLike };
if (typeof g.crypto === 'undefined') g.crypto = {};
if (typeof g.crypto.getRandomValues !== 'function') {
  g.crypto.getRandomValues = <T extends Uint8Array | Uint16Array | Uint32Array>(array: T): T => Crypto.getRandomValues(array);
}
if (typeof g.crypto.subtle === 'undefined') {
  g.crypto.subtle = {
    digest: (algorithm: string | { name: string }, data: BufferSource): Promise<ArrayBuffer> => {
      const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
      if (name.toUpperCase() !== 'SHA-256') return Promise.reject(new Error('unsupported digest'));
      return Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data);
    },
  };
}

/** নিরাপদ এলোমেলো বাইট (কোড, id ইত্যাদির জন্য; Math.random-এর বদলে) */
export function randomBytes(n: number): Uint8Array {
  return Crypto.getRandomBytes(n);
}

// ফোন একবার আনলক হওয়ার পর পড়া যায়; অন্য ফোনে বা ব্যাকআপে যায় না
const OPTS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
// সুরক্ষিত ভাণ্ডারের চাবিতে শুধু অক্ষর, সংখ্যা, ".", "-", "_" চলে
const safeKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');

export async function secureGet(key: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(safeKey(key), OPTS);
  } catch {
    return null;
  }
}
export async function secureSet(key: string, value: string): Promise<void> {
  await SecureStore.setItemAsync(safeKey(key), value, OPTS);
}
export async function secureDelete(key: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(safeKey(key), OPTS);
  } catch {
    // না থাকলে কিছু করার নেই
  }
}

/**
 * Supabase-এর লগইন সেশন রাখার ভাণ্ডার।
 * সেশন বড় (কয়েক কিলোবাইট), আর সুরক্ষিত ভাণ্ডারের এক ঘরে প্রায় ২ কিলোবাইটের বেশি ধরে না,
 * তাই টুকরো করে রাখা হয়: <চাবি>.0, <চাবি>.1 … আর <চাবি>.n-এ টুকরোর সংখ্যা।
 */
const CHUNK = 1800;
export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const k = safeKey(key);
    try {
      const n = Number(await SecureStore.getItemAsync(k + '.n', OPTS));
      if (n > 0 && n < 100) {
        const parts = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(k + '.' + i, OPTS)));
        if (parts.every((p) => p != null)) return decodeURIComponent(parts.join(''));
      }
    } catch {
      // নষ্ট হলে "সেশন নেই" ধরা হয়; ব্যবহারকারী আবার লগইন করবেন
    }
    // আগের সংস্করণ সেশন সাধারণ ফাইলে রাখত; পেলে মুছে ফেলা হয়
    AsyncStorage.removeItem(key).catch(() => {});
    return null;
  },
  async setItem(key: string, value: string): Promise<void> {
    const k = safeKey(key);
    // শুধু ASCII অক্ষরে বদলে নিই, যাতে টুকরো করার সময় বাংলা অক্ষর মাঝখানে না কাটে
    const text = encodeURIComponent(value);
    const old = Number(await secureGet(k + '.n')) || 0;
    const n = Math.max(1, Math.ceil(text.length / CHUNK));
    // আগে সংখ্যাটি মুছি: মাঝপথে অ্যাপ বন্ধ হলে আধা-লেখা সেশন যেন পড়া না হয়
    await secureDelete(k + '.n');
    for (let i = 0; i < n; i++) await SecureStore.setItemAsync(k + '.' + i, text.slice(i * CHUNK, (i + 1) * CHUNK), OPTS);
    await SecureStore.setItemAsync(k + '.n', String(n), OPTS);
    for (let i = n; i < old; i++) await secureDelete(k + '.' + i);
  },
  async removeItem(key: string): Promise<void> {
    const k = safeKey(key);
    const n = Number(await secureGet(k + '.n')) || 0;
    await secureDelete(k + '.n');
    for (let i = 0; i < n; i++) await secureDelete(k + '.' + i);
    AsyncStorage.removeItem(key).catch(() => {});
  },
};
