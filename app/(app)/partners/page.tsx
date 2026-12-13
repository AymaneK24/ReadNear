"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { useToast } from "@/components/shell/Toast";
import { Navbar } from "@/components/ui/bits";
import { backend } from "@/lib/backend";
import { fmtKm, gap } from "@/lib/geo";
import { safeUrl } from "@/lib/look";
import { findPlaces, type Hit } from "@/lib/places";

/**
 * Partners: libraries (a map pin) and ebook websites (the Ebooks tab) apply to be listed.
 * Applications arrive as 'pending'; an admin approves them in Profile › Settings › Partner applications.
 * The contact email goes to partner_contacts, which only admins can read.
 */
export default function PartnersPage() {
  const toast = useToast();
  const { center } = useApp();
  const [kind, setKind] = useState<"library" | "ebooks">("library");
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState({ label: "Settings", href: "/profile/settings" });
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [place, setPlace] = useState<Hit | null>(null);

  useEffect(() => {
    // Opened from the map: go back there.
    if (new URLSearchParams(window.location.search).get("from") === "map") setBack({ label: "Map", href: "/explore" });
  }, []);

  // Address search for libraries (same free OpenStreetMap search as the meeting spot).
  useEffect(() => {
    const v = q.trim();
    if (kind !== "library" || v.length < 3 || place) return;
    let live = true;
    const t = setTimeout(() => findPlaces(v, center).then((h) => live && setHits(h.slice(0, 5)), () => {}), 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, kind, center, place]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const name = String(f.get("name") || "").trim();
    const email = String(f.get("email") || "").trim();
    const where = String(f.get("where") || "").trim();
    const about = String(f.get("about") || "").trim().slice(0, 200);
    if (!name) return toast("Enter the library or website name");
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast("Enter a contact email");
    const u = where ? safeUrl(where) : null;
    if (kind === "ebooks" && (!u || !u.startsWith("https://"))) return toast("Enter the website address (https://…)");
    const website = u && u.startsWith("https://") ? u : null;
    if (kind === "library" && !place) return toast("Search and choose the library’s address");

    setBusy(true);
    const db = backend();
    const lib = kind === "library" && place;
    const { data, error } = await db
      .from("partners")
      .insert({
        kind,
        name: name.slice(0, 80),
        about,
        website,
        address: lib ? `${lib.name}${lib.sub ? ", " + lib.sub : ""}`.slice(0, 200) : null,
        lat: lib ? lib.at[0] : null,
        lng: lib ? lib.at[1] : null,
      })
      .select("id")
      .single();
    const sent = !error && !!data && !(await db.from("partner_contacts").insert({ partner_id: data.id, contact_email: email.slice(0, 200) })).error;
    setBusy(false);
    if (!sent) return toast("Could not send the application. Try again.");
    form.reset();
    setQ("");
    setPlace(null);
    setHits([]);
    toast("Application received. We’ll email you after review.");
  }

  return (
    <div className="screen pushed">
      <Navbar back={back.label} href={back.href} />
      <div className="titlerow">
        <h1 className="large">Partner with us</h1>
      </div>
      <p className="secsub">For libraries and ebook websites, worldwide.</p>
      <div className="caps">Plans (example prices)</div>
      <div className="group">
        <div className="row">
          <span className="grow">
            <span className="t" style={{ display: "block" }}>Map pin</span>
            <span className="s" style={{ display: "block" }}>Your library and catalogue on the map</span>
          </span>
          <span className="val">$19/mo</span>
        </div>
        <div className="row">
          <span className="grow">
            <span className="t" style={{ display: "block" }}>Ebooks listing</span>
            <span className="s" style={{ display: "block" }}>Your website in Ebooks</span>
          </span>
          <span className="val">$29/mo</span>
        </div>
      </div>
      <form onSubmit={submit}>
        <div className="caps">Apply</div>
        <div className="seg" style={{ marginTop: 0 }}>
          <button type="button" className={kind === "library" ? "on" : ""} onClick={() => setKind("library")}>Library (map pin)</button>
          <button type="button" className={kind === "ebooks" ? "on" : ""} onClick={() => setKind("ebooks")}>Ebook website</button>
        </div>
        <div className="group" style={{ marginTop: 12 }}>
          <input className="field" name="name" required placeholder="Library or website name" aria-label="Name" maxLength={80} />
          <input className="field" name="email" required type="email" placeholder="Contact email" aria-label="Email" />
          <input className="field" name="where" placeholder={kind === "library" ? "Website (optional, https://…)" : "Website (https://…)"} aria-label="Website" />
          <input className="field" name="about" placeholder="What you offer, in one line (optional)" aria-label="About" maxLength={200} />
        </div>
        {kind === "library" && (
          <>
            <div className="caps">Where is the library?</div>
            <label className="search" style={{ marginTop: 0 }}>
              <input
                type="search"
                placeholder="Search the library or its address"
                aria-label="Library address"
                autoComplete="off"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPlace(null);
                  if (e.target.value.trim().length < 3) setHits([]);
                }}
              />
            </label>
            {place ? (
              <p className="foot">
                📍 {place.name}
                {place.sub ? ", " + place.sub : ""}
              </p>
            ) : (
              hits.length > 0 && (
                <div className="group">
                  {hits.map((h, n) => (
                    <button
                      type="button"
                      key={n}
                      className="row"
                      onClick={() => {
                        setPlace(h);
                        setQ(h.name);
                        setHits([]);
                      }}
                    >
                      <span className="grow">
                        <span className="t ell" style={{ display: "block" }}>{h.name}</span>
                        <span className="s ell" style={{ display: "block" }}>{h.sub}</span>
                      </span>
                      <span className="small">{fmtKm(gap(h.at, center))}</span>
                    </button>
                  ))}
                </div>
              )
            )}
            <p className="foot">Readers see this address and a pin on the map once it is approved.</p>
          </>
        )}
        <div className="pad" style={{ marginTop: 20 }}>
          <button className="btn" disabled={busy}>Send application</button>
        </div>
      </form>
    </div>
  );
}
