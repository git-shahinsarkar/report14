/**
 * কুরআনের উচ্চারণ: হরকতসহ আরবি (fawazahmed0-এর ara-quransimple, অর্থাৎ Tanzil Simple) থেকে
 * নিয়ম মেনে বাংলা হরফে (বা ইংরেজি/ল্যাটিন হরফে) লেখা বানায়।
 *
 * যা মানা হয়: হরকত (যবর/যের/পেশ), দীর্ঘ স্বর (মদ), তাশদীদ, তানবীন, আলিফ-লাম (শামসি/কামারি),
 * হামযাতুল ওয়াসল (আগের শব্দের সাথে মিলে পড়া), "আল্লাহ" শব্দ, নূন সাকিন/তানবীনের ইকলাব ও ইদগাম (ব/ল/র/ম),
 * আয়াতের শেষে ওয়াকফ, আর হুরূফে মুকাত্তাআত (আলিফ-লাম-মীম ইত্যাদি)।
 * এটি স্বয়ংক্রিয়ভাবে বানানো সহায়িকা — শুদ্ধ তিলাওয়াতের জন্য অডিও শোনা ও উস্তাদের কাছে শেখাই আসল।
 */

type V = '' | 'a' | 'i' | 'u' | 'A' | 'I' | 'U';
type Tok = {
  /** ব্যঞ্জন: "'" হামযা, '`' আইন, বাকিগুলো নিচের তালিকা */
  c: string;
  v: V;
  gem?: boolean;
  tan?: boolean;
  /** তানবীনের নূন বদলে কী পড়া হবে (ইকলাব/ইদগাম) */
  tanC?: string;
  /** শামসি আলিফ-লাম: "আর রাহমান" — দ্বিত্ব না লিখে ফাঁক রেখে দুবার */
  split?: boolean;
  /** শব্দের ভেতরের আলিফ-লামের পরে ফাঁক ("ওয়াল আরদ্বি") */
  sp?: boolean;
  /** গোল তা (ة) — থামলে "হ" */
  tm?: boolean;
};
type Word = { toks: Tok[]; wasl: boolean; raw?: string };

const FATHATAN = 'ً';
const DAMMATAN = 'ٌ';
const KASRATAN = 'ٍ';
const FATHA = 'َ';
const DAMMA = 'ُ';
const KASRA = 'ِ';
const SHADDA = 'ّ';
const SUKUN = 'ْ';
const DAGGER = 'ٰ';
const MARK = /[ً-ٰٕ]/;
// ওয়াকফের চিহ্ন, রুবুল হিযব, সিজদার চিহ্ন, তাতওয়িল, দিকচিহ্ন
const NOISE = /[ۖ-ۭـ‌-‏؜]/g;

const CONS: Record<string, string> = {
  'ء': "'", 'أ': "'", 'إ': "'", 'ؤ': "'", 'ئ': "'",
  'ب': 'b', 'ت': 't', 'ة': 't', 'ث': 'th', 'ج': 'j', 'ح': 'H', 'خ': 'kh', 'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z',
  'س': 's', 'ش': 'sh', 'ص': 'S', 'ض': 'D', 'ط': 'T', 'ظ': 'Z', 'ع': '`', 'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k',
  'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y',
};

const BN: Record<string, string> = {
  b: 'ব', t: 'ত', th: 'ছ', j: 'জ', H: 'হ', kh: 'খ', d: 'দ', dh: 'য', r: 'র', z: 'য', s: 'স', sh: 'শ', S: 'স',
  D: 'দ্ব', T: 'ত্ব', Z: 'য', gh: 'গ', f: 'ফ', q: 'ক্ব', k: 'ক', l: 'ল', m: 'ম', n: 'ন', h: 'হ',
};
const BN_SIGN: Record<V, string> = { '': '', a: 'া', A: 'া-', i: 'ি', I: 'ী', u: 'ু', U: 'ূ' };
const BN_IND: Record<V, string> = { '': '', a: 'আ', A: 'আ-', i: 'ই', I: 'ঈ', u: 'উ', U: 'ঊ' };

const LAT: Record<string, string> = {
  "'": "'", '`': '‘', b: 'b', t: 't', th: 'th', j: 'j', H: 'ḥ', kh: 'kh', d: 'd', dh: 'dh', r: 'r', z: 'z', s: 's',
  sh: 'sh', S: 'ṣ', D: 'ḍ', T: 'ṭ', Z: 'ẓ', gh: 'gh', f: 'f', q: 'q', k: 'k', l: 'l', m: 'm', n: 'n', h: 'h', w: 'w', y: 'y',
};
const LAT_V: Record<V, string> = { '': '', a: 'a', A: 'ā', i: 'i', I: 'ī', u: 'u', U: 'ū' };

/** হুরূফে মুকাত্তাআত — অক্ষরের নাম */
const LETTER_NAME: Record<string, [string, string]> = {
  'ا': ['আলিফ', 'Alif'], 'ل': ['লা-ম', 'Lām'], 'م': ['মী-ম', 'Mīm'], 'ص': ['সোয়া-দ', 'Ṣād'], 'ر': ['রা', 'Rā'],
  'ك': ['কা-ফ', 'Kāf'], 'ه': ['হা', 'Hā'], 'ي': ['ইয়া', 'Yā'], 'ع': ['‘আইন', '‘Ayn'], 'ط': ['ত্বা', 'Ṭā'],
  'س': ['সী-ন', 'Sīn'], 'ح': ['হা', 'Ḥā'], 'ق': ['ক্বা-ফ', 'Qāf'], 'ن': ['নূ-ন', 'Nūn'],
};

type Letter = { ch: string; m: string };
function letters(word: string): Letter[] {
  const out: Letter[] = [];
  for (const ch of word) {
    if (MARK.test(ch)) {
      if (out.length) out[out.length - 1].m += ch;
    } else out.push({ ch, m: '' });
  }
  return out;
}

function vowelOf(m: string): { v: V | null; tan: boolean } {
  if (m.includes(FATHATAN)) return { v: 'a', tan: true };
  if (m.includes(KASRATAN)) return { v: 'i', tan: true };
  if (m.includes(DAMMATAN)) return { v: 'u', tan: true };
  if (m.includes(DAGGER)) return { v: 'A', tan: false };
  if (m.includes(FATHA)) return { v: 'a', tan: false };
  if (m.includes(KASRA)) return { v: 'i', tan: false };
  if (m.includes(DAMMA)) return { v: 'u', tan: false };
  if (m.includes(SUKUN)) return { v: '', tan: false };
  return { v: null, tan: false };
}

const unmarked = (l: Letter | undefined) => !!l && vowelOf(l.m).v === null && !l.m.includes(SHADDA);
const silentish = (l: Letter | undefined) => !!l && (vowelOf(l.m).v === '' || l.m.includes(SHADDA) || (l.ch === 'ل' && unmarked(l)));
const isAllahWord = (skel: string) => /^[وفبتأ]?(?:الله|لله)م?$/.test(skel);
const lower = (v: V): V => (v === 'A' ? 'a' : v === 'I' ? 'i' : v === 'U' ? 'u' : v);

function parseWord(L: Letter[], ayahStart: boolean): Word {
  const toks: Tok[] = [];
  let wasl = false;
  let sunNext = false;
  let afterInnerWasla = false;
  for (let i = 0; i < L.length; i++) {
    const { ch, m } = L[i];
    const { v, tan } = vowelOf(m);
    const gem = m.includes(SHADDA);
    const prev = toks[toks.length - 1];

    // শব্দের শুরুতে হামযাতুল ওয়াসল
    if (i === 0 && ch === 'ا' && v === null && !gem) {
      const next = L[1];
      const article = next?.ch === 'ل' && (vowelOf(next.m).v === null || vowelOf(next.m).v === '');
      if (ayahStart) {
        let sv: V = 'a';
        if (!article) sv = L[2] && vowelOf(L[2].m).v === 'u' ? 'u' : 'i';
        toks.push({ c: "'", v: sv });
      } else wasl = true;
      continue;
    }
    // আলিফ-লামের লাম, পরের হরফে তাশদীদ → শামসি (লাম পড়া হয় না)
    if (ch === 'ل' && unmarked(L[i]) && L[i + 1]?.m.includes(SHADDA)) {
      sunNext = true;
      continue;
    }
    if (ch === 'ا' && v === null) {
      // শব্দের ভেতরের ওয়াসল (وَالْ, فَاتَّقُوا, بِاللَّهِ)
      const prefixOnly = i <= 2 && L.slice(0, i).every((p) => 'وفبكلأس'.includes(p.ch));
      if (prefixOnly && silentish(L[i + 1])) {
        afterInnerWasla = true;
        continue;
      }
      if (prev && prev.v === 'a' && !prev.tan) prev.v = 'A';
      continue;
    }
    if (ch === 'آ') {
      toks.push({ c: "'", v: 'A' });
      continue;
    }
    if (ch === 'ى' && (v === null || v === 'A')) {
      if (prev && (prev.v === 'a' || prev.v === 'A') && !prev.tan) prev.v = 'A';
      continue;
    }
    if ((ch === 'و' || ch === 'ي') && v === null && !gem) {
      if (prev && !prev.tan && ((ch === 'و' && prev.v === 'u') || (ch === 'ي' && prev.v === 'i'))) {
        prev.v = ch === 'و' ? 'U' : 'I';
        continue;
      }
      if (prev && prev.v === 'a' && !prev.tan) toks.push({ c: ch === 'و' ? 'w' : 'y', v: '' });
      continue;
    }
    const c = ch === 'ى' ? 'y' : CONS[ch];
    if (!c) continue;
    const tok: Tok = { c, v: v ?? (ch === 'إ' ? 'i' : ''), gem, tan, tm: ch === 'ة' };
    if (sunNext) {
      sunNext = false;
      if (c !== 'l' && (i > 2 || ayahStart || afterInnerWasla)) tok.split = true;
    }
    if (afterInnerWasla && c === 'l' && tok.v === '' && !gem) tok.sp = true;
    if (c !== 'l') afterInnerWasla = false;
    toks.push(tok);
  }
  // শব্দের ভেতরে নূন সাকিনের পরে ب → ম (ইকলাব)
  for (let k = 0; k + 1 < toks.length; k++) if (toks[k].c === 'n' && toks[k].v === '' && !toks[k].gem && toks[k + 1].c === 'b') toks[k].c = 'm';
  // "আল্লাহ" শব্দে লামের পরে দীর্ঘ আ
  if (isAllahWord(L.map((l) => l.ch).join(''))) {
    const lam = toks.find((t) => t.c === 'l' && t.gem && t.v === 'a');
    if (lam) lam.v = 'A';
  }
  return { toks, wasl };
}

function muqattaat(word: string, ayah: number, lang: 'bn' | 'en'): string | null {
  if (ayah > 2 || MARK.test(word) || word.length > 5) return null;
  const chars = [...word];
  if (!chars.every((c) => LETTER_NAME[c])) return null;
  return chars.map((c) => LETTER_NAME[c][lang === 'bn' ? 0 : 1]).join(lang === 'bn' ? ' ' : '-');
}

function build(arabic: string, ayah: number, lang: 'bn' | 'en'): Word[] {
  const raw = arabic.replace(NOISE, ' ').replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const words: Word[] = [];
  raw.split(' ').forEach((w, i) => {
    const mq = muqattaat(w, ayah, lang);
    if (mq) words.push({ toks: [], wasl: false, raw: mq });
    else words.push(parseWord(letters(w), i === 0));
  });

  // শব্দে শব্দে মিলন
  for (let k = 1; k < words.length; k++) {
    const w = words[k];
    // আগের শব্দ পুরোটা তার আগেরটির সাথে মিশে গেলে (যেমন "আল্লাহ") তার আগেরটির সাথে মেলে
    let pi = k - 1;
    while (pi > 0 && !words[pi].raw && !words[pi].toks.length) pi--;
    const p = words[pi];
    if (w.raw || p.raw || !w.toks.length || !p.toks.length) continue;
    const last = p.toks[p.toks.length - 1];
    const first = w.toks[0];
    if (w.wasl) {
      if (last.tan) {
        last.tan = false;
        p.toks.push({ c: 'n', v: 'i' });
      } else last.v = lower(last.v);
      if (first.c === 'l' && first.v === '' && !first.gem) {
        // কামারি আলিফ-লাম: "রাব্বিল ‘আ-লামীন"
        p.toks.push(w.toks.shift() as Tok);
      } else if (first.gem && first.c === 'l') {
        // "বিসমিল্লা-হি", "আল্লাযীনা"-র মতো: পুরো শব্দ আগেরটির সাথে
        p.toks.push(...w.toks);
        w.toks = [];
      } else if (first.gem) {
        // শামসি: "আল্লা-হির রাহমা-নি"
        p.toks.push({ c: first.c, v: '' });
        first.gem = false;
        first.split = false;
      } else if (first.v === '') {
        // ক্রিয়ার ওয়াসল: "মাকতাসাবাত"
        p.toks.push(...w.toks);
        w.toks = [];
      }
    } else {
      const nun = last.c === 'n' && last.v === '' && !last.gem;
      if (nun || last.tan) {
        const to = first.c === 'b' || first.c === 'm' ? 'm' : first.c === 'l' || first.c === 'r' ? first.c : null;
        if (to) {
          if (nun) last.c = to;
          else last.tanC = to;
        }
      }
    }
  }
  const live = words.filter((w) => w.raw || w.toks.length);
  // আয়াতের শেষে থামা (ওয়াকফ)
  const end = live[live.length - 1];
  const t = end && !end.raw ? end.toks[end.toks.length - 1] : undefined;
  if (t) {
    if (t.tm) {
      t.c = 'h';
      t.v = '';
      t.tan = false;
    } else if (t.tan) {
      t.tan = false;
      t.v = t.v === 'a' ? 'A' : '';
    } else if (t.v === 'a' || t.v === 'i' || t.v === 'u') t.v = '';
  }
  return live;
}

function bnWord(w: Word): string {
  if (w.raw) return w.raw;
  let out = '';
  w.toks.forEach((t, i) => {
    const prev = i > 0 ? w.toks[i - 1] : undefined;
    const start = i === 0 || out.endsWith(' ');
    const sign = BN_SIGN[t.v];
    let s = '';
    if (t.c === "'") s = t.v ? BN_IND[t.v] : start ? '' : "'";
    else if (t.c === '`') s = '‘' + BN_IND[t.v];
    else if (t.c === 'y') {
      if (!t.v) s = prev && prev.v === 'a' ? 'ই' : '';
      else if (start) s = t.v === 'u' || t.v === 'U' ? 'ইউ' : 'ইয়' + sign;
      else s = (t.gem ? (prev && prev.v === 'a' ? 'ইয়' : 'য়্য') : 'য়') + sign;
    } else if (t.c === 'w') {
      if (!t.v) s = prev && prev.v === 'a' ? 'ও' : '';
      else {
        const pre = t.gem && prev && prev.v === 'a' ? 'ও' : '';
        s = pre + (t.v === 'a' ? 'ওয়া' : t.v === 'A' ? 'ওয়া-' : t.v === 'i' ? 'উই' : t.v === 'I' ? 'উঈ' : t.v === 'u' ? 'উ' : 'ঊ');
      }
    } else {
      const L = BN[t.c] ?? '';
      if (t.split) s = L + ' ' + L + sign;
      else if (t.gem) s = (L.length > 1 ? L[0] : L) + '্' + L + sign;
      else s = L + sign;
    }
    if (t.tan) s += BN[t.tanC ?? 'n'];
    if (t.sp) s += ' ';
    out += s;
  });
  return out;
}

function latWord(w: Word): string {
  if (w.raw) return w.raw;
  let out = '';
  w.toks.forEach((t, i) => {
    const start = i === 0 || out.endsWith(' ');
    const c = t.c === "'" && start ? '' : LAT[t.c] ?? '';
    let s = '';
    if (t.split) s = c + '-' + c + LAT_V[t.v];
    else if (t.gem) s = c + c + LAT_V[t.v];
    else s = c + LAT_V[t.v];
    if (t.tan) s += LAT[t.tanC ?? 'n'];
    if (t.sp) s += ' ';
    out += s;
  });
  return out;
}

/** একটি আয়াতের উচ্চারণ। arabic: হরকতসহ সহজ আরবি (বিসমিল্লাহ আলাদা করে দেওয়া) */
export function pronounce(arabic: string, ayah: number, lang: 'bn' | 'en'): string {
  const words = build(arabic, ayah, lang);
  const text = words.map(lang === 'bn' ? bnWord : latWord).join(' ').replace(/\s+/g, ' ').trim();
  return lang === 'en' && text ? text[0].toUpperCase() + text.slice(1) : text;
}
