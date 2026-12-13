"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp, type VoiceLang } from "@/components/app/AppData";
import { BookSheet } from "@/components/explore/BookSheet";
import { useExplore } from "@/components/explore/ExploreState";
import { ReaderSheet } from "@/components/explore/ReaderSheet";
import { useSheet } from "@/components/shell/Sheets";
import { useToast } from "@/components/shell/Toast";
import { Avatar, Chevron, Cover } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { type AssistantReply, type BookCard, type Card, type ConfirmAction, type IdeaCard, LANGS } from "@/lib/assistant";
import { api, backend } from "@/lib/backend";
import { fmtKm } from "@/lib/geo";
import { notify } from "@/lib/notify";
import { hasRecognition, recognizer, speak, stopSpeaking, unlockSpeech } from "@/lib/speech";
import type { Book, Place } from "@/lib/types";

type Msg = { who: "me" | "bot"; text: string; cards?: Card[]; actions?: (ConfirmAction & { done?: boolean })[] };

// The conversation stays while the app is open (cleared on reload, never stored).
let saved: Msg[] = [];

const T: Record<VoiceLang, { hi: string; chips: string[]; placeholder: string; listening: string; noMic: string; done: (d: string) => string; failed: string; offline: string; ideaNew: string; ideaSaved: string; ideaToast: string }> = {
  "en-US": {
    hi: "Hi! Ask me for a book near you, an idea, a summary, or your requests.",
    chips: ["Suggest a book", "Science books near me", "Summary of Dracula", "My requests"],
    placeholder: "Ask about books…",
    listening: "Listening…",
    noMic: "Voice input isn’t available in this browser (Firefox has none). Type instead, or use Chrome, Edge or Safari.",
    done: (d) => `Done: request ${d}.`,
    failed: "Something went wrong. Try again.",
    offline: "I can’t reach the server. Check your connection.",
    ideaNew: "Not on ReadNear yet · tap to save",
    ideaSaved: "Saved to Interested ✓",
    ideaToast: "Saved to Interested. You’ll see when a reader near you has it.",
  },
  "fr-FR": {
    hi: "Bonjour ! Demandez-moi un livre près de vous, une idée, un résumé ou vos demandes.",
    chips: ["Suggère un livre", "Livres de science près de moi", "Résumé de Dracula", "Mes demandes"],
    placeholder: "Posez une question…",
    listening: "J’écoute…",
    noMic: "La saisie vocale n’est pas disponible dans ce navigateur (Firefox n’en a pas). Tapez votre question, ou utilisez Chrome, Edge ou Safari.",
    done: (d) => `C’est fait : demande ${d === "accepted" ? "acceptée" : "refusée"}.`,
    failed: "Une erreur est survenue. Réessayez.",
    offline: "Impossible de joindre le serveur. Vérifiez votre connexion.",
    ideaNew: "Pas encore sur ReadNear · touchez pour garder",
    ideaSaved: "Ajouté à Intéressé ✓",
    ideaToast: "Ajouté à Intéressé. Vous verrez quand un lecteur proche l’aura.",
  },
  "ar-MA": {
    hi: "مرحبًا! اطلب مني كتابًا قريبًا منك، أو اقتراحًا، أو ملخصًا، أو طلباتك.",
    chips: ["اقترح كتابًا", "كتب علوم قريبة مني", "ملخص دراكولا", "طلباتي"],
    placeholder: "اسأل عن الكتب…",
    listening: "أستمع…",
    noMic: "الإدخال الصوتي غير متوفر في هذا المتصفح (فايرفوكس لا يدعمه). اكتب سؤالك أو استخدم كروم أو إيدج أو سفاري.",
    done: (d) => (d === "accepted" ? "تم قبول الطلب." : "تم رفض الطلب."),
    failed: "حدث خطأ. حاول مرة أخرى.",
    offline: "تعذر الاتصال بالخادم. تحقق من اتصالك.",
    ideaNew: "غير متوفر على ReadNear بعد · اضغط للحفظ",
    ideaSaved: "أضيف إلى المهتم بها ✓",
    ideaToast: "أضيف إلى المهتم بها. سترى عندما يتوفر عند قارئ قريب.",
  },
};

/** The book assistant: typed or spoken questions, answers with book/person buttons, optional read-aloud. */
export function AssistantSheet() {
  const sheet = useSheet();
  const toast = useToast();
  const router = useRouter();
  const { radius, reloadRequests, settings, saveSettings, addBook, setStatus, shelf } = useApp();
  const [kept, setKept] = useState<Set<string>>(new Set());
  const ex = useExplore();
  const lang = settings.voice_lang;
  const t = T[lang];
  const [chat, setChat] = useState<Msg[]>(() => saved);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [canListen] = useState(hasRecognition);
  const rec = useRef<ReturnType<typeof recognizer>>(null);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    saved = chat;
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [chat]);
  // Closing the sheet stops listening and speaking.
  useEffect(
    () => () => {
      rec.current?.abort();
      stopSpeaking();
    },
    [],
  );

  async function ask(q: string) {
    q = q.trim();
    if (!q || busy) return;
    stopSpeaking(); // a new message interrupts the previous answer
    unlockSpeech(); // inside the tap: lets the answer be read aloud when it arrives
    const next: Msg[] = [...chat, { who: "me", text: q }];
    setChat(next);
    setText("");
    setBusy(true);
    let reply: Msg;
    try {
      const r = await api("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ radius, lang, messages: next.slice(-10).map((m) => ({ role: m.who === "me" ? "user" : "assistant", content: m.text })) }),
      });
      const j = (await r.json()) as AssistantReply & { error?: string };
      reply = r.ok ? { who: "bot", text: j.text || t.failed, cards: j.cards, actions: j.actions } : { who: "bot", text: j.error || t.failed };
    } catch {
      reply = { who: "bot", text: t.offline };
    }
    setBusy(false);
    setChat((c) => [...c, reply]);
    if (settings.voice_on) speak(reply.text, lang);
  }

  function openCard(c: Card) {
    stopSpeaking();
    if (c.type === "request") {
      sheet.close();
      router.push(`/requests/${c.request_id}`);
    } else if (c.type === "person") {
      const p = ex.places.find((x) => x.kind === "reader" && x.id === c.id) || placeOf(c.id, c.name, "reader", 0);
      sheet.push(() => <ReaderSheet place={p} />);
    } else if (c.type === "idea") saveIdea(c);
    else openBook(c);
  }
  // A book nobody nearby has yet: keep it on the private "Interested" shelf.
  async function saveIdea(c: IdeaCard) {
    const k = c.title.toLowerCase();
    if (kept.has(k)) return;
    const book = await addBook({ key: c.ol_key || undefined, title: c.title, author_name: c.author ? [c.author] : undefined, subject: c.subject, first_publish_year: c.year || undefined, cover_i: Number(c.cover_url?.match(/\/id\/(\d+)/)?.[1]) || undefined });
    if (!book) return toast("Could not save that book. Try again.");
    if (!shelf.has(book.id) && !(await setStatus(book.id, "interested"))) return toast("Could not save that book. Try again.");
    setKept((s) => new Set(s).add(k));
    toast(t.ideaToast);
  }
  function openBook(b: BookCard) {
    const holder = b.holder_id ? ex.places.find((p) => p.kind === b.holder_kind && p.id === b.holder_id) || placeOf(b.holder_id, b.holder_name || "", b.holder_kind, b.km || 0) : undefined;
    backend()
      .from("books")
      .select("*")
      .eq("id", b.book_id)
      .single()
      .then(({ data }) => data && sheet.push(() => <BookSheet book={data as Book} holder={holder} />));
  }

  async function confirm(n: number, k: number) {
    const a = chat[n].actions![k];
    if (a.done) return;
    stopSpeaking();
    const { data, error } = await backend().from("requests").update({ status: a.decision }).eq("id", a.request_id).eq("status", "asked").select("id");
    if (error || !data?.length) return toast("That request was already answered.");
    notify(a.request_id, a.decision);
    reloadRequests();
    setChat((c) => c.map((m, i) => (i === n ? { ...m, actions: m.actions!.map((x, j) => (j === k ? { ...x, done: true } : x)) } : m)).concat({ who: "bot", text: t.done(a.decision) }));
  }

  function toggleMic() {
    stopSpeaking(); // tapping the mic silences the assistant
    unlockSpeech();
    if (listening) return rec.current?.stop();
    if (!canListen) return toast(t.noMic);
    if (!isSecureContext) return toast("Voice needs https or localhost.");
    const r = recognizer(lang)!;
    let heard = "";
    r.onresult = (e) => {
      heard = Array.from(e.results)
        .map((x) => x[0].transcript)
        .join("");
      setText(heard);
    };
    r.onerror = (e) =>
      e.error !== "aborted" &&
      toast(e.error === "not-allowed" ? "Microphone access was blocked. Allow it in your browser settings." : e.error === "no-speech" ? "I didn’t hear anything. Try again." : "Voice input stopped.");
    r.onend = () => {
      setListening(false);
      if (!heard.trim()) return;
      if (settings.auto_send) ask(heard);
      else input.current?.focus(); // check or correct the words, then tap Send
    };
    rec.current = r;
    setText("");
    setListening(true);
    try {
      r.start();
    } catch {
      setListening(false);
    }
  }

  const rtl = lang === "ar-MA";
  return (
    <>
      <div className="grabber" />
      <div className="snav">
        <button
          className="l"
          onClick={() => {
            const v = !settings.voice_on;
            if (v) unlockSpeech();
            else stopSpeaking();
            saveSettings({ voice_on: v });
            toast(v ? "Answers will be read aloud" : "Answers are silent");
          }}
          aria-label={settings.voice_on ? "Stop reading answers aloud" : "Read answers aloud"}
          aria-pressed={settings.voice_on}
        >
          <Icon name={settings.voice_on ? "speaker" : "mute"} size={24} />
        </button>
        <span className="c">Book assistant</span>
        <button className="r" onClick={sheet.close}>
          Done
        </button>
      </div>
      <div className="seg" role="radiogroup" aria-label="Language" style={{ margin: "0 16px 6px" }}>
        {LANGS.map((l) => (
          <button key={l.id} role="radio" aria-checked={lang === l.id} className={lang === l.id ? "on" : ""} onClick={() => (stopSpeaking(), saveSettings({ voice_lang: l.id }))}>
            {l.label}
          </button>
        ))}
      </div>
      <div className="sbody" ref={log}>
        {!canListen && (
          <p className="small" role="note" style={{ textAlign: "center", margin: "4px 8px 10px" }}>
            {t.noMic}
          </p>
        )}
        <div className="bubbles" dir={rtl ? "rtl" : undefined}>
          {(chat.length ? chat : [{ who: "bot", text: t.hi } as Msg]).map((m, n) => (
            <div key={n} className={`bub ${m.who === "me" ? "me" : ""}`} dir="auto">
              {m.text}
              {!!m.cards?.length && (
                <div className="group" style={{ marginTop: 8, ["--inset" as string]: "62px" }}>
                  {m.cards.map((c) => (
                    <button key={c.type + (c.type === "book" ? c.book_id : c.type === "person" ? c.id : c.type === "idea" ? c.title : c.request_id)} className="row" onClick={() => openCard(c)} dir="auto">
                      {c.type === "book" || c.type === "idea" ? <Cover book={c} cls="s" /> : c.type === "person" ? <Avatar name={c.name} size={36} /> : <Icon name="chat" size={22} />}
                      <span className="grow">
                        <span className="t">{c.type === "book" || c.type === "idea" ? c.title : c.type === "person" ? c.name : c.line}</span>
                        {c.type === "idea" && (
                          <span className="s" style={{ display: "block" }}>
                            {c.author ? c.author + " · " : ""}
                            {kept.has(c.title.toLowerCase()) ? t.ideaSaved : t.ideaNew}
                          </span>
                        )}
                        {c.type === "book" && (
                          <span className="s" style={{ display: "block" }}>
                            {c.holder_name ? `${c.holder_name.split(" ")[0]} · ${fmtKm(c.km || 0)}` : c.author}
                          </span>
                        )}
                      </span>
                      <Chevron />
                    </button>
                  ))}
                </div>
              )}
              {m.actions?.map((a, k) => (
                <button key={k} className="btn tinted" disabled={a.done} onClick={() => confirm(n, k)} title={a.summary} style={{ marginTop: 8 }}>
                  {a.done ? "✓" : `${a.label} · ${a.summary}`}
                </button>
              ))}
            </div>
          ))}
          {busy && <div className="bub">…</div>}
        </div>
      </div>
      <div className="chips" dir={rtl ? "rtl" : undefined}>
        {t.chips.map((c) => (
          <button key={c} onClick={() => ask(c)}>
            {c}
          </button>
        ))}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          rec.current?.abort();
          ask(text);
        }}
      >
        <button type="button" className={`mic ${listening ? "on" : ""}`} onClick={toggleMic} aria-label={listening ? "Stop listening" : "Talk to the assistant"} aria-pressed={listening}>
          <Icon name="mic" size={18} w={2.2} />
        </button>
        <input ref={input} value={text} dir="auto" onChange={(e) => setText(e.target.value)} placeholder={listening ? t.listening : t.placeholder} autoComplete="off" aria-label="Message the assistant" />
        <button aria-label="Send" disabled={busy || !text.trim()}>
          <Icon name="up" size={18} w={2.6} />
        </button>
      </form>
    </>
  );
}

function placeOf(id: string, name: string, kind: string | undefined, km: number): Place {
  return { kind: kind === "library" ? "library" : "reader", id, name, photo: null, spot_name: null, lat: 0, lng: 0, km, book_count: 0, verified: false } as Place;
}
