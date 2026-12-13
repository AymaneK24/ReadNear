import { generateText } from "ai";
import type { BookCard } from "@/lib/assistant";
import { aiModel } from "@/lib/server/aws";
import { unauthorized, userFromRequest } from "@/lib/server/user";

type Hit = { book_id: number; title: string; author: string; category: string; cover_url: string | null; holder_kind: string; holder_id: string; holder_name: string; km: number };

const card = (h: Hit): BookCard => ({ type: "book", book_id: h.book_id, title: h.title, author: h.author, cover_url: h.cover_url, holder_kind: h.holder_kind, holder_id: h.holder_id, holder_name: h.holder_name, km: h.km });
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * Explore's book search. Takes the books near the user (same RLS-limited query as the assistant),
 * keeps the ones whose title, author or category contain the words, and asks the AI model for the
 * ones that match the meaning ("something scary", "a book about space", typos, other languages).
 * Without a model, or if it fails, the word matches alone are returned.
 */
export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { q?: string; radius?: number };
  const q = String(body.q || "").trim().slice(0, 200);
  const radius = [5, 50, 100].includes(Number(body.radius)) ? Number(body.radius) : 50;
  if (q.length < 2) return Response.json({ books: [], ai: false });

  const { data, error } = await user.db.rpc("nearby_books", { radius_km: radius });
  if (error) return Response.json({ error: "Search failed." }, { status: 500 });
  // One row per book: the closest copy.
  const seen = new Map<number, Hit>();
  for (const h of ((data || []) as Hit[]).sort((a, b) => a.km - b.km)) if (!seen.has(h.book_id)) seen.set(h.book_id, h);
  const all = [...seen.values()].slice(0, 300);
  if (!all.length) return Response.json({ books: [], ai: false });

  const words = norm(q).split(/\s+/).filter((w) => w.length > 1);
  const exact = all.filter((h) => {
    const text = norm(`${h.title} ${h.author} ${h.category}`);
    return words.every((w) => text.includes(w));
  });

  const model = aiModel();
  let picked: Hit[] = [];
  let ai = false;
  if (model) {
    try {
      const list = all.map((h, n) => `${n}|${h.title}|${h.author}|${h.category}`).join("\n");
      const r = await generateText({
        model,
        maxOutputTokens: 600,
        temperature: 0,
        abortSignal: AbortSignal.timeout(8000),
        system:
          "You match a reader's search to books from a list. The search can be a title, an author, a genre, a mood, a topic or a description, in any language, possibly misspelt. Use what you know about each book. Reply with only the numbers of the matching books, best first, comma-separated, at most 8; reply NONE if nothing fits. Never add books that are not in the list.",
        prompt: `Search: ${q}\n\nBooks (number|title|author|category):\n${list}`,
      });
      ai = true;
      const ids = [...new Set((r.text.match(/\d+/g) || []).map(Number))].filter((n) => n >= 0 && n < all.length);
      picked = ids.map((n) => all[n]);
    } catch {
      /* quota or network: keep the word matches */
    }
  }
  // Word matches first (they are certain), then the AI's picks, closest copy first within each.
  const out = [...exact, ...picked.filter((h) => !exact.includes(h))].slice(0, 8);
  return Response.json({ books: out.map(card), ai });
}
