-- partner review by admins
--
-- admins           who may review partner applications; a user sees only their own row (to know
--                  they are an admin). Rows are added by the owner with `db query`, never by the app.
-- partner_contacts the applicant's contact email, moved out of partners so approved partners never
--                  expose it: the applicant can add it, only admins can read it.
-- partners         applicants may now send their place (lat/lng), about and hours; admins see every
--                  application and set status/details. The map and Ebooks still list approved only.

create table public.admins (
  user_id    text primary key references auth."user"(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
create policy "admins_select_own" on public.admins for select to authenticated
  using ((select auth.uid()) = user_id);
grant select on public.admins to authenticated;

create table public.partner_contacts (
  partner_id    bigint primary key references public.partners(id) on delete cascade,
  contact_email text not null check (contact_email ~ '^\S+@\S+\.\S+$' and char_length(contact_email) <= 200)
);
alter table public.partner_contacts enable row level security;
create policy "partner_contacts_insert_own_pending" on public.partner_contacts for insert to authenticated
  with check (exists (select 1 from public.partners p
                      where p.id = partner_id and p.applicant_id = (select auth.uid()) and p.status = 'pending'));
create policy "partner_contacts_select_admin" on public.partner_contacts for select to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));
grant select, insert on public.partner_contacts to authenticated;

insert into public.partner_contacts (partner_id, contact_email)
  select id, contact_email from public.partners where contact_email is not null;
alter table public.partners alter column contact_email drop not null;
update public.partners set contact_email = null;
revoke insert (contact_email) on public.partners from authenticated;

-- Applicants: also their place on the map (libraries), a short description and opening hours.
grant insert (lat, lng, about, hours) on public.partners to authenticated;

-- Admins: read every application, approve or decline it and fix its details.
create policy "partners_select_admin" on public.partners for select to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));
create policy "partners_update_admin" on public.partners for update to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));
grant update (status, name, about, website, address, hours, lat, lng) on public.partners to authenticated;
