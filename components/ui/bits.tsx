"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { enrich } from "@/lib/openlibrary";
import { color } from "@/lib/look";

export const Chevron = () => (
  <span className="chev">
    <Icon name="chev" size={16} w={2.2} />
  </span>
);

/** A reader's photo (or initial), or the store icon for a partner library. */
export function Avatar({ name, photo, size, library }: { name: string; photo?: string | null; size: number; library?: boolean }) {
  const s = { width: size, height: size };
  if (library)
    return (
      <span className="av" style={{ ...s, background: "var(--violet)" }}>
        <Icon name="store" size={size * 0.5} />
      </span>
    );
  if (photo) return <img className="av" style={s} src={photo} alt="" />;
  return (
    <span className="av" style={{ ...s, fontSize: size * 0.4 }}>
      {(name || "?")[0].toUpperCase()}
    </span>
  );
}

type CoverBook = { title: string; author: string; cover_url?: string | null };

/** Coloured cover with title and author, replaced by the Open Library cover once it loads. */
export function Cover({ book, cls = "" }: { book: CoverBook; cls?: string }) {
  const [img, setImg] = useState<string | null>(book.cover_url || null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (book.cover_url) return;
    let live = true;
    enrich(book.title, book.author).then((i) => live && i.img && setImg(i.img), () => {});
    return () => {
      live = false;
    };
  }, [book.title, book.author, book.cover_url]);
  return (
    <span className={`cover ${cls}`} style={{ background: color(book.title) }}>
      <span>{book.title}</span>
      <small>{book.author}</small>
      {img && !failed && <img src={img} alt="" onError={() => setFailed(true)} />}
    </span>
  );
}

/** Pushed-page navigation bar (back link + optional title and right-hand buttons). */
export function Navbar({ back, href, title, right }: { back: string; href: string; title?: string; right?: React.ReactNode }) {
  return (
    <div className="navbar">
      <Link className="back" href={href}>
        <Icon name="back" size={24} w={2.2} />
        {back}
      </Link>
      {title && <span className="title">{title}</span>}
      <span className="spacer" />
      {right}
    </div>
  );
}

export function LinkPills({ links }: { links: Record<string, string> }) {
  const c: Record<string, string> = { Instagram: "var(--lilac)", Goodreads: "var(--sky)", LinkedIn: "var(--sky)", Website: "var(--peach)" };
  const e = Object.entries(links || {}).filter(([, u]) => u && /^https:\/\//.test(u));
  if (!e.length) return null;
  return (
    <div className="pills">
      {e.map(([k, u]) => (
        <a key={k} className="pill" style={{ background: c[k] || "var(--lilac)" }} href={u} target="_blank" rel="noopener noreferrer">
          {k}
        </a>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}
