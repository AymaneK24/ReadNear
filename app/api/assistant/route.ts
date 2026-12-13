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
 * The AI assistant (Amazon Bedrock). Every tool queries the backend as the signed-in user,
 * so row-level security limits it to what this user may see. Accepting or declining a request
 * is only *proposed* here; the app applies it after the user confirms.
 */
export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const model = aiModel();
  if (!model) return Response.json({ error: "The assistant is not set up yet." }, { status: 503 });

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

  const tools = {
    search_nearby_books: tool({
      description: `Find books on readers' public shelves and at partner libraries within the user's chosen distance (${radius} km of their meeting spot). Use for "who has X", "science books near me".`,
      inputSchema: z.object({
        query: z.string().optional().describe("Words from the title or author"),
        category: z.string().optional().describe("One of: Classics, Romance, Horror, Adventure, History, Philosophy, Science, Fantasy, Business, Self-help, Poetry, Biography, Technology, Psychology, Finance, Travel"),
      }),
      execute: async ({ query, category }) => {
        const { data, error } = await db.rpc("nearby_books", { radius_km: radius, search: query || undefined, categories: category ? [category] : undefined });
        if (error) return { error: "search failed" };
        const rows = ((data || []) as BookHit[]).sort((a, b) => a.km - b.km).slice(0, 5);
        keep(rows);
        return { radius_km: radius, results: rows.map(({ title, author, category, holder_name, holder_kind, km }) => ({ title, author, category, holder: holder_name, holder_kind, km: Math.round(km * 10) / 10 })) };
      },
    }),
    recommend_for_me: tool({
      description: "The user's interests (up to 4) and nearby books in those categories that they don't have yet.",
      inputSchema: z.object({}),
      execute: async () => {
        const { data: me } = await db.from("profiles").select("interests").eq("id", id).maybeSingle();
        const interests = me?.interests || [];
        const { data } = await db.rpc("nearby_books", { radius_km: radius, search: undefined, categories: interests.length ? interests : undefined });
        const rows = ((data || []) as BookHit[]).sort((a, b) => a.km - b.km).slice(0, 5);
        keep(rows);
        const { data: mine } = await db.from("shelf").select("book:books(title)").eq("owner_id", id).limit(30);
        return {
          interests,
          already_on_my_shelf: (mine || []).map((r) => (r.book as { title: string } | null)?.title),
          nearby: rows.map(({ title, author, category, holder_name, km }) => ({ title, author, category, holder: holder_name, km: Math.round(km * 10) / 10 })),
        };
      },
    }),
    book_summary: tool({
      description: "Look up a book's description on Open Library.",
      inputSchema: z.object({ title: z.string(), author: z.string().optional() }),
      execute: async ({ title, author }) => {
        try {
          const q = `title=${encodeURIComponent(title)}${author ? `&author=${encodeURIComponent(author)}` : ""}`;
          const s = await fetch(`https://openlibrary.org/search.json?${q}&limit=1&fields=key,title,author_name,first_publish_year`).then((r) => r.json());
          const d = s.docs?.[0];
          if (!d?.key) return { found: false };
          const w = await fetch(`https://openlibrary.org${d.key}.json`).then((r) => r.json());
          const text = typeof w.description === "string" ? w.description : w.description?.value;
          return { found: !!text, title: d.title, author: d.author_name?.[0], year: d.first_publish_year, description: String(text || "").split("----------")[0].slice(0, 1200) };
        } catch {
          return { found: false };
        }
      },
    }),
    pending_requests: tool({
      description: "Requests other readers sent to the user that are waiting for an answer.",
      inputSchema: z.object({}),
      execute: async () => {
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
    }),
    propose_request_answer: tool({
      description: "Propose accepting or declining one pending request. This does NOT change it: the user sees a confirmation button.",
      inputSchema: z.object({ request_id: z.number().int(), decision: z.enum(["accepted", "declined"]) }),
      execute: async ({ request_id, decision }) => {
        const { data: r } = await db
          .from("requests")
          .select("id, kind, status, owner_id, requester_id, book:books!requests_book_id_fkey(title)")
          .eq("id", request_id)
          .maybeSingle();
        if (!r || r.owner_id !== id || r.status !== "asked") return { ok: false, reason: "No such request waiting for your answer." };
        const { data: p } = await db.from("profiles").select("display_name").eq("id", r.requester_id).maybeSingle();
        const who = p?.display_name?.split(" ")[0] || "A reader";
        const title = (r.book as { title: string } | null)?.title || "a book";
        actions.push({
          type: "respond",
          request_id,
          decision,
          label: decision === "accepted" ? "Yes, accept" : "Yes, decline",
          summary: `${who} wants to ${r.kind} ${title}`,
        });
        return { ok: true, waiting_for_user_confirmation: true };
      },
    }),
  };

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
    console.error("assistant: Bedrock call failed", err.name, err.message?.slice(0, 200));
    // Account-level states (new or unverified account, model not enabled, zero daily quota).
    const setup = /being verified|not available for this account|use case details|tokens per day|AccessDenied|invalid.api.key|Invalid API Key/i.test(err.message || "");
    return Response.json(
      { error: setup ? "The assistant isn’t available yet: the AI model provider is not set up for this app yet." : "The assistant is not available right now. Try again later." },
      { status: 503 },
    );
  }
}
