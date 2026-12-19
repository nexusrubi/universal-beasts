// Generates supabase/schema.sql (prices come from www/shared/items.js so the shop can't drift).
import fs from 'node:fs';
import {ALL_ITEMS, DEFAULT_OWNED, DEFAULT_EQUIPPED, REWARD} from '../www/shared/items.js';
const prices = ALL_ITEMS.map(i => `('${i.id}', ${i.price})`).join(',\n  ');
const sql = `-- Universal Beasts: accounts, coins and items on Supabase.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. It is safe to run again.

create table if not exists public.items (id text primary key, price int not null);
insert into public.items (id, price) values
  ${prices}
on conflict (id) do update set price = excluded.price;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique not null check (username ~ '^[A-Za-z0-9_]{3,16}$'),
  coins int not null default 100,
  wins int not null default 0,
  rounds int not null default 0,
  owned text[] not null default '{${DEFAULT_OWNED.join(',')}}',
  equipped jsonb not null default '${JSON.stringify(DEFAULT_EQUIPPED)}',
  last_reward timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_lower on public.profiles (lower(username));
alter table public.profiles alter column owned set default '{${DEFAULT_OWNED.join(',')}}';
-- role: 'player' or 'owner' (only changeable here in the SQL editor), banned: set by the owner's admin panel
alter table public.profiles add column if not exists role text not null default 'player';
alter table public.profiles add column if not exists banned boolean not null default false;

-- Players can read profiles, but never write them directly: all changes go through the functions below.
alter table public.profiles enable row level security;
alter table public.items enable row level security;
drop policy if exists "profiles are readable" on public.profiles;
create policy "profiles are readable" on public.profiles for select using (true);
drop policy if exists "items are readable" on public.items;
create policy "items are readable" on public.items for select using (true);

-- A profile is created automatically when someone signs up (username comes from the sign-up metadata).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username) values (new.id, new.raw_user_meta_data ->> 'username');
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.buy_item(item text) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare p public.profiles; cost int;
begin
  select price into cost from public.items where id = item;
  if cost is null then raise exception 'No such item'; end if;
  select * into p from public.profiles where id = auth.uid() for update;
  if p.id is null then raise exception 'Not logged in'; end if;
  if p.banned then raise exception 'This account is banned'; end if;
  if item = any(p.owned) then return p; end if;
  if p.coins < cost then raise exception 'Not enough coins'; end if;
  update public.profiles set coins = coins - cost, owned = array_append(owned, item) where id = p.id returning * into p;
  return p;
end $$;

create or replace function public.equip_item(slot text, item text) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  if slot not in ('color', 'hat', 'skin') or left(item, 2) <> left(slot, 1) || '_' then raise exception 'Bad slot'; end if;
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then raise exception 'Not logged in'; end if;
  if p.banned then raise exception 'This account is banned'; end if;
  if not (item = any(p.owned)) then raise exception 'You do not own that'; end if;
  update public.profiles set equipped = equipped || jsonb_build_object(slot, item) where id = p.id returning * into p;
  return p;
end $$;

-- Round rewards. Matches run on players' phones, so this is limited to one reward per 20 seconds.
create or replace function public.claim_reward(won boolean) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid() for update;
  if p.id is null then raise exception 'Not logged in'; end if;
  if p.banned then raise exception 'This account is banned'; end if;
  if p.last_reward is not null and p.last_reward > now() - interval '20 seconds' then return p; end if;
  update public.profiles set coins = coins + ${REWARD.round} + case when won then ${REWARD.win} else 0 end,
    rounds = rounds + 1, wins = wins + case when won then 1 else 0 end, last_reward = now()
  where id = p.id returning * into p;
  return p;
end $$;

revoke all on function public.buy_item(text), public.equip_item(text, text), public.claim_reward(boolean) from public, anon;
grant execute on function public.buy_item(text), public.equip_item(text, text), public.claim_reward(boolean) to authenticated;

-- Newer Supabase projects do not give the app's roles access to new tables automatically
-- ("permission denied for table profiles"). Reading is allowed; writing still only goes through the functions above.
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.items to anon, authenticated;
grant all on public.profiles, public.items to service_role;

-- Anyone who signed up while that was broken gets their profile now.
insert into public.profiles (id, username)
  select u.id, u.raw_user_meta_data ->> 'username' from auth.users u
  where u.raw_user_meta_data ->> 'username' ~ '^[A-Za-z0-9_]{3,16}$'
    and not exists (select 1 from public.profiles p where p.id = u.id)
on conflict do nothing;
`;
const admin = `
-- ---------------------------------------------------------------- owner / admin tools
create extension if not exists pgcrypto with schema extensions;
-- a secret key that never leaves the database: it signs the owner's in-game admin commands
create table if not exists public.admin_key (id int primary key default 1, k bytea not null);
alter table public.admin_key enable row level security;
revoke all on public.admin_key from anon, authenticated;
insert into public.admin_key (id, k) values (1, extensions.gen_random_bytes(32)) on conflict (id) do nothing;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'owner' and not banned from public.profiles where id = auth.uid()), false);
$$;
create or replace function public.admin_target(target text) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  if not public.is_owner() then raise exception 'Owner only'; end if;
  select * into p from public.profiles where lower(username) = lower(target);
  if p.id is null then raise exception 'No player called %', target; end if;
  return p;
end $$;
create or replace function public.admin_give_coins(target text, amount int) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare p public.profiles := public.admin_target(target);
begin
  update public.profiles set coins = greatest(0, least(10000000, coins + amount)) where id = p.id returning * into p;
  return p;
end $$;
create or replace function public.admin_unlock_all(target text) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare p public.profiles := public.admin_target(target);
begin
  update public.profiles set owned = array(select id from public.items order by id) where id = p.id returning * into p;
  return p;
end $$;
create or replace function public.admin_set_banned(target text, ban boolean) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare p public.profiles := public.admin_target(target);
begin
  if p.role = 'owner' then raise exception 'You cannot ban the owner'; end if;
  update public.profiles set banned = ban where id = p.id returning * into p;
  return p;
end $$;
-- in-game commands: the owner's phone asks the database to sign a command; the room's host asks the
-- database whether the signature is real. Nobody else can make a valid signature.
create or replace function public.admin_sign(msg text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'Owner only'; end if;
  return encode(extensions.hmac(convert_to(msg, 'UTF8'), (select k from public.admin_key where id = 1), 'sha256'), 'hex');
end $$;
create or replace function public.admin_check(msg text, sig text) returns boolean
language sql stable security definer set search_path = public as $$
  select sig = encode(extensions.hmac(convert_to(msg, 'UTF8'), (select k from public.admin_key where id = 1), 'sha256'), 'hex');
$$;
revoke all on function public.is_owner(), public.admin_target(text), public.admin_give_coins(text, int), public.admin_unlock_all(text),
  public.admin_set_banned(text, boolean), public.admin_sign(text), public.admin_check(text, text) from public, anon;
grant execute on function public.is_owner(), public.admin_give_coins(text, int), public.admin_unlock_all(text),
  public.admin_set_banned(text, boolean), public.admin_sign(text) to authenticated;
grant execute on function public.admin_check(text, text) to anon, authenticated;
`;
fs.writeFileSync('supabase/schema.sql', sql + admin);
// one-time update for a project that already ran an older schema.sql
fs.writeFileSync('supabase/update_owner.sql', `-- Universal Beasts update: owner account + admin panel, and the Classic skin becomes a shop item.
-- Paste into Supabase → SQL Editor → Run, once.
${sql.slice(sql.indexOf('create or replace function public.buy_item'))}
alter table public.profiles alter column owned set default '{${DEFAULT_OWNED.join(',')}}';
alter table public.profiles add column if not exists role text not null default 'player';
alter table public.profiles add column if not exists banned boolean not null default false;
insert into public.items (id, price) values
  ${prices}
on conflict (id) do update set price = excluded.price;
${admin}
-- Classic was free before: take it back from everyone (they can buy it in the Locker now)
update public.profiles set owned = array_remove(owned, 's_smooth'),
  equipped = case when equipped ->> 'skin' = 's_smooth' then equipped || '{"skin":"s_plush"}' else equipped end
where role <> 'owner';

-- the owner: the account called Plz
update public.profiles set role = 'owner', banned = false where lower(username) = 'plz';
select username, role from public.profiles where role = 'owner';
`);
console.log('wrote supabase/schema.sql');
