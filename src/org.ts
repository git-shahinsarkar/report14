import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState, useSyncExternalStore } from 'react';
import * as Crypto from 'expo-crypto';
import { gcm } from '@noble/ciphers/aes.js';
import { supabase } from './auth';
import { isPhoto } from './photo';
import { text } from './safe';
import { randomBytes } from './secure';

/**
 * সাংগঠনিক কাঠামো — অফলাইন-ফার্স্ট।
 * পুরো কাঠামো (ইউনিট, দায়িত্বশীল, জনশক্তি, ছবি) শুধু এই ফোনে থাকে এবং Google Drive ব্যাকআপে যায়।
 * সার্ভার শুধু চারটি কাজে লাগে: এক-বারের কোড, যুক্ত হওয়ার অনুরোধ ও অনুমোদন, যুক্ত মানুষের দায়িত্ব তাঁর প্রোফাইলে পৌঁছানো,
 * আর হস্তান্তর (যা পুরোপুরি এনক্রিপ্ট করা থাকে; সার্ভার কোড বা ভেতরের তথ্য কিছুই দেখে না)।
 */

// ---------- স্তর, পদ, মান ----------
export type Level = 'central' | 'branch' | 'thana' | 'ward' | 'sub';
export const LEVELS: { id: Level; name: string; short: string }[] = [
  { id: 'central', name: 'কেন্দ্রীয়', short: 'কেন্দ্র' },
  { id: 'branch', name: 'শাখা', short: 'শাখা' },
  { id: 'thana', name: 'থানা শাখা', short: 'থানা' },
  { id: 'ward', name: 'ওয়ার্ড', short: 'ওয়ার্ড' },
  { id: 'sub', name: 'উপশাখা', short: 'উপশাখা' },
];
export const isLevel = (x: unknown): x is Level => LEVELS.some((l) => l.id === x);
export const levelName = (l: string) => LEVELS.find((x) => x.id === l)?.name ?? '';
export const levelRank = (l: string) => LEVELS.findIndex((x) => x.id === l);
/** নিচে কোন কোন স্তর বানানো যায় (থানার নিচে ওয়ার্ড বা সরাসরি উপশাখা) */
export const childLevels = (l: Level | null) => (l ? LEVELS.filter((x) => levelRank(x.id) > levelRank(l)) : LEVELS);
export const BRANCH_KINDS = ['শাখা', 'কেন্দ্র শাসিত শাখা'];
export const POSTS = ['সভাপতি', 'সেক্রেটারি', 'সাংগঠনিক সম্পাদক', 'বাইতুলমাল সম্পাদক', 'অফিস সম্পাদক', 'প্রচার সম্পাদক', 'দাওয়াহ সম্পাদক', 'প্রশিক্ষণ সম্পাদক', 'স্কুল সম্পাদক', 'ছাত্রকল্যাণ সম্পাদক'];
export const CORE_POSTS = ['সভাপতি', 'সেক্রেটারি'];
export const RANKS = ['সদস্য', 'সাথী', 'কর্মী', 'সমর্থক'];
export const BLOOD = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];
/** ইউনিটের নাম দেখানোর মতো ধরন: শাখার ক্ষেত্রে "কেন্দ্র শাসিত শাখা" আলাদা দেখায় */
export const unitType = (u: Pick<OrgUnit, 'level' | 'kind'>) => (u.level === 'branch' && u.kind ? u.kind : levelName(u.level));
const postRank = (p: string) => {
  const i = POSTS.indexOf(p);
  return i < 0 ? 50 : i;
};

// ---------- ধরন ----------
export type PersonKind = 'resp' | 'member';
export type OrgPerson = {
  id: string;
  unitId: string;
  kind: PersonKind;
  post: string;
  name: string;
  phone: string;
  email: string;
  rank: string;
  inst: string;
  dept: string;
  cls: string;
  year: string;
  address: string;
  blood: string;
  note: string;
  /** অ্যাপের স্থায়ী পরিচয় কোড (কোড দিয়ে যুক্ত হলে) */
  code: string;
  /** অ্যাপ অ্যাকাউন্টের id (কোড দিয়ে যুক্ত হলে); এর মাধ্যমে তাঁর প্রোফাইলে দায়িত্ব পৌঁছায় */
  userId: string;
  hasPhoto: boolean;
  order: number;
  addedAt: number;
  updatedAt: number;
};
export type OrgUnit = { id: string; parentId: string | null; level: Level; kind: string; name: string; from: string; to: string; createdAt: number; updatedAt: number };
export type OrgCode = { id: string; code: string; kind: PersonKind; unitId: string; post: string; expiresAt: number; createdAt: number };
export type OrgData = {
  v: 2;
  rootId: string | null;
  units: OrgUnit[];
  people: OrgPerson[];
  codes: OrgCode[];
  updatedAt: number;
  /** চলমান হস্তান্তর (নতুন দায়িত্বশীল কোড দিলেই কাঠামো তাঁর কাছে চলে যায়) */
  handover: { id: string; code: string; at: number; expiresAt: number } | null;
  /** এই ফোনের কাঠামো আগে অন্য কাউকে হস্তান্তর হয়েছে */
  gone: { to: string; at: number; name: string } | null;
};
export const PERSON_FIELDS = ['post', 'name', 'phone', 'email', 'rank', 'inst', 'dept', 'cls', 'year', 'address', 'blood', 'note'] as const;
export type PersonInput = Partial<Pick<OrgPerson, (typeof PERSON_FIELDS)[number]>> & { kind: PersonKind; code?: string; userId?: string };

const KEY = 'org:v2';
const PHOTO = (id: string) => 'orgp:' + id;
const empty = (): OrgData => ({ v: 2, rootId: null, units: [], people: [], codes: [], updatedAt: 0, handover: null, gone: null });
const MAX_UNITS = 3000;
const MAX_PEOPLE = 20000;

const ID = /^[A-Za-z0-9_-]{6,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const obj = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const newId = () => hex(randomBytes(10));

function cleanUnit(raw: unknown): OrgUnit | null {
  const r = obj(raw);
  if (typeof r.id !== 'string' || !ID.test(r.id) || !isLevel(r.level)) return null;
  return {
    id: r.id,
    parentId: typeof r.parentId === 'string' && ID.test(r.parentId) ? r.parentId : null,
    level: r.level,
    kind: text(r.kind, 40),
    name: text(r.name, 80),
    from: text(r.from, 120),
    to: text(r.to, 120),
    createdAt: num(r.createdAt),
    updatedAt: num(r.updatedAt),
  };
}
function cleanPerson(raw: unknown): OrgPerson | null {
  const r = obj(raw);
  if (typeof r.id !== 'string' || !ID.test(r.id) || typeof r.unitId !== 'string' || !ID.test(r.unitId)) return null;
  return {
    id: r.id,
    unitId: r.unitId,
    kind: r.kind === 'member' ? 'member' : 'resp',
    post: text(r.post, 40),
    name: text(r.name, 80),
    phone: text(r.phone, 20),
    email: text(r.email, 80),
    rank: text(r.rank, 20),
    inst: text(r.inst, 100),
    dept: text(r.dept, 60),
    cls: text(r.cls, 30),
    year: text(r.year, 30),
    address: text(r.address, 160),
    blood: BLOOD.includes(String(r.blood)) ? String(r.blood) : '',
    note: text(r.note, 300),
    code: text(r.code, 20),
    userId: typeof r.userId === 'string' && UUID.test(r.userId) ? r.userId : '',
    hasPhoto: r.hasPhoto === true,
    order: num(r.order, 100),
    addedAt: num(r.addedAt),
    updatedAt: num(r.updatedAt),
  };
}
function cleanCode(raw: unknown): OrgCode | null {
  const r = obj(raw);
  if (typeof r.id !== 'string' || !UUID.test(r.id) || typeof r.code !== 'string' || typeof r.unitId !== 'string') return null;
  return { id: r.id, code: text(r.code, 12), kind: r.kind === 'member' ? 'member' : 'resp', unitId: r.unitId, post: text(r.post, 40), expiresAt: num(r.expiresAt), createdAt: num(r.createdAt) };
}
/** ফোনে বা হস্তান্তরে পাওয়া কাঠামো যাচাই: অচেনা জিনিস বাদ, ভাঙা সম্পর্ক ঠিক */
export function cleanOrg(raw: unknown): OrgData {
  const r = obj(raw);
  const units = (Array.isArray(r.units) ? r.units : []).slice(0, MAX_UNITS).map(cleanUnit).filter((x): x is OrgUnit => !!x);
  const ids = new Set(units.map((u) => u.id));
  for (const u of units) if (u.parentId && (!ids.has(u.parentId) || u.parentId === u.id)) u.parentId = null;
  const people = (Array.isArray(r.people) ? r.people : []).slice(0, MAX_PEOPLE).map(cleanPerson).filter((x): x is OrgPerson => !!x && ids.has(x.unitId));
  const codes = (Array.isArray(r.codes) ? r.codes : []).slice(0, 500).map(cleanCode).filter((x): x is OrgCode => !!x && ids.has(x.unitId));
  const rootId = typeof r.rootId === 'string' && ids.has(r.rootId) ? r.rootId : units.find((u) => !u.parentId)?.id ?? null;
  const h = obj(r.handover);
  const g = obj(r.gone);
  return {
    v: 2,
    rootId,
    units,
    people,
    codes,
    updatedAt: num(r.updatedAt),
    handover: typeof h.id === 'string' && typeof h.code === 'string' ? { id: h.id, code: text(h.code, 24), at: num(h.at), expiresAt: num(h.expiresAt) } : null,
    gone: typeof g.at === 'number' ? { to: text(g.to, 80), at: g.at, name: text(g.name, 80) } : null,
  };
}

// ---------- ফোনের ভাণ্ডার ----------
let data: OrgData = empty();
let ready = false;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function loadOrg(): Promise<void> {
  if (ready) return Promise.resolve();
  if (!loading) {
    loading = AsyncStorage.getItem(KEY)
      .then((raw) => {
        try {
          data = raw ? cleanOrg(JSON.parse(raw)) : empty();
        } catch {
          data = empty();
        }
      })
      .catch(() => {})
      .finally(() => {
        ready = true;
        loading = null;
        emit();
      });
  }
  return loading;
}
/** Drive থেকে ফিরিয়ে আনার পরে আবার পড়া */
export async function reloadOrg(): Promise<void> {
  ready = false;
  photoCache.clear();
  await loadOrg();
}
async function commit(next: OrgData): Promise<void> {
  data = { ...next, updatedAt: Date.now() };
  emit();
  await AsyncStorage.setItem(KEY, JSON.stringify(data));
  publishSoon();
}

// ---------- যুক্ত মানুষের জন্য ঊর্ধ্বতন দায়িত্বশীলের তালিকা ----------
/**
 * সার্ভারে যায় শুধু কাঠামোর কঙ্কাল: ইউনিটের নাম-ধরন-ওপরের ইউনিট, দায়িত্বশীলের নাম-পদ-মান, আর কোন যুক্ত মানুষ কোন ইউনিটে।
 * জনশক্তির নাম, ফোন, ঠিকানা, ছবি কিছুই যায় না। সার্ভার প্রত্যেককে শুধু তাঁর নিজের ইউনিট থেকে মূল পর্যন্ত দায়িত্বশীলদের দেখায়।
 */
let publishTimer: ReturnType<typeof setTimeout> | null = null;
let lastPublished = '';
export function publishSoon(): void {
  if (publishTimer) clearTimeout(publishTimer);
  publishTimer = setTimeout(() => {
    publishTimer = null;
    publishOrg().catch(() => {});
  }, 4000);
}
export async function publishOrg(): Promise<void> {
  if (!supabase) return;
  await loadOrg();
  const linked = data.people.filter((p) => p.userId);
  const body = {
    p_units: data.units.map((u) => ({ id: u.id, parent: u.parentId ?? '', name: u.name, type: unitType(u) })),
    p_leaders: data.people.filter((p) => p.kind === 'resp').map((p) => ({ unit: p.unitId, name: p.name, post: p.post, rank: p.rank })),
    p_members: Object.fromEntries(linked.map((p) => [p.userId, p.unitId])),
  };
  const sig = JSON.stringify(body);
  if (sig === lastPublished || (!linked.length && !lastPublished)) return;
  const { data: sess } = await supabase.auth.getSession();
  if (!sess.session) return;
  await rpc('org2_publish', body);
  lastPublished = sig;
}

export type ChainUnit = { name: string; type: string; mine: boolean; leaders: { name: string; post: string; rank: string }[] };
export type MyChain = { owner: string; ownerName: string; chain: ChainUnit[] };
/** যে কাঠামোয় আমি যুক্ত, সেখানে আমার ইউনিট থেকে ওপরের দিকে সব দায়িত্বশীল (মূল আগে) */
export async function myChain(): Promise<MyChain[]> {
  const r = await rpc<unknown>('org2_my_chain');
  return (Array.isArray(r) ? r : []).map((raw) => {
    const x = obj(raw);
    return {
      owner: text(x.owner, 40),
      ownerName: text(x.owner_name, 80),
      chain: (Array.isArray(x.chain) ? x.chain : []).slice(0, 12).map((cu) => {
        const c = obj(cu);
        return {
          name: text(c.name, 80),
          type: text(c.type, 40),
          mine: c.mine === true,
          leaders: (Array.isArray(c.leaders) ? c.leaders : []).slice(0, 40).map((l) => {
            const y = obj(l);
            return { name: text(y.name, 80), post: text(y.post, 40), rank: text(y.rank, 20) };
          }),
        };
      }),
    };
  });
}
export function useOrg(): { org: OrgData; ready: boolean } {
  useEffect(() => {
    loadOrg();
  }, []);
  const org = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => data
  );
  return { org, ready };
}
export const getOrg = () => data;

// ---------- ছবি (প্রতিটি মানুষের আলাদা চাবিতে, যাতে মূল ফাইল ছোট থাকে) ----------
const photoCache = new Map<string, string | null>();
const photoSubs = new Set<() => void>();
export function usePhoto(id: string | null | undefined, has: boolean): string | null {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((x) => x + 1);
    photoSubs.add(f);
    return () => {
      photoSubs.delete(f);
    };
  }, []);
  useEffect(() => {
    if (!id || !has || photoCache.has(id)) return;
    AsyncStorage.getItem(PHOTO(id))
      .then((raw) => {
        const d = raw ? obj(JSON.parse(raw)).d : null;
        photoCache.set(id, isPhoto(d) ? d : null);
        photoSubs.forEach((f) => f());
      })
      .catch(() => {});
  }, [id, has]);
  return id && has ? photoCache.get(id) ?? null : null;
}
async function setPhoto(id: string, photo: string | null): Promise<void> {
  photoCache.set(id, photo);
  photoSubs.forEach((f) => f());
  if (photo) await AsyncStorage.setItem(PHOTO(id), JSON.stringify({ d: photo }));
  else await AsyncStorage.removeItem(PHOTO(id));
}
async function readPhoto(id: string): Promise<string | null> {
  if (photoCache.has(id)) return photoCache.get(id) ?? null;
  try {
    const raw = await AsyncStorage.getItem(PHOTO(id));
    const d = raw ? obj(JSON.parse(raw)).d : null;
    return isPhoto(d) ? d : null;
  } catch {
    return null;
  }
}

// ---------- কাঠামোর হিসাব ----------
export const unitOf = (o: OrgData, id: string | null | undefined) => (id ? o.units.find((u) => u.id === id) ?? null : null);
export const childrenOf = (o: OrgData, id: string) =>
  o.units.filter((u) => u.parentId === id).sort((a, b) => levelRank(a.level) - levelRank(b.level) || a.name.localeCompare(b.name, 'bn'));
export const sortPeople = (list: OrgPerson[]) =>
  [...list].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'resp' ? -1 : 1) || postRank(a.post) - postRank(b.post) || a.order - b.order || a.name.localeCompare(b.name, 'bn'));
export const peopleOf = (o: OrgData, id: string, kind?: PersonKind) => sortPeople(o.people.filter((p) => p.unitId === id && (!kind || p.kind === kind)));
/** ইউনিট ও তার নিচের সব ইউনিট (নিজেসহ) */
export function subtree(o: OrgData, id: string): OrgUnit[] {
  const out: OrgUnit[] = [];
  const seen = new Set<string>();
  const walk = (x: string, depth: number) => {
    if (seen.has(x) || depth > 12) return;
    seen.add(x);
    const u = unitOf(o, x);
    if (!u) return;
    out.push(u);
    for (const c of o.units) if (c.parentId === x) walk(c.id, depth + 1);
  };
  walk(id, 0);
  return out;
}
/** মূল থেকে এই ইউনিট পর্যন্ত চেইন */
export function chainOf(o: OrgData, id: string): OrgUnit[] {
  const out: OrgUnit[] = [];
  let u = unitOf(o, id);
  for (let i = 0; u && i < 12; i++) {
    out.unshift(u);
    u = unitOf(o, u.parentId);
  }
  return out;
}
/** ওপরের লেখা: "৩ দায়িত্বশীল · ১ জনশক্তি · ৫ ওয়ার্ড · ১ উপশাখা" — নিচের ইউনিটগুলো স্তর অনুযায়ী আলাদা গোনা */
export function unitCounts(o: OrgData, id: string): { resp: number; member: number; below: { label: string; n: number }[] } {
  const resp = o.people.filter((p) => p.unitId === id && p.kind === 'resp').length;
  const member = o.people.filter((p) => p.unitId === id && p.kind === 'member').length;
  const below = new Map<string, { label: string; n: number; rank: number }>();
  for (const u of subtree(o, id).slice(1)) {
    const label = unitType(u);
    const cur = below.get(label) ?? { label, n: 0, rank: levelRank(u.level) * 2 + (u.kind === BRANCH_KINDS[1] ? 1 : 0) };
    cur.n++;
    below.set(label, cur);
  }
  return { resp, member, below: [...below.values()].sort((a, b) => a.rank - b.rank) };
}

// ---------- ফোনে বদল (অফলাইনেই চলে) ----------
export type UnitInput = { level: Level; kind: string; name: string; from: string; to: string };
const cleanUnitInput = (x: UnitInput) => ({
  level: x.level,
  kind: x.level === 'branch' ? (BRANCH_KINDS.includes(x.kind) ? x.kind : BRANCH_KINDS[0]) : '',
  name: x.name.trim().slice(0, 80),
  from: x.from.trim().slice(0, 120),
  to: x.to.trim().slice(0, 120),
});

/** নতুন ইউনিট। ওপরের ইউনিট না দিলে এটিই মূল কাঠামো (একটি ফোনে একটিই মূল) */
export async function addUnit(parentId: string | null, input: UnitInput): Promise<string> {
  await loadOrg();
  if (!input.name.trim()) throw new Error('ইউনিটের নাম লিখুন।');
  if (data.units.length >= MAX_UNITS) throw new Error('ইউনিটের সংখ্যা সীমা ছাড়িয়েছে।');
  const parent = unitOf(data, parentId);
  if (parentId && !parent) throw new Error('ওপরের ইউনিট পাওয়া যায়নি।');
  if (!parentId && data.rootId) throw new Error('এই ফোনে একটি মূল কাঠামো আগেই আছে।');
  if (parent && levelRank(input.level) <= levelRank(parent.level)) throw new Error('নিচের স্তরের ইউনিট বাছুন।');
  const now = Date.now();
  const u: OrgUnit = { id: newId(), parentId: parent ? parent.id : null, ...cleanUnitInput(input), createdAt: now, updatedAt: now };
  await commit({ ...data, units: [...data.units, u], rootId: data.rootId ?? u.id, gone: parent ? data.gone : null });
  return u.id;
}
export async function updateUnit(id: string, input: UnitInput): Promise<void> {
  await loadOrg();
  const u = unitOf(data, id);
  if (!u) throw new Error('ইউনিট পাওয়া যায়নি।');
  if (!input.name.trim()) throw new Error('ইউনিটের নাম লিখুন।');
  const next = { ...u, ...cleanUnitInput({ ...input, level: u.level }), updatedAt: Date.now() };
  await commit({ ...data, units: data.units.map((x) => (x.id === id ? next : x)) });
  // নাম বদলালে যুক্ত মানুষের প্রোফাইলেও যায়
  if (next.name !== u.name) for (const p of data.people.filter((x) => x.unitId === id && x.userId)) syncMember(p).catch(() => {});
}
/** ইউনিট মোছা: নিচের সব ইউনিট, মানুষ ও ছবিও মুছে যায় */
export async function deleteUnit(id: string): Promise<void> {
  await loadOrg();
  const gone = new Set(subtree(data, id).map((u) => u.id));
  const people = data.people.filter((p) => gone.has(p.unitId));
  for (const p of people) {
    if (p.hasPhoto) await setPhoto(p.id, null);
    if (p.userId) unlinkMember(p.userId).catch(() => {});
  }
  for (const c of data.codes.filter((c) => gone.has(c.unitId))) revokeCode(c.id).catch(() => {});
  await commit({
    ...data,
    units: data.units.filter((u) => !gone.has(u.id)),
    people: data.people.filter((p) => !gone.has(p.unitId)),
    codes: data.codes.filter((c) => !gone.has(c.unitId)),
    rootId: data.rootId && gone.has(data.rootId) ? null : data.rootId,
    handover: data.rootId && gone.has(data.rootId) ? null : data.handover,
  });
}

/** দায়িত্বশীল বা জনশক্তি যোগ/বদল। photo: undefined = আগেরটাই, null = মুছুন */
export async function savePerson(unitId: string, id: string | null, input: PersonInput, photo?: string | null): Promise<string> {
  await loadOrg();
  if (!unitOf(data, unitId)) throw new Error('ইউনিট পাওয়া যায়নি।');
  const name = (input.name ?? '').trim();
  if (!name) throw new Error('নাম লিখুন।');
  if (input.kind === 'resp' && !(input.post ?? '').trim()) throw new Error('দায়িত্ব (পদ) লিখুন।');
  const old = id ? data.people.find((p) => p.id === id) : undefined;
  if (id && !old) throw new Error('পাওয়া যায়নি।');
  if (!old && data.people.length >= MAX_PEOPLE) throw new Error('মানুষের সংখ্যা সীমা ছাড়িয়েছে।');
  const now = Date.now();
  const base: OrgPerson = old ?? {
    id: newId(), unitId, kind: input.kind, post: '', name: '', phone: '', email: '', rank: '', inst: '', dept: '', cls: '', year: '', address: '', blood: '', note: '',
    code: '', userId: '', hasPhoto: false, order: data.people.filter((p) => p.unitId === unitId).length, addedAt: now, updatedAt: now,
  };
  const next = cleanPerson({
    ...base,
    ...Object.fromEntries(PERSON_FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, String(input[k] ?? '').trim()])),
    kind: input.kind,
    unitId,
    post: input.kind === 'member' ? '' : (input.post ?? base.post).trim(),
    phone: (input.phone ?? base.phone).replace(/[^\d+]/g, ''),
    code: input.code ?? base.code,
    userId: input.userId ?? base.userId,
    hasPhoto: photo === undefined ? base.hasPhoto : !!photo,
    updatedAt: now,
  });
  if (!next) throw new Error('তথ্যগুলো ঠিকমতো লিখুন।');
  if (photo !== undefined) await setPhoto(next.id, photo && isPhoto(photo) ? photo : null);
  await commit({ ...data, people: old ? data.people.map((p) => (p.id === next.id ? next : p)) : [...data.people, next] });
  if (next.userId && old && (old.post !== next.post || old.rank !== next.rank || old.kind !== next.kind || old.unitId !== next.unitId)) syncMember(next).catch(() => {});
  return next.id;
}
export async function deletePerson(id: string): Promise<void> {
  await loadOrg();
  const p = data.people.find((x) => x.id === id);
  if (!p) return;
  if (p.hasPhoto) await setPhoto(id, null);
  if (p.userId) unlinkMember(p.userId).catch(() => {});
  await commit({ ...data, people: data.people.filter((x) => x.id !== id) });
}
/** একই তালিকায় ওপরে/নিচে সরানো */
export async function movePerson(id: string, dir: -1 | 1): Promise<void> {
  await loadOrg();
  const p = data.people.find((x) => x.id === id);
  if (!p) return;
  const list = peopleOf(data, p.unitId, p.kind);
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  const order = new Map(list.map((x, k) => [x.id, k]));
  order.set(list[i].id, j);
  order.set(list[j].id, i);
  await commit({ ...data, people: data.people.map((x) => (order.has(x.id) ? { ...x, order: order.get(x.id)!, post: x.post } : x)) });
}

// ---------- সার্ভার: কোড, অনুরোধ, অনুমোদন ----------
function client() {
  if (!supabase) throw new Error('সার্ভার যুক্ত করা হয়নি।');
  return supabase;
}
async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data: out, error } = await client().rpc(fn, args);
  if (error) throw new Error(error.message);
  return out as T;
}
/** সার্ভারের ইংরেজি ত্রুটি → বাংলা */
export function orgError(e: unknown): string {
  const m = String((e as Error)?.message ?? e ?? '');
  if (/[ঀ-৿]/.test(m)) return m;
  if (m.includes('rate limit')) return 'অল্প সময়ে অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।';
  if (m.includes('own code')) return 'নিজের তৈরি কোড নিজে ব্যবহার করা যায় না।';
  if (m.includes('invalid code')) return 'কোডটি ঠিক নয়, ব্যবহার হয়ে গেছে বা মেয়াদ শেষ।';
  if (m.includes('has structure')) return 'আপনার নিজের একটি কাঠামো আছে। আগে সেটি হস্তান্তর বা মুছে তারপর এই কাঠামো নিন।';
  if (m.includes('too many')) return 'সীমা পেরিয়ে গেছে। কিছু পুরনো কোড বা অনুরোধ সরিয়ে আবার চেষ্টা করুন।';
  if (m.includes('not found')) return 'পাওয়া যায়নি (হয়তো আগেই বদলে গেছে)।';
  if (m.includes('bad input')) return 'তথ্যগুলো ঠিকমতো লিখুন।';
  if (m.includes('login required') || m.includes('JWT')) return 'এই কাজে লগইন লাগে। সেটিং থেকে Google দিয়ে লগইন করুন।';
  if (m.includes('does not exist') || m.includes('schema cache') || m.includes('Bucket not found')) return 'সার্ভার এখনো প্রস্তুত নয় (সর্বশেষ schema.sql চালান)।';
  if (m.includes('Network') || m.includes('fetch')) return 'ইন্টারনেট সংযোগ নেই।';
  return 'কাজটি হয়নি। আবার চেষ্টা করুন।';
}
const sha256 = (s: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, s);
/** লেখা কোড থেকে শুধু অক্ষর-সংখ্যা (বড় হাতের) */
export const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const prettyCode = (c: string) => normCode(c).replace(/(.{4})(?=.)/g, '$1-');

/** এক-বারের কোড: দেওয়া মানুষটি কোড বসিয়ে অনুরোধ পাঠান, আপনি অনুমোদন দিলে তিনি এই পদে যুক্ত হন (৭২ ঘণ্টা চলে) */
export async function createCode(kind: PersonKind, unitId: string, post: string): Promise<OrgCode> {
  await loadOrg();
  const u = unitOf(data, unitId);
  if (!u) throw new Error('ইউনিট পাওয়া যায়নি।');
  if (kind === 'resp' && !post.trim()) throw new Error('কোন পদের জন্য কোড, তা লিখুন।');
  const r = await rpc<{ id: string; code: string; expires_at: string }[] | { id: string; code: string; expires_at: string }>('org2_code_create', {
    p_kind: kind,
    p_unit_key: unitId,
    p_unit_name: u.name,
    p_unit_level: unitType(u),
    p_post: kind === 'resp' ? post.trim().slice(0, 40) : '',
  });
  const row = Array.isArray(r) ? r[0] : r;
  if (!row?.id || !row.code) throw new Error('কোড তৈরি হয়নি।');
  const c: OrgCode = { id: row.id, code: row.code, kind, unitId, post: kind === 'resp' ? post.trim() : '', expiresAt: new Date(row.expires_at).getTime(), createdAt: Date.now() };
  await commit({ ...data, codes: [c, ...data.codes.filter((x) => x.expiresAt > Date.now())].slice(0, 500) });
  return c;
}
export async function revokeCode(id: string): Promise<void> {
  await loadOrg();
  await commit({ ...data, codes: data.codes.filter((c) => c.id !== id) });
  await rpc('org2_code_revoke', { p_id: id }).catch(() => {});
}

export type JoinRequest = {
  id: string;
  codeId: string;
  kind: PersonKind;
  unitKey: string;
  unitName: string;
  post: string;
  requester: string;
  code: string;
  profile: Record<string, string>;
  photo: string | null;
  at: string;
};
let inbox: JoinRequest[] = [];
let inboxAt = 0;
const inboxSubs = new Set<() => void>();
export async function loadInbox(force = false): Promise<JoinRequest[]> {
  if (!force && Date.now() - inboxAt < 20000) return inbox;
  const rows = await rpc<unknown[]>('org2_inbox');
  inbox = (Array.isArray(rows) ? rows : [])
    .map((raw) => {
      const r = obj(raw);
      const prof = obj(r.profile);
      if (typeof r.id !== 'string' || !UUID.test(r.id)) return null;
      return {
        id: r.id,
        codeId: typeof r.code_id === 'string' ? r.code_id : '',
        kind: r.kind === 'member' ? 'member' : 'resp',
        unitKey: text(r.unit_key, 40),
        unitName: text(r.unit_name, 80),
        post: text(r.post, 40),
        requester: typeof r.requester === 'string' ? r.requester : '',
        code: text(r.code, 20),
        profile: Object.fromEntries(Object.entries(prof).map(([k, v]) => [k, text(v, 160)])),
        photo: isPhoto(r.photo) ? r.photo : null,
        at: text(r.created_at, 40),
      } as JoinRequest;
    })
    .filter((x): x is JoinRequest => !!x);
  inboxAt = Date.now();
  inboxSubs.forEach((f) => f());
  return inbox;
}
export function useInbox(): JoinRequest[] {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((x) => x + 1);
    inboxSubs.add(f);
    loadInbox().catch(() => {});
    return () => {
      inboxSubs.delete(f);
    };
  }, []);
  return inbox;
}
/** অনুরোধে সিদ্ধান্ত। অনুমোদনে মানুষটি ছবি ও প্রোফাইলসহ কাঠামোতে বসে যান, আর তাঁর প্রোফাইলে দায়িত্ব পৌঁছায় */
export async function decide(req: JoinRequest, approve: boolean, post: string, rank: string): Promise<void> {
  await loadOrg();
  const unit = unitOf(data, req.unitKey);
  if (approve && !unit) throw new Error('যে ইউনিটের জন্য কোড ছিল, সেটি আর নেই। অনুরোধটি বাতিল করুন।');
  if (approve && req.kind === 'resp' && !post.trim()) throw new Error('পদ লিখুন।');
  await rpc('org2_decide', {
    p_id: req.id,
    p_approve: approve,
    p_post: req.kind === 'resp' ? post.trim().slice(0, 40) : '',
    p_rank: rank.slice(0, 20),
    p_unit_name: unit?.name ?? req.unitName,
    p_unit_level: unit ? unitType(unit) : '',
  });
  if (approve && unit) {
    const p = req.profile;
    // একই অ্যাকাউন্ট আগে থেকে এই কাঠামোতে থাকলে সেটিই হালনাগাদ হয়
    const existing = data.people.find((x) => x.userId && x.userId === req.requester);
    await savePerson(
      unit.id,
      existing && existing.unitId === unit.id ? existing.id : null,
      {
        kind: req.kind,
        post: req.kind === 'resp' ? post.trim() : '',
        name: p.name || 'নাম নেই',
        phone: p.phone ?? '',
        email: p.email ?? '',
        rank: rank || p.rank || '',
        inst: p.inst ?? '',
        dept: p.dept ?? '',
        cls: p.cls ?? '',
        year: p.year ?? '',
        blood: p.blood ?? '',
        address: p.address ?? '',
        code: req.code,
        userId: req.requester,
      },
      req.photo
    );
    if (existing && existing.unitId !== unit.id) await deletePersonLocal(existing.id);
  }
  // কোডটি ব্যবহার হয়ে গেছে: ফোনের তালিকা থেকে সরে যায়
  await commit({ ...data, codes: data.codes.filter((c) => c.id !== req.codeId) });
  inbox = inbox.filter((x) => x.id !== req.id);
  inboxSubs.forEach((f) => f());
}
async function deletePersonLocal(id: string) {
  const p = data.people.find((x) => x.id === id);
  if (p?.hasPhoto) await setPhoto(id, null);
  await commit({ ...data, people: data.people.filter((x) => x.id !== id) });
}
/** যুক্ত মানুষের দায়িত্ব বা ইউনিট বদলালে তাঁর প্রোফাইলে পৌঁছায় */
export async function syncMember(p: OrgPerson): Promise<void> {
  if (!p.userId) return;
  const u = unitOf(data, p.unitId);
  await rpc('org2_member_sync', { p_member: p.userId, p_kind: p.kind, p_post: p.post, p_rank: p.rank, p_unit_name: u?.name ?? '', p_unit_level: u ? unitType(u) : '' });
}
async function unlinkMember(userId: string): Promise<void> {
  await rpc('org2_member_remove', { p_member: userId });
}

// ---------- যিনি যুক্ত হচ্ছেন তাঁর দিক ----------
export type CodePeek = { kind: PersonKind; unitName: string; unitLevel: string; post: string; ownerName: string };
export async function peekCode(code: string): Promise<CodePeek> {
  const c = normCode(code);
  if (c.length < 6 || c.length > 12) throw new Error('invalid code');
  const r = obj(await rpc<unknown>('org2_code_peek', { p_code: c }));
  if (r.ok !== true) throw new Error(r.why === 'own' ? 'own code' : 'invalid code');
  return { kind: r.kind === 'member' ? 'member' : 'resp', unitName: text(r.unit_name, 80), unitLevel: text(r.unit_level, 40), post: text(r.post, 40), ownerName: text(r.owner_name, 80) };
}
/** কোড দিয়ে অনুরোধ: নিজের প্রোফাইল (ছবিসহ) যায়, দায়িত্বশীলের অনুমোদনের অপেক্ষায় থাকে */
export async function sendJoin(code: string, profile: Record<string, string>, photo: string | null): Promise<void> {
  const allowed = ['name', 'phone', 'email', 'rank', 'inst', 'dept', 'cls', 'year', 'blood', 'address', 'branch'];
  const clean = Object.fromEntries(allowed.map((k) => [k, text(profile[k], k === 'address' ? 160 : 100).trim()]).filter(([, v]) => v));
  if (!clean.name) throw new Error('আগে প্রোফাইলে নিজের নাম লিখুন।');
  const r = obj(await rpc<unknown>('org2_request', { p_code: normCode(code), p_profile: clean, p_photo: photo && isPhoto(photo) ? photo : null }));
  if (r.ok !== true) throw new Error(r.why === 'own' ? 'own code' : 'invalid code');
}
export type MyRequest = { id: string; status: 'pending' | 'approved' | 'rejected' | 'cancelled'; kind: PersonKind; unitName: string; unitLevel: string; post: string; ownerName: string; at: string };
export type Membership = { owner: string; ownerName: string; kind: PersonKind; unitName: string; unitLevel: string; post: string; rank: string; at: string };
export async function myStatus(): Promise<{ requests: MyRequest[]; memberships: Membership[] }> {
  const r = obj(await rpc<unknown>('org2_my_status'));
  const requests = (Array.isArray(r.requests) ? r.requests : []).map((raw) => {
    const x = obj(raw);
    return {
      id: text(x.id, 40),
      status: (['pending', 'approved', 'rejected', 'cancelled'] as const).find((s) => s === x.status) ?? 'pending',
      kind: x.kind === 'member' ? 'member' : 'resp',
      unitName: text(x.unit_name, 80),
      unitLevel: text(x.unit_level, 40),
      post: text(x.post, 40),
      ownerName: text(x.owner_name, 80),
      at: text(x.created_at, 40),
    } as MyRequest;
  });
  const memberships = (Array.isArray(r.memberships) ? r.memberships : []).map((raw) => {
    const x = obj(raw);
    return {
      owner: text(x.owner, 40),
      ownerName: text(x.owner_name, 80),
      kind: x.kind === 'member' ? 'member' : 'resp',
      unitName: text(x.unit_name, 80),
      unitLevel: text(x.unit_level, 40),
      post: text(x.post, 40),
      rank: text(x.rank, 20),
      at: text(x.updated_at, 40),
    } as Membership;
  });
  return { requests, memberships };
}
export const cancelJoin = (id: string) => rpc('org2_cancel', { p_id: id });
export const leaveUnit = (owner: string) => rpc('org2_leave', { p_owner: owner });

/** কাঠামোতে যুক্ত থাকলে প্রোফাইলের দায়িত্ব, শাখা ও মান কাঠামো থেকেই বসে (দায়িত্বশীল পদটি আগে) */
export function profileFromMemberships(list: Membership[]): { duty: string; branch: string; rank: string } | null {
  if (!list.length) return null;
  const best = [...list].sort((a, b) => (a.kind === b.kind ? postRank(a.post) - postRank(b.post) : a.kind === 'resp' ? -1 : 1))[0];
  const branch = best.unitName && best.unitLevel && !best.unitName.includes(best.unitLevel) ? best.unitName + ' ' + best.unitLevel : best.unitName;
  return { duty: best.kind === 'resp' ? best.post : 'জনশক্তি', branch, rank: best.rank };
}

// ---------- হস্তান্তর: পুরো কাঠামো নতুন দায়িত্বশীলের ফোনে ----------
// ফোনেই ১৬ অক্ষরের কোড তৈরি হয়। কোড থেকে আলাদা দুটি হ্যাশ: একটি সার্ভারে খোঁজার জন্য, অন্যটি এনক্রিপশনের চাবি
// (সার্ভারে কখনো যায় না)। তাই সার্ভার বা অন্য কেউ ভেতরের নাম, ফোন নম্বর, ছবি কিছুই পড়তে পারে না।
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function randomCode(n: number): string {
  const b = randomBytes(n * 2);
  let out = '';
  for (let i = 0; out.length < n && i < b.length; i++) if (b[i] < 248) out += ALPHA[b[i] % ALPHA.length];
  while (out.length < n) out += ALPHA[randomBytes(1)[0] % ALPHA.length];
  return out;
}
const fromHex = (h: string) => new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));
const lookupHash = (code: string) => sha256('rpt-handover-id|' + normCode(code));
const keyOf = async (code: string) => fromHex(await sha256('rpt-handover-key|' + normCode(code)));
/** UTF-8 ⇄ বাইট ও base64 (Hermes-এ TextDecoder নাও থাকতে পারে, তাই নিজে) */
function utf8Bytes(str: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) {
      const d = str.charCodeAt(i + 1);
      if (d >= 0xdc00 && d < 0xe000) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}
function utf8Text(b: Uint8Array): string {
  const parts: string[] = [];
  let chunk: number[] = [];
  for (let i = 0; i < b.length; ) {
    const x = b[i];
    let c: number;
    if (x < 0x80) c = b[i++];
    else if (x < 0xe0) c = ((x & 31) << 6) | (b[i + 1] & 63), (i += 2);
    else if (x < 0xf0) c = ((x & 15) << 12) | ((b[i + 1] & 63) << 6) | (b[i + 2] & 63), (i += 3);
    else c = ((x & 7) << 18) | ((b[i + 1] & 63) << 12) | ((b[i + 2] & 63) << 6) | (b[i + 3] & 63), (i += 4);
    if (c > 0xffff) {
      c -= 0x10000;
      chunk.push(0xd800 + (c >> 10), 0xdc00 + (c & 1023));
    } else chunk.push(c);
    if (chunk.length > 8000) {
      parts.push(String.fromCharCode(...chunk));
      chunk = [];
    }
  }
  parts.push(String.fromCharCode(...chunk));
  return parts.join('');
}
function toB64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x6000) s += String.fromCharCode(...b.subarray(i, i + 0x6000));
  return btoa(s);
}
function fromB64(t: string): Uint8Array {
  const s = atob(t.trim());
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}

export async function startHandover(): Promise<{ code: string; expiresAt: number }> {
  await loadOrg();
  if (!data.rootId) throw new Error('হস্তান্তরের মতো কোনো কাঠামো নেই।');
  const code = randomCode(16);
  const photos: Record<string, string> = {};
  for (const p of data.people) {
    if (!p.hasPhoto) continue;
    const ph = await readPhoto(p.id);
    if (ph) photos[p.id] = ph;
  }
  const plain = utf8Bytes(JSON.stringify({ org: { ...data, codes: [], handover: null, gone: null }, photos }));
  const nonce = randomBytes(12);
  const sealed = gcm(await keyOf(code), nonce).encrypt(plain);
  const blob = new Uint8Array(nonce.length + sealed.length);
  blob.set(nonce, 0);
  blob.set(sealed, nonce.length);
  if (blob.length > 30 * 1024 * 1024) throw new Error('কাঠামোটি অনেক বড়; কিছু ছবি সরিয়ে আবার চেষ্টা করুন।');
  const hash = await lookupHash(code);
  const root = unitOf(data, data.rootId);
  const r = obj(await rpc<unknown>('org2_handover_create', { p_hash: hash, p_unit_name: root ? root.name + ' ' + unitType(root) : '' }));
  const path = text(r.path, 200);
  if (!path) throw new Error('হস্তান্তর শুরু করা যায়নি।');
  const up = await client().storage.from('org-handover').upload(path, toB64(blob), { contentType: 'text/plain', upsert: true });
  if (up.error) throw new Error(up.error.message);
  const expiresAt = new Date(text(r.expires_at, 40)).getTime() || Date.now() + 48 * 3600e3;
  await commit({ ...data, handover: { id: text(r.id, 40), code, at: Date.now(), expiresAt } });
  return { code, expiresAt };
}
export async function cancelHandover(): Promise<void> {
  await loadOrg();
  await rpc('org2_handover_cancel').catch(() => {});
  await commit({ ...data, handover: null });
}
/** পুরনো দায়িত্বশীলের ফোন: হস্তান্তর সম্পন্ন হলে কাঠামো এই ফোন থেকে সরে যায় */
export async function checkHandover(): Promise<'none' | 'waiting' | 'done'> {
  await loadOrg();
  if (!data.handover) return 'none';
  const r = obj(await rpc<unknown>('org2_handover_status'));
  if (r.status === 'claimed') {
    const root = unitOf(data, data.rootId);
    for (const p of data.people) if (p.hasPhoto) await setPhoto(p.id, null);
    await commit({ ...empty(), gone: { to: text(r.claimed_name, 80), at: Date.now(), name: root ? root.name + ' ' + unitType(root) : '' } });
    return 'done';
  }
  if (r.status !== 'waiting' || data.handover.expiresAt < Date.now()) {
    await commit({ ...data, handover: null });
    return 'none';
  }
  return 'waiting';
}
/** নতুন দায়িত্বশীলের ফোন: কোড দিয়ে কাঠামো নেওয়া */
export async function claimHandover(code: string): Promise<{ name: string; units: number; people: number }> {
  await loadOrg();
  const c = normCode(code);
  if (c.length !== 16) throw new Error('হস্তান্তরের কোডে ১৬টি অক্ষর থাকে।');
  if (data.rootId) throw new Error('has structure');
  const r = obj(await rpc<unknown>('org2_handover_claim', { p_hash: await lookupHash(c) }));
  if (r.ok !== true) throw new Error(r.why === 'has structure' ? 'has structure' : r.why === 'own' ? 'own code' : 'invalid code');
  const path = text(r.path, 200);
  const signed = await client().storage.from('org-handover').createSignedUrl(path, 120);
  let b64 = '';
  try {
    if (signed.error || !signed.data?.signedUrl) throw new Error('sign');
    const res = await fetch(signed.data.signedUrl);
    if (!res.ok) throw new Error('download');
    b64 = await res.text();
  } catch {
    throw new Error('কাঠামোর ফাইল নামানো যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।');
  }
  let parsed: { org?: unknown; photos?: Record<string, unknown> };
  try {
    const blob = fromB64(b64);
    const plain = gcm(await keyOf(c), blob.slice(0, 12)).decrypt(blob.slice(12));
    parsed = JSON.parse(utf8Text(plain));
  } catch {
    throw new Error('ফাইলটি খোলা যায়নি (কোড মেলেনি বা ফাইল নষ্ট)।');
  }
  const org = cleanOrg(parsed.org);
  for (const p of org.people) {
    const ph = parsed.photos?.[p.id];
    if (p.hasPhoto && isPhoto(ph)) await setPhoto(p.id, ph);
    else p.hasPhoto = false;
  }
  await commit({ ...org, codes: [], handover: null, gone: null });
  await client().storage.from('org-handover').remove([path]).catch(() => {});
  await rpc('org2_handover_done', { p_hash: await lookupHash(c) }).catch(() => {});
  const root = unitOf(org, org.rootId);
  return { name: root ? root.name + ' ' + unitType(root) : '', units: org.units.length, people: org.people.length };
}

// ---------- আগের (সার্ভারের) কাঠামো থেকে একবার ফোনে আনা ----------
export async function legacyAvailable(): Promise<number> {
  try {
    const t = obj(await rpc<unknown>('org_tree'));
    const units = Array.isArray(t.units) ? t.units.map(obj) : [];
    return units.filter((u) => u.role === 'admin').length;
  } catch {
    return 0;
  }
}
export async function importLegacy(): Promise<number> {
  await loadOrg();
  if (data.rootId) throw new Error('has structure');
  const t = obj(await rpc<unknown>('org_tree'));
  const units = (Array.isArray(t.units) ? t.units : []).map(obj).filter((u) => typeof u.id === 'string' && isLevel(u.level));
  const people = (Array.isArray(t.people) ? t.people : []).map(obj);
  const mine = new Set(units.filter((u) => u.role === 'admin' || u.role === 'post' || u.role === 'below').map((u) => String(u.id)));
  const keep = units.filter((u) => mine.has(String(u.id)));
  const top = keep.filter((u) => !u.parent_id || !mine.has(String(u.parent_id))).sort((a, b) => levelRank(String(a.level)) - levelRank(String(b.level)))[0];
  if (!top) return 0;
  const idMap = new Map<string, string>();
  const now = Date.now();
  const outUnits: OrgUnit[] = [];
  const walk = (uid: string, parent: string | null, depth: number) => {
    const u = keep.find((x) => x.id === uid);
    if (!u || depth > 10 || idMap.has(uid)) return;
    const nid = newId();
    idMap.set(uid, nid);
    outUnits.push({ id: nid, parentId: parent, level: u.level as Level, kind: text(u.kind, 40), name: text(u.name, 80), from: text(u.area_from, 120), to: text(u.area_to, 120), createdAt: now, updatedAt: now });
    for (const c of keep.filter((x) => x.parent_id === uid)) walk(String(c.id), nid, depth + 1);
  };
  walk(String(top.id), null, 0);
  const outPeople: OrgPerson[] = [];
  for (const p of people) {
    const unitId = idMap.get(String(p.unit_id));
    if (!unitId) continue;
    const pr = obj(p.profile);
    const x = cleanPerson({
      id: newId(), unitId, kind: p.post ? 'resp' : 'member', post: text(p.post, 40), name: text(p.name, 80) || text(pr.name, 80), phone: text(p.phone, 20) || text(pr.phone, 20),
      rank: text(pr.rank, 20), inst: text(pr.institution, 100), note: text(p.note, 300), code: text(pr.code, 20), order: num(p.rank, 100), addedAt: now, updatedAt: now,
    });
    if (x) outPeople.push(x);
  }
  await commit({ ...data, rootId: idMap.get(String(top.id)) ?? null, units: outUnits, people: outPeople, codes: [], handover: null, gone: null });
  return outUnits.length;
}

// ---------- বিশ্লেষণ ----------
export type Health = {
  score: number;
  people: number;
  resp: number;
  members: number;
  units: number;
  vacant: { unit: OrgUnit; post: string }[];
  noMembers: OrgUnit[];
  noPhone: number;
  noPhoto: number;
  linked: number;
  ranks: { rank: string; n: number }[];
  byLevel: { label: string; units: number; people: number }[];
  growth: { ym: string; n: number }[];
  children: { unit: OrgUnit; score: number; people: number }[];
};
function unitScore(o: OrgData, u: OrgUnit): number {
  const ps = o.people.filter((p) => p.unitId === u.id);
  const posts = new Set(ps.filter((p) => p.kind === 'resp').map((p) => p.post));
  let s = 0;
  s += posts.has('সভাপতি') ? 30 : 0;
  s += posts.has('সেক্রেটারি') ? 20 : 0;
  s += Math.min(20, posts.size * 5);
  s += Math.min(20, ps.filter((p) => p.kind === 'member').length * 2);
  s += ps.length ? Math.round((ps.filter((p) => p.phone).length / ps.length) * 10) : 0;
  return Math.min(100, s);
}
export function analyse(o: OrgData, id: string): Health {
  const units = subtree(o, id);
  const ids = new Set(units.map((u) => u.id));
  const ps = o.people.filter((p) => ids.has(p.unitId));
  const vacant: Health['vacant'] = [];
  const noMembers: OrgUnit[] = [];
  for (const u of units) {
    const here = ps.filter((p) => p.unitId === u.id);
    for (const post of CORE_POSTS) if (!here.some((p) => p.kind === 'resp' && p.post === post)) vacant.push({ unit: u, post });
    if (!here.some((p) => p.kind === 'member')) noMembers.push(u);
  }
  const ranks = RANKS.map((rank) => ({ rank, n: ps.filter((p) => p.rank === rank).length }));
  const other = ps.filter((p) => !RANKS.includes(p.rank)).length;
  if (other) ranks.push({ rank: 'অনির্ধারিত', n: other });
  const byLevelMap = new Map<string, { label: string; units: number; people: number; r: number }>();
  for (const u of units) {
    const label = unitType(u);
    const cur = byLevelMap.get(label) ?? { label, units: 0, people: 0, r: levelRank(u.level) };
    cur.units++;
    cur.people += ps.filter((p) => p.unitId === u.id).length;
    byLevelMap.set(label, cur);
  }
  const now = new Date();
  const growth: Health['growth'] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    const start = d.getTime();
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
    growth.push({ ym, n: ps.filter((p) => p.addedAt >= start && p.addedAt < end).length });
  }
  const children = childrenOf(o, id).map((u) => {
    const sub = subtree(o, u.id);
    const avg = sub.length ? Math.round(sub.reduce((a, x) => a + unitScore(o, x), 0) / sub.length) : 0;
    return { unit: u, score: avg, people: o.people.filter((p) => sub.some((x) => x.id === p.unitId)).length };
  });
  const score = units.length ? Math.round(units.reduce((a, u) => a + unitScore(o, u), 0) / units.length) : 0;
  return {
    score,
    people: ps.length,
    resp: ps.filter((p) => p.kind === 'resp').length,
    members: ps.filter((p) => p.kind === 'member').length,
    units: units.length,
    vacant,
    noMembers,
    noPhone: ps.filter((p) => !p.phone).length,
    noPhoto: ps.filter((p) => !p.hasPhoto).length,
    linked: ps.filter((p) => p.userId).length,
    ranks,
    byLevel: [...byLevelMap.values()].sort((a, b) => a.r - b.r).map(({ label, units: n, people }) => ({ label, units: n, people })),
    growth,
    children: children.sort((a, b) => a.score - b.score),
  };
}

/** পুরো কাঠামোয় নাম, ফোন, পদ বা ইউনিটের নাম দিয়ে খোঁজা */
export function searchOrg(o: OrgData, q: string, rootId: string): { people: OrgPerson[]; units: OrgUnit[] } {
  const t = q.trim().toLowerCase();
  if (!t) return { people: [], units: [] };
  const ids = new Set(subtree(o, rootId).map((u) => u.id));
  const hit = (s: string) => s.toLowerCase().includes(t);
  return {
    people: sortPeople(o.people.filter((p) => ids.has(p.unitId) && (hit(p.name) || hit(p.phone) || hit(p.post) || hit(p.inst) || hit(p.code)))).slice(0, 60),
    units: o.units.filter((u) => ids.has(u.id) && (hit(u.name) || hit(u.from) || hit(u.to))).slice(0, 30),
  };
}
