"use client";
import { useState } from "react";
import { useApp } from "@/components/app/AppData";
import { BookSheet } from "@/components/explore/BookSheet";
import { AddBookSheet } from "@/components/shelf/AddBookSheet";
import { SwipeRow } from "@/components/shelf/SwipeRow";
import { useSheet } from "@/components/shell/Sheets";
import { useToast } from "@/components/shell/Toast";
import { Chevron, Cover } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { STATUS, type ShelfStatus } from "@/lib/types";

/** Shelf: Finished, Reading, Will have, Interested. Swipe right = read, swipe left = remove. */
export default function ShelfPage() {
  const sheet = useSheet();
  const toast = useToast();
  const { shelf, setStatus } = useApp();
  const [tab, setTab] = useState<ShelfStatus>("finished");
  const [sq, setSq] = useState("");
  const q = sq.trim().toLowerCase();
  const items = [...shelf.values()]
    .filter((s) => s.status === tab && (!q || `${s.book.title} ${s.book.author}`.toLowerCase().includes(q)))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const addBook = () => sheet.open("page", () => <AddBookSheet onAdded={setTab} />);

  return (
    <div className="screen">
      <div className="titlerow" style={{ paddingTop: 28 }}>
        <h1 className="large">Shelf</h1>
        <button className="circle" style={{ background: "var(--blush)", color: "var(--coral)" }} onClick={addBook} aria-label="Add a book">
          <Icon name="plus" size={22} w={2.4} />
        </button>
      </div>
      <label className="search">
        <Icon name="search" size={17} />
        <input type="search" placeholder="Search your shelf" value={sq} onChange={(e) => setSq(e.target.value)} autoComplete="off" aria-label="Search your shelf" />
      </label>
      <div className="seg" role="tablist">
        {(Object.keys(STATUS) as ShelfStatus[]).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
            {STATUS[k].tab}
          </button>
        ))}
      </div>
      {!items.length ? (
        <div className="empty">
          {q ? "No match on this shelf." : "Nothing here yet."}
          <button className="btn tinted" onClick={addBook}>Add a book</button>
        </div>
      ) : (
        <>
          <div className="caps">{STATUS[tab].head}</div>
          <div className="group">
            {items.map(({ book }) => (
              <SwipeRow
                key={book.id}
                onRead={
                  tab !== "finished"
                    ? async () => {
                        toast((await setStatus(book.id, "finished")) ? `${book.title}: Finished` : "Could not save. Check your connection and try again.");
                      }
                    : undefined
                }
                onRemove={async () => {
                  toast((await setStatus(book.id, null)) ? `Removed ${book.title}` : "Could not remove. Check your connection and try again.");
                }}
                onTap={() => sheet.open("page", () => <BookSheet book={book} />)}
              >
                <Cover book={book} cls="s" />
                <span className="grow">
                  <span className="t ell" style={{ display: "block" }}>{book.title}</span>
                  <span className="s" style={{ display: "block", fontSize: 15 }}>{book.author}</span>
                </span>
                <Chevron />
              </SwipeRow>
            ))}
          </div>
          <p className="foot">{tab !== "finished" ? "Swipe right on a book to mark it read. " : ""}Swipe left to remove it.</p>
        </>
      )}
    </div>
  );
}
