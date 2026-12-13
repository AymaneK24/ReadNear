"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { SheetBack, useSheet } from "@/components/shell/Sheets";
import { useToast } from "@/components/shell/Toast";
import { Avatar, Chevron, Cover } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { backend } from "@/lib/backend";
import { count, fmtKm } from "@/lib/geo";
import { describe, enrich } from "@/lib/openlibrary";
import { STATUS, type Book, type Place, type ShelfStatus } from "@/lib/types";
import { AskSheet } from "./AskSheet";
import { ReaderSheet } from "./ReaderSheet";

/** Book details: description, who has it, my shelf status and the quote I kept (prototype bookView). */
export function BookSheet({ book, holder: from }: { book: Book; holder?: Place }) {
  const sheet = useSheet();
  const toast = useToast();
  const { shelf, setStatus, userId } = useApp();
  // Your own copy is not something to borrow: show the book without a holder.
  const holder = from && !(from.kind === "reader" && from.id === userId) ? from : undefined;
  const st = shelf.get(book.id)?.status;
  const [desc, setDesc] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(book.year);
  const [quote, setQuote] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      if (book.description) return live && setDesc(book.description); // saved with the book
      let key = book.ol_key;
      if (!key) {
        const i = await enrich(book.title, book.author).catch(() => null);
        key = i?.key || null;
        if (live && i?.year) setYear(i.year);
      }
      const d = await describe(key).catch(() => "");
      if (live) setDesc(d);
    })();
    backend()
      .from("quotes")
      .select("body")
      .eq("owner_id", userId)
      .eq("book_id", book.id)
      .maybeSingle()
      .then(({ data }) => live && setQuote(data?.body || ""));
    return () => {
      live = false;
    };
  }, [book, userId]);

  async function choose(k: ShelfStatus | null) {
    const ok = await setStatus(book.id, k);
    if (!ok) return toast("Could not update your shelf. Try again.");
    toast(k ? `${book.title}: ${STATUS[k].tab}` : "Removed from your shelf");
    if (!k && sheet.depth === 1) sheet.close();
  }

  async function saveQuote() {
    const t = quote.trim();
    const b = backend();
    const { error } = t
      ? await b.from("quotes").upsert({ owner_id: userId, book_id: book.id, body: t })
      : await b.from("quotes").delete().eq("owner_id", userId).eq("book_id", book.id);
    toast(error ? "Could not save the quote" : t ? "Quote saved to your profile" : "Quote removed");
  }

  const lib = holder?.kind === "library";
  return (
    <>
      <div className="grabber" />
      {sheet.depth > 1 ? (
        <div className="snav">
          <SheetBack label={holder ? holder.name : "Back"} />
          <span />
          <span />
        </div>
      ) : (
        <button className="close sclose" onClick={sheet.close} aria-label="Close">
          <Icon name="close" size={14} w={2.4} />
        </button>
      )}
      <div className="sbody">
        <div className="bk">
          <Cover book={book} />
          <h1>{book.title}</h1>
          <div className="sub">
            {book.author}
            {year ? ` · ${year}` : ""}
          </div>
          {book.category && book.category !== "Other" && (
            <span className="tag" style={{ marginTop: 10 }}>
              {book.category}
            </span>
          )}
        </div>
        <div className="desc">
          {desc === null ? <span className="small">Loading details…</span> : desc || <span className="small">No description available for this book.</span>}
        </div>
        {holder && !st && (
          <>
            <div className="caps">{lib ? "At" : "From"}</div>
            <div className="group">
              <button className="row" onClick={() => sheet.push(() => <ReaderSheet place={holder} />)}>
                <Avatar name={holder.name} photo={holder.photo} size={40} library={lib} />
                <span className="grow">
                  <span className="t ell" style={{ display: "block" }}>{holder.name}</span>
                  <span className="s" style={{ display: "block" }}>
                    {lib ? `Partner library · ${fmtKm(holder.km)}` : `${count(holder.book_count)} · ${fmtKm(holder.km)} · ${holder.spot_name || ""}`}
                  </span>
                </span>
                <Chevron />
              </button>
            </div>
          </>
        )}
        <div className="caps">{st ? "On my shelf as" : "Add to my shelf"}</div>
        <div className="group">
          {(Object.keys(STATUS) as ShelfStatus[]).map((k) => (
            <button key={k} className="row check" onClick={() => choose(k)}>
              <span className="grow t">{STATUS[k].label}</span>
              {st === k && (
                <span style={{ color: "var(--coral)" }}>
                  <Icon name="check" size={20} w={2.6} />
                </span>
              )}
            </button>
          ))}
        </div>
        {(st === "finished" || st === "reading") && (
          <>
            <div className="caps">The quote that caught me</div>
            <div className="pad">
              <textarea
                className="note"
                maxLength={280}
                placeholder="Write the line or idea you keep thinking about"
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
              />
            </div>
            <div className="pad">
              <button className="btn plain" onClick={saveQuote}>Save to my profile</button>
            </div>
          </>
        )}
        {st && (
          <div className="group" style={{ marginTop: 20 }}>
            <button className="row danger" onClick={() => choose(null)}>
              <span className="t" style={{ width: "100%", textAlign: "center" }}>Remove from my shelf</span>
            </button>
          </div>
        )}
      </div>
      {holder && !st && !lib && (
        <div className="sfoot">
          <button className="btn" onClick={() => sheet.push(() => <AskSheet place={holder} book={book} />)}>
            Borrow or exchange
          </button>
        </div>
      )}
      {holder && !st && lib && (
        <div className="sfoot">
          <p className="small">Ask for it at the desk{holder.spot_name ? ` · ${holder.spot_name}` : ""}.</p>
        </div>
      )}
    </>
  );
}
