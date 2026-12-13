"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { SheetBack, useSheet } from "@/components/shell/Sheets";
import { useToast } from "@/components/shell/Toast";
import { Chevron, Cover } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { coverOf, olSearch, type OLDoc } from "@/lib/openlibrary";
import { STATUS, type Book, type ShelfStatus } from "@/lib/types";
import { SwipeRow } from "./SwipeRow";

/** Add a book: Open Library search with covers; tap to choose a shelf, swipe right = read. */
export function AddBookSheet({ onAdded }: { onAdded: (s: ShelfStatus) => void }) {
  const sheet = useSheet();
  const toast = useToast();
  const { addBook, setStatus } = useApp();
  const [term, setTerm] = useState("");
  const [found, setFound] = useState<OLDoc[]>([]);
  const [state, setState] = useState<"idle" | "busy" | "error" | "none">("idle");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => input.current?.focus(), 350);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const q = term.trim();
    if (q.length < 2) {
      setFound([]);
      setState("idle");
      return;
    }
    let live = true;
    const t = setTimeout(async () => {
      setState("busy");
      try {
        const r = await olSearch("q=" + encodeURIComponent(q), 8);
        if (!live) return;
        setFound(r);
        setState(r.length ? "idle" : "none");
      } catch {
        if (live) setState("error");
      }
    }, 500);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [term]);

  async function add(d: OLDoc, s: ShelfStatus) {
    const book = await addBook(d);
    if (!book || !(await setStatus(book.id, s))) return toast("Could not add the book. Try again.");
    sheet.close();
    onAdded(s);
    toast(s === "finished" ? `${book.title}: Finished` : `Added: ${book.title}`);
  }

  return (
    <>
      <div className="grabber" />
      <div className="snav">
        <button className="l" onClick={sheet.close}>Cancel</button>
        <span className="c">Add a book</span>
        <span />
      </div>
      <form className="sbody" onSubmit={(e) => (e.preventDefault(), input.current?.blur())}>
        <label className="search" style={{ marginTop: 0 }}>
          <Icon name="search" size={17} />
          <input ref={input} type="search" placeholder="Title or author" autoComplete="off" aria-label="Title or author" value={term} onChange={(e) => setTerm(e.target.value)} />
        </label>
        <div>
          {state === "busy" ? (
            <p className="foot">Searching…</p>
          ) : state === "error" ? (
            <p className="foot">Search failed. Check your connection.</p>
          ) : state === "none" ? (
            <p className="foot">No book found. Try another title.</p>
          ) : !found.length ? (
            <p className="foot">Search, then tap a book to choose how to add it, or swipe right if you have read it.</p>
          ) : (
            <>
              <div className="caps">Results</div>
              <div className="group">
                {found.map((d, n) => {
                  const t = String(d.title || "").replace(/[<>]/g, "");
                  return (
                    <SwipeRow key={n} onRead={() => add(d, "finished")} onTap={() => sheet.push(() => <ChooseView doc={d} add={add} />)}>
                      <Cover book={{ title: t, author: d.author_name?.[0] || "", cover_url: coverOf(d) }} cls="s" />
                      <span className="grow">
                        <span className="t" style={{ display: "block" }}>{t}</span>
                        <span className="s" style={{ display: "block" }}>
                          {d.author_name?.[0] || "Unknown author"} {Number(d.first_publish_year) || ""}
                        </span>
                      </span>
                      <Chevron />
                    </SwipeRow>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </form>
    </>
  );
}

function ChooseView({ doc, add }: { doc: OLDoc; add: (d: OLDoc, s: ShelfStatus) => void }) {
  const b = { title: String(doc.title || ""), author: doc.author_name?.[0] || "Unknown author", cover_url: coverOf(doc) } as Book;
  return (
    <>
      <div className="grabber" />
      <div className="snav">
        <SheetBack label="Results" />
        <span className="c">Add as</span>
        <span />
      </div>
      <div className="sbody">
        <div className="bk">
          <Cover book={b} />
          <h1>{b.title}</h1>
          <div className="sub">{b.author}</div>
        </div>
        <div className="caps">Add to my shelf as</div>
        <div className="group">
          {(Object.keys(STATUS) as ShelfStatus[]).map((k) => (
            <button key={k} className="row check" onClick={() => add(doc, k)}>
              <span className="grow">
                <span className="t" style={{ display: "block" }}>{STATUS[k].label}</span>
                <span className="s" style={{ display: "block" }}>{STATUS[k].head}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
