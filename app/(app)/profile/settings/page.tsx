"use client";
import { LANGS } from "@/lib/assistant";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { useSession } from "@/components/auth/Session";
import { SpotSheet } from "@/components/explore/SpotSheet";
import { useSheet } from "@/components/shell/Sheets";
import { type Theme, useTheme } from "@/components/shell/ThemeProvider";
import { useToast } from "@/components/shell/Toast";
import { Avatar, Chevron, Navbar } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { CATEGORIES } from "@/lib/catalog";
import { readPhoto } from "@/lib/image";
import { safeUrl } from "@/lib/look";
import { backend } from "@/lib/backend";

const LINKS = ["Instagram", "LinkedIn", "Website"] as const;

/** Edit profile: photo, about, links, interests, theme, meeting spot, partners, sign out. */
export default function SettingsPage() {
  const router = useRouter();
  const toast = useToast();
  const sheet = useSheet();
  const { signOut } = useSession();
  const { theme, setTheme } = useTheme();
  const { me, spot, saveProfile, settings, saveSettings } = useApp();
  const [photo, setPhoto] = useState(me.photo);
  // Admins (a row in public.admins) also review partner applications.
  const [pending, setPending] = useState<number | null>(null);
  useEffect(() => {
    const db = backend();
    db.from("admins")
      .select("user_id")
      .eq("user_id", me.id)
      .maybeSingle()
      .then(async ({ data }) => {
        if (!data) return;
        const { count } = await db.from("partners").select("id", { count: "exact", head: true }).eq("status", "pending");
        setPending(count || 0);
      });
  }, [me.id]);
  const [name, setName] = useState(me.display_name);
  const [job, setJob] = useState(me.job);
  const [bio, setBio] = useState(me.bio);
  const [links, setLinks] = useState<Record<string, string>>({ ...me.links });
  const [interests, setInterests] = useState<string[]>(me.interests);
  const [busy, setBusy] = useState(false);

  async function save() {
    const clean: Record<string, string> = {};
    for (const k of LINKS) {
      const u = safeUrl(links[k] || "");
      if (u === null) return toast(`Check your ${k} link`);
      if (u) clean[k] = u.replace(/^http:/, "https:");
    }
    setBusy(true);
    const ok = await saveProfile({ photo, display_name: name.trim().slice(0, 60) || me.display_name, job: job.trim().slice(0, 60), bio: bio.trim().slice(0, 300), links: clean, interests });
    setBusy(false);
    if (!ok) return toast("Could not save. Try again.");
    toast("Profile saved");
    router.push("/profile");
  }

  function toggle(c: string) {
    if (interests.includes(c)) setInterests(interests.filter((x) => x !== c));
    else if (interests.length < 4) setInterests([...interests, c]);
    else toast("Pick up to 4");
  }

  return (
    <div className="screen pushed">
      <Navbar
        back="Profile"
        href="/profile"
        title="Edit profile"
        right={
          <button className="link" style={{ fontWeight: 600, padding: "0 8px" }} onClick={save} disabled={busy}>
            Done
          </button>
        }
      />
      <div style={{ textAlign: "center", marginTop: 10 }}>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <Avatar name={name} photo={photo} size={80} />
        </div>
        <label className="link" style={{ display: "inline-block", marginTop: 8, fontSize: 15, cursor: "pointer" }}>
          {photo ? "Change photo" : "Add photo"}
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) readPhoto(f).then(setPhoto, (err) => toast(err.message));
            }}
          />
        </label>
      </div>
      <div className="caps">About you</div>
      <div className="group">
        <input className="field" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Name" />
        <input className="field" placeholder="Job or studies" value={job} onChange={(e) => setJob(e.target.value)} maxLength={60} aria-label="Job or studies" />
        <textarea className="field" rows={2} placeholder="A few words about you" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={200} aria-label="Bio" style={{ resize: "none" }} />
      </div>
      <div className="caps">Links</div>
      <div className="group">
        {LINKS.map((k) => (
          <input key={k} className="field" placeholder={k} value={links[k] || ""} onChange={(e) => setLinks({ ...links, [k]: e.target.value })} inputMode="url" aria-label={`${k} link`} />
        ))}
      </div>
      <div className="caps">I like to read about · up to 4</div>
      <div className="cats" style={{ paddingTop: 0 }}>
        {CATEGORIES.map((c) => (
          <button key={c} className={interests.includes(c) ? "on" : ""} onClick={() => toggle(c)} aria-pressed={interests.includes(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="caps">Appearance</div>
      <div className="seg" style={{ marginTop: 0 }}>
        {(
          [
            ["system", "Automatic"],
            ["light", "Light"],
            ["dark", "Dark"],
          ] as [Theme, string][]
        ).map(([k, l]) => (
          <button key={k} className={theme === k ? "on" : ""} onClick={() => setTheme(k)}>
            {l}
          </button>
        ))}
      </div>
      <div className="caps">Assistant</div>
      <div className="seg" style={{ marginTop: 0, marginBottom: 10 }} role="radiogroup" aria-label="Assistant language">
        {LANGS.map((l) => (
          <button key={l.id} role="radio" aria-checked={settings.voice_lang === l.id} className={settings.voice_lang === l.id ? "on" : ""} onClick={() => saveSettings({ voice_lang: l.id })}>
            {l.label}
          </button>
        ))}
      </div>
      <div className="group">
        <label className="row">
          <span className="grow t">Read answers aloud</span>
          <input type="checkbox" className="switch" checked={settings.voice_on} onChange={(e) => saveSettings({ voice_on: e.target.checked })} />
        </label>
        <label className="row">
          <span className="grow">
            <span className="t">Send automatically after speaking</span>
            <span className="s" style={{ display: "block" }}>Off: check or correct the words, then tap Send</span>
          </span>
          <input type="checkbox" className="switch" checked={settings.auto_send} onChange={(e) => saveSettings({ auto_send: e.target.checked })} />
        </label>
      </div>
      <div className="caps">Meeting spot</div>
      <div className="group">
        <button className="row" onClick={() => sheet.open("tall", () => <SpotSheet />)}>
          <span className="placeic">
            <Icon name="pin" size={20} />
          </span>
          <span className="grow">
            <span className="t" style={{ display: "block", fontWeight: 400 }}>{spot ? spot.name : "Not chosen yet"}</span>
            <span className="s" style={{ display: "block" }}>Shown to others instead of your live location</span>
          </span>
          <Chevron />
        </button>
      </div>
      <div className="caps">More</div>
      <div className="group">
        <Link className="row plainrow" href="/ebooks">
          <span className="grow t">Ebooks</span>
          <Chevron />
        </Link>
        <Link className="row plainrow" href="/partners">
          <span className="grow t">List my library or website</span>
          <Chevron />
        </Link>
        {pending !== null && (
          <Link className="row plainrow" href="/profile/admin">
            <span className="grow t">Partner applications</span>
            {pending > 0 && <span className="val">{pending} to review</span>}
            <Chevron />
          </Link>
        )}
      </div>
      <div className="group" style={{ marginTop: 24 }}>
        <button
          className="row danger"
          onClick={async () => {
            await signOut();
            router.replace("/sign-in");
          }}
        >
          <span className="t" style={{ width: "100%", textAlign: "center" }}>Sign out</span>
        </button>
      </div>
    </div>
  );
}
