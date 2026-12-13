-- Per-user settings move from the browser to the database (owner-only table, existing RLS applies).
alter table public.profiles_private
  add column theme       text    not null default 'system' check (theme in ('system', 'light', 'dark')),
  add column radius_km   integer not null default 50 check (radius_km in (5, 50, 100)),
  add column voice_on    boolean not null default false,
  add column voice_lang  text    check (voice_lang in ('en-US', 'fr-FR', 'ar-MA')),
  add column auto_send   boolean not null default false,
  add column device_import_done_at timestamptz;

-- Books cache: keep Open Library's description with the book (written when a reader adds it).
alter table public.books
  add column description text check (char_length(description) <= 4000);
