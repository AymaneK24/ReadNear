"use client";
/* eslint-disable @next/next/no-img-element */
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { SheetBack, useSheet } from "@/components/shell/Sheets";
import { useToast } from "@/components/shell/Toast";
import { Cover } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { backend } from "@/lib/backend";
import { cleanHtml, mediaUrl } from "@/lib/cleanHtml";
import { plain } from "@/lib/look";
import { uploadImage } from "@/lib/upload";
import type { Article, Book } from "@/lib/types";

type Draft = { id?: string; title: string; subtitle: string; cover: string | null; html: string; book_id: number | null };

/**
 * Article editor (rich text with cover photo and photos stored in S3). Drafts save to the
 * database as you type (only you can see them); Publish makes the article visible to readers.
 */
export function EditorSheet({ article, onDone }: { article?: Article; onDone?: () => void }) {
  const sheet = useSheet();
  const toast = useToast();
  const router = useRouter();
  const { userId, shelf } = useApp();
  const isEdit = article?.status === "published";
  const d = useRef<Draft>({
    id: article?.id,
    title: article?.title || "",
    subtitle: article?.subtitle || "",
    cover: article?.cover || null,
    html: article?.html || "",
    book_id: article?.book_id ?? null,
  });
  const [, force] = useState(0);
  const rerender = () => force((n) => n + 1);
  const [state, setState] = useState(article ? "Draft saved" : "Draft");
  const [busy, setBusy] = useState(false);
  const wt = useRef<HTMLTextAreaElement>(null);
  const ws = useRef<HTMLTextAreaElement>(null);
  const wb = useRef<HTMLDivElement>(null);
  const caret = useRef<Range | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [fmt, setFmt] = useState<Record<string, boolean>>({});
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (wb.current) wb.current.innerHTML = cleanHtml(d.current.html);
  }, []);
  useLayoutEffect(() => {
    for (const t of [wt.current, ws.current]) {
      if (!t) continue;
      t.style.height = "auto";
      t.style.height = t.scrollHeight + "px";
    }
  });

  function keep() {
    if (wb.current) d.current.html = cleanHtml(wb.current.innerHTML);
  }
  const empty = () => !d.current.title && !plain(d.current.html) && !d.current.cover;

  /** Save as draft (new or existing draft). A published article is only saved on Update. */
  async function store(): Promise<boolean> {
    keep();
    if (isEdit || empty()) return false;
    const b = backend();
    const row = { title: d.current.title, subtitle: d.current.subtitle, cover: d.current.cover, html: d.current.html, book_id: d.current.book_id };
    if (d.current.id) {
      const { error } = await b.from("articles").update(row).eq("id", d.current.id);
      if (error) return false;
    } else {
      const { data, error } = await b.from("articles").insert({ ...row, author_id: userId, status: "draft" }).select("id").single();
      if (error || !data) return false;
      d.current.id = data.id;
    }
    setState("Draft saved");
    return true;
  }
  function changed() {
    setState("Editing…");
    clearTimeout(timer.current);
    timer.current = setTimeout(store, 800);
  }
  // Closing the sheet keeps the draft.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (!isEdit) store().then((had) => had && (toast("Draft saved"), onDone?.()));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  async function publish() {
    keep();
    if (!d.current.title) return toast("Add a title");
    if (plain(d.current.html).split(/\s+/).filter(Boolean).length < 20) return toast("Write at least a few sentences (20 words)");
    setBusy(true);
    clearTimeout(timer.current);
    const b = backend();
    const row = {
      title: d.current.title,
      subtitle: d.current.subtitle,
      cover: d.current.cover,
      html: d.current.html,
      book_id: d.current.book_id,
      status: "published",
      ...(isEdit ? {} : { published_at: new Date().toISOString() }),
    };
    const res = d.current.id
      ? await b.from("articles").update(row).eq("id", d.current.id).select("id").single()
      : await b.from("articles").insert({ ...row, author_id: userId }).select("id").single();
    setBusy(false);
    if (res.error || !res.data) return toast("Could not publish. Try again.");
    d.current.id = res.data.id;
    const id = res.data.id;
    d.current = { title: "", subtitle: "", cover: null, html: "", book_id: null }; // nothing left to store as a draft
    sheet.close();
    onDone?.();
    router.push(`/articles/${id}`);
    toast(isEdit ? "Article updated" : "Article published");
  }

  function cmd(c: string) {
    const el = wb.current;
    if (!el) return;
    el.focus();
    if (caret.current) {
      const s = getSelection()!;
      s.removeAllRanges();
      s.addRange(caret.current);
    }
    const v = (document.queryCommandValue("formatBlock") || "").toLowerCase();
    if (c === "h2") document.execCommand("formatBlock", false, v === "h2" ? "<p>" : "<h2>");
    else if (c === "quote") document.execCommand("formatBlock", false, v === "blockquote" ? "<p>" : "<blockquote>");
    else document.execCommand(c);
    readFmt();
    changed();
  }
  function readFmt() {
    const v = (document.queryCommandValue("formatBlock") || "").toLowerCase();
    setFmt({ bold: document.queryCommandState("bold"), italic: document.queryCommandState("italic"), h2: v === "h2", quote: v === "blockquote", insertUnorderedList: document.queryCommandState("insertUnorderedList") });
  }
  useEffect(() => {
    const on = () => {
      if (document.activeElement !== wb.current) return;
      readFmt();
      const s = getSelection();
      if (s?.rangeCount) caret.current = s.getRangeAt(0).cloneRange();
    };
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
  }, []);

  async function addImage(f: File | undefined, max: number, asCover: boolean) {
    if (!f) return;
    setUploading(true);
    try {
      const key = await uploadImage(f, max);
      if (asCover) {
        d.current.cover = key;
        rerender();
      } else {
        const el = wb.current!;
        el.focus();
        const s = getSelection()!;
        if (caret.current && el.contains(caret.current.startContainer)) {
          s.removeAllRanges();
          s.addRange(caret.current);
        } else {
          const r = document.createRange();
          r.selectNodeContents(el);
          r.collapse(false);
          s.removeAllRanges();
          s.addRange(r);
        }
        document.execCommand("insertHTML", false, `<img src="${mediaUrl(key)}" alt=""><p><br></p>`);
      }
      changed();
    } catch (e) {
      toast((e as Error).message);
    }
    setUploading(false);
  }

  const book = d.current.book_id != null ? shelf.get(d.current.book_id)?.book : undefined;
  const pickBook = () => {
    keep();
    sheet.push(() => <BookPick current={d.current.book_id} onPick={(id) => ((d.current.book_id = id), rerender(), changed(), sheet.back())} />);
  };
  const acc = (c: string, label: string, child: React.ReactNode, style?: React.CSSProperties) => (
    <button key={c} className={fmt[c] ? "on" : ""} onMouseDown={(e) => e.preventDefault()} onClick={() => cmd(c)} aria-label={label} style={style}>
      {child}
    </button>
  );

  return (
    <>
      <div className="snav">
        <button className="l" onClick={sheet.close}>Cancel</button>
        <span className="c">{isEdit ? "Edit article" : "New article"}</span>
        <button className="r" onClick={publish} disabled={busy || uploading} style={{ background: "var(--coral)", color: "#fff", borderRadius: 16, height: 32, padding: "0 16px", fontSize: 15 }}>
          {isEdit ? "Update" : "Publish"}
        </button>
      </div>
      <p className="small" style={{ textAlign: "center", fontSize: 12 }}>{uploading ? "Uploading photo…" : isEdit ? "Published" : state}</p>
      <div className="sbody ed" style={{ paddingBottom: 70 }}>
        <label className="cvp">
          {d.current.cover ? (
            <>
              <img src={mediaUrl(d.current.cover)} alt="Cover" />
              <span className="chg">Change</span>
            </>
          ) : (
            <>
              <Icon name="camera" size={30} />
              <b>Add a cover photo</b>
              <span>Camera or photo library</span>
            </>
          )}
          <input type="file" accept="image/*" hidden onChange={(e) => (addImage(e.target.files?.[0], 1400, true), (e.target.value = ""))} />
        </label>
        <textarea
          className="wt"
          ref={wt}
          rows={1}
          placeholder="Title"
          maxLength={120}
          defaultValue={d.current.title}
          onChange={(e) => ((d.current.title = e.target.value.trim()), changed(), rerender())}
        />
        <textarea
          className="ws"
          ref={ws}
          rows={1}
          placeholder="Add a subtitle"
          maxLength={160}
          defaultValue={d.current.subtitle}
          onChange={(e) => ((d.current.subtitle = e.target.value.trim()), changed(), rerender())}
        />
        {book && (
          <div className="wlink">
            <button className="bookline" onClick={pickBook} style={{ marginTop: 4 }}>
              <Cover book={book} cls="s" />
              <span className="grow">
                <span className="small">About the book</span>
                <b style={{ display: "block", fontFamily: "var(--serif)" }}>{book.title}</b>
              </span>
              <span className="link" style={{ fontSize: 15 }}>Change</span>
            </button>
          </div>
        )}
        <div className="prose wb" ref={wb} contentEditable suppressContentEditableWarning data-ph="Tell your story…" role="textbox" aria-multiline="true" aria-label="Article text" onInput={changed} />
      </div>
      <div className="acc" role="toolbar" aria-label="Formatting">
        {acc("bold", "Bold", <b>B</b>)}
        {acc("italic", "Italic", <i style={{ fontFamily: "var(--serif)" }}>I</i>)}
        {acc("h2", "Heading", "H")}
        {acc("quote", "Quote", "“", { font: "700 24px var(--serif)" })}
        {acc("insertUnorderedList", "Bullet list", "•")}
        <i className="sep" />
        <label className="ic" aria-label="Add a photo">
          <Icon name="photo" size={24} />
          <input type="file" accept="image/*" hidden onChange={(e) => (addImage(e.target.files?.[0], 1200, false), (e.target.value = ""))} />
        </label>
        <label className="ic" aria-label="Take a photo">
          <Icon name="camera" size={24} />
          <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => (addImage(e.target.files?.[0], 1200, false), (e.target.value = ""))} />
        </label>
        <button className="ic" onClick={pickBook} aria-label="Link a book">
          <Icon name="book" size={24} />
        </button>
      </div>
    </>
  );
}

function BookPick({ current, onPick }: { current: number | null; onPick: (id: number | null) => void }) {
  const { shelf } = useApp();
  const books: Book[] = [...shelf.values()].map((s) => s.book);
  return (
    <>
      <div className="snav">
        <SheetBack label="Article" />
        <span className="c">About a book</span>
        <span />
      </div>
      <div className="sbody">
        <div className="caps">From my shelf</div>
        <div className="group">
          {books.length ? (
            books.map((b) => (
              <button key={b.id} className="row" onClick={() => onPick(b.id)}>
                <Cover book={b} cls="s" />
                <span className="grow t">{b.title}</span>
                {current === b.id && (
                  <span style={{ color: "var(--coral)" }}>
                    <Icon name="check" size={20} w={2.6} />
                  </span>
                )}
              </button>
            ))
          ) : (
            <div className="row">
              <span className="s">Your shelf is empty.</span>
            </div>
          )}
        </div>
        {current != null && (
          <div className="group" style={{ marginTop: 20 }}>
            <button className="row danger" onClick={() => onPick(null)}>
              <span className="t" style={{ width: "100%", textAlign: "center" }}>No book</span>
            </button>
          </div>
        )}
      </div>
    </>
  );
}
