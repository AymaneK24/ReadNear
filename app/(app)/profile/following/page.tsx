"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { useExplore } from "@/components/explore/ExploreState";
import { ReaderSheet } from "@/components/explore/ReaderSheet";
import { useSheet } from "@/components/shell/Sheets";
import { useToast } from "@/components/shell/Toast";
import { Avatar, Navbar } from "@/components/ui/bits";
import { backend } from "@/lib/backend";
import { count, fmtKm } from "@/lib/geo";
import type { Place } from "@/lib/types";

type Person = { id: string; display_name: string; photo: string | null; spot_name: string | null };

/** Readers I follow (their articles appear first on Home). */
export default function FollowingPage() {
  const { following, toggleFollow } = useApp();
  const ex = useExplore();
  const sheet = useSheet();
  const toast = useToast();
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => {
    const ids = [...following];
    if (!ids.length) return setPeople([]);
    backend()
      .from("profiles")
      .select("id, display_name, photo, spot_name")
      .in("id", ids)
      .then(({ data }) => setPeople((data || []) as Person[]));
  }, [following]);

  const place = (p: Person): Place =>
    ex.places.find((x) => x.kind === "reader" && x.id === p.id) ||
    { kind: "reader", id: p.id, name: p.display_name, photo: p.photo, spot_name: p.spot_name, lat: 0, lng: 0, km: 0, book_count: 0, verified: false };

  return (
    <div className="screen pushed">
      <Navbar back="Profile" href="/profile" />
      <div className="titlerow">
        <h1 className="large">Following</h1>
      </div>
      <p className="secsub">Their articles appear first on Home.</p>
      {people.length ? (
        <>
          <div className="caps">
            {people.length} {people.length === 1 ? "reader" : "readers"}
          </div>
          <div className="group">
            {people.map((p) => {
              const pl = place(p);
              return (
                <div key={p.id} className="row">
                  <button
                    style={{ display: "flex", gap: 12, alignItems: "center", flex: 1, minWidth: 0, textAlign: "left" }}
                    onClick={() => sheet.open("page", () => <ReaderSheet place={pl} />)}
                  >
                    <Avatar name={p.display_name} photo={p.photo} size={40} />
                    <span className="grow">
                      <span className="t" style={{ display: "block" }}>{p.display_name}</span>
                      <span className="s" style={{ display: "block" }}>
                        {count(pl.book_count)}
                        {pl.km ? ` · ${fmtKm(pl.km)}` : ""}
                      </span>
                    </span>
                  </button>
                  <button
                    className="follow on"
                    onClick={async () => {
                      await toggleFollow(p.id);
                      toast(`Unfollowed ${p.display_name.split(" ")[0]}`);
                    }}
                  >
                    Following
                  </button>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="empty">
          You don’t follow anyone yet. Open a reader on the map or an article and tap Follow.
          <Link className="btn tinted" href="/explore">Find readers</Link>
        </div>
      )}
    </div>
  );
}
