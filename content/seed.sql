-- ReadNear content seed: real partner libraries, ebook websites and their books.
-- Starts empty on purpose. Fill in what you need, then run:
--   local:    aws amplifygen3 local backend seed --file content/seed.sql
--   deployed: aws amplifygen3 backend seed --file content/seed.sql --env preview --region eu-north-1
-- Seeds run without a signed-in user and bypass nothing: write owner columns explicitly.
-- Make every statement safe to run twice (on conflict do nothing / where not exists).
--
-- Readers are real people: they sign up in the app. Don't insert profiles here.

-- ---------------------------------------------------------------- partner libraries (map pins)
-- kind 'library' needs lat/lng to appear on the map. status 'approved' makes it visible.
-- insert into public.partners (kind, name, about, website, address, hours, lat, lng, contact_email, status)
-- select 'library', 'Médiathèque Example', 'Public library in the medina.', 'https://example.org',
--        '12 Rue Example, Marrakesh', 'Mon–Sat 9:00–18:00', 31.6300, -7.9900, 'contact@example.org', 'approved'
-- where not exists (select 1 from public.partners where name = 'Médiathèque Example');

-- ---------------------------------------------------------------- ebook websites (Ebooks tab)
-- insert into public.partners (kind, name, about, website, contact_email, status)
-- select 'ebooks', 'Example Ebooks', 'Free classics to read online.', 'https://ebooks.example.org', 'hello@example.org', 'approved'
-- where not exists (select 1 from public.partners where name = 'Example Ebooks');

-- ---------------------------------------------------------------- books
-- Catalogue rows are shared. cover_url must be a covers.openlibrary.org URL (or null).
-- insert into public.books (title, author, category, ol_key, cover_url, year)
-- values ('Dracula', 'Bram Stoker', 'Horror', '/works/OL85892W', 'https://covers.openlibrary.org/b/id/12216503-M.jpg', 1897)
-- on conflict (dedupe_key) do nothing;

-- ---------------------------------------------------------------- books a library holds
-- insert into public.partner_books (partner_id, book_id)
-- select p.id, b.id from public.partners p, public.books b
-- where p.name = 'Médiathèque Example' and b.title = 'Dracula' and b.author = 'Bram Stoker'
-- on conflict do nothing;
