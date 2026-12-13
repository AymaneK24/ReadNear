"use client";
import { useState } from "react";
import { useToast } from "@/components/shell/Toast";
import { Navbar } from "@/components/ui/bits";
import { backend } from "@/lib/backend";
import { safeUrl } from "@/lib/look";

/**
 * Partners: libraries (a map pin) and ebook websites (the Ebooks tab) apply to be listed.
 * Applications arrive as 'pending'; they're approved on the backend (see README).
 */
export default function PartnersPage() {
  const toast = useToast();
  const [kind, setKind] = useState<"library" | "ebooks">("library");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const name = String(f.get("name") || "").trim();
    const email = String(f.get("email") || "").trim();
    const where = String(f.get("where") || "").trim();
    if (!name) return toast("Enter the library or website name");
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast("Enter a contact email");
    let website: string | null = null;
    let address: string | null = null;
    if (kind === "ebooks") {
      const u = safeUrl(where);
      if (!u || !u.startsWith("https://")) return toast("Enter the website address (https://…)");
      website = u;
    } else address = where.slice(0, 200) || null;
    setBusy(true);
    const { error } = await backend().from("partners").insert({ kind, name: name.slice(0, 80), contact_email: email, website, address, about: "" });
    setBusy(false);
    if (error) return toast("Could not send the application. Try again.");
    form.reset();
    toast("Application received. We’ll email you after review.");
  }

  return (
    <div className="screen pushed">
      <Navbar back="Settings" href="/profile/settings" />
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
          <input className="field" name="where" placeholder={kind === "library" ? "Address" : "Website (https://…)"} aria-label={kind === "library" ? "Address" : "Website"} />
        </div>
        <div className="pad" style={{ marginTop: 20 }}>
          <button className="btn" disabled={busy}>Send application</button>
        </div>
      </form>
    </div>
  );
}
