import type { IconName } from './icons';

export type Field = {
  k: string;
  label: string;
  /** লেখার ঘর (সংখ্যা নয়) */
  text?: boolean;
  /** পুরো সারি জুড়ে */
  wide?: boolean;
  /** টিক চিহ্নের ঘর */
  check?: boolean;
  /** এই তালিকা থেকে একটি বেছে নেওয়ার ঘর */
  options?: string[];
};

export type Section = { id: string; title: string; icon: IconName; fields: Field[] };

export type DailyField = { k: string; label: string; step: number };
export type DailyGroup = { title: string; icon: IconName; fields: DailyField[] };

export const WAQT_NAMES = ['ফজর', 'যোহর', 'আসর', 'মাগরিব', 'এশা'];
export const WAQT_STATUS = ['বাকি', 'জামায়াত', 'একাকী', 'কাজা'];

export const CONTACT_FIELDS: DailyField[] = [
  { k: 'c1', label: 'সদস্য', step: 1 },
  { k: 'c2', label: 'সাথী', step: 1 },
  { k: 'c3', label: 'কর্মী', step: 1 },
  { k: 'c4', label: 'সমর্থক', step: 1 },
  { k: 'c5', label: 'বন্ধু', step: 1 },
  { k: 'c6', label: 'মেধাবী ছাত্র', step: 1 },
  { k: 'c7', label: 'শুভাকাঙ্ক্ষী', step: 1 },
  { k: 'c8', label: 'মুহাররমা', step: 1 },
];

export const DIST_FIELDS: DailyField[] = [
  { k: 'd1', label: 'সাহিত্য', step: 1 },
  { k: 'd2', label: 'ম্যাগাজিন', step: 1 },
  { k: 'd3', label: 'স্টিকার/কার্ড', step: 1 },
  { k: 'd4', label: 'উপহার', step: 1 },
];

/** দৈনিক রিপোর্টের সংখ্যার ঘর — ছাপা বইয়ের দৈনিক সারির ক্রমে */
export const DAILY_GROUPS: DailyGroup[] = [
  { title: 'কুরআন অধ্যয়ন', icon: 'quran', fields: [{ k: 'til', label: 'তিলাওয়াত · আয়াত', step: 1 }, { k: 'taf', label: 'তাফসির · আয়াত', step: 1 }] },
  { title: 'হাদিস অধ্যয়ন', icon: 'hadis', fields: [{ k: 'had', label: 'হাদিস · সংখ্যা', step: 1 }] },
  { title: 'সাহিত্য অধ্যয়ন', icon: 'pen', fields: [{ k: 'syl', label: 'সিলেবাস · পৃষ্ঠা', step: 1 }, { k: 'oth', label: 'অন্যান্য · পৃষ্ঠা', step: 1 }] },
  { title: 'পাঠ্যপুস্তক ও ক্লাস', icon: 'cap', fields: [{ k: 'txt', label: 'অধ্যয়ন · ঘণ্টা', step: 0.5 }, { k: 'cls', label: 'ক্লাস · সংখ্যা', step: 1 }, { k: 'att', label: 'ক্লাসে উপস্থিতি', step: 1 }] },
  { title: 'যোগাযোগ', icon: 'users', fields: CONTACT_FIELDS },
  { title: 'বিতরণ', icon: 'send', fields: DIST_FIELDS },
  { title: 'সাংগঠনিক দায়িত্ব পালন', icon: 'flag', fields: [{ k: 'daw', label: 'দাওয়াতি কাজ · ঘণ্টা', step: 0.5 }, { k: 'org', label: 'অন্যান্য কাজ · ঘণ্টা', step: 0.5 }] },
];

const QURAN: Field[] = [
  { k: 'q_days', label: 'মোট দিন' },
  { k: 'q_til', label: 'গড় আয়াত তিলাওয়াত' },
  { k: 'q_taf', label: 'গড় আয়াত তাফসির' },
  { k: 'q_dars', label: 'দারস প্রস্তুত' },
  { k: 'q_mem', label: 'মুখস্থ: আয়াত' },
  { k: 'q_sura', label: 'অর্থসহ সূরা', text: true },
];
const HADIS: Field[] = [
  { k: 'h_days', label: 'মোট দিন' },
  { k: 'h_avg', label: 'গড় হাদিস' },
  { k: 'h_book', label: 'গ্রন্থ/বিষয়', text: true, wide: true },
  { k: 'h_dars', label: 'দারস প্রস্তুত' },
  { k: 'h_mem', label: 'মুখস্থ' },
  { k: 'h_memsub', label: 'মুখস্থের বিষয়', text: true, wide: true },
];
const LIT: Field[] = [
  { k: 'l_pages', label: 'মোট পৃষ্ঠা' },
  { k: 'l_syl', label: 'সিলেবাস' },
  { k: 'l_oth', label: 'অন্যান্য' },
  { k: 'l_note', label: 'বই নোট' },
  { k: 'l_disc', label: 'আলোচনা নোট' },
  { k: 'l_books', label: 'বইয়ের নাম', text: true, wide: true },
];
const TEXT: Field[] = [
  { k: 't_days', label: 'মোট দিন' },
  { k: 't_avg', label: 'গড় ঘণ্টা' },
  { k: 't_cls', label: 'মোট ক্লাস' },
  { k: 't_att', label: 'উপস্থিতি' },
];
const NAMAZ: Field[] = [
  { k: 'n_jam', label: 'প্রতি ওয়াক্ত নামাজ জামায়াতে আদায় করা হবে, ইনশাআল্লাহ', check: true, wide: true },
  { k: 'n_nafl', label: 'কিছু নফল নামাজ/ইবাদত আদায় করা হবে, ইনশাআল্লাহ', check: true, wide: true },
];
const CONTACT: Field[] = [
  { k: 'c_member', label: 'সদস্য' },
  { k: 'c_sathi', label: 'সাথী' },
  { k: 'c_kormi', label: 'কর্মী' },
  { k: 'c_som', label: 'সমর্থক' },
  { k: 'c_bondhu', label: 'বন্ধু' },
  { k: 'c_shuvo', label: 'শুভাকাঙ্ক্ষী' },
  { k: 'c_school', label: 'স্কুল ছাত্র' },
  { k: 'c_medhabi', label: 'মেধাবী ছাত্র' },
  { k: 'c_teacher', label: 'শিক্ষক' },
  { k: 'c_muh', label: 'মুহাররমা' },
  { k: 'c_vip', label: 'ভিআইপি' },
];
const ORG: Field[] = [
  { k: 'o_days', label: 'মোট দিন' },
  { k: 'o_avg', label: 'গড় ঘণ্টা' },
  { k: 'o_ddays', label: 'দাওয়াতি কাজ: দিন' },
  { k: 'o_davg', label: 'দাওয়াতি কাজ: গড় ঘণ্টা' },
  { k: 'o_odays', label: 'অন্যান্য কাজ: দিন' },
  { k: 'o_oavg', label: 'অন্যান্য কাজ: গড় ঘণ্টা' },
];
const TIME: Field[] = [
  { k: 's_days', label: 'সোশ্যাল মিডিয়া: মোট দিন' },
  { k: 's_avg', label: 'সোশ্যাল মিডিয়া: গড় ঘণ্টা' },
  { k: 'sl_days', label: 'ঘুম: মোট দিন' },
  { k: 'sl_avg', label: 'ঘুম: গড় ঘণ্টা' },
];
const DIST: Field[] = [
  { k: 'd_lit', label: 'ইসলামী সাহিত্য' },
  { k: 'd_kishor', label: 'কিশোর পত্রিকা' },
  { k: 'd_yw', label: 'Y.W.' },
  { k: 'd_cs', label: 'ছাত্রসংবাদ' },
  { k: 'd_eng', label: 'ইংরেজি পত্রিকা' },
  { k: 'd_intro', label: 'পরিচিতি' },
  { k: 'd_routine', label: 'ক্লাস রুটিন' },
  { k: 'd_sticker', label: 'স্টিকার/কার্ড' },
  { k: 'd_gift', label: 'উপহার/মেসেজ/ই-মেইল', wide: true },
];
const GROWTH: Field[] = [
  { k: 'g_member', label: 'সদস্য' },
  { k: 'g_mcand', label: 'সদস্যপ্রার্থী' },
  { k: 'g_sathi', label: 'সাথী' },
  { k: 'g_scand', label: 'সাথীপ্রার্থী' },
  { k: 'g_kormi', label: 'কর্মী' },
  { k: 'g_som', label: 'সমর্থক' },
  { k: 'g_bondhu', label: 'বন্ধু' },
  { k: 'g_shuvo', label: 'শুভাকাঙ্ক্ষী' },
];
const BAIT: Field[] = [
  { k: 'b_date', label: 'পরিশোধের তারিখ', text: true },
  { k: 'b_welfare', label: 'ছাত্রকল্যাণ (টাকা)' },
  { k: 'b_personal', label: 'ব্যক্তিগত বৃদ্ধি (টাকা)' },
  { k: 'b_table', label: 'টেবিল ব্যাংক/কলসি (টাকা)' },
];
const MISC_AUTO: Field[] = [
  { k: 'm_self', label: 'আত্মসমালোচনা (দিন)' },
  { k: 'm_body', label: 'শরীরচর্চা (দিন)' },
  { k: 'm_paper', label: 'পত্রিকা পাঠ (দিন)' },
];
const MISC_MANUAL: Field[] = [
  { k: 'm_rel', label: 'আত্মীয়স্বজন (পুরুষ) যোগাযোগ (জন)', wide: true },
  { k: 'm_group', label: 'গ্রুপ দাওয়াতি কাজ (বার)' },
  { k: 'm_msg', label: 'দাওয়াতি মেসেজ/ই-মেইল (টি)' },
  { k: 'm_nonm', label: 'অমুসলিম বন্ধু যোগাযোগ (জন)', wide: true },
  { k: 'm_org', label: 'বন্ধুসংগঠনের সাথে যোগাযোগ (জন)', wide: true },
  { k: 'm_comp', label: 'কম্পিউটার শিক্ষা (দিন)' },
  { k: 'm_lang', label: 'ভাষা শিক্ষা (দিন)' },
  { k: 'm_other', label: 'দক্ষতা উন্নয়ন: অন্যান্য', text: true, wide: true },
  { k: 'm_show', label: 'নিজ উদ্যোগে দায়িত্বশীলকে রিপোর্ট দেখানো (বার)', wide: true },
  { k: 'm_showdate', label: 'রিপোর্ট দেখানোর তারিখ', text: true, wide: true },
];

/** মাসিক পরিকল্পনা — ছাপা বইয়ের "মাসিক পরিকল্পনা" পাতার সব ঘর */
export const PLAN_SECTIONS: Section[] = [
  { id: 'quran', title: 'কুরআন অধ্যয়ন', icon: 'quran', fields: QURAN },
  { id: 'hadis', title: 'হাদিস অধ্যয়ন', icon: 'hadis', fields: HADIS },
  { id: 'namaz', title: 'নামাজ', icon: 'namaz', fields: NAMAZ },
  { id: 'lit', title: 'সাহিত্য অধ্যয়ন', icon: 'pen', fields: LIT },
  { id: 'text', title: 'পাঠ্যপুস্তক ও ক্লাস', icon: 'cap', fields: TEXT },
  { id: 'contact', title: 'যোগাযোগ', icon: 'users', fields: CONTACT },
  { id: 'org', title: 'সাংগঠনিক দায়িত্ব পালন', icon: 'flag', fields: ORG },
  { id: 'time', title: 'সোশ্যাল মিডিয়া ও ঘুম', icon: 'clock', fields: TIME },
  { id: 'dist', title: 'বিতরণ', icon: 'send', fields: DIST },
  { id: 'growth', title: 'বৃদ্ধি', icon: 'trend', fields: GROWTH },
  { id: 'bait', title: 'বায়তুলমাল', icon: 'wallet', fields: BAIT },
  { id: 'misc', title: 'বিবিধ', icon: 'list', fields: [...MISC_AUTO, ...MISC_MANUAL] },
];

/**
 * একনজরে মাসিক রিপোর্টে যে ঘরগুলো দৈনিক রিপোর্ট থেকে হিসাব হয় না —
 * এগুলো মাস শেষে হাতে লিখতে হয়। key = অংশের id।
 */
export const EXTRA_FIELDS: Record<string, Field[]> = {
  quran: [QURAN[3], QURAN[4], QURAN[5]],
  hadis: [HADIS[2], HADIS[3], HADIS[4], HADIS[5]],
  lit: [LIT[3], LIT[4], LIT[5]],
  contact: [CONTACT[6], CONTACT[8], CONTACT[10]],
  dist: DIST,
  growth: GROWTH,
  bait: BAIT,
  misc: MISC_MANUAL,
};

/** বার্ষিক পরিকল্পনা — ছাপা বইয়ের "বার্ষিক পরিকল্পনা" পাতার সব ঘর, বইয়ের ক্রমে */
const GROWTH_ROWS: [string, string][] = [
  ['member', 'সদস্য'], ['mcand', 'সদস্যপ্রার্থী'], ['sathi', 'সাথী'], ['scand', 'সাথীপ্রার্থী'],
  ['kormi', 'কর্মী'], ['som', 'সমর্থক'], ['bondhu', 'বন্ধু'], ['shuvo', 'শুভাকাঙ্ক্ষী'],
];

export const YEAR_SECTIONS: Section[] = [
  {
    id: 'y_quran', title: 'কুরআন অধ্যয়ন', icon: 'quran', fields: [
      { k: 'y_q_sura', label: 'মোট সূরা' },
      { k: 'y_q_avg', label: 'প্রতিদিন গড়ে আয়াত' },
      { k: 'y_q_taf', label: 'তাফসির: আয়াত' },
      { k: 'y_q_tafbook', label: 'তাফসিরগ্রন্থ', text: true },
      { k: 'y_q_tafsura', label: 'সূরার নাম', text: true, wide: true },
      { k: 'y_q_dars', label: 'দারস প্রস্তুত: সংখ্যা' },
      { k: 'y_q_darssub', label: 'দারস: বিষয় ও আয়াতসমূহ', text: true, wide: true },
      { k: 'y_q_mem', label: 'মুখস্থ: বিষয়ভিত্তিক আয়াত (সংখ্যা)', wide: true },
      { k: 'y_q_memsura', label: 'মুখস্থ: অর্থসহ সূরা', text: true, wide: true },
      { k: 'y_q_sahih', label: 'কুরআন তিলাওয়াত সহিহ করার প্রচেষ্টা চলবে।', check: true, wide: true },
    ],
  },
  {
    id: 'y_hadis', title: 'হাদিস অধ্যয়ন', icon: 'hadis', fields: [
      { k: 'y_h_total', label: 'মোট হাদিস' },
      { k: 'y_h_avg', label: 'প্রতিদিন গড়ে' },
      { k: 'y_h_book', label: 'হাদিসগ্রন্থ ও বিষয়ের নাম', text: true, wide: true },
      { k: 'y_h_dars', label: 'দারস প্রস্তুত: সংখ্যা' },
      { k: 'y_h_darssub', label: 'দারস: বিষয় ও হাদিসসমূহ', text: true, wide: true },
      { k: 'y_h_mem', label: 'মুখস্থ: বিষয়ভিত্তিক হাদিস (সংখ্যা)', wide: true },
      { k: 'y_h_memsub', label: 'মুখস্থ: বিষয়', text: true, wide: true },
    ],
  },
  {
    id: 'y_namaz', title: 'নামাজ', icon: 'namaz', fields: [
      { k: 'y_n_jam', label: 'প্রতি ওয়াক্ত নামাজ জামায়াতে আদায় করা হবে, ইনশাআল্লাহ।', check: true, wide: true },
      { k: 'y_n_nafl', label: 'সপ্তাহে কিছু নফল ইবাদত (নফল নামাজ, নফল রোজা, আল্লাহর পথে অর্থ ব্যয় ইত্যাদি) করার প্রচেষ্টা চালানো হবে, ইনশাআল্লাহ।', check: true, wide: true },
    ],
  },
  {
    id: 'y_lit', title: 'সাহিত্য অধ্যয়ন', icon: 'pen', fields: [
      { k: 'y_l_books', label: 'বই সংখ্যা' },
      { k: 'y_l_avg', label: 'প্রতিদিন গড়ে পৃষ্ঠা' },
      { k: 'y_l_names', label: 'বইয়ের নাম', text: true, wide: true },
      { k: 'y_l_note', label: 'বই নোট (টি)' },
      { k: 'y_l_disc', label: 'আলোচনা নোট (টি)' },
      { k: 'y_l_notenames', label: 'বই নোট: নাম', text: true, wide: true },
    ],
  },
  {
    id: 'y_text', title: 'পাঠ্যপুস্তক ও ক্লাস', icon: 'cap', fields: [
      { k: 'y_t_avg', label: 'পাঠ্যপুস্তক: প্রতিদিন গড়ে ঘণ্টা', wide: true },
      { k: 'y_t_cls', label: 'ক্লাসে উপস্থিতি: প্রতিদিন (টি)', wide: true },
    ],
  },
  {
    id: 'y_contact', title: 'যোগাযোগ', icon: 'users', fields: [
      { k: 'y_c_total', label: 'মোট (জন)' },
      { k: 'y_c_month', label: 'প্রতি মাসে গড়ে (জন)' },
      { k: 'y_c_member', label: 'সদস্য' },
      { k: 'y_c_sathi', label: 'সাথী' },
      { k: 'y_c_kormi', label: 'কর্মী' },
      { k: 'y_c_som', label: 'সমর্থক' },
      { k: 'y_c_bondhu', label: 'বন্ধু' },
      { k: 'y_c_school', label: 'স্কুলছাত্র' },
      { k: 'y_c_medhabi', label: 'মেধাবী ছাত্র' },
      { k: 'y_c_shuvo', label: 'শুভাকাঙ্ক্ষী' },
      { k: 'y_c_teacher', label: 'শিক্ষক' },
      { k: 'y_c_vip', label: 'ভিআইপি' },
    ],
  },
  {
    id: 'y_time', title: 'সোশ্যাল মিডিয়া, ঘুম ও বিশ্রাম', icon: 'clock', fields: [
      { k: 'y_s_days', label: 'সোশ্যাল মিডিয়া: মোট দিন' },
      { k: 'y_s_avg', label: 'সোশ্যাল মিডিয়া: গড় ঘণ্টা' },
      { k: 'y_sl_days', label: 'ঘুম ও বিশ্রাম: মোট দিন' },
      { k: 'y_sl_avg', label: 'ঘুম ও বিশ্রাম: গড় ঘণ্টা' },
    ],
  },
  {
    id: 'y_dist', title: 'বিতরণ', icon: 'send', fields: [
      { k: 'y_d_lit', label: 'ইসলামি সাহিত্য' },
      { k: 'y_d_kishor', label: 'কিশোর পত্রিকা' },
      { k: 'y_d_yw', label: 'Y.W.' },
      { k: 'y_d_cs', label: 'ছাত্রসংবাদ' },
      { k: 'y_d_eng', label: 'ইংরেজি পত্রিকা' },
      { k: 'y_d_intro', label: 'পরিচিতি' },
      { k: 'y_d_routine', label: 'ক্লাস রুটিন' },
      { k: 'y_d_gift', label: 'উপহার' },
      { k: 'y_d_sticker', label: 'স্টিকার/কার্ড' },
      { k: 'y_d_audio', label: 'অডিও/সি.ডি.' },
      { k: 'y_d_newyear', label: 'নববর্ষ' },
      { k: 'y_d_other', label: 'অন্যান্য' },
    ],
  },
  {
    id: 'y_subs', title: 'গ্রাহক বৃদ্ধি করা হবে', icon: 'trend', fields: [
      { k: 'y_sub_cs', label: 'ছাত্রসংবাদ' },
      { k: 'y_sub_kishor', label: 'কিশোর পত্রিকা' },
      { k: 'y_sub_eng', label: 'ইংরেজি পত্রিকা' },
      { k: 'y_sub_yw', label: 'Y.W.' },
      { k: 'y_sub_other', label: 'অন্যান্য', text: true, wide: true },
    ],
  },
  {
    id: 'y_growth', title: 'বৃদ্ধি (মান · সংখ্যা · নাম)', icon: 'trend',
    fields: GROWTH_ROWS.flatMap(([k, label]): Field[] => [
      { k: 'y_g_' + k, label: label + ': সংখ্যা' },
      { k: 'y_g_' + k + '_names', label: label + ': নাম', text: true },
    ]),
  },
  {
    id: 'y_org', title: 'সাংগঠনিক দায়িত্ব পালন', icon: 'flag', fields: [
      { k: 'y_o_days', label: 'অন্যান্য সাংগঠনিক কাজ: প্রতি মাসে দিন', wide: true },
      { k: 'y_o_hours', label: 'অন্যান্য সাংগঠনিক কাজ: গড় ঘণ্টা', wide: true },
      { k: 'y_o_dawdays', label: 'দাওয়াতি কাজ: প্রতি মাসে দিন', wide: true },
      { k: 'y_o_daw', label: 'দাওয়াতি কাজ: গড় ঘণ্টা', wide: true },
    ],
  },
  {
    id: 'y_dawah', title: 'অন্যান্য দাওয়াতি কার্যক্রম', icon: 'users', fields: [
      { k: 'y_w_group', label: 'গ্রুপ দাওয়াতি কাজে অংশগ্রহণ (বার)', wide: true },
      { k: 'y_w_muh', label: 'মুহাররমা যোগাযোগ (জন)' },
      { k: 'y_w_nonm', label: 'অমুসলিম যোগাযোগ (জন)' },
      { k: 'y_w_readppl', label: 'বই পড়ানো হবে (জনকে)' },
      { k: 'y_w_readbooks', label: 'বই পড়ানো হবে (টি)' },
      { k: 'y_w_vip', label: 'ভিআইপি যোগাযোগ (জন)' },
      { k: 'y_w_org', label: 'বন্ধুসংগঠনের সাথে যোগাযোগ (জন)', wide: true },
      { k: 'y_w_msg', label: 'মোবাইল/মেসেজ/ই-মেইলে দাওয়াতি কাজ (বার)', wide: true },
      { k: 'y_w_som', label: 'বৃহত্তর সংগঠনের সমর্থক তৈরির চেষ্টা (জন)', wide: true },
    ],
  },
  {
    id: 'y_bait', title: 'বায়তুলমাল বৃদ্ধি', icon: 'wallet', fields: [
      { k: 'y_b_date', label: 'পরিশোধের তারিখ', text: true },
      { k: 'y_b_personal', label: 'ব্যক্তিগত বৃদ্ধি (টাকা)' },
      { k: 'y_b_welfare', label: 'ছাত্রকল্যাণ (টাকা)' },
      { k: 'y_b_table', label: 'টেবিল ব্যাংক/কলসি (টাকা)' },
    ],
  },
  {
    id: 'y_skill', title: 'দক্ষতা উন্নয়ন কার্যক্রম', icon: 'list', fields: [
      { k: 'y_k_comp', label: 'কম্পিউটার শিক্ষা', text: true },
      { k: 'y_k_lang', label: 'ভাষা শিক্ষা', text: true },
      { k: 'y_k_other', label: 'অন্যান্য', text: true, wide: true },
      { k: 'y_k_regular', label: 'শরীরচর্চা, আত্মসমালোচনা ও পত্রিকা পাঠ নিয়মিত করা হবে, ইনশাআল্লাহ।', check: true, wide: true },
    ],
  },
];

export const PROFILE_FIELDS: Field[] = [
  { k: 'name', label: 'নাম', text: true, wide: true },
  { k: 'rank', label: 'সাংগঠনিক মান', options: ['সমর্থক', 'কর্মী', 'সাথী', 'সদস্য'], wide: true },
  { k: 'branch', label: 'শাখা', text: true },
  { k: 'duty', label: 'দায়িত্ব', text: true },
  { k: 'cls', label: 'শ্রেণি', text: true },
  { k: 'year', label: 'বর্ষ', text: true },
  { k: 'dept', label: 'বিভাগ', text: true },
  { k: 'inst', label: 'শিক্ষাপ্রতিষ্ঠান', text: true, wide: true },
];
