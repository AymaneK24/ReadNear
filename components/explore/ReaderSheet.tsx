"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/app/AppData";
import { ArticleCard } from "@/components/articles/ArticleCard";
import { SheetBack, useSheet } from "@/components/shell/Sheets";
import { useToast } from "@/components/shell/Toast";
import { Avatar, Cover, LinkPills } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { backend } from "@/lib/backend";
import { fmtKm } from "@/lib/geo";
import type { Article, Book, Partner, Place, Profile } from "@/lib/types";
import { AskSheet } from "./AskSheet";
import { BookSheet } from "./BookSheet";
import { LeaveSheet } from "./LeaveSheet";
import { useExplore } from "./ExploreState";

type Loaded = {
  profile?: Profile;
  partner?: Partner;
  books: Book[];
  quote?: { body: string; book: { title: string } };
  articles: Article[];
};

/** A reader's public profile or a partner library (the prototype's readerView). */
export function ReaderSheet({ place }: { place: Place }) {
  const sheet = useSheet();
  const toast = useToast();
  const router = useRouter();
  const { following, toggleFollow, userId } = useApp();
  const ex = useExplore();
  const lib = place.kind === "library";
  const [d, setD] = useState<Loaded | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const b = backend();
      if (lib) {
        const [p, bk] = await Promise.all([
          b.from("partners").select("id,kind,name,about,website,address,hours,lat,lng,status,applicant_id,created_at").eq("id", Number(place.id)).maybeSingle(),
          b.from("partner_books").select("book:books(*)").eq("partner_id", Number(place.id)),
        ]);
        if (live) setD({ partner: p.data as Partner, books: (bk.data || []).map((r) => r.book as Book), articles: [] });
      } else {
        const [p, sh, q, a] = await Promise.all([
          b.from("profiles").select("*").eq("id", place.id).maybeSingle(),
          b.from("shelf").select("book:books(*)").eq("owner_id", place.id).in("status", ["finished", "reading"]),
          b.from("quotes").select("body, book:books(title)").eq("owner_id", place.id).order("created_at", { ascending: false }).limit(1),
          b.from("articles").select("*").eq("author_id", place.id).eq("status", "published").order("published_at", { ascending: false }),
        ]);
        if (live)
          setD({
            profile: p.data as Profile,
            books: (sh.data || []).map((r) => r.book as Book),
            quote: (q.data?.[0] as Loaded["quote"]) || undefined,
            articles: (a.data || []) as Article[],
          });
      }
    })();
    return () => {
      live = false;
    };
  }, [lib, place.id]);

  const fol = following.has(place.id);
  const self = !lib && place.id === userId; // your own profile: no Follow, no Ask
  return (
    <>
      <div className="grabber" />
      {sheet.depth > 1 ? (
        <div className="snav">
          <SheetBack />
          <span />
          <span />
        </div>
      ) : (
        <button className="close sclose" onClick={sheet.close} aria-label="Close">
          <Icon name="close" size={14} w={2.4} />
        </button>
      )}
      <div className="sbody">
        <div className="rp">
          <Avatar name={place.name} photo={place.photo} size={92} library={lib} />
          <h1>{place.name}</h1>
          <div className="sub">
            {lib
              ? `Partner library${d?.partner?.hours ? ` · open ${d.partner.hours}` : ""} · ${fmtKm(place.km)}`
              : `Appears at ${place.spot_name || "a public spot"} · ${fmtKm(place.km)}`}
          </div>
          {!lib && d?.profile && <LinkPills links={d.profile.links} />}
          {!lib && !self && (
            <button
              className={`follow ${fol ? "on" : ""}`}
              style={{ marginTop: 12 }}
              onClick={async () => {
                const on = await toggleFollow(place.id);
                toast(on ? `Following ${place.name}` : `Unfollowed ${place.name}`);
              }}
            >
              {fol ? "Following" : "Follow"}
            </button>
          )}
        </div>
        {!lib && d?.profile?.bio && (
          <p className="secsub" style={{ textAlign: "center", marginTop: 10 }}>
            {d.profile.bio}
          </p>
        )}
        <div className="sechead" style={{ marginTop: 22 }}>
          <span className="h3">{lib ? "On the shelves" : "Books they’ve read"}</span>
        </div>
        {d && !d.books.length && <p className="secsub">No books listed yet.</p>}
        <div className="covers3">
          {d?.books.map((b) => (
            <button key={b.id} className="press" aria-label={b.title} onClick={() => sheet.push(() => <BookSheet book={b} holder={place} />)}>
              <Cover book={b} />
            </button>
          ))}
        </div>
        {d?.quote && (
          <>
            <div className="sechead" style={{ marginTop: 22 }}>
              <span className="h3">Quote they kept</span>
            </div>
            <div className="quote">
              <q>{d.quote.body}</q>
              <span>{d.quote.book.title}</span>
            </div>
          </>
        )}
        {!!d?.articles.length && (
          <>
            <div className="sechead" style={{ marginTop: 22 }}>
              <span className="h3">Articles</span>
            </div>
            {d.articles.map((a) => (
              <ArticleCard
                key={a.id}
                a={a}
                author={place.name}
                small
                onOpen={() => {
                  sheet.close();
                  router.push(`/articles/${a.id}`);
                }}
              />
            ))}
          </>
        )}
      </div>
      <div className="sfoot">
        {lib ? (
          <>
            <button
              className="btn"
              onClick={() => {
                sheet.close();
                ex.setLarge(false);
                ex.setRoute(place);
                router.push("/explore");
              }}
            >
              Show the way
            </button>
            {d?.partner?.website && (
              <button className="btn tinted" style={{ marginTop: 10 }} onClick={() => sheet.open("medium", () => <LeaveSheet url={d.partner!.website!} />)}>
                Visit website
              </button>
            )}
          </>
        ) : self ? (
          <p className="small">This is you.</p>
        ) : (
          <>
            <button className="btn" disabled={!d?.books.length} onClick={() => sheet.push(() => <AskSheet place={place} books={d!.books} />)}>
              Ask to borrow or exchange
            </button>
            <p className="small">🔒 A spot they chose, never their live location</p>
          </>
        )}
      </div>
    </>
  );
}
