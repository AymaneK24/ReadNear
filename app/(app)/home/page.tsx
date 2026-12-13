"use client";
import { EditorSheet } from "@/components/articles/EditorSheet";
import { DeviceImport } from "@/components/app/DeviceImport";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { ArticleCard } from "@/components/articles/ArticleCard";
import { BookSheet } from "@/components/explore/BookSheet";
import { useExplore } from "@/components/explore/ExploreState";
import { ReaderSheet } from "@/components/explore/ReaderSheet";
import { useSheet } from "@/components/shell/Sheets";
import { Avatar, Chevron, Cover, Empty } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { backend } from "@/lib/backend";
import { count, fmtKm } from "@/lib/geo";
import type { Article, Book, Place } from "@/lib/types";

type Pick = { book_id: number; title: string; author: string; category: string; cover_url: string | null; holder_kind: string; holder_id: string; holder_name: string; km: number };
type Authored = Article & { author: string };

/** Home: greeting, search, "For you" (interests + distance), articles from readers, ebooks. */
export default function HomePage() {
  const router = useRouter();
  const sheet = useSheet();
  const { me, firstName, radius, following, shelf } = useApp();
  const ex = useExplore();
  const [hq, setHq] = useState("");
  const [picks, setPicks] = useState<Pick[]>([]);
  const [articles, setArticles] = useState<Authored[]>([]);
  const [byInterest, setByInterest] = useState(true);

  useEffect(() => {
    let live = true;
    (async () => {
      const b = backend();
      const interests = me.interests.length ? me.interests : undefined;
      let { data } = await b.rpc("nearby_books", { radius_km: radius, categories: interests });
      let matched = !!interests;
      if (!data?.length && interests) {
        ({ data } = await b.rpc("nearby_books", { radius_km: radius }));
        matched = false;
      }
      const { data: arts } = await b.from("articles").select("*").eq("status", "published").order("published_at", { ascending: false }).limit(30);
      const ids = [...new Set((arts || []).map((a) => a.author_id))];
      const { data: people } = ids.length ? await b.from("profiles").select("id, display_name").in("id", ids) : { data: [] };
      if (!live) return;
      setByInterest(matched);
      setPicks(((data || []) as Pick[]).sort((a, b) => a.km - b.km).slice(0, 10));
      setArticles((arts || []).map((a) => ({ ...(a as Article), author: a.author_id === me.id ? "You" : people?.find((p) => p.id === a.author_id)?.display_name || "A reader" })));
    })();
    return () => {
      live = false;
    };
  }, [me.interests, me.id, radius, shelf]);

  const sorted = useMemo(
    () => [...articles].sort((a, b) => Number(following.has(b.author_id)) - Number(following.has(a.author_id)) || (b.published_at || "").localeCompare(a.published_at || "")),
    [articles, following],
  );

  const holder = (p: Pick): Place =>
    ex.places.find((x) => x.kind === p.holder_kind && x.id === p.holder_id) ||
    ({ kind: p.holder_kind, id: p.holder_id, name: p.holder_name, photo: null, spot_name: null, lat: 0, lng: 0, km: p.km, book_count: 0, verified: false } as Place);
  const openPick = (p: Pick) =>
    sheet.open("page", () => (
      <BookSheet book={{ id: p.book_id, title: p.title, author: p.author, category: p.category, cover_url: p.cover_url, year: null, ol_key: null } as Book} holder={holder(p)} />
    ));

  const q = hq.trim().toLowerCase();
  const day = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).toUpperCase();
  const because = me.interests.length && byInterest ? "Because you like " + me.interests.slice(0, 2).join(" and ") : "Books close to you";

  return (
    <div className="screen">
      <div className="eyebrow">{day}</div>
      <div className="titlerow">
        <h1 className="large">Hi, {firstName}</h1>
        <Link href="/profile" aria-label="Your profile">
          <Avatar name={me.display_name} photo={me.photo} size={36} />
        </Link>
      </div>
      <DeviceImport />
      <label className="search">
        <Icon name="search" size={17} />
        <input type="search" placeholder="Books, readers, articles" value={hq} onChange={(e) => setHq(e.target.value)} autoComplete="off" aria-label="Search books, readers and articles" />
        {hq && (
          <button className="clear" onClick={() => setHq("")} aria-label="Clear">
            <Icon name="close" size={10} w={3} />
          </button>
        )}
      </label>
      {q ? (
        <SearchResults
          q={q}
          raw={hq}
          places={ex.places}
          books={ex.books}
          articles={sorted}
          onPlace={(p) => sheet.open("page", () => <ReaderSheet place={p} />)}
          onBook={(b, p) => sheet.open("page", () => <BookSheet book={b as Book} holder={p} />)}
          onArticle={(a) => router.push(`/articles/${a.id}`)}
        />
      ) : (
        <>
          <div className="sechead">
            <span className="h2">For you</span>
            <button
              className="link"
              onClick={() => {
                ex.setLarge(true);
                router.push("/explore");
              }}
            >
              See all
            </button>
          </div>
          <p className="secsub">{because}</p>
          {picks.length ? (
            <div className="hscroll">
              {picks.map((p) => (
                <button key={p.book_id} className="tile press" onClick={() => openPick(p)}>
                  <Cover book={p} />
                  <b>{p.title}</b>
                  <span className="d">{fmtKm(p.km)} away</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="secsub" style={{ marginTop: 8 }}>
              No books near you yet within {radius} km. Add yours to your shelf so neighbours can find them. <Link className="link" href="/explore" style={{ fontSize: 15 }}>Open the map</Link>
            </p>
          )}
          <div className="sechead">
            <span className="h2">From readers</span>
          </div>
          {sorted.length ? (
            sorted.slice(0, 6).map((a) => (
              <ArticleCard key={a.id} a={a} author={a.author} following={following.has(a.author_id)} onOpen={() => router.push(`/articles/${a.id}`)} />
            ))
          ) : (
            <p className="secsub" style={{ marginTop: 8 }}>
              No articles yet.{" "}
              <button className="link" style={{ fontSize: 15 }} onClick={() => sheet.open("page", () => <EditorSheet />)}>
                Write the first one
              </button>
            </p>
          )}
          <div className="caps">No books yet?</div>
          <div className="group">
            <Link className="row" href="/ebooks">
              <span className="circle" style={{ background: "var(--sky)", color: "var(--teal)" }}>
                <Icon name="book" size={20} />
              </span>
              <span className="grow">
                <span className="t">Read an ebook</span>
                <span className="s" style={{ display: "block" }}>Partner library websites</span>
              </span>
              <Chevron />
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

type HB = { id: number; title: string; author: string; cover_url: string | null };
function SearchResults({
  q,
  raw,
  places,
  books,
  articles,
  onPlace,
  onBook,
  onArticle,
}: {
  q: string;
  raw: string;
  places: Place[];
  books: Map<string, HB[]>;
  articles: Authored[];
  onPlace: (p: Place) => void;
  onBook: (b: HB, p: Place) => void;
  onArticle: (a: Authored) => void;
}) {
  const ppl = places.filter((p) => p.name.toLowerCase().includes(q));
  const seen = new Set<number>();
  const bks: { b: HB; p: Place }[] = [];
  for (const p of places)
    for (const b of books.get(p.id) || [])
      if (!seen.has(b.id) && `${b.title} ${b.author}`.toLowerCase().includes(q)) {
        seen.add(b.id);
        bks.push({ b, p });
      }
  const arts = articles.filter((a) => `${a.title} ${a.subtitle}`.toLowerCase().includes(q));
  if (!ppl.length && !bks.length && !arts.length) return <Empty>No results for “{raw}”.</Empty>;
  return (
    <>
      {!!bks.length && (
        <>
          <div className="sechead">
            <span className="h2">Books</span>
          </div>
          <div className="hscroll">
            {bks.map(({ b, p }) => (
              <button key={b.id} className="tile press" onClick={() => onBook(b, p)}>
                <Cover book={b} />
                <b>{b.title}</b>
                <span className="d">{fmtKm(p.km)} away</span>
              </button>
            ))}
          </div>
        </>
      )}
      {!!ppl.length && (
        <>
          <div className="caps">Readers and libraries</div>
          <div className="group">
            {ppl.map((p) => (
              <button key={p.kind + p.id} className="row" onClick={() => onPlace(p)}>
                <Avatar name={p.name} photo={p.photo} size={40} library={p.kind === "library"} />
                <span className="grow">
                  <span className="t ell" style={{ display: "block" }}>{p.name}</span>
                  <span className="s" style={{ display: "block" }}>
                    {p.kind === "library" ? `Partner library · ${fmtKm(p.km)}` : `${count(p.book_count)} · ${fmtKm(p.km)} · ${p.spot_name || ""}`}
                  </span>
                </span>
                <Chevron />
              </button>
            ))}
          </div>
        </>
      )}
      {!!arts.length && (
        <>
          <div className="sechead">
            <span className="h2">Articles</span>
          </div>
          {arts.map((a) => (
            <ArticleCard key={a.id} a={a} author={a.author} onOpen={() => onArticle(a)} />
          ))}
        </>
      )}
    </>
  );
}
