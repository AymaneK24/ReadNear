-- create books shelf social requests articles partners
--
-- Visibility rules (row-level security):
--   books            shared catalogue: every signed-in user reads, anyone signed in may add
--   shelf            owner sees all their rows; others see only 'finished' and 'reading'
--   quotes, follows  readable by signed-in users; written only by their owner
--   requests         only the two people involved; status moves through a checked flow
--   messages         only the two people involved in the request
--   articles         published ones for everyone signed in; drafts only for the author
--   partners         approved ones for everyone signed in; applicants see their own application

-- ---------------------------------------------------------------- books
create table public.books (
  id          bigint generated always as identity primary key,
  ol_key      text check (ol_key is null or ol_key ~ '^/works/[A-Za-z0-9]+$'),
  title       text not null check (char_length(title) between 1 and 300),
  author      text not null default 'Unknown author' check (char_length(author) <= 200),
  cover_url   text check (cover_url is null or cover_url ~ '^https://covers\.openlibrary\.org/'),
  category    text not null default 'Other' check (char_length(category) <= 40),
  year        int check (year is null or year between -3000 and 2100),
  dedupe_key  text generated always as (lower(title) || '|' || lower(author)) stored unique,
  created_at  timestamptz not null default now()
);
alter table public.books enable row level security;
create policy "books_select_signed_in" on public.books for select to authenticated using (true);
create policy "books_insert_signed_in" on public.books for insert to authenticated with check (true);
grant select, insert on public.books to authenticated;

-- ---------------------------------------------------------------- shelf
create table public.shelf (
  owner_id   text not null default auth.uid() references auth."user"(id) on delete cascade,
  book_id    bigint not null references public.books(id) on delete cascade,
  status     text not null check (status in ('finished', 'reading', 'will', 'interested')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, book_id)
);
create index shelf_book_idx on public.shelf (book_id);
alter table public.shelf enable row level security;
create policy "shelf_select_own_or_public" on public.shelf for select to authenticated
  using ((select auth.uid()) = owner_id or status in ('finished', 'reading'));
create policy "shelf_insert_own" on public.shelf for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "shelf_update_own" on public.shelf for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "shelf_delete_own" on public.shelf for delete to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, update, delete on public.shelf to authenticated;
create trigger shelf_touch before update on public.shelf for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- quotes ("the quote that caught me")
create table public.quotes (
  owner_id   text not null default auth.uid() references auth."user"(id) on delete cascade,
  book_id    bigint not null references public.books(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 280),
  created_at timestamptz not null default now(),
  primary key (owner_id, book_id)
);
alter table public.quotes enable row level security;
create policy "quotes_select_signed_in" on public.quotes for select to authenticated using (true);
create policy "quotes_insert_own" on public.quotes for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "quotes_update_own" on public.quotes for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "quotes_delete_own" on public.quotes for delete to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, update, delete on public.quotes to authenticated;

-- ---------------------------------------------------------------- follows
create table public.follows (
  follower_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  followee_id text not null references auth."user"(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index follows_followee_idx on public.follows (followee_id);
alter table public.follows enable row level security;
create policy "follows_select_signed_in" on public.follows for select to authenticated using (true);
create policy "follows_insert_own" on public.follows for insert to authenticated with check ((select auth.uid()) = follower_id);
create policy "follows_delete_own" on public.follows for delete to authenticated using ((select auth.uid()) = follower_id);
grant select, insert, delete on public.follows to authenticated;

-- ---------------------------------------------------------------- requests (borrow / exchange)
create table public.requests (
  id             bigint generated always as identity primary key,
  requester_id   text not null default auth.uid() references auth."user"(id) on delete cascade,
  owner_id       text not null references auth."user"(id) on delete cascade,
  book_id        bigint not null references public.books(id),
  give_book_id   bigint references public.books(id),
  kind           text not null check (kind in ('borrow', 'exchange')),
  status         text not null default 'asked' check (status in ('asked', 'accepted', 'on_the_way', 'done', 'declined')),
  requester_shelf_applied boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (requester_id <> owner_id),
  check ((kind = 'exchange') = (give_book_id is not null))
);
create index requests_requester_idx on public.requests (requester_id);
create index requests_owner_idx on public.requests (owner_id);
alter table public.requests enable row level security;
create policy "requests_select_party" on public.requests for select to authenticated
  using ((select auth.uid()) in (requester_id, owner_id));
-- A request starts as 'asked', for a book the owner shows on their shelf.
create policy "requests_insert_requester" on public.requests for insert to authenticated
  with check (
    (select auth.uid()) = requester_id and status = 'asked'
    and exists (select 1 from public.shelf s where s.owner_id = requests.owner_id and s.book_id = requests.book_id
                and s.status in ('finished', 'reading'))
    and (give_book_id is null or exists (select 1 from public.shelf g where g.owner_id = requests.requester_id
                and g.book_id = requests.give_book_id and g.status = 'finished'))
  );
create policy "requests_update_party" on public.requests for update to authenticated
  using ((select auth.uid()) in (requester_id, owner_id))
  with check ((select auth.uid()) in (requester_id, owner_id));
grant select, insert, update on public.requests to authenticated;

-- Only the status (and the requester's own bookkeeping flag) may change, and only along the flow:
--   owner:     asked -> accepted | declined,  accepted -> done ("I handed over the book")
--   requester: asked -> declined (cancel),    accepted -> on_the_way,  on_the_way -> done
create function public.check_request_update() returns trigger
language plpgsql set search_path = '' as $$
declare
  me text := auth.uid();
begin
  if (new.requester_id, new.owner_id, new.book_id, new.give_book_id, new.kind, new.created_at)
     is distinct from (old.requester_id, old.owner_id, old.book_id, old.give_book_id, old.kind, old.created_at) then
    raise exception 'Only the status of a request can change' using errcode = '42501';
  end if;
  if new.requester_shelf_applied is distinct from old.requester_shelf_applied and me is distinct from old.requester_id then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and not (
       (me = old.owner_id and old.status = 'asked' and new.status in ('accepted', 'declined'))
    or (me = old.owner_id and old.status = 'accepted' and new.status = 'done')
    or (me = old.requester_id and old.status = 'asked' and new.status = 'declined')
    or (me = old.requester_id and old.status = 'accepted' and new.status = 'on_the_way')
    or (me = old.requester_id and old.status = 'on_the_way' and new.status = 'done')
  ) then
    raise exception 'That step is not possible now' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger requests_check before update on public.requests for each row execute function public.check_request_update();
create trigger requests_touch before update on public.requests for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- messages (chat on a request)
create table public.messages (
  id         bigint generated always as identity primary key,
  request_id bigint not null references public.requests(id) on delete cascade,
  sender_id  text not null default auth.uid() references auth."user"(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index messages_request_idx on public.messages (request_id, id);
alter table public.messages enable row level security;
-- The subquery runs under requests' own RLS, so it only finds requests the user is part of.
create policy "messages_select_party" on public.messages for select to authenticated
  using (exists (select 1 from public.requests r where r.id = request_id));
create policy "messages_insert_party" on public.messages for insert to authenticated
  with check ((select auth.uid()) = sender_id and exists (select 1 from public.requests r where r.id = request_id));
grant select, insert on public.messages to authenticated;

-- ---------------------------------------------------------------- articles
create table public.articles (
  id           uuid primary key default gen_random_uuid(),
  author_id    text not null default auth.uid() references auth."user"(id) on delete cascade,
  title        text not null default '' check (char_length(title) <= 120),
  subtitle     text not null default '' check (char_length(subtitle) <= 160),
  cover        text check (cover is null or cover ~ '^(media/[A-Za-z0-9/_.-]+|data:image/svg\+xml,.*)$'),
  html         text not null default '' check (char_length(html) <= 200000),
  book_id      bigint references public.books(id) on delete set null,
  status       text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index articles_author_idx on public.articles (author_id);
create index articles_published_idx on public.articles (published_at desc) where status = 'published';
alter table public.articles enable row level security;
create policy "articles_select_published_or_own" on public.articles for select to authenticated
  using (status = 'published' or (select auth.uid()) = author_id);
create policy "articles_insert_own" on public.articles for insert to authenticated with check ((select auth.uid()) = author_id);
create policy "articles_update_own" on public.articles for update to authenticated
  using ((select auth.uid()) = author_id) with check ((select auth.uid()) = author_id);
create policy "articles_delete_own" on public.articles for delete to authenticated using ((select auth.uid()) = author_id);
grant select, insert, update, delete on public.articles to authenticated;
create trigger articles_touch before update on public.articles for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- partners (libraries on the map, ebook websites)
create table public.partners (
  id            bigint generated always as identity primary key,
  kind          text not null check (kind in ('library', 'ebooks')),
  name          text not null check (char_length(name) between 1 and 80),
  about         text not null default '' check (char_length(about) <= 200),
  website       text check (website is null or website ~ '^https://'),
  address       text check (char_length(address) <= 200),
  hours         text check (char_length(hours) <= 40),
  lat           double precision check (lat between -90 and 90),
  lng           double precision check (lng between -180 and 180),
  contact_email text not null check (contact_email ~ '^\S+@\S+\.\S+$'),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  applicant_id  text default auth.uid() references auth."user"(id) on delete set null,
  created_at    timestamptz not null default now(),
  check (kind = 'ebooks' or (lat is not null and lng is not null) or status = 'pending')
);
alter table public.partners enable row level security;
create policy "partners_select_approved_or_own" on public.partners for select to authenticated
  using (status = 'approved' or (select auth.uid()) = applicant_id);
-- Applicants can only send a pending application; approval happens on the backend (db query).
create policy "partners_insert_application" on public.partners for insert to authenticated
  with check ((select auth.uid()) = applicant_id and status = 'pending');
-- contact_email is never readable through the Data API (column privileges), only insertable.
grant select (id, kind, name, about, website, address, hours, lat, lng, status, applicant_id, created_at) on public.partners to authenticated;
grant insert (kind, name, about, website, address, contact_email) on public.partners to authenticated;

-- What a partner library has on its shelves.
create table public.partner_books (
  partner_id bigint not null references public.partners(id) on delete cascade,
  book_id    bigint not null references public.books(id) on delete cascade,
  primary key (partner_id, book_id)
);
alter table public.partner_books enable row level security;
create policy "partner_books_select_approved" on public.partner_books for select to authenticated
  using (exists (select 1 from public.partners p where p.id = partner_id and p.status = 'approved'));
grant select on public.partner_books to authenticated;

-- ---------------------------------------------------------------- distance
-- Great-circle distance in km. The app never stores live GPS: distances are between meeting spots.
create function public.km_between(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable parallel safe set search_path = '' as $$
  select 2 * 6371 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

-- Readers and partner libraries within radius_km of the caller's meeting spot.
-- SECURITY INVOKER (the default): RLS applies, so only what the caller may see is returned.
create function public.nearby(radius_km double precision default 50)
returns table (
  kind text, id text, name text, photo text, spot_name text, lat double precision, lng double precision,
  km double precision, book_count bigint, verified boolean
)
language sql stable set search_path = '' as $$
  with me as (
    select spot_lat, spot_lng from public.profiles where id = (select auth.uid())
  )
  select * from (
    select 'reader'::text, p.id, p.display_name, p.photo, p.spot_name, p.spot_lat, p.spot_lng,
           public.km_between(me.spot_lat, me.spot_lng, p.spot_lat, p.spot_lng),
           (select count(*) from public.shelf s where s.owner_id = p.id and s.status in ('finished', 'reading')),
           p.verified
    from public.profiles p, me
    where p.id <> (select auth.uid()) and p.onboarded and p.spot_lat is not null and me.spot_lat is not null
    union all
    select 'library'::text, l.id::text, l.name, null, l.address, l.lat, l.lng,
           public.km_between(me.spot_lat, me.spot_lng, l.lat, l.lng),
           (select count(*) from public.partner_books b where b.partner_id = l.id),
           true
    from public.partners l, me
    where l.kind = 'library' and l.status = 'approved' and me.spot_lat is not null
  ) x (kind, id, name, photo, spot_name, lat, lng, km, book_count, verified)
  where x.km <= least(greatest(radius_km, 0), 20000)
  order by x.km
$$;
grant execute on function public.nearby(double precision) to authenticated;
grant execute on function public.km_between(double precision, double precision, double precision, double precision) to authenticated;

-- Books available near the caller (on readers' public shelves or at partner libraries),
-- for the assistant and Home's "For you". Also SECURITY INVOKER.
create function public.nearby_books(radius_km double precision default 50, search text default null, categories text[] default null)
returns table (
  book_id bigint, title text, author text, category text, cover_url text,
  holder_kind text, holder_id text, holder_name text, km double precision
)
language sql stable set search_path = '' as $$
  select distinct on (b.id) b.id, b.title, b.author, b.category, b.cover_url, n.kind, n.id, n.name, n.km
  from public.nearby(radius_km) n
  join lateral (
    select s.book_id from public.shelf s where n.kind = 'reader' and s.owner_id = n.id and s.status in ('finished', 'reading')
    union all
    select pb.book_id from public.partner_books pb where n.kind = 'library' and pb.partner_id::text = n.id
  ) h on true
  join public.books b on b.id = h.book_id
  where (search is null or (b.title || ' ' || b.author) ilike '%' || search || '%')
    and (categories is null or b.category = any (categories))
    and not exists (select 1 from public.shelf mine where mine.owner_id = (select auth.uid()) and mine.book_id = b.id)
  order by b.id, n.km
$$;
grant execute on function public.nearby_books(double precision, text, text[]) to authenticated;

-- Functions are callable by PUBLIC by default; the app's are for signed-in users only.
revoke execute on function public.nearby(double precision) from public, anon;
revoke execute on function public.nearby_books(double precision, text, text[]) from public, anon;
revoke execute on function public.km_between(double precision, double precision, double precision, double precision) from public, anon;
