"use client";
import { backend } from "./backend";
import { CATEGORIES as CATS } from "./catalog";
const CATEGORIES = CATS as readonly string[];
import { cleanHtml } from "./cleanHtml";
import type { Profile } from "./types";

/**
 * One-time import of data an older version kept in this browser:
 *  - "bookhop"        the prototype's saved state (profile, shelf, quotes, drafts, spot, distance, theme)
 *  - "bookhop-radius" / "bookhop-voice"   settings from the first web version
 *  - "bookhop-ol"     a lookup cache (nothing to import; removed)
 * After an import (or "Not now") every key is removed: the account in the database is the only copy.
 */
const KEYS = ["bookhop", "bookhop-radius", "bookhop-voice", "bookhop-ol"];
const BASE_BOOKS: [string, string, string][] = [
  ["Don Quixote", "Cervantes", "Classics"], ["Pride and Prejudice", "Jane Austen", "Romance"], ["Frankenstein", "Mary Shelley", "Horror"],
  ["The Odyssey", "Homer", "Classics"], ["Jane Eyre", "Charlotte Brontë", "Romance"], ["Moby-Dick", "Herman Melville", "Adventure"],
  ["Dracula", "Bram Stoker", "Horror"], ["Les Misérables", "Victor Hugo", "History"], ["The Art of War", "Sun Tzu", "Philosophy"],
  ["On the Origin of Species", "Charles Darwin", "Science"], ["Relativity", "Albert Einstein", "Science"],
];

type Proto = {
  me?: { job?: string; bio?: string; links?: Record<string, string>; interests?: string[]; theme?: string; marks?: Record<string, string>; articles?: { title?: string; sub?: string; html?: string }[] };
  mine?: number[];
  other?: Record<string, string>;
  extra?: { t?: string; a?: string; c?: string; img?: string }[];
  base?: number;
  spot?: { name?: string; at?: [number, number] };
  radius?: number;
};

function read(): { proto: Proto | null; radius: number | null; voice: boolean | null } {
  let proto: Proto | null = null;
  try {
    proto = JSON.parse(localStorage.getItem("bookhop") || "null");
  } catch {}
  const r = Number(localStorage.getItem("bookhop-radius"));
  const v = localStorage.getItem("bookhop-voice");
  return { proto: proto && typeof proto === "object" ? proto : null, radius: [5, 50, 100].includes(r) ? r : null, voice: v === null ? null : v === "1" };
}

/** True when this browser holds data worth offering to import. */
export function hasDeviceData(): boolean {
  if (typeof localStorage === "undefined") return false;
  const { proto, radius, voice } = read();
  return !!proto || radius !== null || voice !== null;
}

export function clearDeviceData() {
  KEYS.forEach((k) => localStorage.removeItem(k));
}

type Ctx = { userId: string; me: Profile; hasSpot: boolean; saveProfile: (p: Partial<Profile>) => Promise<boolean> };

/** Copies this browser's data into the account. Returns the settings to save and a count of what was imported. */
export async function importDeviceData(ctx: Ctx): Promise<{ settings: { radius_km?: number; voice_on?: boolean; theme?: "system" | "light" | "dark" }; count: number }> {
  const { proto, radius, voice } = read();
  const settings: { radius_km?: number; voice_on?: boolean; theme?: "system" | "light" | "dark" } = {};
  let count = 0;
  if (radius !== null) settings.radius_km = radius;
  if (voice !== null) settings.voice_on = voice;
  if (!proto) return { settings, count };

  const b = backend();
  const me = proto.me || {};
  if (["system", "light", "dark"].includes(me.theme || "")) settings.theme = me.theme as "system" | "light" | "dark";
  if ([5, 50, 100].includes(Number(proto.radius))) settings.radius_km = Number(proto.radius);

  // Profile fields: only fill what the account doesn't have yet.
  const patch: Partial<Profile> = {};
  if (!ctx.me.job && me.job) patch.job = me.job.slice(0, 60);
  if (!ctx.me.bio && me.bio) patch.bio = me.bio.slice(0, 300);
  if (!Object.keys(ctx.me.links || {}).length && me.links) {
    const links = Object.fromEntries(Object.entries(me.links).filter(([, u]) => /^https:\/\//.test(u)).slice(0, 3));
    if (Object.keys(links).length) patch.links = links;
  }
  if (!ctx.me.interests?.length && me.interests?.length) patch.interests = me.interests.filter((c) => CATEGORIES.includes(c)).slice(0, 4);
  const at = proto.spot?.at;
  if (!ctx.hasSpot && at && Number.isFinite(at[0]) && Number.isFinite(at[1])) Object.assign(patch, { spot_name: (proto.spot?.name || "My spot").slice(0, 120), spot_lat: at[0], spot_lng: at[1] });
  if (Object.keys(patch).length && (await ctx.saveProfile(patch))) count++;

  // Shelf and quotes. Prototype book indexes: the 11 base titles, then the books the user added.
  const old = Number(proto.base) || 9;
  const bookAt = (i: number) => {
    if (i < old) {
      const x = BASE_BOOKS[i];
      return x && { title: x[0], author: x[1], category: x[2], cover_url: null };
    }
    const e = proto.extra?.[i - old];
    return e?.t && { title: e.t.slice(0, 300), author: (e.a || "Unknown author").slice(0, 200), category: CATEGORIES.includes(e.c || "") ? e.c! : "Other", cover_url: /^https:\/\/covers\.openlibrary\.org\//.test(e.img || "") ? e.img! : null };
  };
  const statuses = new Map<number, string>();
  (proto.mine || []).forEach((i) => statuses.set(Number(i), "finished"));
  Object.entries(proto.other || {}).forEach(([i, st]) => ["reading", "will", "interested"].includes(st) && statuses.set(Number(i), st));
  for (const [i, status] of statuses) {
    const row = bookAt(i);
    if (!row) continue;
    await b.from("books").upsert(row, { onConflict: "dedupe_key", ignoreDuplicates: true });
    const { data: book } = await b.from("books").select("id").eq("dedupe_key", `${row.title.toLowerCase()}|${row.author.toLowerCase()}`).maybeSingle();
    if (!book) continue;
    const { error } = await b.from("shelf").upsert({ owner_id: ctx.userId, book_id: book.id, status }, { onConflict: "owner_id,book_id", ignoreDuplicates: true });
    if (!error) count++;
    const quote = me.marks?.[String(i)];
    if (quote) await b.from("quotes").upsert({ owner_id: ctx.userId, book_id: book.id, body: quote.slice(0, 500) }, { onConflict: "owner_id,book_id", ignoreDuplicates: true });
  }

  // Articles come back as drafts (photos stored in the browser are not carried over).
  for (const a of me.articles || []) {
    if (!a.title && !a.html) continue;
    const html = cleanHtml(a.html || "").replace(/<img[^>]*src="data:[^"]*"[^>]*>/g, "");
    const { error } = await b.from("articles").insert({ author_id: ctx.userId, title: (a.title || "").slice(0, 120), subtitle: (a.sub || "").slice(0, 160), html, status: "draft" });
    if (!error) count++;
  }
  return { settings, count };
}
