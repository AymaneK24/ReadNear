"use client";
import { useEffect, useState } from "react";
import { LeaveSheet } from "@/components/explore/LeaveSheet";
import { useSheet } from "@/components/shell/Sheets";
import { Chevron, Empty, Navbar } from "@/components/ui/bits";
import { backend } from "@/lib/backend";
import { color } from "@/lib/look";

type Site = { id: number; name: string; about: string; website: string | null };

/** Ebooks: approved partner websites. */
export default function EbooksPage() {
  const sheet = useSheet();
  const [sites, setSites] = useState<Site[] | null>(null);
  useEffect(() => {
    backend()
      .from("partners")
      .select("id, name, about, website")
      .eq("kind", "ebooks")
      .eq("status", "approved")
      .order("name")
      .then(({ data }) => setSites((data || []) as Site[]));
  }, []);
  return (
    <div className="screen pushed">
      <Navbar back="Back" href="/home" />
      <div className="titlerow">
        <h1 className="large">Ebooks</h1>
      </div>
      <p className="secsub">No books yet? Start reading on a partner website.</p>
      <div className="caps">Partner websites</div>
      {sites && !sites.length && <Empty>No partner websites yet.</Empty>}
      <div className="group">
        {sites?.map((s) => (
          <button key={s.id} className="row" onClick={() => s.website && sheet.open("medium", () => <LeaveSheet url={s.website!} />)}>
            <span className="av" style={{ width: 40, height: 40, background: color(s.name) }}>{s.name[0]}</span>
            <span className="grow">
              <span className="t" style={{ display: "block" }}>{s.name}</span>
              <span className="s" style={{ display: "block" }}>{s.about}</span>
            </span>
            <Chevron />
          </button>
        ))}
      </div>
      <p className="foot">Run a library or an ebook website? <a className="link" style={{ fontSize: 13 }} href="/partners">List it on ReadNear</a>.</p>
    </div>
  );
}
