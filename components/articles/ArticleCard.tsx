"use client";
/* eslint-disable @next/next/no-img-element */
import { mediaUrl } from "@/lib/cleanHtml";
import { plain, readMins, when } from "@/lib/look";
import type { Article } from "@/lib/types";

/** The prototype's acard: large on Home, small ("sm") on profiles. */
export function ArticleCard({
  a,
  author,
  following,
  small,
  onOpen,
}: {
  a: Article;
  author: string;
  following?: boolean;
  small?: boolean;
  onOpen: () => void;
}) {
  const draft = a.status === "draft";
  const date = a.published_at || a.updated_at;
  return (
    <button className={`acard ${small ? "sm" : ""} press`} onClick={onOpen}>
      {a.cover ? <img className="pic" src={mediaUrl(a.cover)} alt="" /> : <span className="pic" />}
      <span className="grow">
        <span className="t">{a.title || "Untitled"}</span>
        <span className="s ell" style={{ display: "block" }}>
          {small ? `${when(date)} · ${readMins(a.html)} min read` : a.subtitle || plain(a.html).slice(0, 80)}
        </span>
        {small ? (
          draft && (
            <span className="tag" style={{ marginTop: 6 }}>
              Draft
            </span>
          )
        ) : (
          <span className="b" style={{ display: "block" }}>
            {author} · {readMins(a.html)} min read
            {following && <span style={{ color: "var(--coral)" }}> · Following</span>}
          </span>
        )}
      </span>
    </button>
  );
}
