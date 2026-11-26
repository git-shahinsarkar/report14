/**
 * সার্ভার (Supabase)।
 * Supabase ড্যাশবোর্ড → Project Settings → API থেকে এই দুটি মান বসান।
 * SUPABASE_URL ফাঁকা থাকলে অ্যাপ লগইন ছাড়াই চলে, আর লগইন পাতায় সেটি জানিয়ে দেয়।
 *
 * এখানে শুধু "publishable / anon" key বসবে। "secret / service_role" key কখনো নয়।
 */
export const SUPABASE_URL = 'https://nxbnoiqugbcfmmlldwxm.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_a2l7ISxmkGek6sYxQQX_Sg_j_9AENPk';

/**
 * Google Drive ব্যাকআপ। চালু থাকলে লগইনের সময় Drive-এর "অ্যাপের নিজের ফোল্ডার" অনুমতি চাওয়া হয়।
 * Google Cloud প্রজেক্টে Google Drive API চালু না থাকলে ব্যাকআপ হবে না (লগইন তবু হবে)।
 */
export const DRIVE_BACKUP = true;
