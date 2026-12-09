import { Directory, File, Paths } from 'expo-file-system';

/**
 * কুরআন, হাদীস ও সীরাহর ডাউনলোড ও ফোনে রাখা (অফলাইনে চলার জন্য)।
 * সব কিছু অ্যাপের নিজস্ব ফোল্ডারে (documents/deen) থাকে — অন্য অ্যাপ দেখতে পায় না।
 * শুধু জানা কয়েকটি ঠিকানা থেকেই আনা হয় (নিচে ALLOWED), অন্য কোথাও নয়।
 */
const ROOT = 'deen';
const MAX_JSON = 25 * 1024 * 1024;
const ALLOWED = [
  'https://cdn.jsdelivr.net/gh/fawazahmed0/',
  'https://raw.githubusercontent.com/fawazahmed0/',
  'https://hadeethenc.com/api/v1/',
  'https://cdn.islamic.network/quran/audio/',
];
let extraAllowed: string[] = [];
/** সীরাহর অডিও যে স্টোরেজে থাকে (Supabase) সেটিকেও অনুমতি দিতে */
export function allowOrigin(prefix: string) {
  if (/^https:\/\/[a-z0-9.-]+\//i.test(prefix) && !extraAllowed.includes(prefix)) extraAllowed = [...extraAllowed, prefix];
}
export const allowed = (url: string) => url.startsWith('https://') && [...ALLOWED, ...extraAllowed].some((p) => url.startsWith(p));

const safe = (s: string) => s.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);

/** ফাইল-সিস্টেম না থাকলে (যেমন ওয়েবে) null — তখন শুধু ইন্টারনেট থেকে আনা হয়, রাখা হয় না */
function folder(sub: string): Directory | null {
  try {
    const d = new Directory(Paths.document, ROOT, safe(sub));
    if (!d.exists) d.create({ intermediates: true, idempotent: true });
    return d;
  } catch {
    return null;
  }
}

export function cacheFile(sub: string, name: string): File | null {
  const d = folder(sub);
  if (!d) return null;
  try {
    return new File(d, safe(name));
  } catch {
    return null;
  }
}

/** কোন ফোল্ডারে কোন ফাইল আছে — একবার পড়ে মনে রাখা (তালিকায় বারবার ডিস্ক না ছুঁতে) */
const listing = new Map<string, Set<string>>();
function names(sub: string): Set<string> {
  const have = listing.get(sub);
  if (have) return have;
  const set = new Set<string>();
  try {
    const d = folder(sub);
    if (d) for (const item of d.list()) if (item instanceof File) set.add(item.name);
  } catch {
    // পড়া না গেলে খালি
  }
  listing.set(sub, set);
  return set;
}
const remember = (sub: string, name: string, on: boolean) => {
  const set = names(sub);
  if (on) set.add(safe(name));
  else set.delete(safe(name));
};

const mem = new Map<string, unknown>();

async function fetchText(url: string, timeoutMs = 25000): Promise<string> {
  if (!allowed(url)) throw new Error('blocked');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('http ' + res.status);
    const text = await res.text();
    if (text.length > MAX_JSON) throw new Error('too large');
    return text;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * JSON আনে: আগে ফোনে রাখা থাকলে সেখান থেকে (খুব দ্রুত, অফলাইনেও), না থাকলে ইন্টারনেট থেকে।
 * keep = true হলে ইন্টারনেট থেকে আনা জিনিস ফোনে রেখে দেয় (অটো ডাউনলোড)।
 * maxAgeMs দিলে পুরনো হয়ে গেলে ইন্টারনেট থাকলে পেছনে টাটকা করে নেয়।
 */
export async function getJson<T>(url: string, sub: string, name: string, opts: { keep: boolean; maxAgeMs?: number }): Promise<T> {
  const key = sub + '/' + name;
  const f = cacheFile(sub, name);
  if (mem.has(key)) {
    const data = mem.get(key) as T;
    // আগে না রেখে শুধু পড়া হয়েছিল, এখন রাখতে বলা হলে (যেমন ডাউনলোড বোতাম) ফোনে লিখে দেয়
    if (opts.keep && f && !names(sub).has(safe(name))) {
      try {
        if (!f.exists) f.create({ intermediates: true });
        await f.write(JSON.stringify(data));
        remember(sub, name, true);
      } catch {
        // জায়গা না থাকলেও পড়া চলে
      }
    }
    return data;
  }
  if (f && f.exists) {
    try {
      const data = JSON.parse(await f.text()) as T;
      mem.set(key, data);
      const age = Date.now() - (f.modificationTime ?? 0);
      if (opts.maxAgeMs && age > opts.maxAgeMs) {
        fetchText(url)
          .then(async (t) => {
            const fresh = JSON.parse(t) as T;
            mem.set(key, fresh);
            await f.write(t);
          })
          .catch(() => {});
      }
      return data;
    } catch {
      // নষ্ট ফাইল: মুছে আবার আনে
      try {
        f.delete();
        remember(sub, name, false);
      } catch {
        // কিছু করার নেই
      }
    }
  }
  const text = await fetchText(url);
  const data = JSON.parse(text) as T;
  mem.set(key, data);
  if (opts.keep && f) {
    try {
      if (!f.exists) f.create({ intermediates: true });
      await f.write(text);
      remember(sub, name, true);
    } catch {
      // জায়গা না থাকলেও পড়া চলে
    }
  }
  return data;
}

/** শুধু ফোনে রাখা থাকলে দেয় (ইন্টারনেট ছাড়া) */
export async function peekJson<T>(sub: string, name: string): Promise<T | null> {
  const key = sub + '/' + name;
  if (mem.has(key)) return mem.get(key) as T;
  const f = cacheFile(sub, name);
  if (!f || !f.exists) return null;
  try {
    const data = JSON.parse(await f.text()) as T;
    mem.set(key, data);
    return data;
  } catch {
    return null;
  }
}

export function isCached(sub: string, name: string): boolean {
  return mem.has(sub + '/' + name) || names(sub).has(safe(name));
}

/** অডিও: ফোনে থাকলে তার ঠিকানা, না থাকলে null */
export function localAudio(sub: string, name: string): string | null {
  if (!names('audio-' + sub).has(safe(name))) return null;
  try {
    const f = cacheFile('audio-' + sub, name);
    return f && f.exists && (f.size ?? 0) > 1024 ? f.uri : null;
  } catch {
    return null;
  }
}

const busy = new Map<string, Promise<string | null>>();
/** অডিও ফোনে নামিয়ে রাখে; একই ফাইল একসাথে দুবার নামায় না */
export function downloadAudio(url: string, sub: string, name: string): Promise<string | null> {
  const id = sub + '/' + name;
  const have = localAudio(sub, name);
  if (have) return Promise.resolve(have);
  if (!allowed(url)) return Promise.resolve(null);
  const running = busy.get(id);
  if (running) return running;
  const job = (async () => {
    try {
      const dest = cacheFile('audio-' + sub, name);
      if (!dest) return null;
      if (dest.exists) dest.delete();
      const f = await File.downloadFileAsync(url, dest, { idempotent: true });
      remember('audio-' + sub, name, true);
      return f.uri;
    } catch {
      return null;
    } finally {
      busy.delete(id);
    }
  })();
  busy.set(id, job);
  return job;
}

/** কয়েকটি বিকল্প ঠিকানা: প্রথমটি না পেলে পরেরটি থেকে নামায় */
export async function downloadAny(urls: string[], sub: string, name: string): Promise<string | null> {
  for (const u of urls) {
    const got = await downloadAudio(u, sub, name);
    if (got) return got;
  }
  return null;
}

export function removeAudio(sub: string, name: string) {
  try {
    const f = cacheFile('audio-' + sub, name);
    if (f && f.exists) f.delete();
    remember('audio-' + sub, name, false);
  } catch {
    // কিছু করার নেই
  }
}

function sizeOf(d: Directory): number {
  let total = 0;
  try {
    for (const item of d.list()) {
      if (item instanceof Directory) total += sizeOf(item);
      else total += item.size ?? 0;
    }
  } catch {
    // পড়া না গেলে বাদ
  }
  return total;
}

/** কোন ভাগে কত জায়গা নিচ্ছে (বাইট) — prefix: 'quran', 'hadith', 'audio-quran', 'audio-seerah' ইত্যাদি */
export function usage(prefixes: string[]): number {
  try {
    const root = new Directory(Paths.document, ROOT);
    if (!root.exists) return 0;
    let total = 0;
    for (const item of root.list()) {
      if (item instanceof Directory && prefixes.some((p) => item.name.startsWith(p))) total += sizeOf(item);
    }
    return total;
  } catch {
    return 0;
  }
}

export function clearCache(prefixes: string[]) {
  let root: Directory;
  try {
    root = new Directory(Paths.document, ROOT);
    if (!root.exists) return;
  } catch {
    return;
  }
  for (const k of [...listing.keys()]) if (prefixes.some((p) => k.startsWith(p))) listing.delete(k);
  for (const item of root.list()) {
    if (item instanceof Directory && prefixes.some((p) => item.name.startsWith(p))) {
      try {
        item.delete();
      } catch {
        // কিছু করার নেই
      }
    }
  }
  for (const k of [...mem.keys()]) if (prefixes.some((p) => k.startsWith(p))) mem.delete(k);
}

export function prettySize(bytes: number, lang: 'bn' | 'en'): string {
  const mb = bytes / (1024 * 1024);
  const s = mb >= 1 ? mb.toFixed(1) + ' MB' : Math.max(0, Math.round(bytes / 1024)) + ' KB';
  return lang === 'en' ? s : s.replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
}
