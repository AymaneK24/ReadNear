"use client";
/* eslint-disable @next/next/no-img-element */
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { EditorSheet } from "@/components/articles/EditorSheet";
import { BookSheet } from "@/components/explore/BookSheet";
import { useExplore } from "@/components/explore/ExploreState";
import { ReaderSheet } from "@/components/explore/ReaderSheet";
import { useSheet } from "@/components/shell/Sheets";
import { useToast } from "@/components/shell/Toast";
import { Avatar, Chevron, Cover, Empty, Navbar } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { backend } from "@/lib/backend";
import { cleanHtml, mediaUrl } from "@/lib/cleanHtml";
import { readMins, when } from "@/lib/look";
import type { Article, Book, Place } from "@/lib/types";

type Author = { id: string; display_name: string; photo: string | null; spot_name: string | null };

/** Reading view: cover, title, byline with Follow, the article (sanitised) and the book it is about. */
export default function ArticlePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const sheet = useSheet();
  const toast = useToast();
  const ex = useExplore();
  const { userId, following, toggleFollow } = useApp();
  const [a, setA] = useState<(Article & { book: Book | null }) | null | undefined>(undefined);
  const [who, setWho] = useState<Author | null>(null);
  const [html, setHtml] = useState("");

  const load = useCallback(async () => {
    const b = backend();
    const { data } = await b.from("articles").select("*, book:books(*)").eq("id", id).maybeSingle();
    if (!data) return setA(null);
    setA(data as Article & { book: Book | null });
    setHtml(cleanHtml(data.html));
    const { data: p } = await b.from("profiles").select("id, display_name, photo, spot_name").eq("id", data.author_id).maybeSingle();
    setWho(p as Author);
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  if (a === undefined) return <div className="screen pushed" />;
  if (a === null)
    return (
      <div className="screen pushed">
        <Navbar back="Back" href="/home" />
        <Empty>This article is not available.</Empty>
      </div>
    );

  const mine = a.author_id === userId;
  const fol = following.has(a.author_id);
  const place: Place | null = who
    ? ex.places.find((x) => x.kind === "reader" && x.id === who.id) ||
      { kind: "reader", id: who.id, name: who.display_name, photo: who.photo, spot_name: who.spot_name, lat: 0, lng: 0, km: 0, book_count: 0, verified: false }
    : null;

  async function share() {
    const url = location.href;
    if (navigator.share) navigator.share({ title: a!.title, text: a!.subtitle, url }).catch(() => {});
    else {
      navigator.clipboard?.writeText(`${a!.title} · ${url}`).catch(() => {});
      toast("Link copied");
    }
  }

  function more() {
    sheet.open("medium", () => (
      <>
        <div className="grabber" />
        <div className="sbody" style={{ paddingTop: 4 }}>
          <div className="group">
            <button className="row plainrow" onClick={() => sheet.open("page", () => <EditorSheet article={a!} onDone={load} />)}>
              <span className="grow t">Edit</span>
              <Icon name="pen" size={20} />
            </button>
            <button
              className="row danger"
              onClick={async () => {
                const { error } = await backend().from("articles").delete().eq("id", a!.id);
                sheet.close();
                if (error) return toast("Could not delete. Try again.");
                toast("Article deleted");
                router.push("/profile");
              }}
            >
              <span className="grow t">Delete</span>
              <Icon name="trash" size={20} />
            </button>
          </div>
          <div className="group" style={{ marginTop: 10 }}>
            <button className="row" onClick={sheet.close}>
              <span className="t" style={{ width: "100%", textAlign: "center", color: "var(--coral)" }}>Cancel</span>
            </button>
          </div>
        </div>
      </>
    ));
  }

  return (
    <div className="screen pushed">
      <Navbar
        back={mine ? "Profile" : "Back"}
        href={mine ? "/profile" : "/home"}
        right={
          <>
            <button className="ic" onClick={share} aria-label="Share">
              <Icon name="share" size={24} />
            </button>
            {mine && (
              <button className="ic" onClick={more} aria-label="More">
                <Icon name="more" size={26} w={3} />
              </button>
            )}
          </>
        }
      />
      {a.cover && <img className="hero" src={mediaUrl(a.cover)} alt="" />}
      <div className="art">
        <h1>{a.title || "Untitled"}</h1>
        {a.subtitle && <p className="lede">{a.subtitle}</p>}
        <div className="byline">
          <Avatar name={who?.display_name || "?"} photo={who?.photo} size={40} />
          <button className="who" disabled={mine || !place} onClick={() => place && sheet.open("page", () => <ReaderSheet place={place} />)}>
            <b>{mine ? "You" : who?.display_name}</b>
            <span>
              {when(a.published_at || a.updated_at)} · {readMins(a.html)} min read
            </span>
          </button>
          {!mine && (
            <button
              className={`follow ${fol ? "on" : ""}`}
              onClick={async () => {
                const on = await toggleFollow(a.author_id);
                toast(on ? `Following ${who?.display_name.split(" ")[0]}` : `Unfollowed ${who?.display_name.split(" ")[0]}`);
              }}
            >
              {fol ? "Following" : "Follow"}
            </button>
          )}
        </div>
        <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />
        {a.book && (
          <button className="bookline" onClick={() => sheet.open("page", () => <BookSheet book={a.book!} holder={!mine && place?.km ? place : undefined} />)}>
            <Cover book={a.book} cls="s" />
            <span className="grow">
              <span className="small">This article is about</span>
              <b style={{ display: "block", fontFamily: "var(--serif)", fontSize: 17 }}>{a.book.title}</b>
              <span className="small">{a.book.author}</span>
            </span>
            <Chevron />
          </button>
        )}
      </div>
    </div>
  );
}
