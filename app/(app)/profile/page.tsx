"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { ArticleCard } from "@/components/articles/ArticleCard";
import { EditorSheet } from "@/components/articles/EditorSheet";
import { BookSheet } from "@/components/explore/BookSheet";
import { useSheet } from "@/components/shell/Sheets";
import { useTheme } from "@/components/shell/ThemeProvider";
import { useToast } from "@/components/shell/Toast";
import { Avatar, Chevron, Cover, LinkPills } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { backend } from "@/lib/backend";
import type { Article, Book } from "@/lib/types";

type Quote = { body: string; book: Book };
type Person = { id: string; display_name: string; photo: string | null };

/** Profile: stats, Following, write an article, my articles and drafts, quotes I kept. */
export default function ProfilePage() {
  const router = useRouter();
  const sheet = useSheet();
  const toast = useToast();
  const { dark, setTheme } = useTheme();
  const { me, userId, shelf, following } = useApp();
  const [articles, setArticles] = useState<Article[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [swaps, setSwaps] = useState(0);
  const [people, setPeople] = useState<Person[]>([]);

  const load = useCallback(async () => {
    const b = backend();
    const [a, q, s] = await Promise.all([
      b.from("articles").select("*").eq("author_id", userId).order("updated_at", { ascending: false }),
      b.from("quotes").select("body, book:books(*)").eq("owner_id", userId).order("created_at", { ascending: false }),
      b.from("requests").select("id", { count: "exact", head: true }).eq("status", "done"),
    ]);
    setArticles((a.data || []) as Article[]);
    setQuotes((q.data || []) as unknown as Quote[]);
    setSwaps(s.count || 0);
  }, [userId]);
  useEffect(() => {
    load();
  }, [load, shelf]);
  useEffect(() => {
    const ids = [...following];
    if (!ids.length) return setPeople([]);
    backend()
      .from("profiles")
      .select("id, display_name, photo")
      .in("id", ids)
      .then(({ data }) => setPeople((data || []) as Person[]));
  }, [following]);

  const all = [...shelf.values()];
  const write = (a?: Article) => sheet.open("page", () => <EditorSheet article={a} onDone={load} />);

  return (
    <div className="screen">
      <div className="topbar">
        <button
          onClick={() => {
            setTheme(dark ? "light" : "dark");
            toast(dark ? "Light mode on" : "Dark mode on");
          }}
          aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
          title={dark ? "Light mode" : "Dark mode"}
        >
          <Icon name={dark ? "sun" : "moon"} size={24} />
        </button>
        <Link href="/profile/settings" aria-label="Settings" title="Settings">
          <Icon name="gear" size={24} w={1.7} />
        </Link>
      </div>
      <div className="prof">
        <Avatar name={me.display_name} photo={me.photo} size={96} />
        <h1>{me.display_name || "Your name"}</h1>
        {me.job && <div className="sub">{me.job}</div>}
        {me.bio && <p className="bio">{me.bio}</p>}
        <LinkPills links={me.links} />
      </div>
      <div className="stats">
        <div>
          <b>{all.filter((s) => s.status === "finished").length}</b>
          <span>Read</span>
        </div>
        <div>
          <b>{all.filter((s) => s.status === "reading").length}</b>
          <span>Reading</span>
        </div>
        <div>
          <b>{swaps}</b>
          <span>Swaps</span>
        </div>
      </div>
      <div className="group" style={{ marginTop: 12 }}>
        <Link className="row" href="/profile/following">
          <span className="circle" style={{ background: "var(--blush)", color: "var(--coral)" }}>
            <Icon name="users" size={20} />
          </span>
          <span className="grow">
            <span className="t" style={{ display: "block" }}>Following</span>
            <span className="s" style={{ display: "block" }}>
              {people.length ? people.length + (people.length === 1 ? " reader" : " readers") : "Follow readers to see their articles first"}
            </span>
          </span>
          <span className="stack">
            {people.slice(0, 3).map((p) => (
              <Avatar key={p.id} name={p.display_name} photo={p.photo} size={28} />
            ))}
          </span>
          <Chevron />
        </Link>
      </div>
      <div className="pad" style={{ marginTop: 16 }}>
        <button className="btn" onClick={() => write()}>
          <Icon name="pen" size={20} /> Write an article
        </button>
      </div>
      <div className="sechead">
        <span className="h2">Articles</span>
      </div>
      {articles.length ? (
        articles.map((a) => (
          <ArticleCard key={a.id} a={a} author="You" small onOpen={() => (a.status === "draft" ? write(a) : router.push(`/articles/${a.id}`))} />
        ))
      ) : (
        <p className="secsub" style={{ marginTop: 6 }}>Share a story about a book or a swap.</p>
      )}
      <div className="sechead">
        <span className="h2">Quotes I kept</span>
      </div>
      {quotes.length ? (
        quotes.map((q) => (
          <button key={q.book.id} className="quote lilac" onClick={() => sheet.open("page", () => <BookSheet book={q.book} />)}>
            <Cover book={q.book} cls="s" />
            <q>{q.body}</q>
          </button>
        ))
      ) : (
        <p className="secsub" style={{ marginTop: 6 }}>Open a book on your shelf and save the line that caught you.</p>
      )}
    </div>
  );
}
