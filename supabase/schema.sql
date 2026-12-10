-- ব্যক্তিগত রিপোর্ট অ্যাপের সার্ভার।
-- Supabase ড্যাশবোর্ড → SQL Editor → New query-তে পুরোটা পেস্ট করে Run চাপুন।
-- বারবার চালালেও ক্ষতি নেই; আগের সংস্করণ চালানো থাকলে এটি তার ওপরেই হালনাগাদ করে।
--
-- নিরাপত্তার নিয়ম:
--  ১. প্রতিটি টেবিলে Row Level Security চালু; লগইন ছাড়া (anon) কিছুই দেখা বা করা যায় না।
--  ২. অ্যাপ সরাসরি শুধু নিজের সারি পড়তে ও মুছতে পারে। লেখার সব কাজ নিচের ফাংশন দিয়ে হয়,
--     যাতে কেউ নিজের কোড বদলাতে, অন্যের নামে পাঠাতে বা সিগনেচার জাল করতে না পারে।
--  ৩. ব্যবহারকারীর লেখা সব তথ্যের আকার ও ধরন সার্ভারেই যাচাই হয়।
--  ৪. কোড আন্দাজ করা ও স্প্যাম ঠেকাতে প্রতিটি কাজের ঘণ্টা/দিনপ্রতি সীমা আছে।

-- ---------- ০. সহায়ক: যাচাই ও সীমা ----------

-- jsonb-টি কি শুধু ছোট ছোট লেখার একটি সমতল তালিকা? (প্রোফাইলে অন্য কিছু ঢোকানো ঠেকায়)
create or replace function public.is_flat_text(j jsonb) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_typeof(j) = 'object'
     and (select count(*) from jsonb_object_keys(j)) <= 20
     and not exists (
       select 1 from jsonb_each(j) e
       where jsonb_typeof(e.value) <> 'string' or length(e.value #>> '{}') > 200 or length(e.key) > 30
     );
$$;

create table if not exists public.rate_log (
  user_id uuid not null,
  action text not null,
  at timestamptz not null default now()
);
create index if not exists rate_log_idx on public.rate_log (user_id, action, at);
alter table public.rate_log enable row level security;
revoke all on table public.rate_log from public, anon, authenticated;

-- একটি কাজ গোনে; সময়সীমার মধ্যে সীমা পেরোলে থামিয়ে দেয়
create or replace function public.rate_hit(p_action text, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  delete from rate_log r where r.user_id = auth.uid() and r.at < now() - interval '2 days';
  select count(*) into n from rate_log r where r.user_id = auth.uid() and r.action = p_action and r.at > now() - p_window;
  if n >= p_max then raise exception 'rate limit'; end if;
  insert into rate_log (user_id, action) values (auth.uid(), p_action);
end $$;
revoke execute on function public.rate_hit(text, int, interval) from public, anon, authenticated;
-- is_flat_text টেবিলের নিয়ম যাচাইয়ে লাগে, তাই লগইন করা ব্যবহারকারী চালাতে পারে (এটি শুধু হ্যাঁ/না বলে)
revoke execute on function public.is_flat_text(jsonb) from public, anon;
grant execute on function public.is_flat_text(jsonb) to authenticated;

-- ---------- ১. প্রোফাইল ও স্থায়ী পরিচয় কোড ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  code text unique not null,
  name text not null default '',
  info jsonb not null default '{}',
  sign_text text not null default '',
  sign_font text not null default '',
  created_at timestamptz not null default now()
);
alter table public.profiles drop constraint if exists profiles_info_check;
alter table public.profiles drop constraint if exists profiles_safe;
alter table public.profiles add constraint profiles_safe check (
  length(name) <= 80 and length(sign_text) <= 60 and length(sign_font) <= 60
  and octet_length(info::text) < 4000 and public.is_flat_text(info)
);
alter table public.profiles enable row level security;

drop policy if exists "profiles: own read" on public.profiles;
create policy "profiles: own read" on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists "profiles: own update" on public.profiles;
create policy "profiles: own update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- কোড (code) কেউ বদলাতে পারবে না: শুধু এই কলামগুলো লেখা যায়
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (name, info, sign_text, sign_font) on public.profiles to authenticated;

-- প্রথম লগইনে প্রোফাইল ও স্থায়ী কোড তৈরি করে; পরে একই কোড ফেরত দেয়
create or replace function public.ensure_profile() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c text;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw bytea;
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  select p.code into c from profiles p where p.id = auth.uid();
  if c is not null then return c; end if;
  loop
    -- নিরাপদ এলোমেলো সংখ্যা (আন্দাজ করা যায় না)
    raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    c := '';
    for i in 0..9 loop
      c := c || substr(alphabet, 1 + (get_byte(raw, i) % 32), 1);
    end loop;
    c := substr(c, 1, 5) || '-' || substr(c, 6, 5);
    begin
      insert into profiles (id, code) values (auth.uid(), c);
      return c;
    exception when unique_violation then
      select p.code into c from profiles p where p.id = auth.uid();
      if c is not null then return c; end if;
    end;
  end loop;
end $$;

-- পরিচয় কোড দিয়ে কাউকে খোঁজা: শুধু নাম, মান, দায়িত্ব ও শাখা দেখায়। ঘণ্টায় ৩০ বার।
create or replace function public.profile_by_code(p_code text)
returns table (id uuid, code text, name text, rank text, duty text, branch text)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform rate_hit('find', 30, interval '1 hour');
  return query
    select p.id, p.code, p.name, p.info->>'rank', p.info->>'duty', p.info->>'branch'
    from profiles p where p.code = upper(trim(left(coalesce(p_code, ''), 20)));
end $$;

-- ---------- ২. সাংগঠনিক কাঠামো: দায়িত্বশীল ↔ জনশক্তি ----------
create table if not exists public.links (
  leader uuid not null references auth.users on delete cascade,
  member uuid not null references auth.users on delete cascade,
  level text not null check (level in ('central', 'branch', 'thana', 'ward', 'sub')),
  unit text not null default '' check (length(unit) <= 80),
  created_at timestamptz not null default now(),
  primary key (leader, member),
  check (leader <> member)
);
create index if not exists links_member on public.links (member);
alter table public.links enable row level security;

drop policy if exists "links: both read" on public.links;
create policy "links: both read" on public.links for select to authenticated using (leader = auth.uid() or member = auth.uid());
drop policy if exists "links: both remove" on public.links;
create policy "links: both remove" on public.links for delete to authenticated using (leader = auth.uid() or member = auth.uid());
revoke all on table public.links from public, anon, authenticated;
grant select, delete on table public.links to authenticated;

-- জনশক্তি যোগ করার অস্থায়ী কোড (২৪ ঘণ্টা চলে)
create table if not exists public.invites (
  code text primary key,
  leader uuid not null references auth.users on delete cascade,
  level text not null check (level in ('central', 'branch', 'thana', 'ward', 'sub')),
  unit text not null default '' check (length(unit) <= 80),
  expires_at timestamptz not null
);
alter table public.invites enable row level security;
drop policy if exists "invites: own read" on public.invites;
create policy "invites: own read" on public.invites for select to authenticated using (leader = auth.uid());
drop policy if exists "invites: own remove" on public.invites;
create policy "invites: own remove" on public.invites for delete to authenticated using (leader = auth.uid());
revoke all on table public.invites from public, anon, authenticated;
grant select, delete on table public.invites to authenticated;

-- দিনে সর্বোচ্চ ২০টি কোড
create or replace function public.create_invite(p_level text, p_unit text)
returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c text;
  e timestamptz := now() + interval '24 hours';
  raw bytea;
begin
  perform rate_hit('invite', 20, interval '1 day');
  if p_level is null or p_level not in ('central', 'branch', 'thana', 'ward', 'sub') then raise exception 'bad input'; end if;
  -- পুরনো ও আগের কোড মুছে যায়: একজনের একসময়ে একটিই কোড
  delete from invites i where i.leader = auth.uid() or i.expires_at < now();
  loop
    raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    c := lpad((((get_byte(raw, 0)::bigint << 24) + (get_byte(raw, 1) << 16) + (get_byte(raw, 2) << 8) + get_byte(raw, 3)) % 100000000)::text, 8, '0');
    begin
      insert into invites (code, leader, level, unit, expires_at) values (c, auth.uid(), p_level, left(coalesce(p_unit, ''), 80), e);
      exit;
    exception when unique_violation then
      -- অন্য কারও সঙ্গে মিলে গেলে নতুন কোড
    end;
  end loop;
  return query select c, e;
end $$;

-- অস্থায়ী কোড লিখে দায়িত্বশীলের সঙ্গে যুক্ত হওয়া।
-- ভুল কোডে ত্রুটি না ছুড়ে {"ok": false} দেয়, যাতে চেষ্টাটি গোনা থাকে: ঘণ্টায় ৮ বারের বেশি চেষ্টা করা যায় না,
-- ফলে কোড আন্দাজ করে কারও জনশক্তি হয়ে যাওয়া যায় না।
drop function if exists public.join_invite(text);
create function public.join_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  inv invites%rowtype;
  who text;
begin
  perform rate_hit('join', 8, interval '1 hour');
  select * into inv from invites i where i.code = regexp_replace(left(coalesce(p_code, ''), 20), '\D', '', 'g') and i.expires_at > now();
  if not found then return jsonb_build_object('ok', false, 'why', 'invalid'); end if;
  if inv.leader = auth.uid() then return jsonb_build_object('ok', false, 'why', 'own'); end if;
  if (select count(*) from links l where l.member = auth.uid()) >= 10 then return jsonb_build_object('ok', false, 'why', 'full'); end if;
  insert into links (leader, member, level, unit) values (inv.leader, auth.uid(), inv.level, inv.unit)
  on conflict (leader, member) do update set level = excluded.level, unit = excluded.unit;
  select p.name into who from profiles p where p.id = inv.leader;
  return jsonb_build_object('ok', true, 'name', coalesce(who, ''));
end $$;

-- আমার দায়িত্বশীল ও আমার জনশক্তি। জনশক্তির পুরো প্রোফাইল দায়িত্বশীল দেখতে পান;
-- জনশক্তি দায়িত্বশীলের শুধু নাম, মান, দায়িত্ব ও শাখা দেখেন।
create or replace function public.my_people()
returns table (role text, id uuid, code text, name text, info jsonb, level text, unit text, since timestamptz)
language sql security definer stable set search_path = public, pg_temp as $$
  select 'leader', p.id, p.code, p.name,
         jsonb_strip_nulls(jsonb_build_object('rank', p.info->'rank', 'duty', p.info->'duty', 'branch', p.info->'branch')),
         l.level, l.unit, l.created_at
  from links l join profiles p on p.id = l.leader where l.member = auth.uid()
  union all
  select 'member', p.id, p.code, p.name, p.info, l.level, l.unit, l.created_at
  from links l join profiles p on p.id = l.member where l.leader = auth.uid()
  order by 8;
$$;

-- ---------- ৩. রিপোর্ট পাঠানো ও দূর থেকে সিগনেচার ----------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references auth.users on delete cascade,
  recipient uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('table', 'summary')),
  ym text not null check (ym ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  sender_info jsonb not null default '{}',
  recipient_info jsonb not null default '{}',
  payload jsonb,
  sent_at timestamptz not null default now(),
  signed_at timestamptz,
  sign_date text,
  sign_text text,
  sign_font text,
  advice text,
  signer_info jsonb,
  delivered boolean not null default false,
  unique (sender, recipient, kind, ym),
  check (sender <> recipient),
  check (payload is null or octet_length(payload::text) < 60000)
);
create index if not exists reports_recipient on public.reports (recipient, sent_at desc);
alter table public.reports enable row level security;

drop policy if exists "reports: both read" on public.reports;
create policy "reports: both read" on public.reports for select to authenticated using (sender = auth.uid() or recipient = auth.uid());
drop policy if exists "reports: both remove" on public.reports;
create policy "reports: both remove" on public.reports for delete to authenticated using (sender = auth.uid() or recipient = auth.uid());
revoke all on table public.reports from public, anon, authenticated;
grant select, delete on table public.reports to authenticated;

-- রিপোর্ট পাঠানো (দিনে সর্বোচ্চ ৪০টি)। একই মাসের একই রিপোর্ট আবার পাঠালে আগেরটি বদলে যায়;
-- সিগনেচার হয়ে গেলে আর বদলায় না। প্রেরক ও প্রাপকের নাম সার্ভার নিজে বসায়, তাই অন্যের নামে পাঠানো যায় না।
create or replace function public.send_report(p_recipient uuid, p_kind text, p_ym text, p_payload jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  rid uuid;
  me jsonb;
  them jsonb;
begin
  perform rate_hit('send', 40, interval '1 day');
  if p_recipient is null or p_recipient = auth.uid() then raise exception 'self'; end if;
  if p_kind is null or p_kind not in ('table', 'summary') or p_ym is null or p_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'bad input'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or jsonb_typeof(p_payload->'days') is distinct from 'object' or jsonb_typeof(p_payload->'extra') is distinct from 'object'
     or octet_length(p_payload::text) >= 60000 then
    raise exception 'bad input';
  end if;
  select jsonb_build_object('code', p.code, 'name', p.name) || jsonb_strip_nulls(jsonb_build_object('rank', p.info->'rank', 'duty', p.info->'duty', 'branch', p.info->'branch'))
    into me from profiles p where p.id = auth.uid();
  select jsonb_build_object('code', p.code, 'name', p.name) || jsonb_strip_nulls(jsonb_build_object('rank', p.info->'rank', 'duty', p.info->'duty', 'branch', p.info->'branch'))
    into them from profiles p where p.id = p_recipient;
  if me is null or them is null then raise exception 'no profile'; end if;
  if exists (select 1 from reports r where r.sender = auth.uid() and r.recipient = p_recipient and r.kind = p_kind and r.ym = p_ym and r.signed_at is not null) then
    raise exception 'already signed';
  end if;
  -- একজনের ইনবক্সে সিগনেচার-বাকি রিপোর্ট ৫০০-র বেশি জমতে দেওয়া হয় না
  if (select count(*) from reports r where r.recipient = p_recipient and r.signed_at is null) >= 500 then raise exception 'inbox full'; end if;
  -- জায়গা বাঁচাতে এক বছরের বেশি পুরনো নিজের রিপোর্ট মুছে যায়
  delete from reports r where r.sender = auth.uid() and r.sent_at < now() - interval '400 days';
  insert into reports (sender, recipient, kind, ym, sender_info, recipient_info, payload)
  values (auth.uid(), p_recipient, p_kind, p_ym, me, them, jsonb_build_object('days', p_payload->'days', 'extra', p_payload->'extra'))
  on conflict (sender, recipient, kind, ym) do update
    set payload = excluded.payload, sender_info = excluded.sender_info, recipient_info = excluded.recipient_info, sent_at = now()
  returning id into rid;
  return rid;
end $$;

-- প্রাপক সিগনেচার দেন। সিগনেচার ও নাম সার্ভার প্রাপকের নিজের প্রোফাইল থেকে বসায় (জাল করা যায় না)।
-- সিগনেচারের পর রিপোর্টের ভারী অংশ (payload) মুছে যায়।
create or replace function public.sign_report(p_id uuid, p_date text, p_advice text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me profiles%rowtype;
begin
  perform rate_hit('sign', 300, interval '1 day');
  if p_date is null or p_date !~ '^\d{4}-\d{2}-\d{2}$' or abs(p_date::date - current_date) > 2 then raise exception 'bad input'; end if;
  select * into me from profiles p where p.id = auth.uid();
  if not found or me.sign_text = '' then raise exception 'no signature'; end if;
  update reports r
    set signed_at = now(), sign_date = p_date, sign_text = me.sign_text, sign_font = me.sign_font,
        advice = nullif(left(coalesce(p_advice, ''), 200), ''),
        signer_info = (me.info - 'phone' - 'photo') || jsonb_build_object('code', me.code, 'name', me.name),
        payload = null
  where r.id = p_id and r.recipient = auth.uid() and r.signed_at is null;
  if not found then raise exception 'not found'; end if;
end $$;

-- প্রেরকের ফোনে সিগনেচার পৌঁছে গেলে চিহ্ন দিয়ে রাখা
create or replace function public.mark_delivered(p_ids uuid[]) returns void
language sql security definer set search_path = public, pg_temp as $$
  update reports r set delivered = true where r.id = any (p_ids) and r.sender = auth.uid() and r.signed_at is not null;
$$;

-- ফাংশনগুলো শুধু লগইন করা ব্যবহারকারী চালাতে পারবে
revoke execute on function public.ensure_profile(), public.profile_by_code(text), public.create_invite(text, text), public.join_invite(text),
  public.my_people(), public.send_report(uuid, text, text, jsonb), public.sign_report(uuid, text, text), public.mark_delivered(uuid[]) from public, anon;
grant execute on function public.ensure_profile(), public.profile_by_code(text), public.create_invite(text, text), public.join_invite(text),
  public.my_people(), public.send_report(uuid, text, text, jsonb), public.sign_report(uuid, text, text), public.mark_delivered(uuid[]) to authenticated;

-- =====================================================================
-- ---------- ৪. দূর থেকে নিয়ন্ত্রণ: শপ মেনু ও অ্যাপ খোলার প্রোমো ----------
-- কোড না বদলে Supabase-এর Table Editor (পরে ড্যাশবোর্ড) থেকে এগুলো বদলালেই অ্যাপ বদলে যায়।
-- =====================================================================

-- শপের অ্যাডমিন: এখানে যাঁর user id থাকবে তিনিই পণ্য, প্রোমো, সেটিং ও অর্ডার সামলাতে পারবেন।
-- নিজেকে যোগ করতে: insert into public.shop_admins (user_id) select id from auth.users where email = 'আপনার@gmail.com';
create table if not exists public.shop_admins (
  user_id uuid primary key references auth.users on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.shop_admins enable row level security;
revoke all on table public.shop_admins from public, anon, authenticated;

create or replace function public.is_shop_admin() returns boolean
language sql security definer stable set search_path = public, pg_temp as $$
  select auth.uid() is not null and exists (select 1 from shop_admins a where a.user_id = auth.uid());
$$;
revoke execute on function public.is_shop_admin() from public;
grant execute on function public.is_shop_admin() to anon, authenticated;

-- লেখাটি কি শুধু https:// ঠিকানা? (ছবি ও লিংকে javascript: বা অন্য কিছু ঢোকানো ঠেকায়)
create or replace function public.is_https(t text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select t ~ '^https://[^\s"''<>]+$' and length(t) <= 600;
$$;
create or replace function public.is_https_list(a text[]) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(array_length(a, 1), 0) <= 8 and coalesce(bool_and(public.is_https(x)), true) from unnest(a) x;
$$;
grant execute on function public.is_https(text), public.is_https_list(text[]) to anon, authenticated;

-- অ্যাপের সেটিং: একটিই সারি (id = 1)
create table if not exists public.app_config (
  id int primary key default 1 check (id = 1),
  shop_tab boolean not null default false,          -- true হলে "পরিকল্পনা"-র জায়গায় "শপ" মেনু
  shop_title text not null default 'শপ',
  delivery_inside int not null default 70,           -- ঢাকার ভেতরে ডেলিভারি চার্জ (টাকা)
  delivery_outside int not null default 130,         -- ঢাকার বাইরে
  free_delivery_over int not null default 0,         -- এত টাকার বেশি অর্ডারে ডেলিভারি ফ্রি (০ = নেই)
  support_phone text not null default '',
  support_whatsapp text not null default '',
  shop_notice text not null default '',              -- শপের ওপরে ছোট ঘোষণা (ফাঁকা = দেখাবে না)
  updated_at timestamptz not null default now(),
  check (length(shop_title) between 1 and 20 and length(shop_notice) <= 200 and length(support_phone) <= 20 and length(support_whatsapp) <= 20),
  check (delivery_inside between 0 and 5000 and delivery_outside between 0 and 5000 and free_delivery_over between 0 and 10000000)
);
insert into public.app_config (id) values (1) on conflict (id) do nothing;
alter table public.app_config enable row level security;
drop policy if exists "config: everyone read" on public.app_config;
create policy "config: everyone read" on public.app_config for select to anon, authenticated using (true);
drop policy if exists "config: admin write" on public.app_config;
create policy "config: admin write" on public.app_config for update to authenticated using (public.is_shop_admin()) with check (public.is_shop_admin());
revoke all on table public.app_config from public, anon, authenticated;
grant select on table public.app_config to anon, authenticated;
grant update on table public.app_config to authenticated;

-- অ্যাপ খোলার সময় পুরো পর্দা জুড়ে ছবি। চাপ দিলে: none কিছু না, shop শপ, product একটি পণ্য (target = পণ্যের id),
-- category একটি ক্যাটাগরি (target = ক্যাটাগরির id), url অ্যাপের ভেতরের ব্রাউজারে ওয়েবসাইট (target = https://...)
create table if not exists public.promos (
  id uuid primary key default gen_random_uuid(),
  image_url text not null check (public.is_https(image_url)),
  action text not null default 'shop' check (action in ('none', 'shop', 'product', 'category', 'url')),
  target text not null default '',
  show_mode text not null default 'daily' check (show_mode in ('once', 'daily', 'always')),  -- একবারই / দিনে একবার / প্রতিবার খুললে
  active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  priority int not null default 0,
  created_at timestamptz not null default now(),
  check (length(target) <= 600),
  check (action <> 'url' or public.is_https(target)),
  check (action not in ('product', 'category') or target ~ '^[0-9a-f-]{36}$')
);
alter table public.promos enable row level security;
drop policy if exists "promos: live read" on public.promos;
create policy "promos: live read" on public.promos for select to anon, authenticated
  using ((active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())) or public.is_shop_admin());
drop policy if exists "promos: admin write" on public.promos;
create policy "promos: admin write" on public.promos for all to authenticated using (public.is_shop_admin()) with check (public.is_shop_admin());
revoke all on table public.promos from public, anon, authenticated;
grant select on table public.promos to anon, authenticated;
grant insert, update, delete on table public.promos to authenticated;

-- =====================================================================
-- ---------- ৫. শপ: ক্যাটাগরি, পণ্য, অর্ডার ----------
-- দাম, স্টক ও ডেলিভারি চার্জ সবসময় সার্ভার নিজে হিসাব করে; অ্যাপ থেকে পাঠানো দাম কখনো নেওয়া হয় না।
-- =====================================================================
create extension if not exists pg_trgm with schema extensions;

create table if not exists public.shop_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 60),
  image_url text check (image_url is null or public.is_https(image_url)),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.shop_products (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 160),
  description text not null default '' check (length(description) <= 5000),
  price numeric(12, 2) not null check (price > 0 and price < 10000000),
  compare_price numeric(12, 2) check (compare_price is null or (compare_price > 0 and compare_price < 10000000)),
  images text[] not null default '{}' check (public.is_https_list(images)),
  category_id uuid references public.shop_categories on delete set null,
  stock int not null default 0 check (stock between 0 and 1000000),
  active boolean not null default true,
  featured boolean not null default false,
  tags text[] not null default '{}' check (coalesce(array_length(tags, 1), 0) <= 20),
  sold int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shop_products_cat on public.shop_products (category_id) where active;
create index if not exists shop_products_new on public.shop_products (created_at desc) where active;
create index if not exists shop_products_title_trgm on public.shop_products using gin (title extensions.gin_trgm_ops);

alter table public.shop_categories enable row level security;
alter table public.shop_products enable row level security;
drop policy if exists "categories: live read" on public.shop_categories;
create policy "categories: live read" on public.shop_categories for select to anon, authenticated using (active or public.is_shop_admin());
drop policy if exists "categories: admin write" on public.shop_categories;
create policy "categories: admin write" on public.shop_categories for all to authenticated using (public.is_shop_admin()) with check (public.is_shop_admin());
drop policy if exists "products: live read" on public.shop_products;
create policy "products: live read" on public.shop_products for select to anon, authenticated using (active or public.is_shop_admin());
drop policy if exists "products: admin write" on public.shop_products;
create policy "products: admin write" on public.shop_products for all to authenticated using (public.is_shop_admin()) with check (public.is_shop_admin());
revoke all on table public.shop_categories, public.shop_products from public, anon, authenticated;
grant select on table public.shop_categories, public.shop_products to anon, authenticated;
grant insert, update, delete on table public.shop_categories, public.shop_products to authenticated;

-- অর্ডার। সাধারণ ব্যবহারকারী শুধু নিজের অর্ডার দেখতে পারেন; তৈরি ও বাতিল শুধু নিচের ফাংশন দিয়ে।
create table if not exists public.shop_orders (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  user_id uuid references auth.users on delete set null,
  name text not null,
  phone text not null,
  address text not null,
  city text not null default '',
  area text not null check (area in ('inside', 'outside')),
  note text not null default '',
  payment text not null default 'cod' check (payment in ('cod')),
  subtotal numeric(12, 2) not null,
  delivery numeric(12, 2) not null,
  total numeric(12, 2) not null,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled')),
  history jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shop_orders_user on public.shop_orders (user_id, created_at desc);

create table if not exists public.shop_order_items (
  id bigserial primary key,
  order_id uuid not null references public.shop_orders on delete cascade,
  product_id uuid references public.shop_products on delete set null,
  title text not null,
  image text,
  price numeric(12, 2) not null,
  qty int not null check (qty between 1 and 20)
);
create index if not exists shop_order_items_order on public.shop_order_items (order_id);

alter table public.shop_orders enable row level security;
alter table public.shop_order_items enable row level security;
drop policy if exists "orders: own read" on public.shop_orders;
create policy "orders: own read" on public.shop_orders for select to authenticated using (user_id = auth.uid() or public.is_shop_admin());
drop policy if exists "order items: own read" on public.shop_order_items;
create policy "order items: own read" on public.shop_order_items for select to authenticated
  using (exists (select 1 from shop_orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_shop_admin())));
revoke all on table public.shop_orders, public.shop_order_items from public, anon, authenticated;
grant select on table public.shop_orders, public.shop_order_items to authenticated;

-- পণ্য খোঁজা ও ছাঁকা (RLS মেনেই চলে, তাই বন্ধ পণ্য আসে না)
-- p_sort: new নতুন, low দাম কম→বেশি, high দাম বেশি→কম, popular বেশি বিক্রি, discount বেশি ছাড়
create or replace function public.shop_search(
  p_q text default '', p_cat uuid default null, p_min numeric default null, p_max numeric default null,
  p_sort text default 'new', p_in_stock boolean default false, p_featured boolean default false,
  p_limit int default 20, p_offset int default 0
) returns setof public.shop_products
language sql stable security invoker set search_path = public, pg_temp as $$
  select p.* from shop_products p
  left join shop_categories c on c.id = p.category_id
  where p.active
    and (p_cat is null or p.category_id = p_cat)
    and (p_min is null or p.price >= p_min)
    and (p_max is null or p.price <= p_max)
    and (not p_in_stock or p.stock > 0)
    and (not p_featured or p.featured)
    and (coalesce(btrim(p_q), '') = ''
         or p.title ilike '%' || replace(replace(replace(left(btrim(p_q), 60), '\', '\\'), '%', '\%'), '_', '\_') || '%'
         or c.name ilike '%' || replace(replace(replace(left(btrim(p_q), 60), '\', '\\'), '%', '\%'), '_', '\_') || '%'
         or exists (select 1 from unnest(p.tags) t where t ilike '%' || replace(replace(replace(left(btrim(p_q), 60), '\', '\\'), '%', '\%'), '_', '\_') || '%'))
  order by
    case when p_sort = 'low' then p.price end asc,
    case when p_sort = 'high' then p.price end desc,
    case when p_sort = 'popular' then p.sold end desc,
    case when p_sort = 'discount' then coalesce(p.compare_price - p.price, 0) / p.price end desc,
    p.stock > 0 desc, p.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 40) offset least(greatest(coalesce(p_offset, 0), 0), 2000);
$$;
revoke execute on function public.shop_search(text, uuid, numeric, numeric, text, boolean, boolean, int, int) from public;
grant execute on function public.shop_search(text, uuid, numeric, numeric, text, boolean, boolean, int, int) to anon, authenticated;

-- অর্ডার দেওয়া। p_items = [{"id": "<পণ্যের id>", "qty": 2}, ...]
-- দাম, স্টক ও ডেলিভারি চার্জ সার্ভার নিজে নেয়; স্টক একসাথে কমে, তাই একই জিনিস দুজনে শেষটা কিনতে পারে না।
create or replace function public.place_order(
  p_items jsonb, p_name text, p_phone text, p_address text, p_city text, p_area text, p_note text
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg app_config%rowtype;
  it record;
  prod shop_products%rowtype;
  sub numeric(12, 2) := 0;
  fee numeric(12, 2);
  oid uuid;
  ocode text;
  n int;
  v_phone text := regexp_replace(regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g'), '^(\+?880)', '0');
begin
  perform rate_hit('order', 10, interval '1 day');
  -- ফোন নম্বর বাংলাদেশি মোবাইল (+880 বা 880 দিয়ে শুরু হলে ছেঁটে নেওয়া হয়)
  if v_phone !~ '^01[3-9][0-9]{8}$' then raise exception 'bad phone'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80
     or length(btrim(coalesce(p_address, ''))) not between 5 and 300
     or length(coalesce(p_city, '')) > 60 or length(coalesce(p_note, '')) > 300
     or p_area is null or p_area not in ('inside', 'outside') then
    raise exception 'bad input';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then raise exception 'bad input'; end if;
  -- একসাথে খোলা (নিশ্চিত হওয়ার অপেক্ষায়) অর্ডার ৫টির বেশি নয়
  select count(*) into n from shop_orders o where o.user_id = auth.uid() and o.status = 'pending';
  if n >= 5 then raise exception 'too many open'; end if;

  select * into cfg from app_config where id = 1;
  loop
    ocode := 'HS' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from shop_orders o where o.code = ocode);
  end loop;
  insert into shop_orders (code, user_id, name, phone, address, city, area, note, subtotal, delivery, total, history)
  values (ocode, auth.uid(), btrim(p_name), v_phone, btrim(p_address), btrim(coalesce(p_city, '')), p_area, btrim(coalesce(p_note, '')), 0, 0, 0,
          jsonb_build_array(jsonb_build_object('s', 'pending', 'at', now())))
  returning id into oid;

  for it in
    select (e->>'id')::uuid as pid, sum((e->>'qty')::int) as qty
    from jsonb_array_elements(p_items) e
    where jsonb_typeof(e) = 'object' and (e->>'id') ~ '^[0-9a-f-]{36}$' and (e->>'qty') ~ '^[0-9]{1,2}$'
    group by 1
  loop
    if it.qty < 1 or it.qty > 20 then raise exception 'bad qty'; end if;
    select * into prod from shop_products p where p.id = it.pid and p.active for update;
    if not found then raise exception 'unavailable'; end if;
    if prod.stock < it.qty then raise exception 'out of stock'; end if;
    update shop_products set stock = stock - it.qty, sold = sold + it.qty where id = prod.id;
    insert into shop_order_items (order_id, product_id, title, image, price, qty)
    values (oid, prod.id, prod.title, prod.images[1], prod.price, it.qty);
    sub := sub + prod.price * it.qty;
  end loop;
  if sub = 0 then raise exception 'bad input'; end if;

  fee := case when p_area = 'inside' then cfg.delivery_inside else cfg.delivery_outside end;
  if cfg.free_delivery_over > 0 and sub >= cfg.free_delivery_over then fee := 0; end if;
  update shop_orders set subtotal = sub, delivery = fee, total = sub + fee where id = oid;
  return ocode;
end $$;

-- নিজের অর্ডার বাতিল (শুধু নিশ্চিত হওয়ার আগে); স্টক ফেরত যায়
create or replace function public.cancel_order(p_code text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o shop_orders%rowtype;
begin
  perform rate_hit('cancel', 20, interval '1 day');
  select * into o from shop_orders where code = upper(btrim(coalesce(p_code, ''))) and user_id = auth.uid() for update;
  if not found then raise exception 'not found'; end if;
  if o.status <> 'pending' then raise exception 'not cancellable'; end if;
  update shop_products p set stock = p.stock + i.qty, sold = greatest(p.sold - i.qty, 0)
    from shop_order_items i where i.order_id = o.id and p.id = i.product_id;
  update shop_orders set status = 'cancelled', updated_at = now(),
    history = history || jsonb_build_array(jsonb_build_object('s', 'cancelled', 'at', now(), 'by', 'customer'))
  where id = o.id;
end $$;

-- অর্ডার কোড ও ফোন নম্বর মিললে অবস্থা দেখায় (ঠিকানা বা নাম নয়)। ঘণ্টায় ২০ বার।
create or replace function public.track_order(p_code text, p_phone text)
returns table (code text, status text, history jsonb, total numeric, items int, created_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_phone text := regexp_replace(regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g'), '^(\+?880)', '0');
begin
  perform rate_hit('track', 20, interval '1 hour');
  return query
    select o.code, o.status, o.history, o.total, (select coalesce(sum(i.qty), 0)::int from shop_order_items i where i.order_id = o.id), o.created_at
    from shop_orders o where o.code = upper(btrim(coalesce(p_code, ''))) and o.phone = v_phone;
end $$;

-- অ্যাডমিন (ভবিষ্যতের ড্যাশবোর্ড): অর্ডারের অবস্থা বদলানো; বাতিল করলে স্টক ফেরত যায়
create or replace function public.admin_set_order_status(p_code text, p_status text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o shop_orders%rowtype;
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  if p_status not in ('pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled') then raise exception 'bad input'; end if;
  select * into o from shop_orders where code = p_code for update;
  if not found then raise exception 'not found'; end if;
  if o.status = 'cancelled' then raise exception 'already cancelled'; end if;
  if p_status = 'cancelled' then
    update shop_products p set stock = p.stock + i.qty, sold = greatest(p.sold - i.qty, 0)
      from shop_order_items i where i.order_id = o.id and p.id = i.product_id;
  end if;
  update shop_orders set status = p_status, updated_at = now(),
    history = history || jsonb_build_array(jsonb_build_object('s', p_status, 'at', now(), 'by', 'shop'))
  where id = o.id;
end $$;

revoke execute on function public.place_order(jsonb, text, text, text, text, text, text), public.cancel_order(text),
  public.track_order(text, text), public.admin_set_order_status(text, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text, text, text, text, text), public.cancel_order(text),
  public.track_order(text, text), public.admin_set_order_status(text, text) to authenticated;

-- পণ্যের ছবির জন্য পাবলিক বাকেট "shop": সবাই দেখতে পারে, শুধু অ্যাডমিন তুলতে/মুছতে পারেন
insert into storage.buckets (id, name, public) values ('shop', 'shop', true) on conflict (id) do nothing;
drop policy if exists "shop images: admin write" on storage.objects;
create policy "shop images: admin write" on storage.objects for all to authenticated
  using (bucket_id = 'shop' and public.is_shop_admin()) with check (bucket_id = 'shop' and public.is_shop_admin());

-- =====================================================================
-- ---------- ৬. ড্যাশবোর্ডের জন্য: ডোনেশন, পুশ নোটিফিকেশন, পরিসংখ্যান ----------
-- shahinsarkar.com/admin → "ব্যক্তিগত রিপোর্ট" প্রোফাইল থেকে এগুলো চালানো হয় (শুধু shop_admins)।
-- =====================================================================

-- প্রোমো ও পুশে চাপ দিলে ডোনেশন পাতায় নেওয়ার ব্যবস্থা
alter table public.promos drop constraint if exists promos_action_check;
alter table public.promos add constraint promos_action_check check (action in ('none', 'shop', 'product', 'category', 'url', 'donate'));

-- ডোনেশনের পেমেন্ট মাধ্যমের তালিকা ঠিক আছে কি না: শুধু জানা ধরন ও ঘর, ছোট লেখা, কোনো HTML নয়
create or replace function public.donation_methods_ok(m jsonb) returns boolean
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  e jsonb;
  k text;
  v jsonb;
begin
  if m is null or jsonb_typeof(m) <> 'array' or jsonb_array_length(m) > 12 then return false; end if;
  for e in select x from jsonb_array_elements(m) x loop
    if jsonb_typeof(e) <> 'object' then return false; end if;
    if coalesce(e->>'type', '') not in ('bank', 'bkash_merchant', 'bkash_personal', 'nagad', 'rocket') then return false; end if;
    for k, v in select * from jsonb_each(e) loop
      if k not in ('id', 'type', 'enabled', 'label', 'number', 'name', 'bank', 'branch', 'routing', 'note') then return false; end if;
      if k = 'enabled' then
        if jsonb_typeof(v) <> 'boolean' then return false; end if;
      elsif jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 200 or (v #>> '{}') ~ '[<>]' then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end $$;
grant execute on function public.donation_methods_ok(jsonb) to anon, authenticated;

-- ডোনেশন পাতা (একটিই সারি)। অ্যাপের প্রোফাইল পাতার ওপরে ডানে "ডোনেট" বোতাম এটি খোলে।
create table if not exists public.donation (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  title text not null default 'আপনার একটু সহযোগিতা অনেক বড় কাজে লাগে',
  body text not null default '',
  button text not null default 'ডোনেট করুন',
  thanks text not null default 'আপনার সহযোগিতার জন্য আন্তরিক ধন্যবাদ। আল্লাহ আপনাকে উত্তম প্রতিদান দিন।',
  image_url text,
  methods jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  check (length(title) between 1 and 120 and length(body) <= 4000 and length(button) between 1 and 30 and length(thanks) <= 300),
  check (image_url is null or public.is_https(image_url)),
  check (public.donation_methods_ok(methods))
);
insert into public.donation (id) values (1) on conflict (id) do nothing;
alter table public.donation enable row level security;
drop policy if exists "donation: everyone read" on public.donation;
create policy "donation: everyone read" on public.donation for select to anon, authenticated using (true);
drop policy if exists "donation: admin write" on public.donation;
create policy "donation: admin write" on public.donation for update to authenticated using (public.is_shop_admin()) with check (public.is_shop_admin());
revoke all on table public.donation from public, anon, authenticated;
grant select on table public.donation to anon, authenticated;
grant update on table public.donation to authenticated;

-- ফোনের পুশ টোকেন। কেউ সরাসরি পড়তে বা লিখতে পারে না; অ্যাপ নিচের ফাংশন দিয়ে নিজেরটা জমা দেয়,
-- পাঠানোর কাজ করে শুধু Edge Function (send-push), যা আগে যাচাই করে নেয় যে পাঠাচ্ছেন অ্যাডমিন।
create table if not exists public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,64}\]$'),
  user_id uuid references auth.users on delete cascade,
  platform text not null default 'android' check (platform in ('android', 'ios')),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index if not exists push_tokens_user on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on table public.push_tokens from public, anon, authenticated;

-- অ্যাপ থেকে: এই ফোনের টোকেন জমা / নোটিফিকেশন বন্ধ-চালু (p_enabled)। একজনের সর্বোচ্চ ৫টি ফোন।
create or replace function public.register_push_token(p_token text, p_platform text, p_enabled boolean default true) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform rate_hit('push_token', 30, interval '1 day');
  if p_platform not in ('android', 'ios') then raise exception 'bad input'; end if;
  insert into push_tokens (token, user_id, platform, enabled) values (p_token, auth.uid(), p_platform, coalesce(p_enabled, true))
  on conflict (token) do update set user_id = auth.uid(), platform = excluded.platform, enabled = excluded.enabled, last_seen = now();
  delete from push_tokens t where t.user_id = auth.uid() and t.token in (
    select token from push_tokens where user_id = auth.uid() order by last_seen desc offset 5);
end $$;
revoke execute on function public.register_push_token(text, text, boolean) from public, anon;
grant execute on function public.register_push_token(text, text, boolean) to authenticated;

-- পাঠানো নোটিফিকেশনের খাতা। অ্যাডমিন নতুন বার্তা যোগ করেন (queued), Edge Function পাঠিয়ে ফল লেখে।
create table if not exists public.push_messages (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 65),
  body text not null check (length(btrim(body)) between 1 and 240),
  image_url text check (image_url is null or public.is_https(image_url)),
  action text not null default 'none' check (action in ('none', 'shop', 'product', 'category', 'url', 'donate')),
  target text not null default '',
  audience text not null default 'all' check (audience in ('all', 'test')),
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed')),
  sent int not null default 0,
  failed int not null default 0,
  removed int not null default 0,
  error text not null default '',
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  check (length(target) <= 600 and length(error) <= 500),
  check (action <> 'url' or public.is_https(target)),
  check (action not in ('product', 'category') or target ~ '^[0-9a-f-]{36}$')
);
create index if not exists push_messages_new on public.push_messages (created_at desc);
alter table public.push_messages enable row level security;
drop policy if exists "push: admin read" on public.push_messages;
create policy "push: admin read" on public.push_messages for select to authenticated using (public.is_shop_admin());
drop policy if exists "push: admin add" on public.push_messages;
create policy "push: admin add" on public.push_messages for insert to authenticated with check (public.is_shop_admin());
revoke all on table public.push_messages from public, anon, authenticated;
grant select, insert on table public.push_messages to authenticated;

-- নতুন বার্তা সবসময় "queued" অবস্থায় শুরু; দিনে ৩০টির বেশি নয় (ভুল করে বারবার পাঠানো ঠেকায়)
create or replace function public.push_messages_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform rate_hit('push_send', 30, interval '1 day');
  new.status := 'queued';
  new.sent := 0;
  new.failed := 0;
  new.removed := 0;
  new.error := '';
  new.finished_at := null;
  new.created_by := auth.uid();
  new.created_at := now();
  new.title := btrim(new.title);
  new.body := btrim(new.body);
  return new;
end $$;
drop trigger if exists push_messages_guard on public.push_messages;
create trigger push_messages_guard before insert on public.push_messages for each row execute function public.push_messages_guard();

-- ড্যাশবোর্ডের সারাংশ: অর্ডার, বিক্রি, স্টক, পুশ পাওয়া ফোন, ব্যবহারকারী, গত ১৪ দিনের অর্ডার
create or replace function public.admin_report_stats() returns jsonb
language plpgsql security definer stable set search_path = public, pg_temp as $$
declare
  d0 timestamptz := (date_trunc('day', now() at time zone 'Asia/Dhaka')) at time zone 'Asia/Dhaka';
  m0 timestamptz := (date_trunc('month', now() at time zone 'Asia/Dhaka')) at time zone 'Asia/Dhaka';
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  return jsonb_build_object(
    'orders', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from shop_orders group by status) x), '{}'::jsonb),
    'today', (select count(*) from shop_orders where created_at >= d0),
    'month_sales', (select coalesce(sum(total), 0) from shop_orders where status = 'delivered' and created_at >= m0),
    'open_value', (select coalesce(sum(total), 0) from shop_orders where status in ('pending', 'confirmed', 'packed', 'shipped')),
    'products', (select count(*) from shop_products where active),
    'low_stock', (select count(*) from shop_products where active and stock between 1 and 5),
    'out_of_stock', (select count(*) from shop_products where active and stock = 0),
    'push_devices', (select count(*) from push_tokens where enabled),
    'users', (select count(*) from profiles),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', g.day::date, 'orders', coalesce(o.n, 0), 'total', coalesce(o.t, 0)) order by g.day)
      from generate_series((now() at time zone 'Asia/Dhaka')::date - 13, (now() at time zone 'Asia/Dhaka')::date, interval '1 day') g(day)
      left join (
        select (created_at at time zone 'Asia/Dhaka')::date d, count(*) n, sum(total) filter (where status <> 'cancelled') t
        from shop_orders where created_at >= d0 - interval '14 days' group by 1
      ) o on o.d = g.day::date
    ), '[]'::jsonb)
  );
end $$;
revoke execute on function public.admin_report_stats() from public, anon;
grant execute on function public.admin_report_stats() to authenticated;

-- ছবির বাকেট: সর্বোচ্চ ৫ MB, শুধু ছবি
update storage.buckets set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png'] where id = 'shop';

-- =====================================================================
-- ---------- ৭. সাংগঠনিক কাঠামো: কেন্দ্র → শাখা/কেন্দ্র শাসিত শাখা → থানা → ওয়ার্ড → উপশাখা ----------
-- প্রতিটি ইউনিটের নাম, এলাকা (কোথা থেকে কোথা পর্যন্ত), দায়িত্বশীল (সভাপতি, সেক্রেটারি… নিজের মতো পদও) আর জনশক্তি।
-- নিয়ম:
--  • যে ইউনিটে আপনার কোনো পদ আছে, তার নিচের পুরো চেইন (সব ইউনিট, দায়িত্বশীল, জনশক্তি) দেখতে পান;
--    পাশের ইউনিট (যেমন অন্য ওয়ার্ড) দেখা যায় না। ওপরের চেইনের শুধু ইউনিটের নাম ও দায়িত্বশীলরা দেখা যায়।
--  • অ্যাডমিন (সভাপতি, বা যাঁকে অ্যাডমিন করা হয়েছে) নিজের ইউনিটে নতুন নিচের ইউনিট, জনশক্তি যোগ করতে পারেন,
--    আর নিচের সব ইউনিটের দায়িত্বশীলও সরাসরি বদলাতে পারেন।
--  • নিজের ইউনিটের দায়িত্বশীল বদলাতে হলে ওপরের অ্যাডমিনের অনুমোদন লাগে (অনুরোধ যায়)। ওপরে কেউ না থাকলে সরাসরি।
--  • আলাদাভাবে বানানো ইউনিট (যেমন একটি ওয়ার্ড তার সব দায়িত্বশীল ও জনশক্তিসহ) ওপরের ইউনিটের কোড দিয়ে
--    যুক্ত হওয়ার অনুরোধ পাঠায়; অনুমোদন হলে পুরো চেইন ওপরের ইউনিটের নিচে চলে যায়।
--  • অস্থায়ী কোড (২৪ ঘণ্টা) দিয়ে কোনো দায়িত্বশীল বা জনশক্তির ঘরে মানুষ নিজের অ্যাকাউন্ট যুক্ত করেন।
-- সব কাজ নিচের ফাংশন দিয়ে; টেবিলে সরাসরি পড়া-লেখার অনুমতি কারও নেই।
-- =====================================================================
create table if not exists public.org_units (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.org_units on delete set null,
  level text not null check (level in ('central', 'branch', 'thana', 'ward', 'sub')),
  kind text not null default '' check (length(kind) <= 40),
  name text not null check (length(btrim(name)) between 1 and 80),
  area_from text not null default '' check (length(area_from) <= 120),
  area_to text not null default '' check (length(area_to) <= 120),
  code text unique not null,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);
create index if not exists org_units_parent on public.org_units (parent_id);

create table if not exists public.org_people (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.org_units on delete cascade,
  post text check (post is null or length(btrim(post)) between 1 and 40),   -- ফাঁকা (null) = জনশক্তি
  rank int not null default 100 check (rank between 0 and 1000),
  is_admin boolean not null default false,
  user_id uuid references auth.users on delete set null,
  name text not null check (length(btrim(name)) between 1 and 80),
  phone text not null default '' check (length(phone) <= 20),
  note text not null default '' check (length(note) <= 200),
  created_at timestamptz not null default now(),
  unique (unit_id, user_id)
);
create index if not exists org_people_unit on public.org_people (unit_id);
create index if not exists org_people_user on public.org_people (user_id);

create table if not exists public.org_codes (
  code text primary key,
  unit_id uuid not null references public.org_units on delete cascade,
  person_id uuid references public.org_people on delete cascade,
  purpose text not null check (purpose in ('post', 'member')),
  created_by uuid references auth.users on delete cascade,
  expires_at timestamptz not null
);

create table if not exists public.org_requests (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('attach', 'add', 'edit', 'remove')),
  unit_id uuid not null references public.org_units on delete cascade,
  target_id uuid not null references public.org_units on delete cascade,
  person_id uuid references public.org_people on delete cascade,
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  note text not null default '' check (length(note) <= 200),
  created_by uuid references auth.users on delete set null,
  decided_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (octet_length(payload::text) < 2000)
);
create index if not exists org_requests_target on public.org_requests (target_id, status);

alter table public.org_units enable row level security;
alter table public.org_people enable row level security;
alter table public.org_codes enable row level security;
alter table public.org_requests enable row level security;
revoke all on table public.org_units, public.org_people, public.org_codes, public.org_requests from public, anon, authenticated;

-- স্তরের ক্রম: নিচের ইউনিটের ক্রম ওপরেরটির চেয়ে বড় হতে হবে (থানার নিচে ওয়ার্ড বা সরাসরি উপশাখা দুটোই চলে)
create or replace function public.org_rank(l text) returns int
language sql immutable set search_path = public, pg_temp as $$
  select case l when 'central' then 0 when 'branch' then 1 when 'thana' then 2 when 'ward' then 3 when 'sub' then 4 end;
$$;

-- একটি ইউনিট ও তার ওপরের সব ইউনিট (নিজেসহ); নিচের সব ইউনিট (নিজেসহ)। গভীরতা ৮-এর মধ্যে, তাই লুপ হয় না।
create or replace function public.org_up(u uuid) returns table (id uuid, depth int)
language sql stable security definer set search_path = public, pg_temp as $$
  with recursive a(id, parent_id, depth) as (
    select x.id, x.parent_id, 0 from org_units x where x.id = u
    union all
    select p.id, p.parent_id, a.depth + 1 from org_units p join a on p.id = a.parent_id where a.depth < 8
  ) select a.id, a.depth from a;
$$;
create or replace function public.org_down(u uuid) returns table (id uuid, depth int)
language sql stable security definer set search_path = public, pg_temp as $$
  with recursive d(id, depth) as (
    select x.id, 0 from org_units x where x.id = u
    union all
    select c.id, d.depth + 1 from org_units c join d on c.parent_id = d.id where d.depth < 8
  ) select d.id, d.depth from d;
$$;

-- আমি কি এই ইউনিট বা তার ওপরের কোনো ইউনিটের অ্যাডমিন? (strict = নিজের ইউনিট বাদ দিয়ে শুধু ওপরের)
create or replace function public.org_is_admin(u uuid, strict boolean default false) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and exists (
    select 1 from org_up(u) a join org_people p on p.unit_id = a.id
    where p.user_id = auth.uid() and p.is_admin and (not strict or a.depth > 0));
$$;

-- দায়িত্বশীল সরাসরি বদলানো যাবে? ওপরের অ্যাডমিন হলে, অথবা ইউনিটটির ওপরে কেউ না থাকলে নিজের অ্যাডমিন
create or replace function public.org_can_direct(u uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.org_is_admin(u, true)
      or ((select parent_id from org_units where id = u) is null and public.org_is_admin(u, false));
$$;

-- পরিচয় দেখানোর মতো নাম (প্রোফাইল থেকে)
create or replace function public.org_my_name() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(nullif(btrim(p.name), ''), 'নাম নেই') from profiles p where p.id = auth.uid()
  union all select 'নাম নেই' limit 1;
$$;

-- ৮ অক্ষরের স্থায়ী ইউনিট কোড (ভুল পড়া যায় এমন অক্ষর বাদ)
create or replace function public.org_new_code() returns text
language plpgsql volatile set search_path = public, pg_temp as $$
declare
  abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw bytea;
  c text;
begin
  loop
    raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    c := '';
    for i in 0..7 loop c := c || substr(abc, (get_byte(raw, i) % 32) + 1, 1); end loop;
    exit when not exists (select 1 from org_units where code = c);
  end loop;
  return c;
end $$;

-- আমি যা দেখতে পাই: প্রতিটি ইউনিট আর তাতে আমার সম্পর্ক
--   admin/post = সেখানে আমার পদ আছে; below = আমার পদের ইউনিটের নিচে; member = সেখানে আমি জনশক্তি; above = ওপরের চেইন
create or replace function public.org_visible() returns table (unit_id uuid, role text)
language sql stable security definer set search_path = public, pg_temp as $$
  with mine as (
    select p.unit_id, p.post is not null as resp, p.is_admin from org_people p where p.user_id = auth.uid()
  ), seen as (
    select m.unit_id, case when m.is_admin then 'admin' else 'post' end as role, 1 as pri from mine m where m.resp
    union all
    select d.id, 'below', 2 from mine m cross join lateral org_down(m.unit_id) d where m.resp and d.depth > 0
    union all
    select m.unit_id, 'member', 3 from mine m where not m.resp
    union all
    select a.id, 'above', 4 from mine m cross join lateral org_up(m.unit_id) a where a.depth > 0
  )
  select distinct on (s.unit_id) s.unit_id, s.role from seen s order by s.unit_id, s.pri;
$$;

-- পুরো কাঠামো এক ডাকে: ইউনিট, মানুষ, আমার কাছে আসা অনুরোধ, আমার পাঠানো অনুরোধ
create or replace function public.org_tree() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  with vis as (select * from org_visible() limit 3000),
  units as (
    select u.id, u.parent_id, u.level, u.kind, u.name, u.area_from, u.area_to, vis.role, u.created_at,
           case when public.org_is_admin(u.id) then u.code end as code,
           public.org_is_admin(u.id) as can_manage,
           public.org_can_direct(u.id) as can_direct
    from org_units u join vis on vis.unit_id = u.id
  ),
  people as (
    select p.id, p.unit_id, p.post, p.rank, p.is_admin, p.user_id is not null as linked, p.user_id = auth.uid() as me,
           p.name, case when un.role in ('admin', 'post', 'below') or p.post is not null then p.phone else '' end as phone,
           case when un.role in ('admin', 'post', 'below') then p.note else '' end as note,
           case when pr.id is not null and (un.role in ('admin', 'post', 'below') or p.post is not null)
                then jsonb_strip_nulls(jsonb_build_object('code', pr.code, 'name', pr.name, 'rank', pr.info->'rank', 'duty', pr.info->'duty',
                     'branch', pr.info->'branch', 'phone', case when un.role in ('admin', 'post', 'below') then pr.info->'phone' end,
                     'institution', case when un.role in ('admin', 'post', 'below') then pr.info->'institution' end)) end as profile
    from org_people p join units un on un.id = p.unit_id
    left join profiles pr on pr.id = p.user_id
    where un.role in ('admin', 'post', 'below') or p.post is not null or p.user_id = auth.uid()
    limit 6000
  ),
  rin as (
    select r.id, r.action, r.unit_id, r.target_id, r.person_id, r.payload, r.created_at,
           (select name from org_units where id = r.unit_id) as unit_name,
           (select level from org_units where id = r.unit_id) as unit_level,
           (select name from org_units where id = r.target_id) as target_name,
           (select coalesce(nullif(pr.name, ''), 'নাম নেই') from profiles pr where pr.id = r.created_by) as by_name
    from org_requests r
    where r.status = 'pending'
      and ((r.action = 'attach' and public.org_is_admin(r.target_id)) or (r.action <> 'attach' and public.org_is_admin(r.unit_id, true)))
    order by r.created_at desc limit 200
  ),
  rout as (
    select r.id, r.action, r.unit_id, r.target_id, r.person_id, r.payload, r.status, r.note, r.created_at, r.decided_at,
           (select name from org_units where id = r.unit_id) as unit_name,
           (select name from org_units where id = r.target_id) as target_name
    from org_requests r where r.created_by = auth.uid() and r.created_at > now() - interval '60 days'
    order by r.created_at desc limit 100
  )
  select jsonb_build_object(
    'units', coalesce((select jsonb_agg(to_jsonb(units) order by org_rank(units.level), units.name) from units), '[]'),
    'people', coalesce((select jsonb_agg(to_jsonb(people) order by people.rank, people.name) from people), '[]'),
    'requests_in', coalesce((select jsonb_agg(to_jsonb(rin)) from rin), '[]'),
    'requests_out', coalesce((select jsonb_agg(to_jsonb(rout)) from rout), '[]')
  ) into v;
  return v;
end $$;

-- নতুন ইউনিট। ওপরের ইউনিট না দিলে স্বাধীন (মূল) ইউনিট হয়, আর যিনি বানালেন তিনিই তার সভাপতি (অ্যাডমিন)।
create or replace function public.org_create_unit(p_parent uuid, p_level text, p_kind text, p_name text, p_from text, p_to text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  par org_units%rowtype;
  nid uuid;
begin
  perform rate_hit('org_unit', 40, interval '1 day');
  if p_level is null or org_rank(p_level) is null or length(btrim(coalesce(p_name, ''))) not between 1 and 80
     or length(coalesce(p_kind, '')) > 40 or length(coalesce(p_from, '')) > 120 or length(coalesce(p_to, '')) > 120 then
    raise exception 'bad input';
  end if;
  if p_parent is null then
    if (select count(*) from org_units u where u.created_by = auth.uid() and u.parent_id is null) >= 5 then raise exception 'too many'; end if;
  else
    select * into par from org_units where id = p_parent;
    if not found or not public.org_is_admin(p_parent) then raise exception 'not allowed'; end if;
    if org_rank(p_level) <= org_rank(par.level) then raise exception 'bad level'; end if;
    if (select count(*) from org_units u where u.parent_id = p_parent) >= 200 then raise exception 'too many'; end if;
  end if;
  insert into org_units (parent_id, level, kind, name, area_from, area_to, code, created_by)
  values (p_parent, p_level, btrim(coalesce(p_kind, '')), btrim(p_name), btrim(coalesce(p_from, '')), btrim(coalesce(p_to, '')), org_new_code(), auth.uid())
  returning id into nid;
  if p_parent is null then
    insert into org_people (unit_id, post, rank, is_admin, user_id, name) values (nid, 'সভাপতি', 1, true, auth.uid(), org_my_name());
  end if;
  return nid;
end $$;

create or replace function public.org_update_unit(p_id uuid, p_kind text, p_name text, p_from text, p_to text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform rate_hit('org_edit', 200, interval '1 day');
  if not public.org_is_admin(p_id) then raise exception 'not allowed'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 1 and 80 or length(coalesce(p_kind, '')) > 40
     or length(coalesce(p_from, '')) > 120 or length(coalesce(p_to, '')) > 120 then raise exception 'bad input'; end if;
  update org_units set kind = btrim(coalesce(p_kind, '')), name = btrim(p_name), area_from = btrim(coalesce(p_from, '')), area_to = btrim(coalesce(p_to, ''))
  where id = p_id;
end $$;

-- ইউনিট মোছা: শুধু ওপরের অ্যাডমিন (মূল ইউনিট হলে তার নিজের অ্যাডমিন)। নিচের ইউনিটগুলো মোছে না, স্বাধীন হয়ে যায়।
create or replace function public.org_delete_unit(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform rate_hit('org_edit', 200, interval '1 day');
  if not public.org_can_direct(p_id) then raise exception 'not allowed'; end if;
  delete from org_units where id = p_id;
end $$;

-- একজন দায়িত্বশীল বা জনশক্তি যোগ/বদল। দায়িত্বশীলের বদল নিজের ইউনিট থেকে হলে অনুরোধ হিসেবে ওপরে যায়।
-- ফল: {"ok": true, "id": …} অথবা {"ok": true, "requested": true}
create or replace function public.org_save_person(p_unit uuid, p_id uuid, p_post text, p_rank int, p_is_admin boolean, p_name text, p_phone text, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old org_people%rowtype;
  v_post text := nullif(btrim(coalesce(p_post, '')), '');
  v_admin boolean := coalesce(p_is_admin, false) and nullif(btrim(coalesce(p_post, '')), '') is not null;
  touches_post boolean;
  par uuid;
  nid uuid;
  payload jsonb;
begin
  perform rate_hit('org_edit', 200, interval '1 day');
  if length(btrim(coalesce(p_name, ''))) not between 1 and 80 or length(coalesce(v_post, '')) > 40
     or length(coalesce(p_phone, '')) > 20 or length(coalesce(p_note, '')) > 200 or coalesce(p_rank, 100) not between 0 and 1000 then
    raise exception 'bad input';
  end if;
  if p_id is not null then
    select * into v_old from org_people where id = p_id and unit_id = p_unit;
    if not found then raise exception 'not found'; end if;
  end if;
  touches_post := v_post is not null or (p_id is not null and (v_old.post is not null or v_old.is_admin));
  if not public.org_is_admin(p_unit) then raise exception 'not allowed'; end if;
  if touches_post and not public.org_can_direct(p_unit) then
    -- নিজের ইউনিটের দায়িত্বশীল বদল: ওপরের অনুমোদন লাগবে
    select parent_id into par from org_units where id = p_unit;
    if exists (select 1 from org_requests r where r.unit_id = p_unit and r.status = 'pending' and r.created_by = auth.uid()
               and r.person_id is not distinct from p_id and r.action in ('add', 'edit')) then raise exception 'already requested'; end if;
    if (select count(*) from org_requests r where r.unit_id = p_unit and r.status = 'pending') >= 30 then raise exception 'too many'; end if;
    payload := jsonb_build_object('post', coalesce(v_post, ''), 'rank', coalesce(p_rank, 100)::text, 'is_admin', case when v_admin then '1' else '0' end,
                                  'name', btrim(p_name), 'phone', btrim(coalesce(p_phone, '')), 'note', btrim(coalesce(p_note, '')));
    insert into org_requests (action, unit_id, target_id, person_id, payload, created_by)
    values (case when p_id is null then 'add' else 'edit' end, p_unit, par, p_id, payload, auth.uid());
    return jsonb_build_object('ok', true, 'requested', true);
  end if;
  if p_id is null then
    if (select count(*) from org_people where unit_id = p_unit) >= 500 then raise exception 'too many'; end if;
    insert into org_people (unit_id, post, rank, is_admin, name, phone, note)
    values (p_unit, v_post, coalesce(p_rank, 100), v_admin, btrim(p_name), btrim(coalesce(p_phone, '')), btrim(coalesce(p_note, '')))
    returning id into nid;
  else
    update org_people set post = v_post, rank = coalesce(p_rank, 100), is_admin = v_admin, name = btrim(p_name),
                          phone = btrim(coalesce(p_phone, '')), note = btrim(coalesce(p_note, ''))
    where id = p_id returning id into nid;
    -- মূল ইউনিটে অন্তত একজন যুক্ত অ্যাডমিন থাকতেই হবে
    if (select parent_id from org_units where id = p_unit) is null
       and not exists (select 1 from org_people where unit_id = p_unit and is_admin and user_id is not null) then
      raise exception 'last admin';
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', nid);
end $$;

create or replace function public.org_remove_person(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old org_people%rowtype;
  par uuid;
begin
  perform rate_hit('org_edit', 200, interval '1 day');
  select * into v_old from org_people where id = p_id;
  if not found then raise exception 'not found'; end if;
  if not public.org_is_admin(v_old.unit_id) then raise exception 'not allowed'; end if;
  if (v_old.post is not null or v_old.is_admin) and not public.org_can_direct(v_old.unit_id) then
    select parent_id into par from org_units where id = v_old.unit_id;
    if exists (select 1 from org_requests r where r.person_id = p_id and r.status = 'pending' and r.action = 'remove') then raise exception 'already requested'; end if;
    insert into org_requests (action, unit_id, target_id, person_id, payload, created_by) values ('remove', v_old.unit_id, par, p_id, jsonb_build_object('name', v_old.name, 'post', coalesce(v_old.post, '')), auth.uid());
    return jsonb_build_object('ok', true, 'requested', true);
  end if;
  delete from org_people where id = p_id;
  if (select parent_id from org_units where id = v_old.unit_id) is null
     and not exists (select 1 from org_people where unit_id = v_old.unit_id and is_admin and user_id is not null) then
    raise exception 'last admin';
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- অস্থায়ী কোড (২৪ ঘণ্টা, একবার ব্যবহার): একটি দায়িত্বশীল-ঘরে বা জনশক্তি হিসেবে নিজের অ্যাকাউন্ট যুক্ত করতে
create or replace function public.org_make_code(p_unit uuid, p_purpose text, p_person uuid) returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c text;
  e timestamptz := now() + interval '24 hours';
  raw bytea;
  per org_people%rowtype;
begin
  perform rate_hit('org_code', 40, interval '1 day');
  if p_purpose not in ('post', 'member') then raise exception 'bad input'; end if;
  if not public.org_is_admin(p_unit) then raise exception 'not allowed'; end if;
  if p_person is not null then
    select * into per from org_people where id = p_person and unit_id = p_unit;
    if not found or per.user_id is not null then raise exception 'bad input'; end if;
    if (p_purpose = 'post') <> (per.post is not null) then raise exception 'bad input'; end if;
  elsif p_purpose = 'post' then
    raise exception 'bad input';
  end if;
  delete from org_codes o where o.expires_at < now() or (o.person_id is not distinct from p_person and o.unit_id = p_unit and o.purpose = p_purpose);
  loop
    raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    c := lpad((((get_byte(raw, 0)::bigint << 24) + (get_byte(raw, 1) << 16) + (get_byte(raw, 2) << 8) + get_byte(raw, 3)) % 100000000)::text, 8, '0');
    exit when not exists (select 1 from org_codes o where o.code = c) and not exists (select 1 from invites i where i.code = c);
  end loop;
  insert into org_codes (code, unit_id, person_id, purpose, created_by, expires_at) values (c, p_unit, p_person, p_purpose, auth.uid(), e);
  return query select c, e;
end $$;

-- কোড দিয়ে যুক্ত হওয়া। ভুল কোডে ত্রুটি না দিয়ে {"ok": false}; ঘণ্টায় ৮ বারের বেশি চেষ্টা নয় (আন্দাজ ঠেকাতে)।
create or replace function public.org_redeem(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  oc org_codes%rowtype;
  u org_units%rowtype;
  per org_people%rowtype;
begin
  perform rate_hit('join', 8, interval '1 hour');
  select * into oc from org_codes o where o.code = regexp_replace(left(coalesce(p_code, ''), 20), '\D', '', 'g') and o.expires_at > now();
  if not found then return jsonb_build_object('ok', false, 'why', 'invalid'); end if;
  select * into u from org_units where id = oc.unit_id;
  if exists (select 1 from org_people p where p.unit_id = oc.unit_id and p.user_id = auth.uid()) then
    return jsonb_build_object('ok', false, 'why', 'already');
  end if;
  if (select count(*) from org_people p where p.user_id = auth.uid()) >= 10 then return jsonb_build_object('ok', false, 'why', 'full'); end if;
  if oc.person_id is not null then
    select * into per from org_people where id = oc.person_id for update;
    if not found or per.user_id is not null then
      delete from org_codes where code = oc.code;
      return jsonb_build_object('ok', false, 'why', 'invalid');
    end if;
    update org_people set user_id = auth.uid() where id = oc.person_id;
  else
    insert into org_people (unit_id, post, rank, user_id, name) values (oc.unit_id, null, 100, auth.uid(), org_my_name()) returning * into per;
  end if;
  delete from org_codes where code = oc.code;
  return jsonb_build_object('ok', true, 'unit', u.name, 'level', u.level, 'post', coalesce(per.post, ''));
end $$;

-- স্বাধীন ইউনিট ওপরের ইউনিটের কোড দিয়ে যুক্ত হওয়ার অনুরোধ পাঠায়
create or replace function public.org_request_attach(p_unit uuid, p_parent_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me org_units%rowtype;
  par org_units%rowtype;
begin
  perform rate_hit('org_attach', 10, interval '1 day');
  select * into me from org_units where id = p_unit;
  if not found or me.parent_id is not null or not public.org_is_admin(p_unit) then raise exception 'not allowed'; end if;
  select * into par from org_units where code = upper(regexp_replace(left(coalesce(p_parent_code, ''), 20), '[^A-Za-z0-9]', '', 'g'));
  if not found then return jsonb_build_object('ok', false, 'why', 'invalid'); end if;
  if org_rank(me.level) <= org_rank(par.level) then return jsonb_build_object('ok', false, 'why', 'level'); end if;
  if exists (select 1 from org_up(par.id) a where a.id = p_unit) then return jsonb_build_object('ok', false, 'why', 'cycle'); end if;
  if exists (select 1 from org_requests r where r.unit_id = p_unit and r.action = 'attach' and r.status = 'pending') then
    return jsonb_build_object('ok', false, 'why', 'pending');
  end if;
  insert into org_requests (action, unit_id, target_id, created_by) values ('attach', p_unit, par.id, auth.uid());
  return jsonb_build_object('ok', true, 'name', par.name, 'level', par.level);
end $$;

-- অনুরোধে সিদ্ধান্ত: যুক্ত হওয়ার অনুরোধ — ওপরের ইউনিটের (বা তারও ওপরের) অ্যাডমিন;
-- দায়িত্বশীল বদলের অনুরোধ — ইউনিটটির ওপরের যেকোনো অ্যাডমিন। অনুমোদনেই বদল কার্যকর হয়।
create or replace function public.org_decide(p_id uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r org_requests%rowtype;
  me org_units%rowtype;
  par org_units%rowtype;
begin
  perform rate_hit('org_edit', 200, interval '1 day');
  select * into r from org_requests where id = p_id and status = 'pending' for update;
  if not found then raise exception 'not found'; end if;
  if r.action = 'attach' then
    if not public.org_is_admin(r.target_id) then raise exception 'not allowed'; end if;
  elsif not public.org_is_admin(r.unit_id, true) then
    raise exception 'not allowed';
  end if;
  if p_approve then
    if r.action = 'attach' then
      select * into me from org_units where id = r.unit_id for update;
      select * into par from org_units where id = r.target_id;
      if me.parent_id is not null or org_rank(me.level) <= org_rank(par.level) or exists (select 1 from org_up(par.id) a where a.id = me.id) then
        raise exception 'not possible';
      end if;
      update org_units set parent_id = par.id where id = me.id;
    elsif r.action = 'add' then
      insert into org_people (unit_id, post, rank, is_admin, name, phone, note)
      values (r.unit_id, nullif(r.payload->>'post', ''), coalesce((r.payload->>'rank')::int, 100), r.payload->>'is_admin' = '1',
              r.payload->>'name', coalesce(r.payload->>'phone', ''), coalesce(r.payload->>'note', ''));
    elsif r.action = 'edit' then
      update org_people set post = nullif(r.payload->>'post', ''), rank = coalesce((r.payload->>'rank')::int, 100), is_admin = r.payload->>'is_admin' = '1',
             name = r.payload->>'name', phone = coalesce(r.payload->>'phone', ''), note = coalesce(r.payload->>'note', '')
      where id = r.person_id and unit_id = r.unit_id;
    elsif r.action = 'remove' then
      delete from org_people where id = r.person_id and unit_id = r.unit_id;
    end if;
  end if;
  update org_requests set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(),
         note = left(coalesce(p_note, ''), 200)
  where id = r.id;
end $$;

create or replace function public.org_cancel_request(p_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update org_requests set status = 'cancelled', decided_at = now() where id = p_id and created_by = auth.uid() and status = 'pending';
$$;

-- রিপোর্ট পাঠানোর জন্য "আমার দায়িত্বশীল ও জনশক্তি": আগের সরাসরি যুক্তদের সাথে কাঠামোর চেইনও
--   দায়িত্বশীল = আমার ইউনিটগুলোর ওপরের চেইনের যুক্ত দায়িত্বশীল (আমি জনশক্তি হলে নিজের ইউনিটেরও)
--   জনশক্তি  = আমার পদের ইউনিটের নিচের সবাই, আর নিজের ইউনিটের জনশক্তি
create or replace function public.my_people()
returns table (role text, id uuid, code text, name text, info jsonb, level text, unit text, since timestamptz)
language sql security definer stable set search_path = public, pg_temp as $$
  with mine as (select p.unit_id, p.post is not null as resp from org_people p where p.user_id = auth.uid()),
  leaders as (
    select distinct on (op.user_id) op.user_id, u.level, u.name as unit, op.created_at
    from mine m cross join lateral org_up(m.unit_id) a
    join org_people op on op.unit_id = a.id and op.post is not null and op.user_id is not null
    join org_units u on u.id = a.id
    where (a.depth > 0 or not m.resp) and op.user_id <> auth.uid()
    order by op.user_id, a.depth
  ),
  members as (
    select distinct on (op.user_id) op.user_id, u.level, u.name as unit, op.created_at
    from mine m cross join lateral org_down(m.unit_id) d
    join org_people op on op.unit_id = d.id and op.user_id is not null
    join org_units u on u.id = d.id
    where m.resp and op.user_id <> auth.uid() and (d.depth > 0 or op.post is null)
    order by op.user_id, d.depth
  ),
  allp as (
    select 'leader' as role, l.leader as uid, l.level, l.unit, l.created_at from links l where l.member = auth.uid()
    union all select 'leader', x.user_id, x.level, x.unit, x.created_at from leaders x
    union all select 'member', l.member, l.level, l.unit, l.created_at from links l where l.leader = auth.uid()
    union all select 'member', x.user_id, x.level, x.unit, x.created_at from members x
  ),
  uniq as (select distinct on (a.role, a.uid) a.* from allp a order by a.role, a.uid, a.created_at)
  select u.role, p.id, p.code, p.name,
         case when u.role = 'leader' then jsonb_strip_nulls(jsonb_build_object('rank', p.info->'rank', 'duty', p.info->'duty', 'branch', p.info->'branch')) else p.info end,
         u.level, u.unit, u.created_at
  from uniq u join profiles p on p.id = u.uid
  order by 8;
$$;

revoke execute on function public.org_rank(text), public.org_up(uuid), public.org_down(uuid), public.org_is_admin(uuid, boolean), public.org_can_direct(uuid),
  public.org_my_name(), public.org_new_code(), public.org_visible() from public, anon, authenticated;
revoke execute on function public.org_tree(), public.org_create_unit(uuid, text, text, text, text, text), public.org_update_unit(uuid, text, text, text, text),
  public.org_delete_unit(uuid), public.org_save_person(uuid, uuid, text, int, boolean, text, text, text), public.org_remove_person(uuid),
  public.org_make_code(uuid, text, uuid), public.org_redeem(text), public.org_request_attach(uuid, text), public.org_decide(uuid, boolean, text),
  public.org_cancel_request(uuid), public.my_people() from public, anon;
grant execute on function public.org_tree(), public.org_create_unit(uuid, text, text, text, text, text), public.org_update_unit(uuid, text, text, text, text),
  public.org_delete_unit(uuid), public.org_save_person(uuid, uuid, text, int, boolean, text, text, text), public.org_remove_person(uuid),
  public.org_make_code(uuid, text, uuid), public.org_redeem(text), public.org_request_attach(uuid, text), public.org_decide(uuid, boolean, text),
  public.org_cancel_request(uuid), public.my_people() to authenticated;

-- ---------- ৮. Drive ব্যাকআপের টোকেন নবায়নের সীমা ----------
-- drive-token Edge Function প্রতিবার এটি ডাকে (ব্যবহারকারীর নিজের লগইন দিয়ে): একজন দিনে সর্বোচ্চ ৬০ বার।
-- রাতের স্বয়ংক্রিয় ব্যাকআপে দিনে এক-দুবারই লাগে; সীমা শুধু অপব্যবহার আটকাতে।
create or replace function public.drive_token_hit() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform rate_hit('drive_token', 60, interval '1 day');
end $$;
revoke execute on function public.drive_token_hit() from public, anon;
grant execute on function public.drive_token_hit() to authenticated;

-- =====================================================================
-- ---------- ৯. সাংগঠনিক কাঠামো (অফলাইন-ফার্স্ট): এক-বারের কোড, অনুরোধ, যুক্ত মানুষ, হস্তান্তর ----------
-- পুরো কাঠামো (ইউনিট, দায়িত্বশীল, জনশক্তি, ছবি) এখন শুধু দায়িত্বশীলের ফোনে থাকে ও তাঁর Google Drive-এ ব্যাকআপ হয়।
-- সার্ভারে থাকে শুধু:
--  • এক-বারের কোড (কোডের হ্যাশ; আসল কোড নয়), ৭২ ঘণ্টা চলে
--  • যুক্ত হওয়ার অনুরোধ (অনুরোধকারীর প্রোফাইল ও ছোট ছবি) — সিদ্ধান্ত হলেই প্রোফাইল ও ছবি মুছে যায়
--  • কে কার কাঠামোতে কোন পদে আছেন (তাঁর প্রোফাইলে দায়িত্ব বসাতে ও রিপোর্ট পাঠাতে)
--  • হস্তান্তর: ফোনেই এনক্রিপ্ট করা ফাইল (সার্ভার কোড বা ভেতরের তথ্য দেখতে পারে না), ৪৮ ঘণ্টা
-- আগের সার্ভার-ভিত্তিক কাঠামো বদলানোর ফাংশনগুলো বন্ধ; org_tree() থাকে, যাতে আগের কাঠামো একবার ফোনে আনা যায়।
-- =====================================================================
drop function if exists public.org_create_unit(uuid, text, text, text, text, text);
drop function if exists public.org_update_unit(uuid, text, text, text, text);
drop function if exists public.org_delete_unit(uuid);
drop function if exists public.org_save_person(uuid, uuid, text, int, boolean, text, text, text);
drop function if exists public.org_remove_person(uuid);
drop function if exists public.org_make_code(uuid, text, uuid);
drop function if exists public.org_redeem(text);
drop function if exists public.org_request_attach(uuid, text);
drop function if exists public.org_decide(uuid, boolean, text);
drop function if exists public.org_cancel_request(uuid);

create table if not exists public.org2_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text unique not null check (code_hash ~ '^[0-9a-f]{64}$'),
  owner uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('resp', 'member')),
  unit_key text not null check (unit_key ~ '^[A-Za-z0-9_-]{6,40}$'),
  unit_name text not null default '' check (length(unit_name) <= 80),
  unit_level text not null default '' check (length(unit_level) <= 40),
  post text not null default '' check (length(post) <= 40),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists org2_codes_owner on public.org2_codes (owner);

create table if not exists public.org2_requests (
  id uuid primary key default gen_random_uuid(),
  code_id uuid references public.org2_codes on delete set null,
  owner uuid not null references auth.users on delete cascade,
  requester uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('resp', 'member')),
  unit_key text not null check (unit_key ~ '^[A-Za-z0-9_-]{6,40}$'),
  unit_name text not null default '' check (length(unit_name) <= 80),
  unit_level text not null default '' check (length(unit_level) <= 40),
  post text not null default '' check (length(post) <= 40),
  profile jsonb not null default '{}' check (jsonb_typeof(profile) = 'object' and length(profile::text) <= 4000),
  photo text check (photo is null or (length(photo) <= 90000 and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (owner <> requester)
);
create index if not exists org2_requests_owner on public.org2_requests (owner, status);
create index if not exists org2_requests_requester on public.org2_requests (requester, created_at desc);

create table if not exists public.org2_members (
  owner uuid not null references auth.users on delete cascade,
  member uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('resp', 'member')),
  unit_name text not null default '' check (length(unit_name) <= 80),
  unit_level text not null default '' check (length(unit_level) <= 40),
  post text not null default '' check (length(post) <= 40),
  rank text not null default '' check (length(rank) <= 20),
  updated_at timestamptz not null default now(),
  primary key (owner, member),
  check (owner <> member)
);
create index if not exists org2_members_member on public.org2_members (member);

create table if not exists public.org2_handover (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users on delete cascade,
  code_hash text unique not null check (code_hash ~ '^[0-9a-f]{64}$'),
  unit_name text not null default '' check (length(unit_name) <= 120),
  path text not null,
  expires_at timestamptz not null,
  claimed_by uuid references auth.users on delete set null,
  claimed_at timestamptz,
  downloaded_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists org2_handover_owner on public.org2_handover (owner, created_at desc);

-- টেবিলগুলো কেউ সরাসরি পড়তে বা লিখতে পারে না; সব কাজ নিচের ফাংশন দিয়ে
alter table public.org2_codes enable row level security;
alter table public.org2_requests enable row level security;
alter table public.org2_members enable row level security;
alter table public.org2_handover enable row level security;
revoke all on table public.org2_codes, public.org2_requests, public.org2_members, public.org2_handover from public, anon, authenticated;

-- লেখা কোড → শুধু বড় হাতের অক্ষর-সংখ্যা → SHA-256 (hex)
create or replace function public.org2_hash(p_code text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g'), 'UTF8')), 'hex');
$$;

-- ৮ অক্ষরের কোড (ভুল পড়া যায় এমন 0/O/1/I/L বাদ), নিরাপদ এলোমেলো বাইট থেকে, পক্ষপাত ছাড়া
create or replace function public.org2_new_code() returns text
language plpgsql volatile set search_path = public, pg_temp as $$
declare
  a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text := '';
  b bytea;
  i int := 0;
  x int;
begin
  b := decode(replace(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex');
  while length(c) < 8 and i < length(b) loop
    x := get_byte(b, i);
    i := i + 1;
    -- uuid-এর সংস্করণ/ভ্যারিয়েন্ট বাইট (৬, ৮ নম্বর) বাদ; ২৪৮-এর বেশি বাদ যাতে সব অক্ষর সমান সম্ভাব্য হয়
    if (i - 1) % 16 in (6, 8) or x >= 248 then continue; end if;
    c := c || substr(a, (x % 31) + 1, 1);
  end loop;
  if length(c) < 8 then raise exception 'try again'; end if;
  return c;
end $$;

create or replace function public.org2_code_create(p_kind text, p_unit_key text, p_unit_name text, p_unit_level text, p_post text)
returns table (id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c text;
  cid uuid;
  e timestamptz := now() + interval '72 hours';
begin
  perform rate_hit('org2_code', 60, interval '1 day');
  if p_kind not in ('resp', 'member') or coalesce(p_unit_key, '') !~ '^[A-Za-z0-9_-]{6,40}$'
     or length(coalesce(p_unit_name, '')) > 80 or length(coalesce(p_unit_level, '')) > 40 or length(coalesce(p_post, '')) > 40
     or (p_kind = 'resp' and btrim(coalesce(p_post, '')) = '') then
    raise exception 'bad input';
  end if;
  -- পুরনো (ব্যবহৃত বা মেয়াদোত্তীর্ণ) কোড ৩০ দিন পরে মুছে যায়
  delete from org2_codes x where x.owner = auth.uid() and (x.used_at < now() - interval '30 days' or x.expires_at < now() - interval '30 days');
  if (select count(*) from org2_codes x where x.owner = auth.uid() and x.used_at is null and x.expires_at > now()) >= 200 then raise exception 'too many'; end if;
  loop
    c := org2_new_code();
    begin
      insert into org2_codes (code_hash, owner, kind, unit_key, unit_name, unit_level, post, expires_at)
      values (org2_hash(c), auth.uid(), p_kind, p_unit_key, btrim(coalesce(p_unit_name, '')), btrim(coalesce(p_unit_level, '')), case when p_kind = 'resp' then btrim(p_post) else '' end, e)
      returning org2_codes.id into cid;
      exit;
    exception when unique_violation then
      -- একই হ্যাশ মিলে গেলে নতুন কোড
    end;
  end loop;
  return query select cid, c, e;
end $$;

create or replace function public.org2_code_revoke(p_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from org2_codes x where x.id = p_id and x.owner = auth.uid() and x.used_at is null;
$$;

-- কোড দেখে কোন ইউনিট/পদ তা জানা (যুক্ত হওয়ার আগে)। ভুল কোডেও চেষ্টা গোনা হয়: ঘণ্টায় ২০ বার।
create or replace function public.org2_code_peek(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r org2_codes%rowtype;
begin
  perform rate_hit('org2_peek', 20, interval '1 hour');
  select * into r from org2_codes x where x.code_hash = org2_hash(left(coalesce(p_code, ''), 30)) and x.used_at is null and x.expires_at > now();
  if not found then return jsonb_build_object('ok', false, 'why', 'invalid'); end if;
  if r.owner = auth.uid() then return jsonb_build_object('ok', false, 'why', 'own'); end if;
  return jsonb_build_object('ok', true, 'kind', r.kind, 'unit_name', r.unit_name, 'unit_level', r.unit_level, 'post', r.post,
    'owner_name', coalesce((select p.name from profiles p where p.id = r.owner), ''));
end $$;

-- কোড দিয়ে অনুরোধ: নিজের প্রোফাইল (ছোট ছবিসহ) দায়িত্বশীলের কাছে যায়; কোডটি সঙ্গে সঙ্গে ব্যবহৃত হয়ে যায়। ঘণ্টায় ১০ বার।
create or replace function public.org2_request(p_code text, p_profile jsonb, p_photo text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r org2_codes%rowtype;
begin
  perform rate_hit('org2_request', 10, interval '1 hour');
  if p_profile is null or not is_flat_text(p_profile) or length(p_profile::text) > 4000 or btrim(coalesce(p_profile->>'name', '')) = '' then raise exception 'bad input'; end if;
  if p_photo is not null and (length(p_photo) > 90000 or p_photo !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$') then raise exception 'bad input'; end if;
  select * into r from org2_codes x where x.code_hash = org2_hash(left(coalesce(p_code, ''), 30)) and x.used_at is null and x.expires_at > now() for update;
  if not found then return jsonb_build_object('ok', false, 'why', 'invalid'); end if;
  if r.owner = auth.uid() then return jsonb_build_object('ok', false, 'why', 'own'); end if;
  if (select count(*) from org2_requests q where q.requester = auth.uid() and q.status = 'pending') >= 10 then raise exception 'too many'; end if;
  update org2_codes set used_at = now() where id = r.id;
  insert into org2_requests (code_id, owner, requester, kind, unit_key, unit_name, unit_level, post, profile, photo)
  values (r.id, r.owner, auth.uid(), r.kind, r.unit_key, r.unit_name, r.unit_level, r.post, p_profile, p_photo);
  return jsonb_build_object('ok', true);
end $$;

-- আমার কাছে আসা অপেক্ষমাণ অনুরোধ (পরিচয় কোড সার্ভারের প্রোফাইল থেকে, জাল করা যায় না)
create or replace function public.org2_inbox()
returns table (id uuid, code_id uuid, kind text, unit_key text, unit_name text, post text, requester uuid, code text, profile jsonb, photo text, created_at timestamptz)
language sql security definer stable set search_path = public, pg_temp as $$
  select q.id, q.code_id, q.kind, q.unit_key, q.unit_name, q.post, q.requester, coalesce(p.code, ''), q.profile, q.photo, q.created_at
  from org2_requests q left join profiles p on p.id = q.requester
  where q.owner = auth.uid() and q.status = 'pending'
  order by q.created_at limit 200;
$$;

-- অনুমোদন বা বাতিল। অনুমোদনে মানুষটি কাঠামোতে যুক্ত হন (তাঁর প্রোফাইলে পদ যায়)। দুই ক্ষেত্রেই প্রোফাইল ও ছবি সার্ভার থেকে মুছে যায়।
create or replace function public.org2_decide(p_id uuid, p_approve boolean, p_post text, p_rank text, p_unit_name text, p_unit_level text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q org2_requests%rowtype;
begin
  perform rate_hit('org2_decide', 300, interval '1 day');
  select * into q from org2_requests x where x.id = p_id and x.owner = auth.uid() and x.status = 'pending' for update;
  if not found then raise exception 'not found'; end if;
  if p_approve then
    if length(coalesce(p_post, '')) > 40 or length(coalesce(p_rank, '')) > 20 or length(coalesce(p_unit_name, '')) > 80 or length(coalesce(p_unit_level, '')) > 40
       or (q.kind = 'resp' and btrim(coalesce(p_post, '')) = '') then
      raise exception 'bad input';
    end if;
    insert into org2_members (owner, member, kind, unit_name, unit_level, post, rank)
    values (q.owner, q.requester, q.kind, coalesce(nullif(btrim(p_unit_name), ''), q.unit_name), coalesce(nullif(btrim(p_unit_level), ''), q.unit_level),
            case when q.kind = 'resp' then btrim(p_post) else '' end, btrim(coalesce(p_rank, '')))
    on conflict (owner, member) do update set kind = excluded.kind, unit_name = excluded.unit_name, unit_level = excluded.unit_level,
      post = excluded.post, rank = excluded.rank, updated_at = now();
  end if;
  update org2_requests set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now(), profile = '{}', photo = null where id = q.id;
end $$;

-- যুক্ত মানুষের পদ/ইউনিট বদলালে (দায়িত্বশীলের ফোন থেকে) তাঁর প্রোফাইলে পৌঁছায়
create or replace function public.org2_member_sync(p_member uuid, p_kind text, p_post text, p_rank text, p_unit_name text, p_unit_level text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform rate_hit('org2_sync', 500, interval '1 day');
  if p_kind not in ('resp', 'member') or length(coalesce(p_post, '')) > 40 or length(coalesce(p_rank, '')) > 20 or length(coalesce(p_unit_name, '')) > 80 or length(coalesce(p_unit_level, '')) > 40 then
    raise exception 'bad input';
  end if;
  update org2_members set kind = p_kind, post = case when p_kind = 'resp' then btrim(coalesce(p_post, '')) else '' end, rank = btrim(coalesce(p_rank, '')),
    unit_name = btrim(coalesce(p_unit_name, '')), unit_level = btrim(coalesce(p_unit_level, '')), updated_at = now()
  where owner = auth.uid() and member = p_member;
end $$;
create or replace function public.org2_member_remove(p_member uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from org2_members m where m.owner = auth.uid() and m.member = p_member;
$$;
create or replace function public.org2_leave(p_owner uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from org2_members m where m.owner = p_owner and m.member = auth.uid();
$$;
create or replace function public.org2_cancel(p_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update org2_requests set status = 'cancelled', profile = '{}', photo = null, decided_at = now()
  where id = p_id and requester = auth.uid() and status = 'pending';
$$;

-- আমার অনুরোধের অবস্থা ও আমি কোথায় কোন পদে যুক্ত
create or replace function public.org2_my_status() returns jsonb
language sql security definer stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'status', q.status, 'kind', q.kind, 'unit_name', q.unit_name, 'unit_level', q.unit_level, 'post', q.post,
        'owner_name', coalesce(p.name, ''), 'created_at', q.created_at) order by q.created_at desc)
      from (select * from org2_requests x where x.requester = auth.uid() order by x.created_at desc limit 20) q left join profiles p on p.id = q.owner), '[]'::jsonb),
    'memberships', coalesce((
      select jsonb_agg(jsonb_build_object('owner', m.owner, 'owner_name', coalesce(p.name, ''), 'kind', m.kind, 'unit_name', m.unit_name, 'unit_level', m.unit_level,
        'post', m.post, 'rank', m.rank, 'updated_at', m.updated_at) order by m.updated_at desc)
      from org2_members m left join profiles p on p.id = m.owner where m.member = auth.uid()), '[]'::jsonb));
$$;

-- ---- হস্তান্তর ----
-- ফাইলটি থাকে ব্যক্তিগত বাকেট "org-handover"-এ, পথ <মালিকের id>/handover.txt (নতুন হস্তান্তর আগেরটিকে মুছে লেখে)
create or replace function public.org2_handover_create(p_hash text, p_unit_name text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  h org2_handover%rowtype;
begin
  perform rate_hit('org2_handover', 10, interval '1 day');
  if coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' or length(coalesce(p_unit_name, '')) > 120 then raise exception 'bad input'; end if;
  delete from org2_handover x where x.owner = auth.uid() and x.claimed_by is null;
  insert into org2_handover (owner, code_hash, unit_name, path, expires_at)
  values (auth.uid(), p_hash, btrim(coalesce(p_unit_name, '')), auth.uid()::text || '/handover.txt', now() + interval '48 hours')
  returning * into h;
  return jsonb_build_object('id', h.id, 'path', h.path, 'expires_at', h.expires_at);
end $$;
create or replace function public.org2_handover_cancel() returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from org2_handover x where x.owner = auth.uid() and x.claimed_by is null;
$$;
create or replace function public.org2_handover_status() returns jsonb
language sql security definer stable set search_path = public, pg_temp as $$
  select coalesce((
    select jsonb_build_object('status', case when h.claimed_by is not null then 'claimed' when h.expires_at > now() then 'waiting' else 'expired' end,
      'claimed_name', coalesce((select p.name from profiles p where p.id = h.claimed_by), ''))
    from org2_handover h where h.owner = auth.uid() order by h.created_at desc limit 1), jsonb_build_object('status', 'none'));
$$;
-- নতুন দায়িত্বশীল কোড দিলে: যুক্ত মানুষ, চালু কোড ও অপেক্ষমাণ অনুরোধ তাঁর নামে চলে যায়। ঘণ্টায় ৬ বার চেষ্টা।
create or replace function public.org2_handover_claim(p_hash text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  h org2_handover%rowtype;
begin
  perform rate_hit('org2_claim', 6, interval '1 hour');
  if coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok', false, 'why', 'invalid'); end if;
  select * into h from org2_handover x where x.code_hash = p_hash for update;
  if not found or h.claimed_by is not null or h.expires_at < now() then return jsonb_build_object('ok', false, 'why', 'invalid'); end if;
  if h.owner = auth.uid() then return jsonb_build_object('ok', false, 'why', 'own'); end if;
  if exists (select 1 from org2_members m where m.owner = auth.uid()) then return jsonb_build_object('ok', false, 'why', 'has structure'); end if;
  update org2_handover set claimed_by = auth.uid(), claimed_at = now() where id = h.id;
  delete from org2_members m where m.owner = h.owner and m.member = auth.uid();
  update org2_members set owner = auth.uid(), updated_at = now() where owner = h.owner;
  update org2_codes set owner = auth.uid() where owner = h.owner and used_at is null and expires_at > now();
  update org2_requests set owner = auth.uid() where owner = h.owner and status = 'pending' and requester <> auth.uid();
  update org2_requests set status = 'cancelled', profile = '{}', photo = null where owner = h.owner and status = 'pending' and requester = auth.uid();
  return jsonb_build_object('ok', true, 'path', h.path);
end $$;
create or replace function public.org2_handover_done(p_hash text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update org2_handover set downloaded_at = now() where code_hash = p_hash and claimed_by = auth.uid();
$$;

-- রিপোর্ট পাঠানোর জন্য "আমার দায়িত্বশীল ও জনশক্তি": সরাসরি যুক্ত (links) আর নতুন কাঠামোয় যুক্তরা (org2_members)
create or replace function public.my_people()
returns table (role text, id uuid, code text, name text, info jsonb, level text, unit text, since timestamptz)
language sql security definer stable set search_path = public, pg_temp as $$
  with allp as (
    select 'leader' as role, l.leader as uid, l.level, l.unit, l.created_at from links l where l.member = auth.uid()
    union all select 'leader', m.owner, '', m.unit_name, m.updated_at from org2_members m where m.member = auth.uid()
    union all select 'member', l.member, l.level, l.unit, l.created_at from links l where l.leader = auth.uid()
    union all select 'member', m.member, '', m.unit_name, m.updated_at from org2_members m where m.owner = auth.uid()
  ),
  uniq as (select distinct on (a.role, a.uid) a.* from allp a order by a.role, a.uid, a.created_at)
  select u.role, p.id, p.code, p.name,
         case when u.role = 'leader' then jsonb_strip_nulls(jsonb_build_object('rank', p.info->'rank', 'duty', p.info->'duty', 'branch', p.info->'branch')) else p.info end,
         u.level, u.unit, u.created_at
  from uniq u join profiles p on p.id = u.uid
  order by 8;
$$;

revoke execute on function public.org2_hash(text), public.org2_new_code() from public, anon, authenticated;
revoke execute on function public.org2_code_create(text, text, text, text, text), public.org2_code_revoke(uuid), public.org2_code_peek(text), public.org2_request(text, jsonb, text),
  public.org2_inbox(), public.org2_decide(uuid, boolean, text, text, text, text), public.org2_member_sync(uuid, text, text, text, text, text), public.org2_member_remove(uuid),
  public.org2_leave(uuid), public.org2_cancel(uuid), public.org2_my_status(), public.org2_handover_create(text, text), public.org2_handover_cancel(),
  public.org2_handover_status(), public.org2_handover_claim(text), public.org2_handover_done(text), public.my_people() from public, anon;
grant execute on function public.org2_code_create(text, text, text, text, text), public.org2_code_revoke(uuid), public.org2_code_peek(text), public.org2_request(text, jsonb, text),
  public.org2_inbox(), public.org2_decide(uuid, boolean, text, text, text, text), public.org2_member_sync(uuid, text, text, text, text, text), public.org2_member_remove(uuid),
  public.org2_leave(uuid), public.org2_cancel(uuid), public.org2_my_status(), public.org2_handover_create(text, text), public.org2_handover_cancel(),
  public.org2_handover_status(), public.org2_handover_claim(text), public.org2_handover_done(text), public.my_people() to authenticated;

-- বাকেটের নিয়মে লাগে: এই ফাইলটি কি আমি কোড দিয়ে নিয়েছি? (টেবিলটি সরাসরি পড়া যায় না, তাই security definer)
create or replace function public.org2_can_take(p_name text, p_fresh boolean) returns boolean
language sql security definer stable set search_path = public, pg_temp as $$
  select exists (select 1 from org2_handover h where h.path = p_name and h.claimed_by = auth.uid() and (not p_fresh or h.claimed_at > now() - interval '1 day'));
$$;
revoke execute on function public.org2_can_take(text, boolean) from public, anon;
grant execute on function public.org2_can_take(text, boolean) to authenticated;

-- হস্তান্তরের এনক্রিপ্ট করা ফাইলের ব্যক্তিগত বাকেট (সর্বোচ্চ ৩০ MB): মালিক নিজের ফোল্ডারে লেখেন; শুধু যিনি কোড দিয়ে নিয়েছেন তিনি পড়েন ও মোছেন
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('org-handover', 'org-handover', false, 31457280, array['text/plain']) on conflict (id) do update set public = false, file_size_limit = 31457280, allowed_mime_types = array['text/plain'];
drop policy if exists "handover: owner write" on storage.objects;
create policy "handover: owner write" on storage.objects for insert to authenticated with check (bucket_id = 'org-handover' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "handover: owner update" on storage.objects;
create policy "handover: owner update" on storage.objects for update to authenticated using (bucket_id = 'org-handover' and (storage.foldername(name))[1] = auth.uid()::text) with check (bucket_id = 'org-handover' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "handover: read" on storage.objects;
create policy "handover: read" on storage.objects for select to authenticated using (bucket_id = 'org-handover' and ((storage.foldername(name))[1] = auth.uid()::text or public.org2_can_take(name, true)));
drop policy if exists "handover: remove" on storage.objects;
create policy "handover: remove" on storage.objects for delete to authenticated using (bucket_id = 'org-handover' and ((storage.foldername(name))[1] = auth.uid()::text or public.org2_can_take(name, false)));

-- =====================================================================
-- ---------- ১০. শপ ২.০: ভেরিয়েশন, ডেলিভারি এলাকা, অনলাইন পেমেন্ট (EPS), কুরিয়ার, ফ্রড চেক, শপের সাজ ও অ্যাপ আপডেট ----------
-- গোপন চাবি (EPS, Pathao, Steadfast, CarryBee, BD Courier) থাকে integration_secrets টেবিলে, যা কেউ সরাসরি পড়তে পারে না:
-- শুধু অ্যাডমিন নিচের ফাংশন দিয়ে (প্রতিটি পড়া/লেখা admin_audit-এ লেখা থাকে), আর Edge Function (service role)।
-- =====================================================================

-- ---- অ্যাপের সেটিং: শপের সাজ, ডেলিভারি এলাকা, পেমেন্ট পদ্ধতি, অ্যাপ আপডেট ----
alter table public.app_config add column if not exists shop_layout jsonb not null default '{}';
alter table public.app_config add column if not exists delivery_zones jsonb not null default '[]';
alter table public.app_config add column if not exists payments jsonb not null default '{"cod": true, "eps": false, "donate": false}';
alter table public.app_config add column if not exists app_update jsonb not null default '{}';

-- শপের সাজ: ছোট লেখা, ব্যানার (শুধু https ছবি), সেকশনের নাম/ক্রম/চালু-বন্ধ
create or replace function public.shop_layout_ok(j jsonb) returns boolean
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  b jsonb;
  x jsonb;
begin
  if jsonb_typeof(j) <> 'object' or length(j::text) > 20000 then return false; end if;
  if j ? 'tagline' and (jsonb_typeof(j->'tagline') <> 'string' or length(j->>'tagline') > 60) then return false; end if;
  if j ? 'banners' then
    if jsonb_typeof(j->'banners') <> 'array' or jsonb_array_length(j->'banners') > 8 then return false; end if;
    for b in select * from jsonb_array_elements(j->'banners') loop
      if jsonb_typeof(b) <> 'object' or not public.is_https(b->>'image') or length(coalesce(b->>'title', '')) > 80 or length(coalesce(b->>'sub', '')) > 120
         or coalesce(b->>'action', 'none') not in ('none', 'shop', 'product', 'category', 'url', 'list') or length(coalesce(b->>'target', '')) > 600
         or (b->>'action' = 'url' and not public.is_https(b->>'target')) then
        return false;
      end if;
    end loop;
  end if;
  if j ? 'sections' then
    if jsonb_typeof(j->'sections') <> 'array' or jsonb_array_length(j->'sections') > 10 then return false; end if;
    for x in select * from jsonb_array_elements(j->'sections') loop
      if jsonb_typeof(x) <> 'object' or coalesce(x->>'id', '') not in ('banners', 'categories', 'offers', 'popular', 'featured', 'new')
         or length(coalesce(x->>'title', '')) > 40 or length(coalesce(x->>'sub', '')) > 60 then
        return false;
      end if;
    end loop;
  end if;
  return true;
end $$;
-- ডেলিভারি এলাকা: [{"id": "inside", "name": "ঢাকার ভেতরে", "fee": 70, "note": "১–২ দিনে"}], সর্বোচ্চ ১২টি
create or replace function public.zones_ok(j jsonb) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_typeof(j) = 'array' and jsonb_array_length(j) <= 12 and not exists (
    select 1 from jsonb_array_elements(j) z
    where jsonb_typeof(z) <> 'object' or coalesce(z->>'id', '') !~ '^[a-z0-9_-]{1,30}$' or length(btrim(coalesce(z->>'name', ''))) not between 1 and 60
       or jsonb_typeof(z->'fee') <> 'number' or (z->>'fee')::numeric not between 0 and 5000 or length(coalesce(z->>'note', '')) > 60)
  and (select count(distinct z->>'id') from jsonb_array_elements(j) z) = jsonb_array_length(j);
$$;
create or replace function public.app_update_ok(j jsonb) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_typeof(j) = 'object' and length(j::text) <= 3000
     and (not j ? 'latest' or coalesce(j->>'latest', '') ~ '^\d{1,3}(\.\d{1,3}){0,2}$')
     and (coalesce(j->>'min', '') = '' or (j->>'min') ~ '^\d{1,3}(\.\d{1,3}){0,2}$')
     and (coalesce(j->>'android', '') = '' or public.is_https(j->>'android'))
     and (coalesce(j->>'ios', '') = '' or public.is_https(j->>'ios'))
     and length(coalesce(j->>'notes', '')) <= 500;
$$;
alter table public.app_config drop constraint if exists app_config_shop_layout_ok;
alter table public.app_config add constraint app_config_shop_layout_ok check (public.shop_layout_ok(shop_layout));
alter table public.app_config drop constraint if exists app_config_zones_ok;
alter table public.app_config add constraint app_config_zones_ok check (public.zones_ok(delivery_zones));
alter table public.app_config drop constraint if exists app_config_payments_ok;
alter table public.app_config add constraint app_config_payments_ok check (jsonb_typeof(payments) = 'object' and length(payments::text) <= 200);
alter table public.app_config drop constraint if exists app_config_update_ok;
alter table public.app_config add constraint app_config_update_ok check (public.app_update_ok(app_update));
update public.app_config set delivery_zones = jsonb_build_array(
  jsonb_build_object('id', 'inside', 'name', 'ঢাকার ভেতরে', 'fee', delivery_inside, 'note', '১–২ দিনে'),
  jsonb_build_object('id', 'outside', 'name', 'ঢাকার বাইরে', 'fee', delivery_outside, 'note', '২–৪ দিনে'))
where id = 1 and delivery_zones = '[]'::jsonb;

-- ---- পণ্যের ভেরিয়েশন ----
alter table public.shop_products add column if not exists options jsonb not null default '[]';
create or replace function public.options_ok(o jsonb) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_typeof(o) = 'array' and jsonb_array_length(o) <= 3 and length(o::text) <= 4000 and not exists (
    select 1 from jsonb_array_elements(o) e
    where jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'name') <> 'string' or length(btrim(e->>'name')) not between 1 and 30
       or jsonb_typeof(e->'values') <> 'array' or jsonb_array_length(e->'values') not between 1 and 30
       or exists (select 1 from jsonb_array_elements(e->'values') v where jsonb_typeof(v) <> 'string' or length(btrim(v #>> '{}')) not between 1 and 40));
$$;
alter table public.shop_products drop constraint if exists shop_products_options_ok;
alter table public.shop_products add constraint shop_products_options_ok check (public.options_ok(options));

create table if not exists public.shop_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.shop_products on delete cascade,
  combo text[] not null check (coalesce(array_length(combo, 1), 0) between 1 and 3),
  sku text not null default '' check (length(sku) <= 40),
  price numeric(12, 2) not null check (price > 0 and price < 10000000),
  compare_price numeric(12, 2) check (compare_price is null or (compare_price > 0 and compare_price < 10000000)),
  stock int not null default 0 check (stock between 0 and 1000000),
  image text check (image is null or public.is_https(image)),
  active boolean not null default true,
  sort int not null default 0,
  sold int not null default 0,
  created_at timestamptz not null default now(),
  unique (product_id, combo)
);
create index if not exists shop_variants_product on public.shop_variants (product_id, sort);
alter table public.shop_variants enable row level security;
drop policy if exists "variants: live read" on public.shop_variants;
create policy "variants: live read" on public.shop_variants for select to anon, authenticated
  using ((active and exists (select 1 from shop_products p where p.id = product_id and p.active)) or public.is_shop_admin());
drop policy if exists "variants: admin write" on public.shop_variants;
create policy "variants: admin write" on public.shop_variants for all to authenticated using (public.is_shop_admin()) with check (public.is_shop_admin());
revoke all on table public.shop_variants from public, anon, authenticated;
grant select on table public.shop_variants to anon, authenticated;
grant insert, update, delete on table public.shop_variants to authenticated;

-- ভেরিয়েশন বদলালে পণ্যের দাম (সবচেয়ে কম), আগের দাম ও মোট স্টক নিজে হালনাগাদ হয় — তালিকায় ঠিক দাম দেখায়
create or replace function public.shop_variant_rollup() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  pid uuid := coalesce(new.product_id, old.product_id);
  cheap shop_variants%rowtype;
begin
  select * into cheap from shop_variants v where v.product_id = pid and v.active order by v.price, v.sort limit 1;
  if found then
    update shop_products p set
      price = cheap.price,
      compare_price = case when cheap.compare_price > cheap.price then cheap.compare_price else null end,
      stock = (select coalesce(sum(v.stock), 0) from shop_variants v where v.product_id = pid and v.active),
      updated_at = now()
    where p.id = pid;
  elsif exists (select 1 from shop_variants v where v.product_id = pid) then
    update shop_products set stock = 0, updated_at = now() where id = pid;
  end if;
  return null;
end $$;
drop trigger if exists shop_variant_rollup on public.shop_variants;
create trigger shop_variant_rollup after insert or update or delete on public.shop_variants for each row execute function public.shop_variant_rollup();
revoke execute on function public.shop_variant_rollup() from public, anon, authenticated;

-- ---- অর্ডারে নতুন ঘর: এলাকা, পেমেন্ট, কুরিয়ার ----
alter table public.shop_orders add column if not exists area_name text not null default '';
alter table public.shop_orders drop constraint if exists shop_orders_area_check;
alter table public.shop_orders add constraint shop_orders_area_check check (area ~ '^[a-z0-9_-]{1,30}$');
alter table public.shop_orders drop constraint if exists shop_orders_payment_check;
alter table public.shop_orders add constraint shop_orders_payment_check check (payment in ('cod', 'eps'));
alter table public.shop_orders add column if not exists pay_status text not null default 'unpaid';
alter table public.shop_orders drop constraint if exists shop_orders_pay_status_check;
alter table public.shop_orders add constraint shop_orders_pay_status_check check (pay_status in ('unpaid', 'pending', 'paid', 'failed', 'cancelled', 'refunded'));
alter table public.shop_orders add column if not exists paid_amount numeric(12, 2) not null default 0;
alter table public.shop_orders add column if not exists paid_at timestamptz;
alter table public.shop_orders add column if not exists courier text check (courier is null or courier in ('pathao', 'steadfast', 'carrybee'));
alter table public.shop_orders add column if not exists consignment text check (consignment is null or length(consignment) <= 60);
alter table public.shop_orders add column if not exists tracking text check (tracking is null or length(tracking) <= 60);
alter table public.shop_orders add column if not exists courier_status text check (courier_status is null or length(courier_status) <= 60);
alter table public.shop_orders add column if not exists courier_fee numeric(12, 2);
alter table public.shop_orders add column if not exists courier_at timestamptz;
alter table public.shop_orders add column if not exists admin_note text not null default '' check (length(admin_note) <= 500);
create index if not exists shop_orders_phone on public.shop_orders (phone);
create index if not exists shop_orders_created on public.shop_orders (created_at desc);
alter table public.shop_order_items add column if not exists variant_id uuid references public.shop_variants on delete set null;
alter table public.shop_order_items add column if not exists variant text not null default '' check (length(variant) <= 120);

-- অর্ডার দেওয়া (নতুন): p_items = [{"id": "<পণ্য>", "variant": "<ভেরিয়েশন, থাকলে>", "qty": 2}], p_area = ডেলিভারি এলাকার id, p_payment = cod/eps
-- দাম, স্টক, ডেলিভারি চার্জ ও পেমেন্ট পদ্ধতি চালু আছে কি না — সব সার্ভার নিজে দেখে।
drop function if exists public.place_order(jsonb, text, text, text, text, text, text);
create or replace function public.place_order(
  p_items jsonb, p_name text, p_phone text, p_address text, p_city text, p_area text, p_note text, p_payment text default 'cod'
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg app_config%rowtype;
  zone jsonb;
  it record;
  prod shop_products%rowtype;
  var shop_variants%rowtype;
  sub numeric(12, 2) := 0;
  fee numeric(12, 2);
  oid uuid;
  ocode text;
  n int;
  v_phone text := regexp_replace(regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g'), '^(\+?880)', '0');
  zones jsonb;
begin
  perform rate_hit('order', 10, interval '1 day');
  if v_phone !~ '^01[3-9][0-9]{8}$' then raise exception 'bad phone'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80
     or length(btrim(coalesce(p_address, ''))) not between 5 and 300
     or length(coalesce(p_city, '')) > 60 or length(coalesce(p_note, '')) > 300 then
    raise exception 'bad input';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then raise exception 'bad input'; end if;
  select * into cfg from app_config where id = 1;
  -- পেমেন্ট পদ্ধতি চালু আছে কি না
  if coalesce(p_payment, '') not in ('cod', 'eps')
     or (p_payment = 'cod' and coalesce((cfg.payments->>'cod')::boolean, true) = false)
     or (p_payment = 'eps' and coalesce((cfg.payments->>'eps')::boolean, false) = false) then
    raise exception 'bad payment';
  end if;
  -- ডেলিভারি এলাকা
  zones := case when jsonb_array_length(coalesce(cfg.delivery_zones, '[]'::jsonb)) > 0 then cfg.delivery_zones
    else jsonb_build_array(jsonb_build_object('id', 'inside', 'name', 'ঢাকার ভেতরে', 'fee', cfg.delivery_inside), jsonb_build_object('id', 'outside', 'name', 'ঢাকার বাইরে', 'fee', cfg.delivery_outside)) end;
  select z into zone from jsonb_array_elements(zones) z where z->>'id' = coalesce(p_area, '') limit 1;
  if zone is null then raise exception 'bad zone'; end if;
  -- একসাথে খোলা (নিশ্চিত হওয়ার অপেক্ষায়) অর্ডার ৫টির বেশি নয়
  select count(*) into n from shop_orders o where o.user_id = auth.uid() and o.status = 'pending';
  if n >= 5 then raise exception 'too many open'; end if;

  loop
    ocode := 'HS' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from shop_orders o where o.code = ocode);
  end loop;
  insert into shop_orders (code, user_id, name, phone, address, city, area, area_name, note, payment, pay_status, subtotal, delivery, total, history)
  values (ocode, auth.uid(), btrim(p_name), v_phone, btrim(p_address), btrim(coalesce(p_city, '')), zone->>'id', zone->>'name', btrim(coalesce(p_note, '')),
          p_payment, 'unpaid', 0, 0, 0, jsonb_build_array(jsonb_build_object('s', 'pending', 'at', now())))
  returning id into oid;

  for it in
    select (e->>'id')::uuid as pid, nullif(e->>'variant', '')::uuid as vid, sum((e->>'qty')::int) as qty
    from jsonb_array_elements(p_items) e
    where jsonb_typeof(e) = 'object' and (e->>'id') ~ '^[0-9a-f-]{36}$' and (e->>'qty') ~ '^[0-9]{1,2}$'
      and (coalesce(e->>'variant', '') = '' or (e->>'variant') ~ '^[0-9a-f-]{36}$')
    group by 1, 2
  loop
    if it.qty < 1 or it.qty > 20 then raise exception 'bad qty'; end if;
    select * into prod from shop_products p where p.id = it.pid and p.active;
    if not found then raise exception 'unavailable'; end if;
    if exists (select 1 from shop_variants v where v.product_id = prod.id) then
      -- ভেরিয়েশনওয়ালা পণ্য: ভেরিয়েশন বাছাই বাধ্যতামূলক, স্টক ভেরিয়েশনের
      if it.vid is null then raise exception 'pick variant'; end if;
      select * into var from shop_variants v where v.id = it.vid and v.product_id = prod.id and v.active for update;
      if not found then raise exception 'unavailable'; end if;
      if var.stock < it.qty then raise exception 'out of stock'; end if;
      update shop_variants set stock = stock - it.qty, sold = sold + it.qty where id = var.id;
      update shop_products set sold = sold + it.qty where id = prod.id;
      insert into shop_order_items (order_id, product_id, variant_id, variant, title, image, price, qty)
      values (oid, prod.id, var.id, array_to_string(var.combo, ' / '), prod.title, coalesce(var.image, prod.images[1]), var.price, it.qty);
      sub := sub + var.price * it.qty;
    else
      if it.vid is not null then raise exception 'unavailable'; end if;
      perform 1 from shop_products p where p.id = prod.id for update;
      select * into prod from shop_products p where p.id = it.pid;
      if prod.stock < it.qty then raise exception 'out of stock'; end if;
      update shop_products set stock = stock - it.qty, sold = sold + it.qty where id = prod.id;
      insert into shop_order_items (order_id, product_id, title, image, price, qty)
      values (oid, prod.id, prod.title, prod.images[1], prod.price, it.qty);
      sub := sub + prod.price * it.qty;
    end if;
  end loop;
  if sub = 0 then raise exception 'bad input'; end if;

  fee := (zone->>'fee')::numeric;
  if cfg.free_delivery_over > 0 and sub >= cfg.free_delivery_over then fee := 0; end if;
  update shop_orders set subtotal = sub, delivery = fee, total = sub + fee where id = oid;
  return ocode;
end $$;

-- স্টক ফেরত (বাতিলের সময়): ভেরিয়েশন থাকলে ভেরিয়েশনে, নইলে পণ্যে
create or replace function public.shop_restock(p_order uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update shop_variants v set stock = v.stock + i.qty, sold = greatest(v.sold - i.qty, 0)
    from shop_order_items i where i.order_id = p_order and i.variant_id is not null and v.id = i.variant_id;
  update shop_products p set stock = p.stock + x.qty, sold = greatest(p.sold - x.qty, 0)
    from (select product_id, sum(qty) qty from shop_order_items where order_id = p_order and variant_id is null group by 1) x where p.id = x.product_id;
  update shop_products p set sold = greatest(p.sold - x.qty, 0)
    from (select product_id, sum(qty) qty from shop_order_items where order_id = p_order and variant_id is not null group by 1) x where p.id = x.product_id;
end $$;
revoke execute on function public.shop_restock(uuid) from public, anon, authenticated;

create or replace function public.cancel_order(p_code text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o shop_orders%rowtype;
begin
  perform rate_hit('cancel', 20, interval '1 day');
  select * into o from shop_orders where code = upper(btrim(coalesce(p_code, ''))) and user_id = auth.uid() for update;
  if not found then raise exception 'not found'; end if;
  if o.status <> 'pending' or o.pay_status = 'paid' then raise exception 'not cancellable'; end if;
  perform shop_restock(o.id);
  update shop_orders set status = 'cancelled', updated_at = now(),
    history = history || jsonb_build_array(jsonb_build_object('s', 'cancelled', 'at', now(), 'by', 'customer'))
  where id = o.id;
end $$;

create or replace function public.admin_set_order_status(p_code text, p_status text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o shop_orders%rowtype;
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  if p_status not in ('pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled') then raise exception 'bad input'; end if;
  select * into o from shop_orders where code = p_code for update;
  if not found then raise exception 'not found'; end if;
  if o.status = 'cancelled' then raise exception 'already cancelled'; end if;
  if p_status = 'cancelled' then perform shop_restock(o.id); end if;
  update shop_orders set status = p_status, updated_at = now(),
    history = history || jsonb_build_array(jsonb_build_object('s', p_status, 'at', now(), 'by', 'shop'))
  where id = o.id;
end $$;

revoke execute on function public.place_order(jsonb, text, text, text, text, text, text, text), public.cancel_order(text), public.admin_set_order_status(text, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text, text, text, text, text, text), public.cancel_order(text), public.admin_set_order_status(text, text) to authenticated;

-- অ্যাডমিনের নোট (অর্ডারের ভেতরে, গ্রাহক দেখেন না)
create or replace function public.admin_order_note(p_code text, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  if length(coalesce(p_note, '')) > 500 then raise exception 'bad input'; end if;
  update shop_orders set admin_note = coalesce(p_note, ''), updated_at = now() where code = p_code;
end $$;
revoke execute on function public.admin_order_note(text, text) from public, anon;
grant execute on function public.admin_order_note(text, text) to authenticated;

-- ---- গোপন চাবি (EPS, কুরিয়ার, BD Courier) ও তার খাতা ----
create table if not exists public.integration_secrets (
  name text primary key check (name in ('eps', 'pathao', 'steadfast', 'carrybee', 'bdcourier')),
  value jsonb not null default '{}' check (jsonb_typeof(value) = 'object' and length(value::text) <= 8000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users on delete set null
);
alter table public.integration_secrets enable row level security;
revoke all on table public.integration_secrets from public, anon, authenticated;

create table if not exists public.admin_audit (
  id bigserial primary key,
  user_id uuid,
  action text not null check (length(action) <= 60),
  target text not null default '' check (length(target) <= 120),
  at timestamptz not null default now()
);
create index if not exists admin_audit_at on public.admin_audit (at desc);
alter table public.admin_audit enable row level security;
drop policy if exists "audit: admin read" on public.admin_audit;
create policy "audit: admin read" on public.admin_audit for select to authenticated using (public.is_shop_admin());
revoke all on table public.admin_audit from public, anon, authenticated;
grant select on table public.admin_audit to authenticated;

-- চাবির ঘরগুলো শুধু ছোট লেখা বা হ্যাঁ/না
create or replace function public.secret_ok(j jsonb) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_typeof(j) = 'object' and (select count(*) from jsonb_object_keys(j)) <= 30 and not exists (
    select 1 from jsonb_each(j) e where length(e.key) > 40 or e.key !~ '^[a-z0-9_]+$'
      or not (jsonb_typeof(e.value) = 'boolean' or (jsonb_typeof(e.value) = 'string' and length(e.value #>> '{}') <= 600)));
$$;
create or replace function public.admin_secret_get(p_name text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v jsonb;
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  perform rate_hit('secret_read', 300, interval '1 day');
  select s.value into v from integration_secrets s where s.name = p_name;
  insert into admin_audit (user_id, action, target) values (auth.uid(), 'secret_read', left(coalesce(p_name, ''), 120));
  return coalesce(v, '{}'::jsonb);
end $$;
create or replace function public.admin_secret_set(p_name text, p_value jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  perform rate_hit('secret_write', 100, interval '1 day');
  if p_name not in ('eps', 'pathao', 'steadfast', 'carrybee', 'bdcourier') or p_value is null or not public.secret_ok(p_value) then raise exception 'bad input'; end if;
  insert into integration_secrets (name, value, updated_at, updated_by) values (p_name, p_value, now(), auth.uid())
  on conflict (name) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  insert into admin_audit (user_id, action, target) values (auth.uid(), 'secret_write', p_name);
end $$;
-- কোন সংযোগ প্রস্তুত (চাবি না দেখিয়ে শুধু হ্যাঁ/না)
create or replace function public.admin_integrations() returns jsonb
language plpgsql security definer stable set search_path = public, pg_temp as $$
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  return coalesce((select jsonb_object_agg(s.name, jsonb_build_object('ready', s.value <> '{}'::jsonb, 'updated_at', s.updated_at)) from integration_secrets s), '{}'::jsonb);
end $$;
revoke execute on function public.admin_secret_get(text), public.admin_secret_set(text, jsonb), public.admin_integrations() from public, anon;
grant execute on function public.admin_secret_get(text), public.admin_secret_set(text, jsonb), public.admin_integrations() to authenticated;

-- ---- অনলাইন পেমেন্ট (EPS) ও ডোনেশন ----
create table if not exists public.donations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete set null,
  name text not null default '' check (length(name) <= 80),
  phone text not null default '' check (length(phone) <= 20),
  message text not null default '' check (length(message) <= 200),
  amount numeric(12, 2) not null check (amount >= 10 and amount <= 500000),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'cancelled')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists donations_created on public.donations (created_at desc);
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  tx text unique not null check (tx ~ '^[0-9]{12,20}$'),
  kind text not null check (kind in ('order', 'donation')),
  order_id uuid references public.shop_orders on delete set null,
  donation_id uuid references public.donations on delete set null,
  user_id uuid references auth.users on delete set null,
  amount numeric(12, 2) not null check (amount > 0),
  mode text not null default 'live' check (mode in ('live', 'sandbox')),
  status text not null default 'initiated' check (status in ('initiated', 'pending', 'paid', 'failed', 'cancelled')),
  eps_tx text check (eps_tx is null or length(eps_tx) <= 80),
  method text check (method is null or length(method) <= 60),
  raw jsonb check (raw is null or length(raw::text) <= 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payments_order on public.payments (order_id);
create index if not exists payments_created on public.payments (created_at desc);
alter table public.donations enable row level security;
alter table public.payments enable row level security;
drop policy if exists "donations: own or admin" on public.donations;
create policy "donations: own or admin" on public.donations for select to authenticated using (user_id = auth.uid() or public.is_shop_admin());
drop policy if exists "payments: own or admin" on public.payments;
create policy "payments: own or admin" on public.payments for select to authenticated using (user_id = auth.uid() or public.is_shop_admin());
revoke all on table public.donations, public.payments from public, anon, authenticated;
grant select on table public.donations, public.payments to authenticated;

-- eps Edge Function প্রতি পেমেন্ট শুরুতে ডাকে (ব্যবহারকারীর নিজের লগইনে): দিনে ৩০ বার
create or replace function public.pay_hit() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform rate_hit('pay', 30, interval '1 day');
end $$;
revoke execute on function public.pay_hit() from public, anon;
grant execute on function public.pay_hit() to authenticated;

-- ---- কুরিয়ার ও ফ্রড চেক ----
create table if not exists public.courier_log (
  id bigserial primary key,
  order_id uuid references public.shop_orders on delete cascade,
  courier text not null check (courier in ('pathao', 'steadfast', 'carrybee')),
  ok boolean not null,
  message text not null default '' check (length(message) <= 500),
  at timestamptz not null default now()
);
create index if not exists courier_log_order on public.courier_log (order_id, at desc);
create table if not exists public.fraud_checks (
  phone text primary key check (phone ~ '^01[3-9][0-9]{8}$'),
  total int not null default 0,
  success int not null default 0,
  cancel int not null default 0,
  ratio numeric(5, 2) not null default 0,
  risk text not null default '' check (length(risk) <= 20),
  couriers jsonb not null default '[]' check (length(couriers::text) <= 8000),
  checked_at timestamptz not null default now()
);
alter table public.courier_log enable row level security;
alter table public.fraud_checks enable row level security;
drop policy if exists "courier log: admin read" on public.courier_log;
create policy "courier log: admin read" on public.courier_log for select to authenticated using (public.is_shop_admin());
drop policy if exists "fraud: admin read" on public.fraud_checks;
create policy "fraud: admin read" on public.fraud_checks for select to authenticated using (public.is_shop_admin());
revoke all on table public.courier_log, public.fraud_checks from public, anon, authenticated;
grant select on table public.courier_log, public.fraud_checks to authenticated;

-- অর্ডারের তালিকার প্রতিটি ফোনের হিসাব: এই শপে কয়টি অর্ডার/ডেলিভারি/বাতিল, আর কুরিয়ারের ফ্রড চেক (থাকলে)
create or replace function public.admin_phone_stats(p_phones text[]) returns jsonb
language plpgsql security definer stable set search_path = public, pg_temp as $$
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  if coalesce(array_length(p_phones, 1), 0) > 200 then raise exception 'bad input'; end if;
  return coalesce((
    select jsonb_object_agg(x.phone, jsonb_build_object(
      'orders', (select count(*) from shop_orders o where o.phone = x.phone),
      'delivered', (select count(*) from shop_orders o where o.phone = x.phone and o.status = 'delivered'),
      'cancelled', (select count(*) from shop_orders o where o.phone = x.phone and o.status = 'cancelled'),
      'fraud', (select jsonb_build_object('total', f.total, 'success', f.success, 'cancel', f.cancel, 'ratio', f.ratio, 'risk', f.risk, 'couriers', f.couriers, 'checked_at', f.checked_at)
                from fraud_checks f where f.phone = x.phone)))
    from (select distinct unnest(p_phones) phone) x where x.phone ~ '^01[3-9][0-9]{8}$'), '{}'::jsonb);
end $$;
revoke execute on function public.admin_phone_stats(text[]) from public, anon;
grant execute on function public.admin_phone_stats(text[]) to authenticated;

-- Edge Function-গুলো (courier, fraud) ডাকার আগে যাচাই: অ্যাডমিন কি না আর দিনের সীমা
create or replace function public.admin_hit(p_action text, p_max int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  if p_action not in ('courier', 'fraud') or p_max not between 1 and 2000 then raise exception 'bad input'; end if;
  perform rate_hit('admin_' || p_action, p_max, interval '1 day');
end $$;
revoke execute on function public.admin_hit(text, int) from public, anon;
grant execute on function public.admin_hit(text, int) to authenticated;

-- ---- উন্নত ড্যাশবোর্ড ----
create or replace function public.admin_dashboard(p_days int default 30) returns jsonb
language plpgsql security definer stable set search_path = public, pg_temp as $$
declare
  days int := least(greatest(coalesce(p_days, 30), 7), 365);
  t0 timestamptz := ((now() at time zone 'Asia/Dhaka')::date - (days - 1))::timestamp at time zone 'Asia/Dhaka';
  p0 timestamptz := t0 - make_interval(days => days);
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  return jsonb_build_object(
    'days', days,
    'revenue', (select coalesce(sum(total), 0) from shop_orders where created_at >= t0 and status <> 'cancelled'),
    'revenue_prev', (select coalesce(sum(total), 0) from shop_orders where created_at >= p0 and created_at < t0 and status <> 'cancelled'),
    'orders', (select count(*) from shop_orders where created_at >= t0),
    'orders_prev', (select count(*) from shop_orders where created_at >= p0 and created_at < t0),
    'delivered', (select count(*) from shop_orders where created_at >= t0 and status = 'delivered'),
    'cancelled', (select count(*) from shop_orders where created_at >= t0 and status = 'cancelled'),
    'aov', (select coalesce(round(avg(total)), 0) from shop_orders where created_at >= t0 and status <> 'cancelled'),
    'customers', (select count(distinct phone) from shop_orders where created_at >= t0),
    'repeat', (select count(*) from (select phone from shop_orders where created_at >= t0 group by phone having count(*) > 1) r),
    'paid_online', (select coalesce(sum(paid_amount), 0) from shop_orders where created_at >= t0 and pay_status = 'paid'),
    'cod_due', (select coalesce(sum(total), 0) from shop_orders where payment = 'cod' and status in ('confirmed', 'packed', 'shipped')),
    'donations', (select coalesce(sum(amount), 0) from donations where status = 'paid' and created_at >= t0),
    'status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from shop_orders where created_at >= t0 group by status) x), '{}'::jsonb),
    'payment', coalesce((select jsonb_object_agg(payment, n) from (select payment, count(*) n from shop_orders where created_at >= t0 group by payment) x), '{}'::jsonb),
    'zones', coalesce((select jsonb_agg(jsonb_build_object('name', z, 'n', n) order by n desc) from (select coalesce(nullif(area_name, ''), area) z, count(*) n from shop_orders where created_at >= t0 group by 1) x), '[]'::jsonb),
    'couriers', coalesce((select jsonb_object_agg(courier, n) from (select courier, count(*) n from shop_orders where created_at >= t0 and courier is not null group by courier) x), '{}'::jsonb),
    'top', coalesce((select jsonb_agg(x order by x.qty desc) from (
        select i.title, sum(i.qty) qty, sum(i.qty * i.price) amount from shop_order_items i join shop_orders o on o.id = i.order_id
        where o.created_at >= t0 and o.status <> 'cancelled' group by i.title order by 2 desc limit 6) x), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', g.day::date, 'orders', coalesce(o.n, 0), 'total', coalesce(o.t, 0), 'cancelled', coalesce(o.c, 0)) order by g.day)
      from generate_series((now() at time zone 'Asia/Dhaka')::date - (days - 1), (now() at time zone 'Asia/Dhaka')::date, interval '1 day') g(day)
      left join (
        select (created_at at time zone 'Asia/Dhaka')::date d, count(*) n, sum(total) filter (where status <> 'cancelled') t, count(*) filter (where status = 'cancelled') c
        from shop_orders where created_at >= t0 group by 1
      ) o on o.d = g.day::date
    ), '[]'::jsonb),
    'hours', coalesce((select jsonb_agg(jsonb_build_object('h', h, 'n', n) order by h) from (
        select extract(hour from created_at at time zone 'Asia/Dhaka')::int h, count(*) n from shop_orders where created_at >= t0 group by 1) x), '[]'::jsonb),
    'low_stock', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'stock', stock) order by stock) from (
        select id, title, stock from shop_products where active and stock <= 5 order by stock limit 8) x), '[]'::jsonb),
    'pending', (select count(*) from shop_orders where status = 'pending'),
    'to_ship', (select count(*) from shop_orders where status in ('confirmed', 'packed') and courier is null),
    'users', (select count(*) from profiles),
    'push_devices', (select count(*) from push_tokens where enabled),
    'products', (select count(*) from shop_products where active)
  );
end $$;
revoke execute on function public.admin_dashboard(int) from public, anon;
grant execute on function public.admin_dashboard(int) to authenticated;

-- =====================================================================
-- ---------- ১১. সাংগঠনিক বার্তা: দায়িত্বশীল তাঁর কাঠামোর যুক্ত মানুষদের লেখা, ছবি ও লিংক পাঠান ----------
-- কাঠামো ফোনে থাকে, তাই কাকে পাঠানো যাবে তা সার্ভার যাচাই করে org2_members দিয়ে: শুধু যাঁরা কোড দিয়ে আপনার কাঠামোয়
-- যুক্ত হয়েছেন (owner = আপনি)। প্রাপক কারা তা অন্য প্রাপকেরা দেখেন না। টেবিল কেউ সরাসরি পড়তে/লিখতে পারে না।
-- =====================================================================
create table if not exists public.org2_messages (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references auth.users on delete cascade,
  sender_name text not null default '' check (length(sender_name) <= 80),
  unit_name text not null default '' check (length(unit_name) <= 120),
  title text not null default '' check (length(title) <= 80),
  body text not null default '' check (length(body) <= 2000),
  link text check (link is null or (length(link) <= 500 and public.is_https(link) and link !~ '\s')),
  photo text check (photo is null or (length(photo) <= 420000 and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$')),
  recipients int not null default 0,
  pushed_at timestamptz,
  created_at timestamptz not null default now(),
  check (length(btrim(body)) > 0 or photo is not null or link is not null)
);
create index if not exists org2_messages_sender on public.org2_messages (sender, created_at desc);

create table if not exists public.org2_message_to (
  message_id uuid not null references public.org2_messages on delete cascade,
  member uuid not null references auth.users on delete cascade,
  read_at timestamptz,
  hidden boolean not null default false,
  primary key (message_id, member)
);
create index if not exists org2_message_to_member on public.org2_message_to (member, message_id);

alter table public.org2_messages enable row level security;
alter table public.org2_message_to enable row level security;
revoke all on table public.org2_messages, public.org2_message_to from public, anon, authenticated;

-- পাঠানো: p_to-র মধ্যে শুধু আপনার কাঠামোয় যুক্তদের কাছেই যায়; বাকিরা বাদ (কতজন বাদ গেল তা ফেরত আসে)
create or replace function public.org2_msg_send(p_to uuid[], p_title text, p_body text, p_link text, p_photo text, p_unit text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  wanted int;
  ok uuid[];
  mid uuid;
  nm text;
  lk text := nullif(btrim(coalesce(p_link, '')), '');
  ph text := nullif(coalesce(p_photo, ''), '');
  bd text := btrim(coalesce(p_body, ''));
begin
  if me is null then raise exception 'login required'; end if;
  perform rate_hit('org2_msg', 40, interval '1 day');
  perform rate_hit('org2_msg_h', 12, interval '1 hour');
  if p_to is null or cardinality(p_to) = 0 or cardinality(p_to) > 5000 then raise exception 'bad input'; end if;
  if length(coalesce(p_title, '')) > 80 or length(bd) > 2000 or length(coalesce(p_unit, '')) > 120 then raise exception 'bad input'; end if;
  if lk is not null and (length(lk) > 500 or not public.is_https(lk) or lk ~ '\s') then raise exception 'bad link'; end if;
  if ph is not null and (length(ph) > 420000 or ph !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$') then raise exception 'bad photo'; end if;
  if bd = '' and ph is null and lk is null then raise exception 'empty'; end if;
  select count(distinct x) into wanted from unnest(p_to) x;
  select coalesce(array_agg(distinct m.member), '{}') into ok from org2_members m where m.owner = me and m.member = any(p_to);
  if cardinality(ok) = 0 then raise exception 'no recipients'; end if;
  -- ১৮০ দিনের পুরোনো নিজের বার্তা মুছে যায় (জায়গা বাঁচাতে)
  delete from org2_messages x where x.sender = me and x.created_at < now() - interval '180 days';
  select coalesce(nullif(btrim(p.name), ''), 'দায়িত্বশীল') into nm from profiles p where p.id = me;
  insert into org2_messages (sender, sender_name, unit_name, title, body, link, photo, recipients)
  values (me, left(coalesce(nm, 'দায়িত্বশীল'), 80), btrim(coalesce(p_unit, '')), btrim(coalesce(p_title, '')), bd, lk, ph, cardinality(ok))
  returning id into mid;
  insert into org2_message_to (message_id, member) select mid, x from unnest(ok) x;
  return jsonb_build_object('id', mid, 'sent', cardinality(ok), 'skipped', wanted - cardinality(ok));
end $$;

-- আমার কাছে আসা বার্তা (ছবি ছাড়া তালিকা; ছবি org2_msg_get-এ)
create or replace function public.org2_msg_inbox(p_before timestamptz default null) returns jsonb
language sql security definer stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.j order by x.at desc), '[]'::jsonb) from (
    select jsonb_build_object('id', m.id, 'sender', m.sender, 'sender_name', m.sender_name, 'unit_name', m.unit_name, 'title', m.title,
      'body', m.body, 'link', m.link, 'has_photo', m.photo is not null, 'read_at', t.read_at, 'created_at', m.created_at) j, m.created_at at
    from org2_message_to t join org2_messages m on m.id = t.message_id
    where t.member = auth.uid() and not t.hidden and (p_before is null or m.created_at < p_before)
    order by m.created_at desc limit 60) x;
$$;

create or replace function public.org2_msg_unread() returns int
language sql security definer stable set search_path = public, pg_temp as $$
  select count(*)::int from org2_message_to t where t.member = auth.uid() and t.read_at is null and not t.hidden;
$$;

-- একটি বার্তা (ছবিসহ)। প্রাপক খুললে "দেখেছেন" হয়; প্রেরক খুললে সঙ্গে হিসাবও পান
create or replace function public.org2_msg_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m org2_messages;
  t org2_message_to;
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  select * into m from org2_messages x where x.id = p_id;
  if not found then return null; end if;
  if m.sender <> auth.uid() then
    update org2_message_to x set read_at = coalesce(x.read_at, now()) where x.message_id = p_id and x.member = auth.uid() and not x.hidden returning * into t;
    if t.message_id is null then return null; end if;
  end if;
  return jsonb_build_object('id', m.id, 'sender', m.sender, 'sender_name', m.sender_name, 'unit_name', m.unit_name, 'title', m.title, 'body', m.body,
    'link', m.link, 'photo', m.photo, 'created_at', m.created_at, 'mine', m.sender = auth.uid(), 'read_at', t.read_at,
    'recipients', case when m.sender = auth.uid() then m.recipients end,
    'read', case when m.sender = auth.uid() then (select count(*) from org2_message_to x where x.message_id = m.id and x.read_at is not null) end);
end $$;

-- আমার পাঠানো বার্তা ও কতজন দেখেছেন
create or replace function public.org2_msg_sent() returns jsonb
language sql security definer stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'unit_name', m.unit_name, 'title', m.title, 'body', m.body, 'link', m.link,
    'has_photo', m.photo is not null, 'recipients', m.recipients, 'pushed', m.pushed_at is not null, 'created_at', m.created_at,
    'read', (select count(*) from org2_message_to t where t.message_id = m.id and t.read_at is not null)) order by m.created_at desc), '[]'::jsonb)
  from (select * from org2_messages x where x.sender = auth.uid() order by x.created_at desc limit 100) m;
$$;

-- প্রেরকের জন্য: কে দেখেছেন, কে দেখেননি (id; নাম মেলানো হয় ফোনের কাঠামো থেকে)
create or replace function public.org2_msg_readers(p_id uuid) returns jsonb
language sql security definer stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('member', t.member, 'read_at', t.read_at) order by t.read_at nulls last), '[]'::jsonb)
  from org2_message_to t join org2_messages m on m.id = t.message_id
  where t.message_id = p_id and m.sender = auth.uid();
$$;

-- প্রেরক মুছলে সবার কাছ থেকে মুছে যায়; প্রাপক মুছলে শুধু তাঁর তালিকা থেকে
create or replace function public.org2_msg_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  delete from org2_messages m where m.id = p_id and m.sender = auth.uid();
  if not found then
    update org2_message_to t set hidden = true, read_at = coalesce(t.read_at, now()) where t.message_id = p_id and t.member = auth.uid();
  end if;
end $$;

revoke execute on function public.org2_msg_send(uuid[], text, text, text, text, text), public.org2_msg_inbox(timestamptz), public.org2_msg_unread(),
  public.org2_msg_get(uuid), public.org2_msg_sent(), public.org2_msg_readers(uuid), public.org2_msg_delete(uuid) from public, anon;
grant execute on function public.org2_msg_send(uuid[], text, text, text, text, text), public.org2_msg_inbox(timestamptz), public.org2_msg_unread(),
  public.org2_msg_get(uuid), public.org2_msg_sent(), public.org2_msg_readers(uuid), public.org2_msg_delete(uuid) to authenticated;

-- =====================================================================
-- ---------- ১২. রিপোর্টের নোটিফিকেশন ----------
-- কেউ রিপোর্ট পাঠালে প্রাপকের ফোনে, আর সিগনেচার হলে প্রেরকের ফোনে নোটিফিকেশন যায় (Edge Function org-push)।
-- প্রতিটি নোটিফিকেশন একবারই যায় — নিচের দুই ঘরে সময় লেখা থাকে। একই রিপোর্ট আবার পাঠালে আবার যায়।
-- =====================================================================
alter table public.reports add column if not exists pushed_at timestamptz;
alter table public.reports add column if not exists signed_pushed_at timestamptz;

create or replace function public.reports_repush() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  -- আবার পাঠানো হলে (sent_at বদলালে) নতুন করে নোটিফিকেশন যাওয়ার সুযোগ
  if new.sent_at is distinct from old.sent_at then new.pushed_at := null; end if;
  return new;
end $$;
drop trigger if exists reports_repush on public.reports;
create trigger reports_repush before update of sent_at on public.reports for each row execute function public.reports_repush();

-- =====================================================================
-- ---------- ১৩. অ্যাপ আপডেট (ধাপে ধাপে মনে করানো ও জোর), কে কোন সংস্করণে, মতামত/বাগ রিপোর্ট, ব্যবহারকারীর হিসাব,
--                ডিজিটাল পণ্য ও শপের পুরো পর্দার ব্যানার ----------
-- =====================================================================

-- ---- অ্যাপ আপডেটের সেটিং: at = প্রকাশের সময়, remind = কত নম্বর দিনে মনে করাবে (যেমন [1, 3]), force = যত নম্বর দিন থেকে
--      আপডেট ছাড়া অ্যাপ চলবে না (০ = কখনো নয়)। সব অ্যাডমিন প্যানেল থেকে।
create or replace function public.app_update_ok(j jsonb) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_typeof(j) = 'object' and length(j::text) <= 3000
     and (not j ? 'latest' or coalesce(j->>'latest', '') ~ '^\d{1,3}(\.\d{1,3}){0,2}$')
     and (coalesce(j->>'min', '') = '' or (j->>'min') ~ '^\d{1,3}(\.\d{1,3}){0,2}$')
     and (coalesce(j->>'android', '') = '' or public.is_https(j->>'android'))
     and (coalesce(j->>'ios', '') = '' or public.is_https(j->>'ios'))
     and length(coalesce(j->>'notes', '')) <= 500
     and (not j ? 'at' or (jsonb_typeof(j->'at') = 'string' and length(j->>'at') <= 40))
     and (not j ? 'force' or (jsonb_typeof(j->'force') = 'number' and (j->>'force')::numeric between 0 and 90))
     and (not j ? 'remind' or (jsonb_typeof(j->'remind') = 'array' and jsonb_array_length(j->'remind') <= 10
          and not exists (select 1 from jsonb_array_elements(j->'remind') d where jsonb_typeof(d) <> 'number' or (d #>> '{}')::numeric not between 1 and 60)));
$$;

-- ---- কোন ফোনে কোন সংস্করণ চলছে (অ্যাপ দিনে একবার জানায়) ----
create table if not exists public.app_seen (
  user_id uuid primary key references auth.users on delete cascade,
  version text not null check (version ~ '^\d{1,3}(\.\d{1,3}){0,2}$'),
  platform text not null default 'android' check (platform in ('android', 'ios')),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists app_seen_version on public.app_seen (version);
alter table public.app_seen enable row level security;
revoke all on table public.app_seen from public, anon, authenticated;

create or replace function public.app_seen_ping(p_version text, p_platform text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  perform rate_hit('app_seen', 20, interval '1 day');
  if coalesce(p_version, '') !~ '^\d{1,3}(\.\d{1,3}){0,2}$' or p_platform not in ('android', 'ios') then raise exception 'bad input'; end if;
  insert into app_seen (user_id, version, platform) values (auth.uid(), p_version, p_platform)
  on conflict (user_id) do update set
    updated_at = case when app_seen.version is distinct from excluded.version then now() else app_seen.updated_at end,
    version = excluded.version, platform = excluded.platform, last_seen = now();
end $$;
revoke execute on function public.app_seen_ping(text, text) from public, anon;
grant execute on function public.app_seen_ping(text, text) to authenticated;

-- ---- প্রতিটি সংস্করণ প্রকাশের খাতা (অ্যাডমিন প্যানেলের "আপডেটের ইতিহাস") ----
create table if not exists public.app_releases (
  id uuid primary key default gen_random_uuid(),
  version text not null check (version ~ '^\d{1,3}(\.\d{1,3}){0,2}$'),
  min text not null default '' check (min = '' or min ~ '^\d{1,3}(\.\d{1,3}){0,2}$'),
  notes text not null default '' check (length(notes) <= 500),
  remind int[] not null default '{1,3}',
  force int not null default 5 check (force between 0 and 90),
  pushed boolean not null default false,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists app_releases_new on public.app_releases (created_at desc);
alter table public.app_releases enable row level security;
drop policy if exists "releases: admin read" on public.app_releases;
create policy "releases: admin read" on public.app_releases for select to authenticated using (public.is_shop_admin());
drop policy if exists "releases: admin add" on public.app_releases;
create policy "releases: admin add" on public.app_releases for insert to authenticated with check (public.is_shop_admin());
drop policy if exists "releases: admin edit" on public.app_releases;
create policy "releases: admin edit" on public.app_releases for update to authenticated using (public.is_shop_admin()) with check (public.is_shop_admin());
revoke all on table public.app_releases from public, anon, authenticated;
grant select, insert, update (pushed) on table public.app_releases to authenticated;

-- ---- মতামত, বাগ রিপোর্ট ও ফিচারের অনুরোধ ----
create table if not exists public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete set null,
  kind text not null check (kind in ('bug', 'feature', 'idea')),
  message text not null check (length(btrim(message)) between 10 and 1500),
  version text not null default '' check (length(version) <= 12),
  platform text not null default '' check (platform in ('', 'android', 'ios')),
  status text not null default 'new' check (status in ('new', 'seen', 'done')),
  reply text not null default '' check (length(reply) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists app_feedback_new on public.app_feedback (created_at desc);
create index if not exists app_feedback_user on public.app_feedback (user_id);
alter table public.app_feedback enable row level security;
drop policy if exists "feedback: admin read" on public.app_feedback;
create policy "feedback: admin read" on public.app_feedback for select to authenticated using (public.is_shop_admin());
drop policy if exists "feedback: admin edit" on public.app_feedback;
create policy "feedback: admin edit" on public.app_feedback for update to authenticated using (public.is_shop_admin()) with check (public.is_shop_admin());
drop policy if exists "feedback: admin delete" on public.app_feedback;
create policy "feedback: admin delete" on public.app_feedback for delete to authenticated using (public.is_shop_admin());
revoke all on table public.app_feedback from public, anon, authenticated;
grant select, delete, update (status, reply, updated_at) on table public.app_feedback to authenticated;

create or replace function public.feedback_send(p_kind text, p_message text, p_version text, p_platform text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  fid uuid;
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  perform rate_hit('feedback', 10, interval '1 day');
  if p_kind not in ('bug', 'feature', 'idea') or length(btrim(coalesce(p_message, ''))) not between 10 and 1500 then raise exception 'bad input'; end if;
  insert into app_feedback (user_id, kind, message, version, platform)
  values (auth.uid(), p_kind, btrim(p_message), left(coalesce(p_version, ''), 12), case when p_platform in ('android', 'ios') then p_platform else '' end)
  returning id into fid;
  return fid;
end $$;
create or replace function public.feedback_mine() returns jsonb
language sql security definer stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'message', f.message, 'status', f.status, 'reply', f.reply, 'created_at', f.created_at)
    order by f.created_at desc), '[]'::jsonb)
  from (select * from app_feedback x where x.user_id = auth.uid() order by x.created_at desc limit 30) f;
$$;
revoke execute on function public.feedback_send(text, text, text, text), public.feedback_mine() from public, anon;
grant execute on function public.feedback_send(text, text, text, text), public.feedback_mine() to authenticated;

-- অ্যাডমিনের জন্য মতামতের তালিকা (পাঠানোর নাম ও পরিচয় কোডসহ)
create or replace function public.admin_feedback(p_status text default null) returns jsonb
language plpgsql security definer stable set search_path = public, pg_temp as $$
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'message', f.message, 'status', f.status, 'reply', f.reply,
      'version', f.version, 'platform', f.platform, 'created_at', f.created_at, 'name', coalesce(p.name, ''), 'code', coalesce(p.code, ''),
      'email', coalesce(u.email, '')) order by f.created_at desc)
    from (select * from app_feedback x where p_status is null or x.status = p_status order by x.created_at desc limit 300) f
    left join profiles p on p.id = f.user_id
    left join auth.users u on u.id = f.user_id), '[]'::jsonb);
end $$;
revoke execute on function public.admin_feedback(text) from public, anon;
grant execute on function public.admin_feedback(text) to authenticated;

-- ---- ব্যবহারকারীর হিসাব: মোট অ্যাকাউন্ট, নতুন, সক্রিয়, কোন সংস্করণে কতজন, সাম্প্রতিক ব্যবহারকারী ----
create or replace function public.admin_user_stats() returns jsonb
language plpgsql security definer stable set search_path = public, pg_temp as $$
declare
  d0 timestamptz := (date_trunc('day', now() at time zone 'Asia/Dhaka')) at time zone 'Asia/Dhaka';
  latest text;
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  select app_update->>'latest' into latest from app_config where id = 1;
  return jsonb_build_object(
    'accounts', (select count(*) from auth.users),
    'profiles', (select count(*) from profiles),
    'new_today', (select count(*) from auth.users where created_at >= d0),
    'new_7', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'new_30', (select count(*) from auth.users where created_at >= now() - interval '30 days'),
    'active_today', (select count(*) from app_seen where last_seen >= d0),
    'active_7', (select count(*) from app_seen where last_seen >= now() - interval '7 days'),
    'active_30', (select count(*) from app_seen where last_seen >= now() - interval '30 days'),
    'push_devices', (select count(*) from push_tokens where enabled),
    'latest', coalesce(latest, ''),
    'versions', coalesce((select jsonb_agg(jsonb_build_object('version', version, 'n', n) order by n desc)
      from (select version, count(*) n from app_seen group by version) v), '[]'::jsonb),
    'platforms', coalesce((select jsonb_object_agg(platform, n) from (select platform, count(*) n from app_seen group by platform) p), '{}'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', g.day::date, 'new', coalesce(a.n, 0)) order by g.day)
      from generate_series((now() at time zone 'Asia/Dhaka')::date - 29, (now() at time zone 'Asia/Dhaka')::date, interval '1 day') g(day)
      left join (select (created_at at time zone 'Asia/Dhaka')::date d, count(*) n from auth.users where created_at >= d0 - interval '30 days' group by 1) a
        on a.d = g.day::date), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('name', coalesce(p.name, ''), 'code', coalesce(p.code, ''), 'email', u.email, 'joined', u.created_at,
        'last_sign_in', u.last_sign_in_at, 'version', s.version, 'platform', s.platform, 'last_seen', s.last_seen) order by u.created_at desc)
      from (select * from auth.users order by created_at desc limit 200) u
      left join profiles p on p.id = u.id
      left join app_seen s on s.user_id = u.id), '[]'::jsonb)
  );
end $$;
revoke execute on function public.admin_user_stats() from public, anon;
grant execute on function public.admin_user_stats() to authenticated;

-- ---- পুশ: আপডেটের নোটিফিকেশন (চাপলে অ্যাপের "অ্যাপ আপডেট" পাতা), শুধু পুরনো সংস্করণের ফোনে পাঠানো যায় ----
alter table public.push_messages drop constraint if exists push_messages_action_check;
alter table public.push_messages add constraint push_messages_action_check check (action in ('none', 'shop', 'product', 'category', 'url', 'donate', 'update'));
alter table public.push_messages drop constraint if exists push_messages_audience_check;
alter table public.push_messages add constraint push_messages_audience_check check (audience in ('all', 'test', 'outdated'));

-- ---- ডিজিটাল পণ্য: ডেলিভারি নেই; কেনার পর (পেমেন্ট হলে বা অ্যাডমিন "ডেলিভারি হয়েছে" করলে) গোপন লিংক পাওয়া যায় ----
alter table public.shop_products add column if not exists kind text not null default 'physical';
alter table public.shop_products drop constraint if exists shop_products_kind_check;
alter table public.shop_products add constraint shop_products_kind_check check (kind in ('physical', 'digital'));
create table if not exists public.shop_digital (
  product_id uuid primary key references public.shop_products on delete cascade,
  url text not null check (public.is_https(url) and length(url) <= 1000),
  note text not null default '' check (length(note) <= 300),
  updated_at timestamptz not null default now()
);
alter table public.shop_digital enable row level security;
drop policy if exists "digital: admin all" on public.shop_digital;
create policy "digital: admin all" on public.shop_digital for all to authenticated using (public.is_shop_admin()) with check (public.is_shop_admin());
revoke all on table public.shop_digital from public, anon, authenticated;
grant select, insert, update, delete on table public.shop_digital to authenticated;

create or replace function public.shop_my_digital(p_code text) returns jsonb
language plpgsql security definer stable set search_path = public, pg_temp as $$
declare
  o shop_orders%rowtype;
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  select * into o from shop_orders where code = upper(btrim(coalesce(p_code, ''))) and user_id = auth.uid();
  if not found or o.status = 'cancelled' or not (o.pay_status = 'paid' or o.status = 'delivered') then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('title', i.title, 'url', d.url, 'note', d.note))
    from (select distinct product_id, title from shop_order_items where order_id = o.id) i
    join shop_products p on p.id = i.product_id and p.kind = 'digital'
    join shop_digital d on d.product_id = i.product_id), '[]'::jsonb);
end $$;
revoke execute on function public.shop_my_digital(text) from public, anon;
grant execute on function public.shop_my_digital(text) to authenticated;

-- অর্ডার দেওয়া (ডিজিটাল পণ্যসহ): শুধু ডিজিটাল পণ্য হলে ঠিকানা ও ডেলিভারি এলাকা লাগে না, চার্জ ০; ডিজিটালের স্টক কমে না
create or replace function public.place_order(
  p_items jsonb, p_name text, p_phone text, p_address text, p_city text, p_area text, p_note text, p_payment text default 'cod'
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg app_config%rowtype;
  zone jsonb;
  it record;
  prod shop_products%rowtype;
  var shop_variants%rowtype;
  sub numeric(12, 2) := 0;
  fee numeric(12, 2) := 0;
  oid uuid;
  ocode text;
  n int;
  v_phone text := regexp_replace(regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g'), '^(\+?880)', '0');
  zones jsonb;
  physical boolean;
begin
  perform rate_hit('order', 10, interval '1 day');
  if v_phone !~ '^01[3-9][0-9]{8}$' then raise exception 'bad phone'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then raise exception 'bad input'; end if;
  -- কোনো সাধারণ (ডেলিভারির) পণ্য আছে কি না
  select exists (
    select 1 from jsonb_array_elements(p_items) e join shop_products p on p.id::text = e->>'id'
    where jsonb_typeof(e) = 'object' and p.kind <> 'digital') into physical;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80
     or (physical and length(btrim(coalesce(p_address, ''))) not between 5 and 300)
     or length(coalesce(p_address, '')) > 300 or length(coalesce(p_city, '')) > 60 or length(coalesce(p_note, '')) > 300 then
    raise exception 'bad input';
  end if;
  select * into cfg from app_config where id = 1;
  if coalesce(p_payment, '') not in ('cod', 'eps')
     or (p_payment = 'cod' and coalesce((cfg.payments->>'cod')::boolean, true) = false)
     or (p_payment = 'eps' and coalesce((cfg.payments->>'eps')::boolean, false) = false) then
    raise exception 'bad payment';
  end if;
  if physical then
    zones := case when jsonb_array_length(coalesce(cfg.delivery_zones, '[]'::jsonb)) > 0 then cfg.delivery_zones
      else jsonb_build_array(jsonb_build_object('id', 'inside', 'name', 'ঢাকার ভেতরে', 'fee', cfg.delivery_inside), jsonb_build_object('id', 'outside', 'name', 'ঢাকার বাইরে', 'fee', cfg.delivery_outside)) end;
    select z into zone from jsonb_array_elements(zones) z where z->>'id' = coalesce(p_area, '') limit 1;
    if zone is null then raise exception 'bad zone'; end if;
  else
    zone := jsonb_build_object('id', 'digital', 'name', 'ডিজিটাল', 'fee', 0);
  end if;
  select count(*) into n from shop_orders o where o.user_id = auth.uid() and o.status = 'pending';
  if n >= 5 then raise exception 'too many open'; end if;

  loop
    ocode := 'HS' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from shop_orders o where o.code = ocode);
  end loop;
  insert into shop_orders (code, user_id, name, phone, address, city, area, area_name, note, payment, pay_status, subtotal, delivery, total, history)
  values (ocode, auth.uid(), btrim(p_name), v_phone, btrim(coalesce(p_address, '')), btrim(coalesce(p_city, '')), zone->>'id', zone->>'name', btrim(coalesce(p_note, '')),
          p_payment, 'unpaid', 0, 0, 0, jsonb_build_array(jsonb_build_object('s', 'pending', 'at', now())))
  returning id into oid;

  for it in
    select (e->>'id')::uuid as pid, nullif(e->>'variant', '')::uuid as vid, sum((e->>'qty')::int) as qty
    from jsonb_array_elements(p_items) e
    where jsonb_typeof(e) = 'object' and (e->>'id') ~ '^[0-9a-f-]{36}$' and (e->>'qty') ~ '^[0-9]{1,2}$'
      and (coalesce(e->>'variant', '') = '' or (e->>'variant') ~ '^[0-9a-f-]{36}$')
    group by 1, 2
  loop
    if it.qty < 1 or it.qty > 20 then raise exception 'bad qty'; end if;
    select * into prod from shop_products p where p.id = it.pid and p.active;
    if not found then raise exception 'unavailable'; end if;
    if prod.kind = 'digital' then
      -- ডিজিটাল: একটিই যথেষ্ট, স্টক নেই
      if it.vid is not null then raise exception 'unavailable'; end if;
      update shop_products set sold = sold + 1 where id = prod.id;
      insert into shop_order_items (order_id, product_id, title, image, price, qty) values (oid, prod.id, prod.title, prod.images[1], prod.price, 1);
      sub := sub + prod.price;
    elsif exists (select 1 from shop_variants v where v.product_id = prod.id) then
      if it.vid is null then raise exception 'pick variant'; end if;
      select * into var from shop_variants v where v.id = it.vid and v.product_id = prod.id and v.active for update;
      if not found then raise exception 'unavailable'; end if;
      if var.stock < it.qty then raise exception 'out of stock'; end if;
      update shop_variants set stock = stock - it.qty, sold = sold + it.qty where id = var.id;
      update shop_products set sold = sold + it.qty where id = prod.id;
      insert into shop_order_items (order_id, product_id, variant_id, variant, title, image, price, qty)
      values (oid, prod.id, var.id, array_to_string(var.combo, ' / '), prod.title, coalesce(var.image, prod.images[1]), var.price, it.qty);
      sub := sub + var.price * it.qty;
    else
      if it.vid is not null then raise exception 'unavailable'; end if;
      perform 1 from shop_products p where p.id = prod.id for update;
      select * into prod from shop_products p where p.id = it.pid;
      if prod.stock < it.qty then raise exception 'out of stock'; end if;
      update shop_products set stock = stock - it.qty, sold = sold + it.qty where id = prod.id;
      insert into shop_order_items (order_id, product_id, title, image, price, qty)
      values (oid, prod.id, prod.title, prod.images[1], prod.price, it.qty);
      sub := sub + prod.price * it.qty;
    end if;
  end loop;
  if sub = 0 then raise exception 'bad input'; end if;

  if physical then
    fee := (zone->>'fee')::numeric;
    if cfg.free_delivery_over > 0 and sub >= cfg.free_delivery_over then fee := 0; end if;
  end if;
  update shop_orders set subtotal = sub, delivery = fee, total = sub + fee where id = oid;
  return ocode;
end $$;
revoke execute on function public.place_order(jsonb, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text, text, text, text, text, text) to authenticated;

-- বাতিলে স্টক ফেরত: ডিজিটাল পণ্যের স্টক ছোঁয়া হয় না
create or replace function public.shop_restock(p_order uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update shop_variants v set stock = v.stock + i.qty, sold = greatest(v.sold - i.qty, 0)
    from shop_order_items i where i.order_id = p_order and i.variant_id is not null and v.id = i.variant_id;
  update shop_products p set stock = p.stock + x.qty, sold = greatest(p.sold - x.qty, 0)
    from (select product_id, sum(qty) qty from shop_order_items where order_id = p_order and variant_id is null group by 1) x
    where p.id = x.product_id and p.kind <> 'digital';
  update shop_products p set sold = greatest(p.sold - x.qty, 0)
    from (select product_id, sum(qty) qty from shop_order_items where order_id = p_order and (variant_id is not null) group by 1) x where p.id = x.product_id;
  update shop_products p set sold = greatest(p.sold - x.qty, 0)
    from (select product_id, sum(qty) qty from shop_order_items where order_id = p_order and variant_id is null group by 1) x
    where p.id = x.product_id and p.kind = 'digital';
end $$;
revoke execute on function public.shop_restock(uuid) from public, anon, authenticated;

-- ---- শপের সাজ: পুরো পর্দার ব্যানার (popup) যোগ ----
create or replace function public.shop_layout_ok(j jsonb) returns boolean
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  b jsonb;
  x jsonb;
begin
  if jsonb_typeof(j) <> 'object' or length(j::text) > 20000 then return false; end if;
  if j ? 'tagline' and (jsonb_typeof(j->'tagline') <> 'string' or length(j->>'tagline') > 60) then return false; end if;
  if j ? 'banners' then
    if jsonb_typeof(j->'banners') <> 'array' or jsonb_array_length(j->'banners') > 8 then return false; end if;
    for b in select * from jsonb_array_elements(j->'banners') loop
      if jsonb_typeof(b) <> 'object' or not public.is_https(b->>'image') or length(coalesce(b->>'title', '')) > 80 or length(coalesce(b->>'sub', '')) > 120
         or coalesce(b->>'action', 'none') not in ('none', 'shop', 'product', 'category', 'url', 'list') or length(coalesce(b->>'target', '')) > 600
         or (b->>'action' = 'url' and not public.is_https(b->>'target')) then
        return false;
      end if;
    end loop;
  end if;
  if j ? 'popup' then
    b := j->'popup';
    if jsonb_typeof(b) <> 'object' or length(b::text) > 2000 then return false; end if;
    if coalesce((b->>'on')::boolean, false) and (not public.is_https(b->>'image')
       or length(coalesce(b->>'title', '')) > 80 or length(coalesce(b->>'sub', '')) > 120
       or coalesce(b->>'action', 'none') not in ('none', 'shop', 'product', 'category', 'url', 'list') or length(coalesce(b->>'target', '')) > 600
       or (b->>'action' = 'url' and not public.is_https(b->>'target'))
       or coalesce(b->>'every', 'day') not in ('day', 'open', 'once')) then
      return false;
    end if;
  end if;
  if j ? 'sections' then
    if jsonb_typeof(j->'sections') <> 'array' or jsonb_array_length(j->'sections') > 10 then return false; end if;
    for x in select * from jsonb_array_elements(j->'sections') loop
      if jsonb_typeof(x) <> 'object' or coalesce(x->>'id', '') not in ('banners', 'categories', 'offers', 'popular', 'featured', 'new')
         or length(coalesce(x->>'title', '')) > 40 or length(coalesce(x->>'sub', '')) > 60 then
        return false;
      end if;
    end loop;
  end if;
  return true;
end $$;

-- =====================================================================
-- ---------- ১৪. জনশক্তি দেখবেন শুধু নিজের ঊর্ধ্বতন দায়িত্বশীলদের ----------
-- কাঠামো দায়িত্বশীলের ফোনে থাকে; তিনি শুধু কাঠামোর "কঙ্কাল" (ইউনিট ও তার ওপর-নিচ সম্পর্ক, প্রতিটি ইউনিটের দায়িত্বশীলের নাম-পদ-মান)
-- আর কোন যুক্ত মানুষ কোন ইউনিটে — এটুকু সার্ভারে রাখেন। জনশক্তি সরাসরি পড়তে পারেন না; শুধু org2_my_chain() দিয়ে
-- নিজের ইউনিট থেকে মূল পর্যন্ত সরল রেখার দায়িত্বশীলদের পান — পাশের ইউনিট বা অন্য কোনো জনশক্তি কখনো নয়।
-- =====================================================================
create table if not exists public.org2_public (
  owner uuid primary key references auth.users on delete cascade,
  units jsonb not null default '[]'::jsonb,
  leaders jsonb not null default '[]'::jsonb,
  member_units jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(units) = 'array' and jsonb_typeof(leaders) = 'array' and jsonb_typeof(member_units) = 'object'),
  check (pg_column_size(units) + pg_column_size(leaders) + pg_column_size(member_units) < 600000)
);
alter table public.org2_public enable row level security;
revoke all on table public.org2_public from public, anon, authenticated;

create or replace function public.org2_publish(p_units jsonb, p_leaders jsonb, p_members jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  perform rate_hit('org2_publish', 120, interval '1 day');
  if jsonb_typeof(p_units) <> 'array' or jsonb_typeof(p_leaders) <> 'array' or jsonb_typeof(p_members) <> 'object'
     or jsonb_array_length(p_units) > 2000 or jsonb_array_length(p_leaders) > 5000
     or exists (select 1 from jsonb_array_elements(p_units) u where jsonb_typeof(u) <> 'object' or length(coalesce(u->>'id', '')) not between 1 and 40
                or length(coalesce(u->>'name', '')) > 80 or length(coalesce(u->>'type', '')) > 40 or length(coalesce(u->>'parent', '')) > 40)
     or exists (select 1 from jsonb_array_elements(p_leaders) l where jsonb_typeof(l) <> 'object' or length(coalesce(l->>'unit', '')) > 40
                or length(coalesce(l->>'name', '')) > 80 or length(coalesce(l->>'post', '')) > 40 or length(coalesce(l->>'rank', '')) > 20)
     or exists (select 1 from jsonb_each(p_members) m where m.key !~ '^[0-9a-f-]{36}$' or jsonb_typeof(m.value) <> 'string' or length(m.value #>> '{}') > 40) then
    raise exception 'bad input';
  end if;
  insert into org2_public (owner, units, leaders, member_units, updated_at)
  values (auth.uid(),
    (select coalesce(jsonb_agg(jsonb_build_object('id', u->>'id', 'parent', coalesce(u->>'parent', ''), 'name', u->>'name', 'type', coalesce(u->>'type', ''))), '[]'::jsonb) from jsonb_array_elements(p_units) u),
    (select coalesce(jsonb_agg(jsonb_build_object('unit', l->>'unit', 'name', l->>'name', 'post', coalesce(l->>'post', ''), 'rank', coalesce(l->>'rank', ''))), '[]'::jsonb) from jsonb_array_elements(p_leaders) l),
    p_members, now())
  on conflict (owner) do update set units = excluded.units, leaders = excluded.leaders, member_units = excluded.member_units, updated_at = now();
end $$;

-- আমার ঊর্ধ্বতন দায়িত্বশীল: যে কাঠামোয় আমি যুক্ত (org2_members), সেখানে আমার ইউনিট থেকে মূল পর্যন্ত প্রতিটি ইউনিটের দায়িত্বশীল
create or replace function public.org2_my_chain() returns jsonb
language plpgsql security definer stable set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  r record;
  cur text;
  u jsonb;
  chain jsonb;
  out jsonb := '[]'::jsonb;
  i int;
begin
  if me is null then raise exception 'login required'; end if;
  for r in
    select p.owner, p.units, p.leaders, p.member_units ->> me::text as unit_id, coalesce(pr.name, '') as owner_name
    from org2_public p
    join org2_members m on m.owner = p.owner and m.member = me
    left join profiles pr on pr.id = p.owner
    where p.member_units ? me::text
  loop
    chain := '[]'::jsonb;
    cur := r.unit_id;
    i := 0;
    while cur is not null and cur <> '' and i < 12 loop
      select x into u from jsonb_array_elements(r.units) x where x->>'id' = cur limit 1;
      exit when u is null;
      chain := jsonb_build_array(jsonb_build_object(
        'name', u->>'name', 'type', u->>'type', 'mine', i = 0,
        'leaders', coalesce((select jsonb_agg(jsonb_build_object('name', l->>'name', 'post', l->>'post', 'rank', l->>'rank'))
                             from jsonb_array_elements(r.leaders) l where l->>'unit' = cur), '[]'::jsonb))) || chain;
      cur := u->>'parent';
      i := i + 1;
    end loop;
    if jsonb_array_length(chain) > 0 then
      out := out || jsonb_build_array(jsonb_build_object('owner', r.owner, 'owner_name', r.owner_name, 'chain', chain));
    end if;
  end loop;
  return out;
end $$;
revoke execute on function public.org2_publish(jsonb, jsonb, jsonb), public.org2_my_chain() from public, anon;
grant execute on function public.org2_publish(jsonb, jsonb, jsonb), public.org2_my_chain() to authenticated;

-- =====================================================================
-- ---------- ১৫. সীরাহ: অডিও লেকচারের প্লেলিস্ট ----------
-- অ্যাডমিন (ড্যাশবোর্ড থেকে) পর্ব যোগ করেন: নম্বর, নাম, জীবনের ধাপ, অডিও (এই স্টোরেজে আপলোড বা অন্য https ঠিকানা)।
-- সবাই শুধু প্রকাশিত পর্ব পড়তে পারেন; লেখা-মোছা শুধু অ্যাডমিনের।
-- অনুমতি নিয়েই অডিও রাখুন (যেমন Raindrops Media / Seerah Network-এর লিখিত অনুমতি)।
-- =====================================================================
create table if not exists public.seerah_episodes (
  id uuid primary key default gen_random_uuid(),
  num int not null unique check (num between 0 and 9999),
  title text not null check (length(btrim(title)) between 1 and 160),
  era text not null default 'makki' check (era in ('intro', 'makki', 'madani', 'other')),
  audio_url text not null check (audio_url ~ '^https://[^\s]+$' and length(audio_url) <= 600),
  duration_sec int not null default 0 check (duration_sec between 0 and 36000),
  size_bytes bigint not null default 0 check (size_bytes between 0 and 1073741824),
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists seerah_episodes_num on public.seerah_episodes (num);
alter table public.seerah_episodes enable row level security;
revoke all on table public.seerah_episodes from public, anon, authenticated;
grant select on table public.seerah_episodes to anon, authenticated;
grant insert, update, delete on table public.seerah_episodes to authenticated;
drop policy if exists "seerah: read published" on public.seerah_episodes;
create policy "seerah: read published" on public.seerah_episodes for select to anon, authenticated using (published or public.is_shop_admin());
drop policy if exists "seerah: admin insert" on public.seerah_episodes;
create policy "seerah: admin insert" on public.seerah_episodes for insert to authenticated with check (public.is_shop_admin());
drop policy if exists "seerah: admin update" on public.seerah_episodes;
create policy "seerah: admin update" on public.seerah_episodes for update to authenticated using (public.is_shop_admin()) with check (public.is_shop_admin());
drop policy if exists "seerah: admin delete" on public.seerah_episodes;
create policy "seerah: admin delete" on public.seerah_episodes for delete to authenticated using (public.is_shop_admin());

create or replace function public.seerah_touch() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists seerah_touch on public.seerah_episodes;
create trigger seerah_touch before update on public.seerah_episodes for each row execute function public.seerah_touch();

-- সিরিজের নাম ও কৃতজ্ঞতা (অ্যাপের সীরাহ পাতার ওপরে)
alter table public.app_config add column if not exists seerah jsonb not null default '{"title":"সীরাতুন নবী (সা.)","credit":"","note":""}'::jsonb;
alter table public.app_config drop constraint if exists app_config_seerah_check;
alter table public.app_config add constraint app_config_seerah_check check (jsonb_typeof(seerah) = 'object' and octet_length(seerah::text) < 2000);

-- অডিওর স্টোরেজ: সবাই শুনতে পারেন, আপলোড শুধু অ্যাডমিন (একটি ফাইল সর্বোচ্চ ৫০ MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('seerah', 'seerah', true, 52428800, array['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/x-m4a', 'audio/ogg']) on conflict (id) do update set public = true, file_size_limit = 52428800, allowed_mime_types = array['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/x-m4a', 'audio/ogg'];
drop policy if exists "seerah audio: admin write" on storage.objects;
create policy "seerah audio: admin write" on storage.objects for all to authenticated
  using (bucket_id = 'seerah' and public.is_shop_admin()) with check (bucket_id = 'seerah' and public.is_shop_admin());

-- =====================================================================
-- ---------- ১৬. রিজালুল ফজর • ফজরের হিরো ----------
-- পয়েন্ট, লিডারবোর্ড, ফজর সাথী (একে অন্যের QR স্ক্যান), মসজিদের QR, লাইভ কাউন্টার, দাওয়াত ও ক্যাম্পেইন।
-- গোপনীয়তা: রিপোর্টের লেখা কখনো সার্ভারে আসে না — আসে শুধু দিনের মোট পয়েন্ট, দিনটি সফল কি না, ফজর হয়েছে কি না।
-- লিডারবোর্ডে আসল নাম, ছবি বা কোড নয়; ব্যবহারকারীর বেছে নেওয়া ছদ্মনাম দেখায়, চাইলে পুরোপুরি লুকানো যায়।
-- ফাঁকি ঠেকাতে: ফোনের পয়েন্টের দিনপ্রতি সীমা আছে, শুধু শেষ ১০ দিনের দিন জমা নেয়; ফজর সাথী ও মসজিদের পয়েন্ট
-- সার্ভার নিজে দেয় (ফোন পাঠাতে পারে না); সাথীর QR প্রতি ৩০ সেকেন্ডে বদলায়, তাই ছবি তুলে পাঠালে কাজ করে না।
-- সব টেবিল সরাসরি বন্ধ; কাজ শুধু নিচের ফাংশন দিয়ে।
-- =====================================================================

-- ঢাকার আজকের তারিখ ও দিনের মিনিট
create or replace function public.hero_today() returns date
language sql stable set search_path = public, pg_temp as $$ select (now() at time zone 'Asia/Dhaka')::date $$;
create or replace function public.hero_minute() returns int
language sql stable set search_path = public, pg_temp as $$
  select extract(hour from (now() at time zone 'Asia/Dhaka'))::int * 60 + extract(minute from (now() at time zone 'Asia/Dhaka'))::int
$$;
-- সপ্তাহ শনিবার থেকে শুক্রবার
create or replace function public.hero_wk(d date) returns date
language sql immutable set search_path = public, pg_temp as $$ select d - ((extract(isodow from d)::int + 1) % 7) $$;
-- ফজর সাথী ও মসজিদের QR চলে শুধু ভোরে (ঢাকা): ৩:৩০ থেকে ৭:৩০
create or replace function public.hero_fajr_open() returns boolean
language sql stable set search_path = public, pg_temp as $$ select public.hero_minute() between 210 and 450 $$;
-- int-এর ১ বিট গোনা (সপ্তাহের ৭ দিন)
create or replace function public.hero_bits(x int) returns int
language sql immutable set search_path = public, pg_temp as $$ select count(*)::int from generate_series(0, 6) i where (x >> i) & 1 = 1 $$;
create or replace function public.hero_hex(p text) returns text
language sql immutable set search_path = public, pg_temp as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

create table if not exists public.hero_users (
  user_id uuid primary key references auth.users on delete cascade,
  alias text not null check (length(alias) between 2 and 24),
  show boolean not null default true,
  ref_code text unique not null check (ref_code ~ '^[A-Z2-9]{6}$'),
  referred_by uuid references auth.users on delete set null,
  ref_ok boolean not null default false,
  refs int not null default 0,
  ok_days int not null default 0,
  fajr_days int not null default 0,
  total int not null default 0,
  streak int not null default 0,
  best int not null default 0,
  pals int not null default 0,
  flagged boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hero_users_total on public.hero_users (total desc);

-- প্রতি সপ্তাহে একজনের একটি সারি: p = ফোনের হিসাবের পয়েন্ট, s = সার্ভারের দেওয়া পয়েন্ট (শনি..শুক্র)
create table if not exists public.hero_weeks (
  user_id uuid not null references auth.users on delete cascade,
  wk date not null,
  p int[] not null default '{0,0,0,0,0,0,0}',
  s int[] not null default '{0,0,0,0,0,0,0}',
  ok int not null default 0 check (ok between 0 and 127),
  f int not null default 0 check (f between 0 and 127),
  total int not null default 0,
  days int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, wk),
  check (array_length(p, 1) = 7 and array_length(s, 1) = 7)
);
create index if not exists hero_weeks_rank on public.hero_weeks (wk, days desc, total desc);

create or replace function public.hero_weeks_sum() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.total := (select coalesce(sum(x), 0) from unnest(new.p) x) + (select coalesce(sum(x), 0) from unnest(new.s) x);
  new.days := public.hero_bits(new.ok);
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists hero_weeks_sum on public.hero_weeks;
create trigger hero_weeks_sum before insert or update on public.hero_weeks for each row execute function public.hero_weeks_sum();

-- প্রতিদিনের ভোরের অবস্থা (৩০ দিন পরে মুছে যায়)
create table if not exists public.hero_fajr (
  user_id uuid not null references auth.users on delete cascade,
  d date not null,
  ci boolean not null default false,
  got10 boolean not null default false,
  scans int not null default 0,
  mosque uuid,
  primary key (user_id, d)
);
create index if not exists hero_fajr_d on public.hero_fajr (d);

-- সাথীর QR বানানোর দৈনিক গোপন বীজ
create table if not exists public.hero_seed (
  user_id uuid primary key references auth.users on delete cascade,
  seed text not null,
  d date not null
);
-- লাইভ কাউন্টার: আজ ফজরে কতজন জেগেছে
create table if not exists public.hero_live (
  d date primary key,
  n int not null default 0
);
create table if not exists public.hero_mosques (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 80),
  area text not null default '' check (length(area) <= 80),
  secret text not null check (secret ~ '^[0-9a-f]{24}$'),
  created_by uuid references auth.users on delete set null,
  active boolean not null default true,
  scans int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists hero_mosques_by on public.hero_mosques (created_by);
create table if not exists public.hero_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 2 and 80),
  body text not null default '' check (length(body) <= 600),
  kind text not null check (kind in ('fajr', 'days', 'points')),
  target int not null check (target between 1 and 100000),
  starts date not null,
  ends date not null,
  prize text not null default '' check (length(prize) <= 200),
  image text check (image is null or public.is_https(image)),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends >= starts and ends - starts <= 120)
);
create table if not exists public.hero_joins (
  campaign uuid not null references public.hero_campaigns on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (campaign, user_id)
);
create table if not exists public.hero_winners (
  campaign uuid not null references public.hero_campaigns on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  picked_at timestamptz not null default now(),
  primary key (campaign, user_id)
);

alter table public.hero_users enable row level security;
alter table public.hero_weeks enable row level security;
alter table public.hero_fajr enable row level security;
alter table public.hero_seed enable row level security;
alter table public.hero_live enable row level security;
alter table public.hero_mosques enable row level security;
alter table public.hero_campaigns enable row level security;
alter table public.hero_joins enable row level security;
alter table public.hero_winners enable row level security;
revoke all on table public.hero_users, public.hero_weeks, public.hero_fajr, public.hero_seed, public.hero_live,
  public.hero_mosques, public.hero_campaigns, public.hero_joins, public.hero_winners from public, anon, authenticated;

-- ৬ অক্ষরের দাওয়াত কোড
create or replace function public.hero_code6() returns text
language plpgsql volatile set search_path = public, pg_temp as $$
declare
  c text;
begin
  for i in 1..20 loop
    c := left(public.org2_new_code(), 6);
    if not exists (select 1 from hero_users where ref_code = c) then return c; end if;
  end loop;
  raise exception 'try again';
end $$;

-- আমার সারি না থাকলে তৈরি (ছদ্মনাম: "ফজরের হিরো" + ৪ অঙ্ক)
create or replace function public.hero_ensure(u uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if u is null then raise exception 'login required'; end if;
  if exists (select 1 from hero_users where user_id = u) then return; end if;
  insert into hero_users (user_id, alias, ref_code)
  values (u, 'হিরো ' || translate(lpad((floor(random() * 10000))::int::text, 4, '0'), '0123456789', '০১২৩৪৫৬৭৮৯'), public.hero_code6())
  on conflict (user_id) do nothing;
end $$;

-- সার্ভারের দেওয়া পয়েন্ট যোগ (একজনের একটি দিনে)
create or replace function public.hero_add_s(u uuid, d date, pts int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  w date := public.hero_wk(d);
  i int := d - public.hero_wk(d) + 1;
begin
  insert into hero_weeks (user_id, wk) values (u, w) on conflict do nothing;
  update hero_weeks set s[i] = s[i] + pts where user_id = u and wk = w;
  update hero_users set total = total + pts, updated_at = now() where user_id = u;
end $$;

-- ফজরে জেগে থাকার চিহ্ন: লাইভ কাউন্টার একবারই বাড়ে, সপ্তাহের ফজর-বিট বসে
create or replace function public.hero_mark_fajr(u uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t date := public.hero_today();
  w date := public.hero_wk(public.hero_today());
  fresh boolean;
begin
  insert into hero_fajr (user_id, d) values (u, t) on conflict do nothing;
  update hero_fajr set ci = true where user_id = u and d = t and not ci returning true into fresh;
  insert into hero_weeks (user_id, wk) values (u, w) on conflict do nothing;
  update hero_weeks set f = f | (1 << (t - w)) where user_id = u and wk = w;
  if coalesce(fresh, false) then
    insert into hero_live (d, n) values (t, 1) on conflict (d) do update set n = hero_live.n + 1;
    -- পুরনো ভোরের হিসাব ছেঁটে রাখা
    delete from hero_fajr where d < t - 30;
    delete from hero_live where d < t - 60;
  end if;
  return coalesce(fresh, false);
end $$;

create or replace function public.hero_me() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  t date := public.hero_today();
  u hero_users;
  fj hero_fajr;
  w hero_weeks;
  srv jsonb;
  rnk int;
  mname text;
begin
  perform public.hero_ensure(me);
  select * into u from hero_users where user_id = me;
  select * into fj from hero_fajr where user_id = me and d = t;
  select * into w from hero_weeks where user_id = me and wk = public.hero_wk(t);
  select coalesce(jsonb_object_agg((x.wk + (i - 1))::text, x.s[i]), '{}'::jsonb) into srv
  from hero_weeks x, generate_series(1, 7) i
  where x.user_id = me and x.wk >= public.hero_wk(t - 14) and (x.wk + (i - 1)) between t - 14 and t and x.s[i] <> 0;
  if w.user_id is not null then
    select count(*) + 1 into rnk from hero_weeks o where o.wk = w.wk and (o.days > w.days or (o.days = w.days and o.total > w.total));
  end if;
  if fj.mosque is not null then select name into mname from hero_mosques where id = fj.mosque; end if;
  return jsonb_build_object(
    'alias', u.alias, 'show', u.show, 'ref_code', u.ref_code, 'referred', u.referred_by is not null,
    'can_claim', u.referred_by is null and u.created_at > now() - interval '7 days',
    'refs', u.refs, 'total', u.total,
    'stotal', (select coalesce(sum(x), 0) from hero_weeks hw, unnest(hw.s) x where hw.user_id = me),
    'streak', u.streak, 'best', u.best, 'ok_days', u.ok_days, 'fajr_days', u.fajr_days,
    'pals', u.pals, 'server', srv,
    'fajr', jsonb_build_object('ci', coalesce(fj.ci, false), 'got10', coalesce(fj.got10, false), 'scans', coalesce(fj.scans, 0), 'mosque', mname),
    'week', jsonb_build_object('total', coalesce(w.total, 0), 'days', coalesce(w.days, 0), 'rank', rnk,
                               'of', (select count(*) from hero_weeks o where o.wk = public.hero_wk(t))),
    'live', coalesce((select n from hero_live where d = t), 0),
    'open', public.hero_fajr_open(),
    'mosque_maker', public.is_shop_admin() or exists (select 1 from org2_public where owner = me) or exists (select 1 from org2_members where member = me and kind = 'resp')
  );
end $$;

-- ছদ্মনাম ও লিডারবোর্ডে দেখানো
create or replace function public.hero_set(p_alias text, p_show boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a text := btrim(regexp_replace(coalesce(p_alias, ''), '\s+', ' ', 'g'));
begin
  perform public.hero_ensure(auth.uid());
  perform rate_hit('hero_set', 20, interval '1 day');
  if length(a) not between 2 and 24 or a ~ '[<>@/\\:{}\[\]"`]' or a ~* '(https?|www\.)' then raise exception 'bad alias'; end if;
  update hero_users set alias = a, show = coalesce(p_show, true), updated_at = now() where user_id = auth.uid();
  return public.hero_me();
end $$;

-- ফোনের হিসাব জমা: p_days = [{"d":"YYYY-MM-DD","p":পয়েন্ট,"ok":true,"f":true}, ...] (শেষ ১০ দিনের, দিনে সর্বোচ্চ ২০০;
-- অ্যাপের নিয়মে একদিনে সর্বোচ্চ ১৮০ হয়)
create or replace function public.hero_submit(p_days jsonb, p_streak int, p_best int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  t date := public.hero_today();
  e jsonb;
  d date;
  w date;
  i int;
  pts int;
  u hero_users;
  top int;
  hi int;
begin
  perform public.hero_ensure(me);
  perform rate_hit('hero_submit', 300, interval '1 day');
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) > 10 then raise exception 'bad input'; end if;
  for e in select x from jsonb_array_elements(p_days) x loop
    if jsonb_typeof(e) <> 'object' or coalesce(e->>'d', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(e->>'p', '') !~ '^\d{1,4}$' then raise exception 'bad input'; end if;
    d := (e->>'d')::date;
    if d < t - 9 or d > t then continue; end if;
    pts := least(200, (e->>'p')::int);
    w := public.hero_wk(d);
    i := d - w;
    insert into hero_weeks (user_id, wk) values (me, w) on conflict do nothing;
    update hero_weeks set
      p[i + 1] = pts,
      ok = case when coalesce((e->>'ok')::boolean, false) then ok | (1 << i) else ok & ~(1 << i) end,
      f = case when coalesce((e->>'f')::boolean, false) then f | (1 << i) else f end
    where user_id = me and wk = w;
  end loop;
  update hero_users h set
    total = (select coalesce(sum(x.total), 0) from hero_weeks x where x.user_id = me),
    ok_days = (select coalesce(sum(x.days), 0) from hero_weeks x where x.user_id = me),
    fajr_days = (select coalesce(sum(public.hero_bits(x.f)), 0) from hero_weeks x where x.user_id = me),
    streak = least(3650, greatest(0, coalesce(p_streak, 0))),
    best = greatest(h.best, least(3650, greatest(0, coalesce(p_best, 0)))),
    updated_at = now()
  where h.user_id = me
  returning * into u;
  -- অসম্ভব পয়েন্ট (একদিনে ১৮৫-এর বেশি) বা টানা ৭ দিন প্রায় সর্বোচ্চ হলে অ্যাডমিনের যাচাইয়ের জন্য চিহ্ন
  select count(*) filter (where x.p[j] >= 170), count(*) filter (where x.p[j] > 185) into top, hi
  from hero_weeks x, generate_series(1, 7) j
  where x.user_id = me and x.wk >= public.hero_wk(t - 6) and (x.wk + (j - 1)) between t - 6 and t;
  if (top >= 7 or hi > 0) and not u.flagged then update hero_users set flagged = true where user_id = me; end if;
  -- দাওয়াত সত্যি হলো: যাঁকে দাওয়াত দেওয়া হয়েছে তিনি ৭টি সফল দিন পূরণ করলে দাওয়াতদাতা ৩০ পয়েন্ট পান
  if u.referred_by is not null and not u.ref_ok and u.ok_days >= 7 then
    update hero_users set ref_ok = true where user_id = me;
    update hero_users set refs = refs + 1 where user_id = u.referred_by;
    perform public.hero_add_s(u.referred_by, t, 30);
  end if;
  return public.hero_me();
end $$;

-- ফজর চেক-ইন (লাইভ কাউন্টারে যোগ হয়)
create or replace function public.hero_checkin() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  fresh boolean;
begin
  perform public.hero_ensure(auth.uid());
  perform rate_hit('hero_checkin', 20, interval '1 day');
  if not public.hero_fajr_open() then return jsonb_build_object('ok', false, 'why', 'time'); end if;
  fresh := public.hero_mark_fajr(auth.uid());
  return jsonb_build_object('ok', true, 'first', fresh, 'live', (select n from hero_live where d = public.hero_today()));
end $$;

create or replace function public.hero_live() returns jsonb
language sql security definer stable set search_path = public, pg_temp as $$
  select jsonb_build_object('today', coalesce((select n from hero_live where d = public.hero_today()), 0),
                            'yesterday', coalesce((select n from hero_live where d = public.hero_today() - 1), 0))
$$;

-- সাথীর QR-এর দৈনিক বীজ: ফোন এ দিয়ে প্রতি ৩০ সেকেন্ডে নতুন QR বানায়
create or replace function public.hero_qr() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  t date := public.hero_today();
  sd hero_seed;
begin
  perform public.hero_ensure(me);
  perform rate_hit('hero_qr', 60, interval '1 day');
  select * into sd from hero_seed where user_id = me;
  if sd.user_id is null or sd.d <> t then
    insert into hero_seed (user_id, seed, d) values (me, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), t)
    on conflict (user_id) do update set seed = excluded.seed, d = excluded.d
    returning * into sd;
  end if;
  return jsonb_build_object('u', me, 'seed', sd.seed, 'd', sd.d);
end $$;

-- ফজর সাথী: আমি অন্যের QR স্ক্যান করি।
--  • যার QR স্ক্যান হলো সে পায় ১০ (দিনে একবারই; তারপর তার QR আর কেউ স্ক্যান করতে পারে না)
--  • যে স্ক্যান করল: আজ প্রথম ১০ (আগে কারও স্ক্যানে ১০ পেয়ে থাকলে আর নয়), এরপর প্রতিটি নতুন মানুষের জন্য ৪
create or replace function public.hero_scan(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  t date := public.hero_today();
  m text[];
  them uuid;
  win bigint;
  sd hero_seed;
  a hero_fajr;
  b hero_fajr;
  mine int;
  alias text;
begin
  perform public.hero_ensure(me);
  perform rate_hit('hero_scan', 40, interval '1 day');
  m := regexp_match(coalesce(p_code, ''), '^RF1:([0-9a-f-]{36}):([0-9]{6,12}):([0-9a-f]{20})$');
  if m is null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  them := m[1]::uuid;
  if them = me then return jsonb_build_object('ok', false, 'why', 'self'); end if;
  if not public.hero_fajr_open() then return jsonb_build_object('ok', false, 'why', 'time'); end if;
  win := m[2]::bigint;
  if abs(win - floor(extract(epoch from now()) / 30)::bigint) > 2 then return jsonb_build_object('ok', false, 'why', 'old'); end if;
  select * into sd from hero_seed where user_id = them and d = t;
  if sd.user_id is null or left(public.hero_hex(sd.seed || ':' || win), 20) <> m[3] then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  perform public.hero_ensure(them);
  insert into hero_fajr (user_id, d) values (me, t), (them, t) on conflict do nothing;
  -- একসাথে উল্টো দিক থেকে স্ক্যান হলে আটকে না যেতে সবসময় একই ক্রমে তালা
  perform 1 from hero_fajr where d = t and user_id in (me, them) order by user_id for update;
  select * into b from hero_fajr where user_id = them and d = t;
  if b.got10 then return jsonb_build_object('ok', false, 'why', 'used'); end if;
  select * into a from hero_fajr where user_id = me and d = t;
  -- স্ক্যানকারীর পয়েন্ট দিনে প্রথম ১০টি স্ক্যান পর্যন্ত (ভুয়া অ্যাকাউন্ট দিয়ে পয়েন্ট বানানো ঠেকাতে)
  mine := case when not a.got10 then 10 when a.scans >= 10 then 0 else 4 end;
  update hero_fajr set got10 = true, scans = scans + 1 where user_id = them and d = t;
  update hero_fajr set got10 = true, scans = scans + 1 where user_id = me and d = t;
  perform public.hero_add_s(them, t, 10);
  if mine > 0 then perform public.hero_add_s(me, t, mine); end if;
  perform public.hero_mark_fajr(me);
  perform public.hero_mark_fajr(them);
  update hero_users set pals = pals + 1 where user_id in (me, them);
  select h.alias into alias from hero_users h where h.user_id = them;
  return jsonb_build_object('ok', true, 'mine', mine, 'theirs', 10, 'alias', alias);
end $$;

-- মসজিদের QR (দায়িত্বশীল বা অ্যাডমিন বানান; ভোরে স্ক্যান করলে দিনে একবার ১০ পয়েন্ট)
create or replace function public.hero_mosque_create(p_name text, p_area text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  r hero_mosques;
begin
  perform public.hero_ensure(me);
  if not (public.is_shop_admin() or exists (select 1 from org2_public where owner = me) or exists (select 1 from org2_members where member = me and kind = 'resp')) then
    raise exception 'not allowed';
  end if;
  perform rate_hit('hero_mosque_create', 10, interval '1 day');
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80 or length(coalesce(p_area, '')) > 80 then raise exception 'bad input'; end if;
  insert into hero_mosques (name, area, secret, created_by)
  values (btrim(p_name), btrim(coalesce(p_area, '')), left(replace(gen_random_uuid()::text, '-', ''), 24), me)
  returning * into r;
  return jsonb_build_object('id', r.id, 'name', r.name, 'area', r.area, 'code', 'RFM:' || r.id || ':' || r.secret);
end $$;

create or replace function public.hero_mosques_mine() returns jsonb
language sql security definer stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'area', m.area, 'active', m.active, 'scans', m.scans,
                                               'code', 'RFM:' || m.id || ':' || m.secret) order by m.created_at desc), '[]'::jsonb)
  from hero_mosques m where m.created_by = auth.uid()
$$;

create or replace function public.hero_mosque_scan(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  t date := public.hero_today();
  m text[];
  r hero_mosques;
  done uuid;
begin
  perform public.hero_ensure(me);
  perform rate_hit('hero_mosque_scan', 10, interval '1 day');
  m := regexp_match(coalesce(p_code, ''), '^RFM:([0-9a-f-]{36}):([0-9a-f]{24})$');
  if m is null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  select * into r from hero_mosques where id = m[1]::uuid and secret = m[2] and active;
  if r.id is null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  if not public.hero_fajr_open() then return jsonb_build_object('ok', false, 'why', 'time'); end if;
  insert into hero_fajr (user_id, d) values (me, t) on conflict do nothing;
  select mosque into done from hero_fajr where user_id = me and d = t for update;
  if done is not null then return jsonb_build_object('ok', false, 'why', 'used'); end if;
  update hero_fajr set mosque = r.id where user_id = me and d = t;
  update hero_mosques set scans = scans + 1 where id = r.id;
  perform public.hero_add_s(me, t, 10);
  perform public.hero_mark_fajr(me);
  return jsonb_build_object('ok', true, 'mine', 10, 'name', r.name);
end $$;

-- দাওয়াত কোড বসানো (নতুন যোগ দেওয়ার ৭ দিনের মধ্যে, একবারই)
create or replace function public.hero_ref_claim(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  u hero_users;
  them hero_users;
begin
  perform public.hero_ensure(me);
  perform rate_hit('hero_ref_claim', 10, interval '1 day');
  select * into u from hero_users where user_id = me;
  if u.referred_by is not null or u.created_at < now() - interval '7 days' then return jsonb_build_object('ok', false, 'why', 'late'); end if;
  select * into them from hero_users where ref_code = upper(btrim(coalesce(p_code, '')));
  if them.user_id is null or them.user_id = me then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  update hero_users set referred_by = them.user_id where user_id = me;
  return jsonb_build_object('ok', true, 'alias', them.alias);
end $$;

-- একটি সময়সীমায় একজনের পয়েন্ট, সফল দিন ও ফজরের দিন
create or replace function public.hero_range(u uuid, a date, b date) returns table (pts int, days int, fajr int)
language sql security definer stable set search_path = public, pg_temp as $$
  select coalesce(sum(w.p[i] + w.s[i]), 0)::int, coalesce(sum((w.ok >> (i - 1)) & 1), 0)::int, coalesce(sum((w.f >> (i - 1)) & 1), 0)::int
  from hero_weeks w, generate_series(1, 7) i
  where w.user_id = u and w.wk between public.hero_wk(a) and b and (w.wk + (i - 1)) between a and b
$$;

-- লিডারবোর্ড। p_scope: unit (আমার ইউনিট), org (আমার পুরো কাঠামো), all (সারা দেশ)। p_period: week, month, all।
-- ক্রম: আগে সফল দিনের সংখ্যা, সমান হলে পয়েন্ট। শুধু সেরা ১০ জনের ছদ্মনাম আর নিজের অবস্থান।
create or replace function public.hero_board(p_scope text, p_period text, p_owner uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  t date := public.hero_today();
  ow uuid := p_owner;
  pub org2_public;
  ids uuid[];
  my_unit text;
  a date;
  b date;
  res jsonb;
  team jsonb;
begin
  perform public.hero_ensure(me);
  perform rate_hit('hero_board', 120, interval '1 hour');
  if p_scope not in ('unit', 'org', 'all') or p_period not in ('week', 'month', 'all') then raise exception 'bad input'; end if;
  if p_scope <> 'all' then
    if ow is null then
      select coalesce((select owner from org2_public where owner = me),
                      (select m.owner from org2_members m join org2_public p on p.owner = m.owner where m.member = me order by m.updated_at desc limit 1),
                      (select p.owner from org2_public p where p.member_units ? me::text order by p.updated_at desc limit 1))
      into ow;
    end if;
    select * into pub from org2_public where owner = ow;
    if pub.owner is null or not (ow = me or coalesce(pub.member_units, '{}'::jsonb) ? me::text) then
      return jsonb_build_object('scope', p_scope, 'period', p_period, 'none', true);
    end if;
    my_unit := pub.member_units ->> me::text;
    -- ইউনিট: আমার ইউনিটের সবাই; ইউনিট না থাকলে (বা আমি নিজেই কাঠামোর মালিক) পুরো কাঠামো
    select array_agg(distinct k::uuid) into ids
    from (select k from jsonb_each_text(coalesce(pub.member_units, '{}'::jsonb)) e(k, v)
          where p_scope = 'org' or my_unit is null or v = my_unit
          union select ow::text where p_scope = 'org' or my_unit is null) z;
  end if;
  if p_period = 'week' then a := public.hero_wk(t); b := a + 6;
  elsif p_period = 'month' then a := date_trunc('month', t)::date; b := (date_trunc('month', t) + interval '1 month')::date - 1;
  end if;

  with base as (
    select h.user_id, h.total as pts, h.ok_days as days from hero_users h
    where p_period = 'all' and (ids is null or h.user_id = any(ids))
    union all
    select w.user_id, w.total, w.days from hero_weeks w
    where p_period = 'week' and w.wk = a and (ids is null or w.user_id = any(ids))
    union all
    select w.user_id, sum(w.p[i] + w.s[i])::int, sum((w.ok >> (i - 1)) & 1)::int
    from hero_weeks w, generate_series(1, 7) i
    where p_period = 'month' and w.wk between public.hero_wk(a) and b and (w.wk + (i - 1)) between a and b
      and (ids is null or w.user_id = any(ids))
    group by w.user_id
  ), r as (
    select x.*, rank() over (order by x.days desc, x.pts desc) as rk,
           row_number() over (order by x.days desc, x.pts desc, x.user_id) as rn
    from base x where x.pts > 0 or x.days > 0 or x.user_id = me
  )
  select jsonb_build_object(
    'top', (select coalesce(jsonb_agg(jsonb_build_object('r', r.rn, 'a', case when h.show or r.user_id = me then h.alias else 'নাম গোপন' end,
                                                          'pts', r.pts, 'days', r.days, 'me', r.user_id = me) order by r.rn), '[]'::jsonb)
            from r join hero_users h on h.user_id = r.user_id where r.rn <= 10),
    'n', (select count(*) from r),
    'me', coalesce((select jsonb_build_object('rank', r.rk, 'pts', r.pts, 'days', r.days) from r where r.user_id = me),
                   jsonb_build_object('rank', null, 'pts', 0, 'days', 0)))
  into res;

  if ids is not null then
    team := jsonb_build_object(
      'members', array_length(ids, 1),
      'fajr_today', (select count(*) from hero_weeks w where w.wk = public.hero_wk(t) and w.user_id = any(ids) and (w.f >> (t - w.wk)) & 1 = 1),
      'fajr_week', (select coalesce(sum(public.hero_bits(w.f)), 0) from hero_weeks w where w.wk = public.hero_wk(t) and w.user_id = any(ids)),
      'days_gone', t - public.hero_wk(t) + 1,
      'whole', p_scope = 'org' or my_unit is null);
  end if;
  return res || jsonb_build_object('scope', p_scope, 'period', p_period, 'team', team);
end $$;

-- চলমান ও সম্প্রতি শেষ হওয়া ক্যাম্পেইন, আমার অগ্রগতি, সেরা ৫ জন ও বিজয়ী
create or replace function public.hero_campaigns() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  t date := public.hero_today();
  c hero_campaigns;
  out jsonb := '[]'::jsonb;
  prog int;
  top jsonb;
  r record;
begin
  perform public.hero_ensure(me);
  perform rate_hit('hero_campaigns', 120, interval '1 hour');
  for c in select * from hero_campaigns where active and starts <= t + 14 and ends >= t - 7 order by starts loop
    select case c.kind when 'fajr' then x.fajr when 'days' then x.days else x.pts end into prog
    from public.hero_range(me, c.starts, least(c.ends, t)) x;
    select coalesce(jsonb_agg(y order by y.v desc), '[]'::jsonb) into top from (
      select case when h.show or j.user_id = me then h.alias else 'নাম গোপন' end as a,
             (select case c.kind when 'fajr' then x.fajr when 'days' then x.days else x.pts end from public.hero_range(j.user_id, c.starts, least(c.ends, t)) x) as v
      from hero_joins j join hero_users h on h.user_id = j.user_id where j.campaign = c.id
      order by 2 desc limit 5
    ) y;
    out := out || jsonb_build_array(jsonb_build_object(
      'id', c.id, 'title', c.title, 'body', c.body, 'kind', c.kind, 'target', c.target, 'starts', c.starts, 'ends', c.ends,
      'prize', c.prize, 'image', c.image,
      'joined', exists (select 1 from hero_joins j where j.campaign = c.id and j.user_id = me),
      'progress', coalesce(prog, 0),
      'members', (select count(*) from hero_joins j where j.campaign = c.id),
      'top', top,
      'winners', (select coalesce(jsonb_agg(case when h.show or w.user_id = me then h.alias else 'নাম গোপন' end), '[]'::jsonb)
                  from hero_winners w join hero_users h on h.user_id = w.user_id where w.campaign = c.id),
      'won', exists (select 1 from hero_winners w where w.campaign = c.id and w.user_id = me)));
  end loop;
  return out;
end $$;

create or replace function public.hero_campaign_join(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.hero_ensure(auth.uid());
  perform rate_hit('hero_join', 30, interval '1 day');
  if not exists (select 1 from hero_campaigns where id = p_id and active and ends >= public.hero_today()) then raise exception 'closed'; end if;
  insert into hero_joins (campaign, user_id) values (p_id, auth.uid()) on conflict do nothing;
end $$;

-- ---- অ্যাডমিন (ড্যাশবোর্ড) ----
create or replace function public.admin_hero_stats() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t date := public.hero_today();
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  return jsonb_build_object(
    'users', (select count(*) from hero_users),
    'active_week', (select count(*) from hero_weeks where wk = public.hero_wk(t) and (days > 0 or total > 0)),
    'live', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 'n', n) order by d), '[]'::jsonb) from hero_live where d > t - 14),
    'refs', (select count(*) from hero_users where ref_ok),
    'top', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
              select h.alias, coalesce(p.name, '') as name, coalesce(p.code, '') as code, h.total, h.ok_days, h.best
              from hero_users h left join profiles p on p.id = h.user_id order by h.total desc limit 20) x),
    'flagged', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
              select h.user_id, h.alias, coalesce(p.name, '') as name, coalesce(p.code, '') as code, h.total
              from hero_users h left join profiles p on p.id = h.user_id where h.flagged order by h.updated_at desc limit 50) x),
    'mosques', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
              select m.id, m.name, m.area, m.active, m.scans, coalesce(p.name, '') as by_name
              from hero_mosques m left join profiles p on p.id = m.created_by order by m.scans desc limit 100) x)
  );
end $$;

create or replace function public.admin_hero_unflag(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  update hero_users set flagged = false where user_id = p_user;
end $$;

create or replace function public.admin_hero_mosque_active(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  update hero_mosques set active = coalesce(p_active, false) where id = p_id;
end $$;

create or replace function public.admin_hero_campaigns() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'title', c.title, 'body', c.body, 'kind', c.kind, 'target', c.target, 'starts', c.starts, 'ends', c.ends,
    'prize', c.prize, 'image', c.image, 'active', c.active,
    'members', (select count(*) from hero_joins j where j.campaign = c.id),
    'reached', (select count(*) from hero_joins j, public.hero_range(j.user_id, c.starts, least(c.ends, public.hero_today())) x
                where j.campaign = c.id and (case c.kind when 'fajr' then x.fajr when 'days' then x.days else x.pts end) >= c.target),
    'winners', (select coalesce(jsonb_agg(jsonb_build_object('alias', h.alias, 'name', coalesce(p.name, ''), 'code', coalesce(p.code, ''))), '[]'::jsonb)
                from hero_winners w join hero_users h on h.user_id = w.user_id left join profiles p on p.id = w.user_id where w.campaign = c.id)
  ) order by c.starts desc), '[]'::jsonb) from hero_campaigns c);
end $$;

create or replace function public.admin_hero_campaign_save(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  rid uuid;
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'bad input'; end if;
  if p_id is null then
    insert into hero_campaigns (title, body, kind, target, starts, ends, prize, image, active)
    values (btrim(p->>'title'), coalesce(p->>'body', ''), p->>'kind', (p->>'target')::int, (p->>'starts')::date, (p->>'ends')::date,
            coalesce(p->>'prize', ''), nullif(p->>'image', ''), coalesce((p->>'active')::boolean, true))
    returning id into rid;
  else
    update hero_campaigns set title = btrim(p->>'title'), body = coalesce(p->>'body', ''), kind = p->>'kind', target = (p->>'target')::int,
      starts = (p->>'starts')::date, ends = (p->>'ends')::date, prize = coalesce(p->>'prize', ''), image = nullif(p->>'image', ''),
      active = coalesce((p->>'active')::boolean, true)
    where id = p_id returning id into rid;
  end if;
  return rid;
end $$;

create or replace function public.admin_hero_campaign_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  delete from hero_campaigns where id = p_id;
end $$;

-- বিজয়ী বাছাই: যাঁরা লক্ষ্য পূরণ করেছেন তাঁদের মধ্য থেকে এলোমেলোভাবে (অংশ নিতে টাকা লাগে না)
create or replace function public.admin_hero_draw(p_id uuid, p_n int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c hero_campaigns;
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  select * into c from hero_campaigns where id = p_id;
  if c.id is null or p_n not between 1 and 100 then raise exception 'bad input'; end if;
  insert into hero_winners (campaign, user_id)
  select c.id, j.user_id from hero_joins j, public.hero_range(j.user_id, c.starts, least(c.ends, public.hero_today())) x
  where j.campaign = c.id and (case c.kind when 'fajr' then x.fajr when 'days' then x.days else x.pts end) >= c.target
    and not exists (select 1 from hero_winners w where w.campaign = c.id and w.user_id = j.user_id)
  order by random() limit p_n
  on conflict do nothing;
  return (select coalesce(jsonb_agg(jsonb_build_object('alias', h.alias, 'name', coalesce(p.name, ''), 'code', coalesce(p.code, ''))), '[]'::jsonb)
          from hero_winners w join hero_users h on h.user_id = w.user_id left join profiles p on p.id = w.user_id where w.campaign = c.id);
end $$;

-- সহায়ক ফাংশনগুলো সরাসরি চালানো যায় না; ব্যবহারকারীর কাজগুলো শুধু লগইন করা অবস্থায়
revoke execute on function public.hero_today(), public.hero_minute(), public.hero_wk(date), public.hero_fajr_open(), public.hero_bits(int),
  public.hero_hex(text), public.hero_code6(), public.hero_ensure(uuid), public.hero_add_s(uuid, date, int), public.hero_mark_fajr(uuid),
  public.hero_range(uuid, date, date), public.hero_weeks_sum() from public, anon, authenticated;
revoke execute on function public.hero_me(), public.hero_set(text, boolean), public.hero_submit(jsonb, int, int), public.hero_checkin(),
  public.hero_live(), public.hero_qr(), public.hero_scan(text), public.hero_mosque_create(text, text), public.hero_mosques_mine(),
  public.hero_mosque_scan(text), public.hero_ref_claim(text), public.hero_board(text, text, uuid), public.hero_campaigns(),
  public.hero_campaign_join(uuid), public.admin_hero_stats(), public.admin_hero_unflag(uuid), public.admin_hero_mosque_active(uuid, boolean),
  public.admin_hero_campaigns(), public.admin_hero_campaign_save(uuid, jsonb), public.admin_hero_campaign_delete(uuid), public.admin_hero_draw(uuid, int)
  from public, anon;
grant execute on function public.hero_me(), public.hero_set(text, boolean), public.hero_submit(jsonb, int, int), public.hero_checkin(),
  public.hero_live(), public.hero_qr(), public.hero_scan(text), public.hero_mosque_create(text, text), public.hero_mosques_mine(),
  public.hero_mosque_scan(text), public.hero_ref_claim(text), public.hero_board(text, text, uuid), public.hero_campaigns(),
  public.hero_campaign_join(uuid), public.admin_hero_stats(), public.admin_hero_unflag(uuid), public.admin_hero_mosque_active(uuid, boolean),
  public.admin_hero_campaigns(), public.admin_hero_campaign_save(uuid, jsonb), public.admin_hero_campaign_delete(uuid), public.admin_hero_draw(uuid, int)
  to authenticated;

-- =====================================================================
-- ---------- ১৭. সীরাহ শোনার হিসাব (১৫ দিন পরপর) ----------
-- ফোন প্রতিদিন কত সেকেন্ড সীরাহ শোনা হলো তা নিজের কাছেই রাখে। ১৫ দিনের একটি পর্ব শেষ হলে শুধু সেই পর্বের
-- মোট সেকেন্ড একবার পাঠায় — কোন পর্ব, কোন দিন বা কখন শুনেছেন তা কখনো সার্ভারে আসে না।
-- পর্ব গোনা শুরু ২০২৬-১২-০১ (ঢাকা) থেকে: পর্ব n = ১ ডিসেম্বর + ১৫n দিন থেকে ১৫ দিন।
-- ড্যাশবোর্ডে: মোট ঘণ্টা, কতজন শুনছেন (পর্বে ১ ঘণ্টা বা তার বেশি শুনলে "জন"), জনপ্রতি গড়।
-- সীরাহর পর্বগুলো এখন অ্যাপের ভেতরেই (GitHub Release), তাই seerah_episodes টেবিল আর পড়া হয় না।
-- টেবিল সরাসরি বন্ধ; কাজ শুধু নিচের ফাংশন দিয়ে।
-- =====================================================================
create table if not exists public.seerah_listen (
  user_id uuid not null references auth.users on delete cascade,
  period int not null check (period between 0 and 100000),
  seconds int not null check (seconds between 1 and 648000),
  at timestamptz not null default now(),
  primary key (user_id, period)
);
create index if not exists seerah_listen_period on public.seerah_listen (period);
alter table public.seerah_listen enable row level security;
revoke all on table public.seerah_listen from public, anon, authenticated;

-- শুরুর দিন ও আজকের পর্ব (ঢাকার তারিখে)
create or replace function public.seerah_epoch() returns date
language sql immutable set search_path = public, pg_temp as $$ select date '2026-12-01' $$;
create or replace function public.seerah_period_now() returns int
language sql stable set search_path = public, pg_temp as $$
  select floor((public.hero_today() - public.seerah_epoch())::numeric / 15)::int
$$;

-- ফোন থেকে: শেষ হয়ে যাওয়া একটি পর্বের মোট শোনা সেকেন্ড (দিনে ১২ ঘণ্টার বেশি ধরা হয় না)।
-- শুধু শেষ ৮টি শেষ-হওয়া পর্ব নেয়; একই পর্ব আবার পাঠালে আগেরটা বদলে যায় (দুবার গোনা হয় না)।
create or replace function public.seerah_report(p_period int, p_seconds int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cur int := public.seerah_period_now();
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  perform rate_hit('seerah_report', 30, interval '1 day');
  if p_period is null or p_period < 0 or p_period >= cur or p_period < cur - 8 then raise exception 'bad period'; end if;
  if p_seconds is null or p_seconds < 1 or p_seconds > 648000 then raise exception 'bad input'; end if;
  insert into seerah_listen (user_id, period, seconds) values (auth.uid(), p_period, p_seconds)
  on conflict (user_id, period) do update set seconds = excluded.seconds, at = now();
end $$;

-- ড্যাশবোর্ড: প্রতিটি শেষ-হওয়া পর্বের মোট সেকেন্ড, শ্রোতা (≥ ১ ঘণ্টা) ও মোট পাঠানো মানুষ; সঙ্গে সব মিলিয়ে হিসাব
create or replace function public.admin_seerah_stats() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cur int := public.seerah_period_now();
  e date := public.seerah_epoch();
begin
  if not public.is_shop_admin() then raise exception 'not admin'; end if;
  return jsonb_build_object(
    'current', cur,
    'current_start', e + cur * 15,
    'next_update', e + (cur + 1) * 15,
    'periods', (select coalesce(jsonb_agg(x order by x.period desc), '[]'::jsonb) from (
        select g.p as period, e + g.p * 15 as start, e + g.p * 15 + 14 as "end",
               coalesce(sum(l.seconds), 0)::bigint as seconds,
               count(l.user_id) filter (where l.seconds >= 3600)::int as listeners,
               count(l.user_id)::int as people
        from generate_series(greatest(0, cur - 24), cur - 1) g(p)
        left join seerah_listen l on l.period = g.p
        group by g.p) x),
    'all_seconds', (select coalesce(sum(seconds), 0)::bigint from seerah_listen),
    'all_listeners', (select count(*)::int from (select user_id from seerah_listen group by user_id having max(seconds) >= 3600) y),
    'all_people', (select count(distinct user_id)::int from seerah_listen)
  );
end $$;

revoke execute on function public.seerah_epoch(), public.seerah_period_now() from public, anon, authenticated;
revoke execute on function public.seerah_report(int, int), public.admin_seerah_stats() from public, anon;
grant execute on function public.seerah_report(int, int), public.admin_seerah_stats() to authenticated;
