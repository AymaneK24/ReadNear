/** Open Library: search with covers, details, descriptions (public API, no key). */
import { CATEGORIES } from "./catalog";

const OL = "https://openlibrary.org";
export type OLDoc = { key?: string; title?: string; author_name?: string[]; cover_i?: number; subject?: string[]; first_publish_year?: number };

const clean = (t: unknown) => String(t || "").replace(/[<>]/g, "").trim();

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

export async function olSearch(query: string, limit = 8): Promise<OLDoc[]> {
  const j = await get<{ docs?: OLDoc[] }>(
    `${OL}/search.json?${query}&limit=${limit}&fields=key,title,author_name,cover_i,subject,first_publish_year`,
  );
  return j.docs || [];
}

export const coverOf = (d: OLDoc) => (Number.isInteger(d.cover_i) ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : null);
export const categoryOf = (subjects?: string[]) =>
  CATEGORIES.find((c) => (subjects || []).join(" ").toLowerCase().includes(c.toLowerCase())) || "Other";

/** A new catalogue row from a search result. */
export function bookFromDoc(d: OLDoc) {
  return {
    title: clean(d.title).slice(0, 300) || "Untitled",
    author: clean(d.author_name?.[0]).slice(0, 200) || "Unknown author",
    ol_key: /^\/works\/\w+$/.test(d.key || "") ? d.key! : null,
    cover_url: coverOf(d),
    category: categoryOf(d.subject),
    year: Number(d.first_publish_year) || null,
  };
}

type Info = { key: string | null; img: string | null; year: number | null };
const cacheKey = "bookhop-ol";
const memo: Record<string, Info> = (() => {
  if (typeof localStorage === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(cacheKey) || "{}");
  } catch {
    return {};
  }
})();
const inflight: Record<string, Promise<Info>> = {};

/** Cover, work key and year for a catalogue book (looked up once, cached in this browser). */
export function enrich(title: string, author: string): Promise<Info> {
  const k = `${title}|${author}`;
  if (memo[k]) return Promise.resolve(memo[k]);
  return (inflight[k] ||= olSearch(`title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}`, 1)
    .then(([d]) => {
      const info = { key: d?.key && /^\/works\/\w+$/.test(d.key) ? d.key : null, img: d ? coverOf(d) : null, year: Number(d?.first_publish_year) || null };
      memo[k] = info;
      try {
        localStorage.setItem(cacheKey, JSON.stringify(memo));
      } catch {}
      return info;
    })
    .finally(() => delete inflight[k]));
}

/** The work's description, trimmed (empty when Open Library has none). */
export async function describe(olKey: string | null): Promise<string> {
  if (!olKey) return "";
  const w = await get<{ description?: string | { value?: string } }>(`${OL}${olKey}.json`);
  const d = typeof w.description === "string" ? w.description : w.description?.value;
  return clean((d || "").split("----------")[0]).slice(0, 900);
}
