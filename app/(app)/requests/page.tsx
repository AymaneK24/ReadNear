"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { Avatar, Chevron, Empty } from "@/components/ui/bits";
import { backend } from "@/lib/backend";
import { REQUEST_LABEL, type Request } from "@/lib/types";

type Row = Request & { book: { title: string } | null; other: { id: string; display_name: string; photo: string | null } | undefined };

/** Requests: borrow and exchange, in and out. */
export default function RequestsPage() {
  const { userId, pending } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    let live = true;
    const load = async () => {
      const b = backend();
      const { data } = await b.from("requests").select("*, book:books!requests_book_id_fkey(title)").order("updated_at", { ascending: false });
      const ids = [...new Set((data || []).map((r) => (r.requester_id === userId ? r.owner_id : r.requester_id)))];
      const { data: people } = ids.length ? await b.from("profiles").select("id, display_name, photo").in("id", ids) : { data: [] };
      if (live)
        setRows(
          (data || []).map((r) => ({
            ...(r as Request),
            book: r.book as Row["book"],
            other: people?.find((p) => p.id === (r.requester_id === userId ? r.owner_id : r.requester_id)),
          })),
        );
    };
    load();
    const t = setInterval(load, 15000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [userId, pending]);

  return (
    <div className="screen">
      <div className="titlerow" style={{ paddingTop: 28 }}>
        <h1 className="large">Requests</h1>
      </div>
      {rows && !rows.length && <Empty>No requests yet. Find a book on the map.</Empty>}
      {!!rows?.length && (
        <>
          <div className="caps">Borrow and exchange</div>
          <div className="group">
            {rows.map((r) => {
              const incoming = r.owner_id === userId;
              const kind = r.kind === "borrow" ? "Borrow" : "Exchange";
              const name = r.other?.display_name || "A reader";
              return (
                <Link key={r.id} className="row" href={`/requests/${r.id}`}>
                  <Avatar name={name} photo={r.other?.photo} size={40} />
                  <span className="grow">
                    <span className="t" style={{ display: "block" }}>{name.split(" ")[0]}</span>
                    <span className="s" style={{ display: "block" }}>
                      {incoming ? `Wants to ${kind.toLowerCase()}` : kind}: {r.book?.title}
                    </span>
                  </span>
                  <span className="tag" style={{ background: r.status === "asked" ? "var(--peach)" : r.status === "declined" ? "var(--fill)" : "var(--tinted)" }}>
                    {REQUEST_LABEL[r.status]}
                  </span>
                  <Chevron />
                </Link>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
