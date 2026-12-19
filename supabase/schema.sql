-- Universal Beasts: accounts, coins and items on Supabase.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. It is safe to run again.

create table if not exists public.items (id text primary key, price int not null);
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
  ('s_smooth', 0),
  ('s_patch', 350),
  ('s_knit', 500)
on conflict (id) do update set price = excluded.price;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique not null check (username ~ '^[A-Za-z0-9_]{3,16}$'),
  coins int not null default 100,
  wins int not null default 0,
  rounds int not null default 0,
  owned text[] not null default '{c_cream,c_bubblegum,c_sky,h_none,s_plush,s_smooth}',
  equipped jsonb not null default '{"color":"c_cream","hat":"h_none","skin":"s_plush"}',
  last_reward timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_lower on public.profiles (lower(username));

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
