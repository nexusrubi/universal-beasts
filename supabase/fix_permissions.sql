-- Fix for "permission denied for table profiles". Paste into Supabase → SQL Editor → Run. Safe to run again.
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.items to anon, authenticated;
grant all on public.profiles, public.items to service_role;
insert into public.profiles (id, username)
  select u.id, u.raw_user_meta_data ->> 'username' from auth.users u
  where u.raw_user_meta_data ->> 'username' ~ '^[A-Za-z0-9_]{3,16}$'
    and not exists (select 1 from public.profiles p where p.id = u.id)
on conflict do nothing;
