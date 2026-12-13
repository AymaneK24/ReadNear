"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/app/AppData";
import { SheetBack, useSheet } from "@/components/shell/Sheets";
import { useToast } from "@/components/shell/Toast";
import { Cover, Empty } from "@/components/ui/bits";
import { backend } from "@/lib/backend";
import { notify } from "@/lib/notify";
import type { Book, Place } from "@/lib/types";

const picked = { outline: "3px solid var(--coral)", outlineOffset: 3, borderRadius: 7 };

/** Borrow or exchange: pick their book (and, to exchange, one of my finished books). */
export function AskSheet({ place, books: given, book }: { place: Place; books?: Book[]; book?: Book }) {
  const sheet = useSheet();
  const toast = useToast();
  const router = useRouter();
  const { shelf, userId, firstName, reloadRequests } = useApp();
  const [books, setBooks] = useState<Book[]>(given || []);
  const [kind, setKind] = useState<"borrow" | "exchange">("borrow");
  const [pick, setPick] = useState<number | null>(book?.id ?? (given?.length === 1 ? given[0].id : null));
  const [give, setGive] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (given) return;
    backend()
      .from("shelf")
      .select("book:books(*)")
      .eq("owner_id", place.id)
      .in("status", ["finished", "reading"])
      .then(({ data }) => setBooks((data || []).map((r) => r.book as Book)));
  }, [given, place.id]);

  const theirs = new Set(books.map((b) => b.id));
  const mineFinished = [...shelf.values()].filter((s) => s.status === "finished" && !theirs.has(s.book.id)).map((s) => s.book);
  const ok = pick != null && (kind === "borrow" || give != null);

  async function send() {
    if (!ok) return;
    setBusy(true);
    const b = backend();
    const title = books.find((x) => x.id === pick)?.title || "your book";
    const { data, error } = await b
      .from("requests")
      .insert({ requester_id: userId, owner_id: place.id, book_id: pick!, kind, give_book_id: kind === "exchange" ? give : null })
      .select("id")
      .single();
    if (error || !data) {
      setBusy(false);
      return toast("Could not send the request. Try again.");
    }
    await b.from("messages").insert({ request_id: data.id, sender_id: userId, body: `Hi ${place.name.split(" ")[0]}! Can I ${kind} ${title}? – ${firstName}` });
    notify(data.id, "asked");
    reloadRequests();
    sheet.close();
    router.push(`/requests/${data.id}`);
  }

  return (
    <>
      <div className="grabber" />
      <div className="snav">
        <SheetBack label={place.name} />
        <span className="c">Ask {place.name.split(" ")[0]}</span>
        <span />
      </div>
      <div className="sbody">
        <div className="seg">
          {(["borrow", "exchange"] as const).map((t) => (
            <button
              key={t}
              className={kind === t ? "on" : ""}
              onClick={() => {
                setKind(t);
                setGive(null);
              }}
            >
              {t === "borrow" ? "Borrow" : "Exchange"}
            </button>
          ))}
        </div>
        <div className="caps">Which book?</div>
        <div className="covers3" style={{ paddingTop: 0 }}>
          {books.map((b) => (
            <button key={b.id} className="press" style={pick === b.id ? picked : undefined} onClick={() => setPick(b.id)} aria-pressed={pick === b.id} aria-label={b.title}>
              <Cover book={b} />
            </button>
          ))}
        </div>
        {kind === "exchange" && (
          <>
            <div className="caps">You give</div>
            {mineFinished.length ? (
              <div className="covers3" style={{ paddingTop: 0 }}>
                {mineFinished.map((b) => (
                  <button key={b.id} className="press" style={give === b.id ? picked : undefined} onClick={() => setGive(b.id)} aria-pressed={give === b.id} aria-label={b.title}>
                    <Cover book={b} />
                  </button>
                ))}
              </div>
            ) : (
              <Empty>Add a finished book to your shelf to exchange. You can still borrow.</Empty>
            )}
          </>
        )}
      </div>
      <div className="sfoot">
        <button className="btn" onClick={send} disabled={!ok || busy}>Send request</button>
        <p className="small">You will agree on a public place in the chat.</p>
      </div>
    </>
  );
}
