-- create profiles
--
-- profiles: what other readers may see (name, photo, bio, interests, meeting spot).
-- profiles_private: details only the owner sees (legal name, date of birth, terms, face check).
-- Live GPS is never stored: spot_lat/spot_lng are the public meeting spot the user picked by search.

create table public.profiles (
  id           text primary key default auth.uid() references auth."user"(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  photo        text check (photo is null or char_length(photo) <= 120000),   -- small JPEG data URL (256 px) or an https URL
  job          text not null default '' check (char_length(job) <= 60),
  bio          text not null default '' check (char_length(bio) <= 300),
  links        jsonb not null default '{}'::jsonb,
  interests    text[] not null default '{}' check (cardinality(interests) <= 4),
  spot_name    text check (char_length(spot_name) <= 120),
  spot_lat     double precision check (spot_lat between -90 and 90),
  spot_lng     double precision check (spot_lng between -180 and 180),
  verified     boolean not null default false,
  onboarded    boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((spot_lat is null) = (spot_lng is null))
);

alter table public.profiles enable row level security;

-- A reader's public profile is visible to every signed-in user (that is its purpose).
create policy "profiles_select_signed_in" on public.profiles for select
  to authenticated using (true);
create policy "profiles_insert_own" on public.profiles for insert
  to authenticated with check ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles for update
  to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "profiles_delete_own" on public.profiles for delete
  to authenticated using ((select auth.uid()) = id);

grant select, insert, update, delete on public.profiles to authenticated;

create table public.profiles_private (
  id                text primary key default auth.uid() references auth."user"(id) on delete cascade,
  first_name        text not null check (char_length(first_name) between 1 and 30),
  last_name         text not null check (char_length(last_name) between 1 and 30),
  date_of_birth     date not null,
  terms_accepted_at timestamptz not null default now(),
  face_checked_at   timestamptz,          -- demo face check only, no image is stored
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

alter table public.profiles_private enable row level security;

create policy "profiles_private_select_own" on public.profiles_private for select
  to authenticated using ((select auth.uid()) = id);
create policy "profiles_private_insert_own" on public.profiles_private for insert
  to authenticated with check ((select auth.uid()) = id);
create policy "profiles_private_update_own" on public.profiles_private for update
  to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "profiles_private_delete_own" on public.profiles_private for delete
  to authenticated using ((select auth.uid()) = id);

grant select, insert, update, delete on public.profiles_private to authenticated;

-- 18+ only, checked in the database so no client can skip it.
create function public.check_adult() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.date_of_birth > (current_date - interval '18 years')::date then
    raise exception 'You must be 18 or older' using errcode = '23514';
  end if;
  if new.date_of_birth < (current_date - interval '120 years')::date then
    raise exception 'Enter a valid date of birth' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger profiles_private_adult before insert or update of date_of_birth
  on public.profiles_private for each row execute function public.check_adult();

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger profiles_private_touch before update on public.profiles_private
  for each row execute function public.touch_updated_at();

-- verified is set only by the face check step (demo); users cannot set it directly to true
-- without a face_checked_at on their private row.
create function public.guard_verified() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.verified and (tg_op = 'INSERT' or not old.verified) and not exists (
    select 1 from public.profiles_private p where p.id = new.id and p.face_checked_at is not null
  ) then
    new.verified = false;
  end if;
  return new;
end $$;

create trigger profiles_guard_verified before insert or update of verified on public.profiles
  for each row execute function public.guard_verified();
