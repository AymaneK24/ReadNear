import { generateText, isStepCount, tool, type ModelMessage } from "ai";
import { z } from "zod";
import { aiModel } from "@/lib/server/aws";
import { unauthorized, userFromRequest } from "@/lib/server/user";

type BookHit = { book_id: number; title: string; author: string; category: string; holder_kind: string; holder_id: string; holder_name: string; km: number };
type Action = { type: "respond"; request_id: number; decision: "accepted" | "declined"; label: string; summary: string };

const INSTRUCTIONS = `You are BookHop's book assistant inside a book-sharing app. Be warm and brief: two or three short sentences, plain text, no markdown, because answers may be read aloud.
- Only say a book is available nearby when a tool returned it. Give the holder's first name and the distance in km.
- For ideas, call recommend_for_me first. You may add one or two well-known titles from your own knowledge, saying they are not on BookHop nearby yet.
- For a summary, call book_summary; if it finds nothing, give a short spoiler-free summary from your own knowledge and say so.
- To accept or decline a request, call pending_requests, then propose_request_answer. You never change a request yourself: the user must tap the confirmation button. Tell them to confirm.
- If asked to change the meeting spot, say they can tap the pin button at the top of Explore. Never ask for or mention live location.`;

/**
 * The assistant. With a model (Groq or Amazon Bedrock) it chats and calls the tools below; with
 * no model, or when the model fails (no credits, quota), it answers common questions itself. Every tool queries the backend as the signed-in user,
 * so row-level security limits it to what this user may see. Accepting or declining a request
 * is only *proposed* here; the app applies it after the user confirms.
 */
export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const model = aiModel();

  const body = (await req.json().catch(() => ({}))) as { messages?: { role: string; content: string }[]; radius?: number };
  const radius = [5, 50, 100].includes(Number(body.radius)) ? Number(body.radius) : 50;
  const messages: ModelMessage[] = (body.messages || [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-12)
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 2000) }));
  if (!messages.length || messages.at(-1)!.role !== "user") return Response.json({ error: "Ask something first." }, { status: 400 });

  const { db, id } = user;
  const books = new Map<number, BookHit>();
  const actions: Action[] = [];
  const keep = (rows: BookHit[]) => rows.forEach((b) => books.set(b.book_id, b));

  const fn = {
    search: async ({ query, category }: { query?: string; category?: string }) => {
      const { data, error } = await db.rpc("nearby_books", { radius_km: radius, search: query || undefined, categories: category ? [category] : undefined });
      if (error) return { error: "search failed", results: [] as { title: string; author: string; holder: string; km: number }[] };
      const rows = ((data || []) as BookHit[]).sort((a, b) => a.km - b.km).slice(0, 5);
      keep(rows);
      return { radius_km: radius, results: rows.map(({ title, author, category, holder_name, holder_kind, km }) => ({ title, author, category, holder: holder_name, holder_kind, km: Math.round(km * 10) / 10 })) };
    },
    recommend: async () => {
      const { data: me } = await db.from("profiles").select("interests").eq("id", id).maybeSingle();
      const interests = me?.interests || [];
      const { data: mine } = await db.from("shelf").select("book_id, book:books(title)").eq("owner_id", id).limit(200);
      const have = new Set((mine || []).map((r) => r.book_id));
      const { data } = await db.rpc("nearby_books", { radius_km: radius, search: undefined, categories: interests.length ? interests : undefined });
      const rows = ((data || []) as BookHit[]).filter((b) => !have.has(b.book_id)).sort((a, b) => a.km - b.km).slice(0, 5);
      keep(rows);
      return {
        interests,
        already_on_my_shelf: (mine || []).slice(0, 30).map((r) => (r.book as { title: string } | null)?.title),
        nearby: rows.map(({ title, author, category, holder_name, km }) => ({ title, author, category, holder: holder_name, km: Math.round(km * 10) / 10 })),
      };
    },
    summary: async ({ title, author }: { title: string; author?: string }) => {
      try {
        const q = `title=${encodeURIComponent(title)}${author ? `&author=${encodeURIComponent(author)}` : ""}`;
        const s = await fetch(`https://openlibrary.org/search.json?${q}&limit=8&fields=key,title,author_name,first_publish_year,edition_count`).then((r) => r.json());
        const docs = (s.docs || []) as { key: string; title: string; edition_count?: number }[];
        // The most published work among the matches is the book people mean (not a spin-off or study guide).
        const d = [...docs].sort((a, b) => (b.edition_count || 0) - (a.edition_count || 0))[0] as (typeof docs)[number] & { author_name?: string[]; first_publish_year?: number };
        if (!d?.key) return { found: false as const };
        const w = await fetch(`https://openlibrary.org${d.key}.json`).then((r) => r.json());
        let text = typeof w.description === "string" ? w.description : w.description?.value;
        if (!text) text = await wikiSummary(`${d.title} ${d.author_name?.[0] || ""} book`);
        return { found: !!text, title: d.title as string, author: d.author_name?.[0] as string | undefined, year: d.first_publish_year as number | undefined, description: String(text || "").split("----------")[0].slice(0, 1200) };
      } catch {
        return { found: false as const };
      }
    },
    pending: async () => {
      const { data } = await db
        .from("requests")
        .select("id, kind, requester_id, book:books!requests_book_id_fkey(title)")
        .eq("owner_id", id)
        .eq("status", "asked")
        .order("created_at", { ascending: false });
      const ids = (data || []).map((r) => r.requester_id);
      const { data: people } = ids.length ? await db.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
      const name = (pid: string) => people?.find((p) => p.id === pid)?.display_name || "A reader";
      return { requests: (data || []).map((r) => ({ request_id: r.id, from: name(r.requester_id), wants_to: r.kind, book: (r.book as { title: string } | null)?.title })) };
    },
    propose: async ({ request_id, decision }: { request_id: number; decision: "accepted" | "declined" }) => {
      const { data: r } = await db
        .from("requests")
        .select("id, kind, status, owner_id, requester_id, book:books!requests_book_id_fkey(title)")
        .eq("id", request_id)
        .maybeSingle();
      if (!r || r.owner_id !== id || r.status !== "asked") return { ok: false, reason: "No such request waiting for your answer." };
      const { data: p } = await db.from("profiles").select("display_name").eq("id", r.requester_id).maybeSingle();
      const who = p?.display_name?.split(" ")[0] || "A reader";
      const title = (r.book as { title: string } | null)?.title || "a book";
      actions.push({ type: "respond", request_id, decision, label: decision === "accepted" ? "Yes, accept" : "Yes, decline", summary: `${who} wants to ${r.kind} ${title}` });
      return { ok: true, waiting_for_user_confirmation: true };
    },
  };

  const tools = {
    search_nearby_books: tool({
      description: `Find books on readers' public shelves and at partner libraries within the user's chosen distance (${radius} km of their meeting spot). Use for "who has X", "science books near me".`,
      inputSchema: z.object({
        query: z.string().optional().describe("Words from the title or author"),
        category: z.string().optional().describe("One of: Classics, Romance, Horror, Adventure, History, Philosophy, Science, Fantasy, Business, Self-help, Poetry, Biography, Technology, Psychology, Finance, Travel"),
      }),
      execute: fn.search,
    }),
    recommend_for_me: tool({
      description: "The user's interests (up to 4) and nearby books in those categories that they don't have yet.",
      inputSchema: z.object({}),
      execute: () => fn.recommend(),
    }),
    book_summary: tool({
      description: "Look up a book's description on Open Library.",
      inputSchema: z.object({ title: z.string(), author: z.string().optional() }),
      execute: fn.summary,
    }),
    pending_requests: tool({
      description: "Requests other readers sent to the user that are waiting for an answer.",
      inputSchema: z.object({}),
      execute: () => fn.pending(),
    }),
    propose_request_answer: tool({
      description: "Propose accepting or declining one pending request. This does NOT change it: the user sees a confirmation button.",
      inputSchema: z.object({ request_id: z.number().int(), decision: z.enum(["accepted", "declined"]) }),
      execute: fn.propose,
    }),
  };

  const reply = (text: string) => Response.json({ text, books: [...books.values()].slice(0, 3), actions: actions.slice(-1), basic: true });
  const basic = () => answerWithoutAI(messages.at(-1)!.content as string, fn, radius).then(reply);
  if (!model) return basic();

  try {
    const result = await generateText({
      model,
      instructions: INSTRUCTIONS,
      messages,
      tools,
      stopWhen: isStepCount(5),
      maxOutputTokens: 600,
      temperature: 0.4,
    });
    return Response.json({ text: result.text, books: [...books.values()].slice(0, 3), actions: actions.slice(-1) });
  } catch (e) {
    const err = e as { name?: string; message?: string };
    console.error("assistant: model call failed, answering without AI", err.name, err.message?.slice(0, 200));
    return basic();
  }
}

const CATS = ["Classics", "Romance", "Horror", "Adventure", "History", "Philosophy", "Science", "Fantasy", "Business", "Self-help", "Poetry", "Biography", "Technology", "Psychology", "Finance", "Travel"];
type Fn = {
  search: (a: { query?: string; category?: string }) => Promise<{ results: { title: string; author: string; holder: string; km: number }[] }>;
  recommend: () => Promise<{ interests: string[]; nearby: { title: string; author: string; holder: string; km: number }[] }>;
  summary: (a: { title: string }) => Promise<{ found: boolean; title?: string; author?: string; description?: string }>;
  pending: () => Promise<{ requests: { request_id: number; from: string; wants_to: string; book?: string }[] }>;
  propose: (a: { request_id: number; decision: "accepted" | "declined" }) => Promise<{ ok: boolean }>;
};
const first = (name: string) => name.split(" ")[0];
const list = (rows: { title: string; holder: string; km: number }[]) =>
  rows.slice(0, 3).map((b) => `${b.title} with ${first(b.holder)}, ${b.km < 1 ? "under 1" : Math.round(b.km)} km away`).join("; ");

/** Keyword answers for the questions the assistant is mostly asked; short sentences for voice. */
async function answerWithoutAI(raw: string, fn: Fn, radius: number): Promise<string> {
  const t = raw.toLowerCase().replace(/[?!.,]/g, " ").replace(/\s+/g, " ").trim();

  const help = "I can find books near you, suggest reads from your interests, summarise a book, or answer your requests. Try: science books near me.";
  if (!t || /^(hi|hello|hey|salam|salut|bonjour|help|what can you do|good (morning|evening|afternoon))\b/.test(t) && t.split(" ").length < 5) return help;
  if (/\b(accept|decline|refuse|reject|say yes|say no)\b/.test(t)) {
    const { requests } = await fn.pending();
    if (!requests.length) return "You have no requests waiting for an answer.";
    const r = requests[0];
    const decision = /\b(decline|refuse|reject|say no)\b/.test(t) ? "declined" : "accepted";
    await fn.propose({ request_id: r.request_id, decision });
    return `${first(r.from)} wants to ${r.wants_to} ${r.book}. Tap the button below to ${decision === "accepted" ? "accept" : "decline"}.`;
  }
  if (/\b(request|requests|pending|waiting|who asked)\b/.test(t)) {
    const { requests } = await fn.pending();
    if (!requests.length) return "No requests are waiting for you.";
    return `${requests.length} waiting: ${requests.slice(0, 3).map((r) => `${first(r.from)} wants to ${r.wants_to} ${r.book}`).join("; ")}. Say accept or decline.`;
  }
  const sum = t.match(/(?:summar(?:y|ise|ize)|what is|what's|tell me about|about the book)\s+(?:of\s+|the book\s+)?(.+)/);
  if (sum && !/\b(near|nearby|around)\b/.test(t)) {
    const s = await fn.summary({ title: sum[1] });
    if (!s.found || !s.description) return `I couldn't find a description of ${sum[1]}.`;
    const short = s.description.replace(/\s+/g, " ").split(/(?<=[.!?])\s/).slice(0, 3).join(" ");
    return `${s.title}${s.author ? ` by ${s.author}` : ""}. ${short}`;
  }
  const cat = CATS.find((c) => t.includes(c.toLowerCase()) || (c === "Self-help" && t.includes("self help")));
  if (/\b(recommend|suggest|what should i read|for me|ideas?|next read)\b/.test(t) && !cat) {
    const r = await fn.recommend();
    if (!r.nearby.length) return `Nothing new matches your interests within ${radius} km yet. Try a larger distance on Explore.`;
    return `For your taste in ${r.interests.join(", ") || "books"}: ${list(r.nearby)}.`;
  }
  const words = t
    .replace(/\b(find|search|show|me|any|books?|near|nearby|around|close|who|has|have|got|is|are|there|a|an|the|for|i|want|to|read|borrow|exchange|please|can|you|books?|in|within|km|of)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const query = cat ? undefined : words.length > 1 ? words : undefined;
  const { results } = await fn.search({ query, category: cat });
  if (results.length) return `Within ${radius} km: ${list(results)}. Tap a book to ask for it.`;
  if (query || cat) return `I found no ${cat || `"${query}"`} books within ${radius} km. Try a larger distance on Explore.`;
  return help;
}

/** Free fallback when Open Library has no description: Wikipedia's page summary. */
async function wikiSummary(q: string): Promise<string> {
  try {
    const ua = { headers: { "User-Agent": "BookHop/1.0 (book-sharing app)" } };
    const found = await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=1&format=json`, ua).then((r) => r.json());
    const page = found?.query?.search?.[0]?.title;
    if (!page) return "";
    const sum = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(page.replace(/ /g, "_"))}`, ua).then((r) => r.json());
    return typeof sum?.extract === "string" ? sum.extract : "";
  } catch {
    return "";
  }
}
