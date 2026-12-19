-- Universal Beasts update: owner account + admin panel, and the Classic skin becomes a shop item.
-- Paste into Supabase → SQL Editor → Run, once.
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
  update public.profiles set coins = coins + 10 + case when won then 50 else 0 end,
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

alter table public.profiles alter column owned set default '{c_cream,c_bubblegum,c_sky,h_none,s_plush}';
alter table public.profiles add column if not exists role text not null default 'player';
alter table public.profiles add column if not exists banned boolean not null default false;
insert into public.items (id, price) values
  ('c_cream', 0),
  ('c_bubblegum', 0),
  ('c_sky', 0),
  ('c_tangerine', 150),
  ('c_lime', 150),
  ('c_grape', 250),
  ('c_cherry', 250),
  ('c_midnight', 400),
  ('c_ghost', 600),
  ('c_gold', 1000),
  ('h_none', 0),
  ('h_party', 100),
  ('h_bunny', 200),
  ('h_horns', 250),
  ('h_beanie', 300),
  ('h_tophat', 400),
  ('h_propeller', 500),
  ('h_crown', 1200),
  ('s_plush', 0),
  ('s_smooth', 400),
  ('s_patch', 350),
  ('s_knit', 500)
on conflict (id) do update set price = excluded.price;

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

-- Classic was free before: take it back from everyone (they can buy it in the Locker now)
update public.profiles set owned = array_remove(owned, 's_smooth'),
  equipped = case when equipped ->> 'skin' = 's_smooth' then equipped || '{"skin":"s_plush"}' else equipped end
where role <> 'owner';

-- the owner: the account called Plz
update public.profiles set role = 'owner', banned = false where lower(username) = 'plz';
select username, role from public.profiles where role = 'owner';
