"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { BookSheet } from "@/components/explore/BookSheet";
import { useExplore } from "@/components/explore/ExploreState";
import { useSheet } from "@/components/shell/Sheets";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/ui/Icon";
import { api, backend } from "@/lib/backend";
import { fmtKm } from "@/lib/geo";
import { notify } from "@/lib/notify";
import { recognizer, speak } from "@/lib/speech";
import type { Book, Place } from "@/lib/types";

type BookHit = { book_id: number; title: string; author: string; holder_kind: string; holder_id: string; holder_name: string; km: number };
type Action = { type: "respond"; request_id: number; decision: "accepted" | "declined"; label: string; summary: string };
type Msg = { who: "me" | "bot"; text: string; books?: BookHit[]; actions?: (Action & { done?: boolean })[] };

// The conversation stays while the app is open, like the prototype's S.chat.
let saved: Msg[] = [];

const CHIPS = ["Suggest a book", "Science books near me", "Summary of Dracula", "Accept the request"];

/** The Bedrock book assistant, with voice input (microphone) and spoken answers. */
export function AssistantSheet() {
  const sheet = useSheet();
  const toast = useToast();
  const { radius, reloadRequests } = useApp();
  const ex = useExplore();
  const [chat, setChat] = useState<Msg[]>(() => (saved.length ? saved : [{ who: "bot", text: "Hi! Ask me for a book near you, a summary or an idea." }]));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voice, setVoice] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem("bookhop-voice") === "1");
  const rec = useRef<ReturnType<typeof recognizer>>(null);
  const spokenTurn = useRef(false);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    saved = chat;
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [chat]);
  useEffect(() => () => rec.current?.stop(), []);

  async function ask(t: string) {
    t = t.trim();
    if (!t || busy) return;
    const next: Msg[] = [...chat, { who: "me", text: t }];
    setChat(next);
    setText("");
    setBusy(true);
    let reply: Msg;
    try {
      const r = await api("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ radius, messages: next.map((m) => ({ role: m.who === "me" ? "user" : "assistant", content: m.text })) }),
      });
      const j = await r.json();
      reply = r.ok ? { who: "bot", text: j.text || "…", books: j.books, actions: j.actions } : { who: "bot", text: j.error || "Something went wrong." };
    } catch {
      reply = { who: "bot", text: "I can’t reach the server. Check your connection." };
    }
    setBusy(false);
    setChat((c) => [...c, reply]);
    if (voice || spokenTurn.current) {
      const extra = [...(reply.books || []).map((b) => `${b.title}, ${b.holder_name.split(" ")[0]}`), ...(reply.actions || []).map((a) => a.label)];
      speak(reply.text + (extra.length ? ". " + extra.join(". ") : ""));
    }
    spokenTurn.current = false;
  }

  function openBook(b: BookHit) {
    const holder: Place =
      ex.places.find((p) => p.kind === b.holder_kind && p.id === b.holder_id) ||
      ({ kind: b.holder_kind, id: b.holder_id, name: b.holder_name, photo: null, spot_name: null, lat: 0, lng: 0, km: b.km, book_count: 0, verified: false } as Place);
    backend()
      .from("books")
      .select("*")
      .eq("id", b.book_id)
      .single()
      .then(({ data }) => data && sheet.push(() => <BookSheet book={data as Book} holder={holder} />));
  }

  async function run(n: number, k: number) {
    const a = chat[n].actions![k];
    if (a.done) return;
    const { data, error } = await backend().from("requests").update({ status: a.decision }).eq("id", a.request_id).eq("status", "asked").select("id");
    if (error || !data?.length) return toast("That request was already answered.");
    notify(a.request_id, a.decision);
    reloadRequests();
    setChat((c) => c.map((m, i) => (i === n ? { ...m, actions: m.actions!.map((x, j) => (j === k ? { ...x, done: true } : x)) } : m)).concat({ who: "bot", text: `Done. Request ${a.decision}.` }));
  }

  function toggleMic() {
    if (listening) return rec.current?.stop();
    const r = recognizer();
    if (!r) return toast("Voice input is not supported in this browser. Try Chrome, Edge or Safari.");
    if (!isSecureContext) return toast("Voice needs https or localhost.");
    speechSynthesis?.cancel();
    r.lang = navigator.language || "en-US";
    r.interimResults = true;
    r.maxAlternatives = 1;
    let finalText = "";
    r.onresult = (e) => {
      let t = "";
      for (const x of Array.from(e.results)) {
        t += x[0].transcript;
        if (x.isFinal) finalText = t;
      }
      setText(t);
    };
    r.onerror = (e) =>
      toast(e.error === "not-allowed" ? "Microphone access was blocked. Allow it in your browser settings." : e.error === "no-speech" ? "I did not hear anything. Try again." : "Voice input stopped.");
    r.onend = () => {
      setListening(false);
      const t = finalText.trim();
      if (t) {
        spokenTurn.current = true;
        ask(t);
      }
    };
    rec.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      setListening(false);
    }
  }

  return (
    <>
      <div className="grabber" />
      <div className="snav">
        <button
          className="l"
          onClick={() => {
            const v = !voice;
            setVoice(v);
            localStorage.setItem("bookhop-voice", v ? "1" : "0");
            if (!v) speechSynthesis?.cancel();
            toast(v ? "Answers will be read aloud" : "Answers are silent");
          }}
          aria-label={voice ? "Stop reading answers aloud" : "Read answers aloud"}
          title={voice ? "Answers are read aloud" : "Answers are silent"}
        >
          <Icon name={voice ? "speaker" : "mute"} size={24} />
        </button>
        <span className="c">Book assistant</span>
        <button className="r" onClick={sheet.close}>Done</button>
      </div>
      <div className="sbody" ref={log}>
        <p className="small" style={{ textAlign: "center" }}>Powered by Amazon Bedrock. Tap the microphone to talk.</p>
        <div className="bubbles">
          {chat.map((m, n) => (
            <div key={n} className={`bub ${m.who === "me" ? "me" : ""}`}>
              {m.text}
              {m.books?.map((b) => (
                <button key={b.book_id} className="btn tinted" onClick={() => openBook(b)}>
                  {b.title} · {b.holder_name.split(" ")[0]}, {fmtKm(b.km)}
                </button>
              ))}
              {m.actions?.map((a, k) => (
                <button key={k} className="btn tinted" disabled={a.done} onClick={() => run(n, k)} title={a.summary}>
                  {a.done ? "Done" : a.label}
                </button>
              ))}
            </div>
          ))}
          {busy && <div className="bub">…</div>}
        </div>
      </div>
      <div className="chips">
        {CHIPS.map((t) => (
          <button key={t} onClick={() => ask(t)}>{t}</button>
        ))}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <button type="button" className={`mic ${listening ? "on" : ""}`} onClick={toggleMic} aria-label={listening ? "Stop listening" : "Talk to the assistant"} aria-pressed={listening}>
          <Icon name="mic" size={18} w={2.2} />
        </button>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={listening ? "Listening…" : "Ask about books…"} autoComplete="off" aria-label="Message the assistant" />
        <button aria-label="Send" disabled={busy}>
          <Icon name="up" size={18} w={2.6} />
        </button>
      </form>
    </>
  );
}
