// Builds seed.sql from the prototype's sample data (readers, quotes, articles, libraries, ebook sites).
// Run: node scripts/build-seed.mjs   (then scripts/seed-local.sh)
import { readFileSync, writeFileSync } from "node:fs";

const html = readFileSync(new URL("../prototype/index.html", import.meta.url), "utf8");
const start = html.indexOf("const CITIES=");
const end = html.indexOf("const STATUS=");
const portraitStart = html.indexOf("const LOOK=");
let code = html.slice(start, end);
// Evaluate the prototype's data block and hand back what we need.
const data = new Function(code + "\nreturn {CITIES,BOOKS,PLACES,MARKS,SAMPLE_ARTICLES,SITES,portrait};")();
if (portraitStart < start || portraitStart > end) throw new Error("prototype layout changed");

const q = (v) => (v == null ? "null" : "'" + String(v).replace(/'/g, "''") + "'");
const email = (p) => `${p.id}.${p.name.toLowerCase()}@demo.bookhop.app`;
const lines = [
  "-- Demo data generated from prototype/index.html by scripts/build-seed.mjs. Safe to re-run.",
  "-- The sample readers must exist as users first: scripts/seed-local.sh creates them.",
  "begin;",
];

// Books (the prototype's 11 base titles with their categories).
for (const b of data.BOOKS) {
  lines.push(`insert into public.books (title, author, category) values (${q(b.t)}, ${q(b.a)}, ${q(b.c)}) on conflict (dedupe_key) do nothing;`);
}
const book = (i) => `(select id from public.books where dedupe_key = lower(${q(data.BOOKS[i].t)}) || '|' || lower(${q(data.BOOKS[i].a)}))`;
const user = (p) => `(select id from auth."user" where email = ${q(email(p))})`;

for (const p of data.PLACES) {
  if (p.id[0] === "r") {
    lines.push(
      `insert into public.profiles (id, display_name, photo, links, spot_name, spot_lat, spot_lng, verified, onboarded)
  select ${user(p)}, ${q(p.full || p.name)}, ${q(data.portrait(p))}, ${q(JSON.stringify(p.links))}::jsonb, ${q(p.spot)}, ${p.at[0]}, ${p.at[1]}, false, true
  where ${user(p)} is not null on conflict (id) do nothing;`,
    );
    p.books.forEach((i, n) => {
      const status = n === p.books.length - 1 && p.books.length > 2 ? "reading" : "finished";
      lines.push(`insert into public.shelf (owner_id, book_id, status) select ${user(p)}, ${book(i)}, '${status}' where ${user(p)} is not null on conflict do nothing;`);
    });
    for (const [i, t] of p.marks || []) {
      lines.push(`insert into public.quotes (owner_id, book_id, body) select ${user(p)}, ${book(i)}, ${q(t)} where ${user(p)} is not null on conflict do nothing;`);
    }
  } else {
    // Partner libraries (approved, with their shelves).
    lines.push(
      `insert into public.partners (kind, name, about, website, address, hours, lat, lng, contact_email, status, applicant_id)
  select 'library', ${q(p.name)}, 'Partner library', ${q(p.url)}, 'Marrakesh', ${q(p.hours)}, ${p.at[0]}, ${p.at[1]}, 'partners@demo.bookhop.app', 'approved', null
  where not exists (select 1 from public.partners where name = ${q(p.name)});`,
    );
    for (const i of p.books) {
      lines.push(`insert into public.partner_books (partner_id, book_id) select (select id from public.partners where name = ${q(p.name)}), ${book(i)} on conflict do nothing;`);
    }
  }
}

for (const [name, about, slug] of data.SITES) {
  lines.push(
    `insert into public.partners (kind, name, about, website, contact_email, status, applicant_id)
  select 'ebooks', ${q(name)}, ${q(about)}, 'https://example.com/${slug}', 'partners@demo.bookhop.app', 'approved', null
  where not exists (select 1 from public.partners where name = ${q(name)});`,
  );
}

for (const a of data.SAMPLE_ARTICLES) {
  const p = data.PLACES.find((x) => x.id === a.who);
  lines.push(
    `insert into public.articles (author_id, title, subtitle, cover, html, book_id, status, published_at)
  select ${user(p)}, ${q(a.title)}, ${q(a.sub)}, ${q(a.cover)}, ${q(a.html)}, ${book(a.book)}, 'published', ${q(a.date + "T12:00:00Z")}
  where ${user(p)} is not null and not exists (select 1 from public.articles where title = ${q(a.title)});`,
  );
}

// Readers follow each other a little so the demo has some activity.
lines.push(`insert into public.follows (follower_id, followee_id)
  select ${user(data.PLACES[0])}, ${user(data.PLACES[2])} where ${user(data.PLACES[0])} is not null and ${user(data.PLACES[2])} is not null on conflict do nothing;`);
lines.push("commit;");

writeFileSync(new URL("../seed.sql", import.meta.url), lines.join("\n") + "\n");
writeFileSync(
  new URL("../scripts/demo-readers.txt", import.meta.url),
  data.PLACES.filter((p) => p.id[0] === "r").map((p) => `${email(p)}\t${p.full || p.name}`).join("\n") + "\n",
);
console.log(`seed.sql: ${lines.length} statements; demo readers: ${data.PLACES.filter((p) => p.id[0] === "r").length}`);
