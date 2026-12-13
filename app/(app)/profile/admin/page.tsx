"use client";
import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/shell/Toast";
import { Empty, Navbar } from "@/components/ui/bits";
import { backend } from "@/lib/backend";

type App = {
  id: number;
  kind: "library" | "ebooks";
  name: string;
  about: string;
  website: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  email?: string;
};

/**
 * Partner applications, for admins only (rows in public.admins). Row-level security does the real
 * check: for anyone else the list is empty and approving fails.
 */
export default function AdminPage() {
  const toast = useToast();
  const [list, setList] = useState<App[] | null>(null);
  const [tab, setTab] = useState<"pending" | "approved" | "rejected">("pending");

  const load = useCallback(async () => {
    const db = backend();
    const [{ data: apps }, { data: contacts }] = await Promise.all([
      db.from("partners").select("id, kind, name, about, website, address, lat, lng, status, created_at").order("created_at", { ascending: false }).limit(200),
      db.from("partner_contacts").select("partner_id, contact_email").limit(500),
    ]);
    const mail = new Map((contacts || []).map((c) => [c.partner_id, c.contact_email]));
    setList(((apps || []) as App[]).map((a) => ({ ...a, email: mail.get(a.id) })));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function decide(a: App, status: App["status"]) {
    if (status === "approved" && a.kind === "library" && (a.lat == null || a.lng == null)) return toast("This library has no location, so it can’t go on the map.");
    const { data, error } = await backend().from("partners").update({ status }).eq("id", a.id).select("id");
    if (error || !data?.length) return toast("Could not save. Are you an admin?");
    toast(status === "approved" ? `${a.name} is now ${a.kind === "library" ? "on the map" : "in Ebooks"}.` : status === "rejected" ? `${a.name} declined.` : `${a.name} moved back to pending.`);
    load();
  }

  const shown = (list || []).filter((a) => a.status === tab);
  const count = (s: App["status"]) => (list || []).filter((a) => a.status === s).length;
  return (
    <div className="screen pushed">
      <Navbar back="Settings" href="/profile/settings" />
      <div className="titlerow">
        <h1 className="large">Partner applications</h1>
      </div>
      <p className="secsub">Libraries ask for a map pin, ebook websites for a place in Ebooks. Approve to publish them.</p>
      <div className="seg">
        {(["pending", "approved", "rejected"] as const).map((s) => (
          <button key={s} className={tab === s ? "on" : ""} onClick={() => setTab(s)}>
            {s === "pending" ? "To review" : s === "approved" ? "Approved" : "Declined"} ({count(s)})
          </button>
        ))}
      </div>
      {list === null ? (
        <p className="foot">Loading…</p>
      ) : !shown.length ? (
        <Empty>{tab === "pending" ? "No applications to review." : "Nothing here yet."}</Empty>
      ) : (
        shown.map((a) => (
          <div key={a.id} className="group" style={{ marginTop: 12 }}>
            <div className="row" style={{ alignItems: "flex-start" }}>
              <span className="grow">
                <span className="t" style={{ display: "block" }}>
                  {a.name} <span className="small">· {a.kind === "library" ? "Library" : "Ebook website"}</span>
                </span>
                {a.about && <span className="s" style={{ display: "block" }}>{a.about}</span>}
                {a.address && <span className="s" style={{ display: "block" }}>📍 {a.address}</span>}
                {a.kind === "library" && a.lat == null && <span className="s" style={{ display: "block", color: "var(--coral)" }}>No location: ask them to apply again with the address.</span>}
                {a.website && (
                  <a className="link" style={{ fontSize: 13, display: "block" }} href={a.website} target="_blank" rel="noopener noreferrer">
                    {a.website}
                  </a>
                )}
                {a.email && (
                  <a className="link" style={{ fontSize: 13, display: "block" }} href={`mailto:${a.email}?subject=${encodeURIComponent("ReadNear: your application for " + a.name)}`}>
                    {a.email}
                  </a>
                )}
                <span className="small" style={{ display: "block" }}>Sent {new Date(a.created_at).toLocaleDateString()}</span>
              </span>
            </div>
            <div className="row" style={{ gap: 8 }}>
              {a.status !== "approved" && (
                <button className="btn" style={{ flex: 1 }} onClick={() => decide(a, "approved")}>
                  Approve
                </button>
              )}
              {a.status !== "rejected" && (
                <button className="btn tinted" style={{ flex: 1 }} onClick={() => decide(a, "rejected")}>
                  {a.status === "approved" ? "Remove" : "Decline"}
                </button>
              )}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
