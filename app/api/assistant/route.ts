import { generateText, isStepCount, tool, type ModelMessage } from "ai";
import { z } from "zod";
import { type AssistantReply, type BookCard, type Card, type ConfirmAction, type IdeaCard, type Lang, twoSentences } from "@/lib/assistant";
import { CATEGORIES } from "@/lib/catalog";
import { aiModel } from "@/lib/server/aws";
import { unauthorized, userFromRequest } from "@/lib/server/user";

type Hit = { book_id: number; title: string; author: string; category: string; cover_url: string | null; holder_kind: string; holder_id: string; holder_name: string; km: number };

const LANG_NAME: Record<Lang, string> = { "en-US": "English", "fr-FR": "French", "ar-MA": "Arabic" };
// The phrase to invite a tap, in each language (models otherwise copy English wording into French/Arabic).
const TAP: Record<Lang, string> = { "en-US": "Tap the book below.", "fr-FR": "Touchez le livre ci-dessous.", "ar-MA": "اضغط على الكتاب أدناه." };

const instructions = (lang: Lang, radius: number) => `You are ReadNear's book assistant, inside an app where neighbours lend and swap paper books.
Reply only in ${LANG_NAME[lang]} (the user's chosen language). Only if their latest message is clearly written in another language, reply in that language instead. Every sentence in one language; never mix languages. Use "vous" in French.
At most 3 short sentences of plain text: no markdown, no asterisks, no lists, because answers are read aloud. Books and people appear as buttons under your answer, so name them briefly; to invite a tap, end with "${TAP[lang]}" (translated if the user writes in another language).
Never invent people, distances or availability: only state what a tool returned.
When the user wants ideas or recommendations, asks for a specific book, or a search finds nothing nearby, call recommend_books with real, well-known books that fit (from your own knowledge; for a specific book include that book itself). Name only the books the tool returned (you may translate their titles); never mention the others. Say clearly which ones are not on ReadNear near them yet; they can tap one to save it to their Interested list.
If the request is vague, ask one short clarifying question instead of guessing.
The user's distance is ${radius} km from their meeting spot. Never ask for or mention live location.
To accept or decline a request, call list_my_requests, then respond_to_request. That only shows a confirm button; tell the user to tap it.`;

/**
 * The assistant. With a model (Groq or Amazon Bedrock) it chats and calls the tools below; with no
 * model, or when the model fails (no credits, quota), it answers the common questions itself.
 * Every tool queries the database as the signed-in user, so row-level security limits it to what
 * this user may see. Request answers are only proposed: the app applies them after a tap.
 */
export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();

  const body = (await req.json().catch(() => ({}))) as { messages?: { role: string; content: string }[]; radius?: number; lang?: string };
  const radius = [5, 50, 100].includes(Number(body.radius)) ? Number(body.radius) : 50;
  const lang: Lang = body.lang === "fr-FR" || body.lang === "ar-MA" ? body.lang : "en-US";
  const messages: ModelMessage[] = (body.messages || [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-10) // recent history only
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 1500) }));
  if (!messages.length || messages.at(-1)!.role !== "user") return Response.json({ error: "Ask something first." }, { status: 400 });

  const { db, id } = user;
  const cards: Card[] = [];
  const actions: ConfirmAction[] = [];
  const addCard = (c: Card) => {
    const key = (x: Card) => (x.type === "book" ? `b${x.book_id}` : x.type === "person" ? `p${x.id}` : x.type === "idea" ? `i${x.title.toLowerCase()}` : `r${x.request_id}`);
    if (!cards.some((x) => key(x) === key(c))) cards.push(c);
  };
  const bookCard = (h: Hit): BookCard => ({ type: "book", book_id: h.book_id, title: h.title, author: h.author, cover_url: h.cover_url, holder_kind: h.holder_kind, holder_id: h.holder_id, holder_name: h.holder_name, km: h.km });
  const round = (km: number) => Math.round(km * 10) / 10;

  const fn = {
    async search({ query, category, max_km }: { query?: string; category?: string; max_km?: number }) {
      const limit = Math.min(Math.max(Number(max_km) || radius, 1), 100);
      const cat = CATEGORIES.find((c) => c.toLowerCase() === (category || "").toLowerCase());
      const { data, error } = await db.rpc("nearby_books", { radius_km: limit, search: query?.trim() || undefined, categories: cat ? [cat] : undefined });
      if (error) return { error: "search failed", results: [] as Hit[], max_km: limit };
      const rows = ((data || []) as Hit[]).sort((a, b) => a.km - b.km).slice(0, 4);
      rows.forEach((h) => addCard(bookCard(h)));
      return { max_km: limit, results: rows.map((h) => ({ ...h, km: round(h.km) })) };
    },
    async suggest() {
      const { data: me } = await db.from("profiles").select("interests").eq("id", id).maybeSingle();
      const interests = me?.interests || [];
      const { data: mine } = await db.from("shelf").select("book_id").eq("owner_id", id).limit(500);
      const have = new Set((mine || []).map((r) => r.book_id));
      const { data } = await db.rpc("nearby_books", { radius_km: radius, categories: interests.length ? interests : undefined });
      let rows = ((data || []) as Hit[]).filter((b) => !have.has(b.book_id)).sort((a, b) => a.km - b.km).slice(0, 4);
      let matchesInterests = true;
      if (!rows.length && interests.length) {
        // Nothing in their categories: offer what is near instead, and say so.
        const { data: any } = await db.rpc("nearby_books", { radius_km: radius });
        rows = ((any || []) as Hit[]).filter((b) => !have.has(b.book_id)).sort((a, b) => a.km - b.km).slice(0, 4);
        matchesInterests = false;
      }
      rows.forEach((h) => addCard(bookCard(h)));
      return { interests, matches_interests: matchesInterests, results: rows.map((h) => ({ ...h, km: round(h.km) })) };
    },
    async recommend(books: { title: string; author?: string }[]) {
      type Doc = { key: string; title: string; author_name?: string[]; cover_i?: number; subject?: string[]; first_publish_year?: number; edition_count?: number };
      const short = (t: string) => t.split(/[:(]/)[0].trim();
      const nn = (t: string) => short(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
      const nearby = async (t: string) => {
        const { data } = await db.rpc("nearby_books", { radius_km: radius, search: short(t).slice(0, 80) });
        return ((data || []) as Hit[]).sort((a, b) => a.km - b.km)[0];
      };
      const ol = async (qs: string) =>
        ((await fetch(`https://openlibrary.org/search.json?${qs}&limit=10&fields=key,title,author_name,cover_i,subject,first_publish_year,edition_count`, { signal: AbortSignal.timeout(5000) })
          .then((r) => r.json())
          .catch(() => null))?.docs || []) as Doc[];
      // The real book: same title (not a collection or study guide), most published first.
      const best = (docs: Doc[], want: string) => {
        const w = nn(want);
        // Exact title, or close (a subtitle/article more), never an edition that bundles several books.
        const score = (d: Doc) => {
          const t = nn(d.title);
          if (t === w) return 2;
          return (t.includes(w) || w.includes(t)) && Math.abs(t.length - w.length) <= 12 ? 1 : 0;
        };
        return docs.filter((d) => !d.title.includes(";") && score(d) > 0).sort((a, b) => score(b) - score(a) || (b.edition_count || 0) - (a.edition_count || 0))[0];
      };
      const found = await Promise.all(
        books.slice(0, 4).map(async ({ title, author }) => {
          const here = await nearby(title);
          if (here) return { card: bookCard(here) as Card, out: { title: here.title, author: here.author, on_readnear_nearby: true, holder: here.holder_name, km: round(here.km) } };
          const a = author ? `&author=${encodeURIComponent(author)}` : "";
          const d = best(await ol(`title=${encodeURIComponent(short(title))}${a}`), title) || best(await ol(`q=${encodeURIComponent(`${short(title)} ${author || ""}`)}`), title);
          if (!d) return null; // not a real book we can confirm: leave it out
          const there = await nearby(d.title);
          if (there) return { card: bookCard(there) as Card, out: { title: there.title, author: there.author, on_readnear_nearby: true, holder: there.holder_name, km: round(there.km) } };
          const idea: IdeaCard = {
            type: "idea",
            title: d.title.slice(0, 300),
            author: (d.author_name?.[0] || author || "").slice(0, 200),
            cover_url: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : null,
            ol_key: /^\/works\/\w+$/.test(d.key) ? d.key : null,
            year: d.first_publish_year || null,
            subject: (d.subject || []).slice(0, 12),
          };
          return { card: idea as Card, out: { title: idea.title, author: idea.author, on_readnear_nearby: false } };
        }),
      );
      const ok = found.filter((f): f is NonNullable<typeof f> => !!f);
      ok.forEach((f) => addCard(f.card));
      return {
        results: ok.map((f) => f.out),
        note: "Mention only these books. on_readnear_nearby=true: a nearby reader or library has it (say who). false: the book exists but is not on ReadNear near the user yet; they can tap it to save it to their Interested list. Books missing from results could not be confirmed: do not mention them.",
      };
    },
    async details({ title, author }: { title: string; author?: string }) {
      const wl = lang.slice(0, 2); // Wikipedia edition: en, fr, ar
      // 1) Our catalogue (descriptions are saved with the book), and the nearest reader who has it.
      const { data: own } = await db.from("books").select("id, title, author, cover_url, description").ilike("title", title.trim()).limit(1).maybeSingle();
      // French or Arabic: the Wikipedia article in that language reads best; otherwise the saved description.
      let text = wl !== "en" ? await wikiSummary(own?.title || title, own?.author || author || "", wl) : "";
      text ||= own?.description || "";
      let found: { title: string; author: string } | null = own ? { title: own.title, author: own.author } : null;
      // 2) Open Library, then Wikipedia.
      if (!text) {
        const ol = await openLibrary(own?.title || title, own?.author || author);
        if (ol) {
          found ||= { title: ol.title, author: ol.author || "" };
          if (wl !== "en") text = await wikiSummary(ol.title, ol.author || "", wl);
          text ||= ol.description || (await wikiSummary(ol.title, ol.author || "", "en"));
        }
      }
      if (!found) {
        // Open Library unavailable or unaware of it: Wikipedia alone.
        text = await wikiSummary(title, author || "", wl);
        if (text) found = { title, author: author || "" };
      }
      if (own) {
        const { data } = await db.rpc("nearby_books", { radius_km: radius, search: own.title });
        const near = ((data || []) as Hit[]).filter((h) => h.book_id === own.id).sort((a, b) => a.km - b.km)[0];
        addCard(near ? bookCard(near) : { type: "book", book_id: own.id, title: own.title, author: own.author, cover_url: own.cover_url });
        return { found: true, ...found!, summary: twoSentences(text), nearest: near ? { holder: near.holder_name, km: round(near.km) } : null };
      }
      return found ? { found: true, ...found, summary: twoSentences(text), on_readnear: false } : { found: false };
    },
    async requests() {
      const { data } = await db
        .from("requests")
        .select("id, kind, status, owner_id, requester_id, book:books!requests_book_id_fkey(title)")
        .or(`owner_id.eq.${id},requester_id.eq.${id}`)
        .in("status", ["asked", "accepted", "on_the_way"])
        .order("updated_at", { ascending: false })
        .limit(6);
      const others = [...new Set((data || []).map((r) => (r.owner_id === id ? r.requester_id : r.owner_id)))];
      const { data: people } = others.length ? await db.from("profiles").select("id, display_name").in("id", others) : { data: [] };
      const name = (pid: string) => people?.find((p) => p.id === pid)?.display_name || "A reader";
      const list = (data || []).map((r) => {
        const incoming = r.owner_id === id;
        const other = incoming ? r.requester_id : r.owner_id;
        const book = (r.book as { title: string } | null)?.title || "a book";
        addCard({ type: "request", request_id: r.id, line: incoming ? `${name(other).split(" ")[0]} · ${r.kind} · ${book}` : `→ ${name(other).split(" ")[0]} · ${book}` });
        return { request_id: r.id, direction: incoming ? "they asked me" : "I asked them", other_person: name(other), kind: r.kind, book, status: r.status, waiting_for_my_answer: incoming && r.status === "asked" };
      });
      return { requests: list };
    },
    async respond({ request_id, decision }: { request_id: number; decision: "accept" | "decline" }) {
      const { data: r } = await db
        .from("requests")
        .select("id, kind, status, owner_id, requester_id, book:books!requests_book_id_fkey(title)")
        .eq("id", request_id)
        .maybeSingle();
      if (!r || r.owner_id !== id || r.status !== "asked") return { ok: false, reason: "No request with that id is waiting for this user's answer." };
      const { data: p } = await db.from("profiles").select("display_name").eq("id", r.requester_id).maybeSingle();
      const who = p?.display_name?.split(" ")[0] || "A reader";
      const title = (r.book as { title: string } | null)?.title || "a book";
      const d = decision === "accept" ? "accepted" : "declined";
      addCard({ type: "person", id: r.requester_id, name: p?.display_name || who });
      actions.splice(0, actions.length, { type: "respond", request_id, decision: d, label: L[lang][d === "accepted" ? "yesAccept" : "yesDecline"], summary: `${who} · ${r.kind} · ${title}` });
      return { ok: true, needs_user_confirmation: true, summary: `${who} wants to ${r.kind} ${title}` };
    },
  };

  const tools = {
    search_nearby_books: tool({
      description: "Find paper books on readers' public shelves and at partner libraries near the user's meeting spot. Use for 'who has X', 'science books near me'.",
      inputSchema: z.object({
        query: z.string().optional().describe("Words from the title or author"),
        category: z.string().optional().describe(`One of: ${CATEGORIES.join(", ")}`),
        max_km: z.number().optional().describe(`Distance limit in km; default ${radius}, max 100`),
      }),
      execute: (a) => fn.search(a),
    }),
    get_book_details: tool({
      description: "A book's author and a short summary (from ReadNear's catalogue, Open Library or Wikipedia), and the nearest reader who has it.",
      inputSchema: z.object({ book: z.string().describe("Title"), author: z.string().optional() }),
      execute: ({ book, author }) => fn.details({ title: book, author }),
    }),
    list_my_requests: tool({
      description: "The user's open borrow/exchange requests, both the ones they received and the ones they sent.",
      inputSchema: z.object({}),
      execute: () => fn.requests(),
    }),
    respond_to_request: tool({
      description: "Prepare accepting or declining one request the user received. It does NOT change anything: the user must tap the confirm button.",
      inputSchema: z.object({ id: z.number().int().describe("request_id from list_my_requests"), decision: z.enum(["accept", "decline"]) }),
      execute: ({ id, decision }) => fn.respond({ request_id: id, decision }),
    }),
    recommend_books: tool({
      description: "Recommend real books from your own knowledge (any book in the world, not only ReadNear's). Checks each one exists and whether someone nearby has it; the others are shown as 'not on ReadNear yet'.",
      inputSchema: z.object({
        books: z
          .array(z.object({ title: z.string().describe("The book's original title (usually English), not a translation"), author: z.string().optional() }))
          .min(1)
          .max(4)
          .describe("2 to 4 well-known books that fit the request"),
      }),
      execute: ({ books }) => fn.recommend(books),
    }),
    suggest_from_interests: tool({
      description: "Books near the user in their interest categories that are not on their shelf yet.",
      inputSchema: z.object({}),
      execute: () => fn.suggest(),
    }),
  };

  const reply = (r: AssistantReply) => Response.json(r);
  const basic = async () => {
    const text = await answerWithoutAI(messages.at(-1)!.content as string, fn, radius, lang);
    return reply({ text, cards: cards.slice(0, 4), actions, basic: true });
  };

  const model = aiModel();
  if (!model) return basic();
  try {
    const ask = (temperature: number) => generateText({ model, instructions: instructions(lang, radius), messages, tools, stopWhen: isStepCount(5), maxOutputTokens: 500, temperature });
    // The model now and then sends malformed tool arguments: try once more before the basic answers.
    const result = await ask(0.2).catch((e) => {
      cards.length = 0;
      actions.length = 0;
      if (/parse|JSON|tool/i.test(String((e as Error)?.message))) return ask(0);
      throw e;
    });
    return reply({ text: plainText(result.text) || L[lang].nothing, cards: cards.slice(0, 4), actions });
  } catch (e) {
    const err = e as { name?: string; message?: string };
    console.error("assistant: model call failed, answering without AI", err.name, err.message?.slice(0, 200));
    cards.length = 0;
    actions.length = 0;
    return basic();
  }
}

// ---------------------------------------------------------------- answers without a model

const L = {
  "en-US": {
    help: "What would you like: a book near you, an idea from your interests, a book summary, or your requests?",
    nothing: "I found nothing for that. Could you say it another way?",
    near: (n: number, km: number) => `I found ${n} near you within ${km} km. Tap one to ask for it.`,
    noneNear: (what: string, km: number) => `No ${what} books near you within ${km} km yet. Try a larger distance on Explore.`,
    picks: (i: string) => `These are near you and match ${i}. Tap one to see it.`,
    noPicks: (km: number) => `No books near you within ${km} km yet.`,
    otherPicks: "Nothing near you matches your interests yet, but these are close. Tap one to see it.",
    yourTaste: "your interests",
    noSummary: (t: string) => `I couldn't find a description of ${t}.`,
    noRequests: "You have no open requests.",
    requests: (n: number, w: number) => `You have ${n} open request${n > 1 ? "s" : ""}${w ? `, ${w} waiting for your answer` : ""}. Say accept or decline.`,
    noneWaiting: "No request is waiting for your answer.",
    confirm: (who: string, accept: boolean) => `${who}'s request is ready to ${accept ? "accept" : "decline"}. Tap the button to confirm.`,
    yesAccept: "Yes, accept",
    yesDecline: "Yes, decline",
  },
  "fr-FR": {
    help: "Que voulez-vous : un livre près de vous, une idée selon vos goûts, le résumé d'un livre, ou vos demandes ?",
    nothing: "Je n'ai rien trouvé. Pouvez-vous reformuler ?",
    near: (n: number, km: number) => `J'ai trouvé ${n} livre${n > 1 ? "s" : ""} à moins de ${km} km. Touchez-en un pour le demander.`,
    noneNear: (what: string, km: number) => `Pas encore de livres ${what} à moins de ${km} km. Essayez une plus grande distance dans Explorer.`,
    picks: (i: string) => `Ces livres sont près de vous et correspondent à ${i}. Touchez-en un pour le voir.`,
    noPicks: (km: number) => `Pas encore de livres à moins de ${km} km.`,
    otherPicks: "Rien près de vous ne correspond encore à vos goûts, mais ces livres sont proches. Touchez-en un pour le voir.",
    yourTaste: "vos goûts",
    noSummary: (t: string) => `Je n'ai pas trouvé de description de ${t}.`,
    noRequests: "Vous n'avez aucune demande en cours.",
    requests: (n: number, w: number) => `Vous avez ${n} demande${n > 1 ? "s" : ""} en cours${w ? `, dont ${w} en attente de votre réponse` : ""}. Dites accepter ou refuser.`,
    noneWaiting: "Aucune demande n'attend votre réponse.",
    confirm: (who: string, accept: boolean) => `La demande de ${who} est prête à être ${accept ? "acceptée" : "refusée"}. Touchez le bouton pour confirmer.`,
    yesAccept: "Oui, accepter",
    yesDecline: "Oui, refuser",
  },
  "ar-MA": {
    help: "ماذا تريد: كتابًا قريبًا منك، اقتراحًا حسب اهتماماتك، ملخص كتاب، أم طلباتك؟",
    nothing: "لم أجد شيئًا. هل يمكنك قولها بطريقة أخرى؟",
    near: (n: number, km: number) => `وجدت ${n} ${n > 1 ? "كتب" : "كتابًا"} على بعد أقل من ${km} كم. اضغط على كتاب لطلبه.`,
    noneNear: (what: string, km: number) => `لا توجد كتب ${what} قريبة منك في حدود ${km} كم بعد. جرّب مسافة أكبر في الاستكشاف.`,
    picks: (i: string) => `هذه الكتب قريبة منك وتناسب ${i}. اضغط على كتاب لرؤيته.`,
    noPicks: (km: number) => `لا توجد كتب قريبة منك في حدود ${km} كم بعد.`,
    otherPicks: "لا شيء قريب يناسب اهتماماتك بعد، لكن هذه الكتب قريبة منك. اضغط على كتاب لرؤيته.",
    yourTaste: "اهتماماتك",
    noSummary: (t: string) => `لم أجد وصفًا لكتاب ${t}.`,
    noRequests: "ليست لديك طلبات مفتوحة.",
    requests: (n: number, w: number) => `لديك ${n} طلبات مفتوحة${w ? `، منها ${w} تنتظر ردك` : ""}. قل قبول أو رفض.`,
    noneWaiting: "لا يوجد طلب ينتظر ردك.",
    confirm: (who: string, accept: boolean) => `طلب ${who} جاهز لل${accept ? "قبول" : "رفض"}. اضغط على الزر للتأكيد.`,
    yesAccept: "نعم، أقبل",
    yesDecline: "نعم، أرفض",
  },
};

type Fn = {
  search: (a: { query?: string; category?: string; max_km?: number }) => Promise<{ results: unknown[]; max_km: number }>;
  suggest: () => Promise<{ interests: string[]; matches_interests: boolean; results: unknown[] }>;
  details: (a: { title: string }) => Promise<{ found: boolean; title?: string; author?: string; summary?: string }>;
  requests: () => Promise<{ requests: { request_id: number; other_person: string; waiting_for_my_answer: boolean }[] }>;
  respond: (a: { request_id: number; decision: "accept" | "decline" }) => Promise<{ ok: boolean }>;
};

// Keywords in English, French and Arabic. \b doesn't work for Arabic letters, so Arabic words are matched plainly.
const K = {
  accept: /\b(accept|accepter|accepte|say yes)\b|قبول|اقبل|أقبل|نقبل/,
  decline: /\b(decline|refuse|refuser|reject|say no)\b|رفض|ارفض|أرفض/,
  requests: /\b(requests?|pending|waiting|demandes?|en attente)\b|طلب/,
  summary: /(?:summar(?:y|ise|ize)|r[ée]sum[ée]|what is|what's|tell me about|parle[- ]moi de|c'est quoi|ملخص|لخص)\s+(?:of\s+|de\s+|du\s+|the book\s+|le livre\s+|كتاب\s+)?(.+)/,
  suggest: /\b(recommend|suggest|what should i read|ideas?|next read|conseill?e|sugg[èe]re|recommande|quoi lire)\b|اقترح|انصح|ماذا أقرأ/,
  greet: /^(hi|hello|hey|salam|salut|bonjour|bonsoir|help|aide)\b|^(مرحبا|السلام|سلام)/,
};
const STOP_WORDS = new Set(
  ("find search show me any book books near nearby around close who has have got is are there a an the for i want to read borrow exchange please can you in within km of " +
    "qui un une des le la les près pres de du moi je veux lire cherche trouve autour est-ce que il y livre livres a " +
    "كتاب كتب قريب قريبة مني من عندي عند عنده عندها لديه لديها يملك ابحث أريد بغيت شكون عن في")
    .split(" "),
);
const CAT_WORDS: Record<string, string> = {
  science: "Science", sciences: "Science", علوم: "Science", classique: "Classics", classiques: "Classics", roman: "Romance", horreur: "Horror", رعب: "Horror",
  histoire: "History", تاريخ: "History", philosophie: "Philosophy", فلسفة: "Philosophy", fantastique: "Fantasy", poésie: "Poetry", شعر: "Poetry",
  biographie: "Biography", technologie: "Technology", psychologie: "Psychology", voyage: "Travel", aventure: "Adventure", "développement personnel": "Self-help",
};

/** Short, voice-friendly answers to the questions the assistant is mostly asked. */
async function answerWithoutAI(raw: string, fn: Fn, radius: number, lang: Lang): Promise<string> {
  const t = raw.toLowerCase().replace(/[?!.,؟،]/g, " ").replace(/\s+/g, " ").trim();
  const s = L[lang];
  if (!t || (K.greet.test(t) && t.split(" ").length < 5)) return s.help;

  if (K.accept.test(t) || K.decline.test(t)) {
    const { requests } = await fn.requests();
    const waiting = requests.filter((r) => r.waiting_for_my_answer);
    if (!waiting.length) return s.noneWaiting;
    const accept = !K.decline.test(t);
    await fn.respond({ request_id: waiting[0].request_id, decision: accept ? "accept" : "decline" });
    return s.confirm(waiting[0].other_person.split(" ")[0], accept);
  }
  if (K.requests.test(t)) {
    const { requests } = await fn.requests();
    if (!requests.length) return s.noRequests;
    return s.requests(requests.length, requests.filter((r) => r.waiting_for_my_answer).length);
  }
  const sum = t.match(K.summary);
  if (sum) {
    const d = await fn.details({ title: sum[1] });
    if (!d.found || !d.summary) return s.noSummary(sum[1]);
    return `${d.title}${d.author ? `, ${d.author}` : ""}. ${d.summary}`;
  }
  const cat = CATEGORIES.find((c) => t.includes(c.toLowerCase())) || Object.entries(CAT_WORDS).find(([w]) => t.includes(w))?.[1];
  if (K.suggest.test(t) && !cat) {
    const r = await fn.suggest();
    if (!r.results.length) return s.noPicks(radius);
    return r.matches_interests ? s.picks(r.interests.join(", ") || s.yourTaste) : s.otherPicks;
  }
  const words = t
    .split(" ")
    .filter((w) => !STOP_WORDS.has(w))
    .join(" ");
  const query = cat ? undefined : words.length > 1 ? words : undefined;
  if (!query && !cat) return s.help; // too vague: ask what they mean
  const { results, max_km } = await fn.search({ query, category: cat });
  return results.length ? s.near(results.length, max_km) : s.noneNear(cat || `"${query}"`, max_km);
}

// ---------------------------------------------------------------- book descriptions

async function openLibrary(title: string, author?: string): Promise<{ title: string; author?: string; description: string } | null> {
  try {
    const q = `title=${encodeURIComponent(title)}${author ? `&author=${encodeURIComponent(author)}` : ""}`;
    const s = await fetch(`https://openlibrary.org/search.json?${q}&limit=8&fields=key,title,author_name,edition_count`).then((r) => r.json());
    const docs = (s.docs || []) as { key: string; title: string; author_name?: string[]; edition_count?: number }[];
    // The most published work among the matches is the book people mean (not a spin-off or study guide).
    const d = [...docs].sort((a, b) => (b.edition_count || 0) - (a.edition_count || 0))[0];
    if (!d?.key) return null;
    const w = await fetch(`https://openlibrary.org${d.key}.json`).then((r) => r.json());
    const text = typeof w.description === "string" ? w.description : w.description?.value;
    return { title: d.title, author: d.author_name?.[0], description: String(text || "").split("----------")[0].trim() };
  } catch {
    return null;
  }
}

/**
 * Wikipedia's summary of the book: find the English article (reliable search), then follow its
 * language link to the French or Arabic article when the user reads in that language.
 */
async function wikiSummary(title: string, author: string, wl: string): Promise<string> {
  try {
    const ua = { headers: { "User-Agent": "ReadNear/1.0 (book-sharing app)" } };
    const get = (u: string) => fetch(u, ua).then((r) => r.json());
    const found = await get(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(`${title} ${author} novel`)}&srlimit=5&format=json`);
    const hits: string[] = (found?.query?.search || []).map((x: { title: string }) => x.title);
    // The article named like the book ("Dracula", "Dracula (novel)") beats films, series and the author's page.
    const want = title.toLowerCase().replace(/^the\s+/, "");
    const plainName = (h: string) => h.toLowerCase().replace(/^the\s+/, "").replace(/\s*\((novel|book|novella|play|poem)\)$/, "");
    const notAdaptation = (h: string) => !/\b(film|series|tv|album|song|opera|musical|video game|character)\b/i.test(h) && h.toLowerCase() !== author.toLowerCase();
    let page: string | undefined = hits.find((h) => plainName(h) === want) || hits.find((h) => notAdaptation(h) && h.toLowerCase().includes(want));
    let site = "en";
    if (!page) return "";
    if (wl !== "en") {
      const ll = await get(`https://en.wikipedia.org/w/api.php?action=query&prop=langlinks&lllang=${wl}&titles=${encodeURIComponent(page)}&format=json&formatversion=2`);
      const local = ll?.query?.pages?.[0]?.langlinks?.[0]?.title;
      if (local) [page, site] = [local, wl];
    }
    const sum = await get(`https://${site}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(page!.replace(/ /g, "_"))}`);
    return typeof sum?.extract === "string" ? sum.extract : "";
  } catch {
    return "";
  }
}

/** Models sometimes add markdown anyway; strip it so the text reads (and sounds) clean. */
function plainText(t: string): string {
  return t
    .replace(/\*\*|__|`/g, "")
    .replace(/(^|\s)[*_](\S[^*_]*\S|\S)[*_](?=\s|[.,!?؟]|$)/g, "$1$2")
    .replace(/^\s*(#+|[-*•]|\d+\.)\s+/gm, "")
    .replace(/\s*\n+\s*/g, " ")
    .trim();
}
