"use client";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useSheet } from "@/components/shell/Sheets";
import { useToast } from "@/components/shell/Toast";
import { age } from "@/lib/age";
import { backend } from "@/lib/backend";
import { readPhoto } from "@/lib/image";
import { Bars } from "./Bars";
import { TermsSheet } from "./TermsSheet";

/**
 * Name, date of birth (18+), optional photo and terms. Saves the private details
 * (owner-only table) and the public profile. The database re-checks the age.
 */
export function AboutStep({ userId, faceChecked, onDone }: { userId: string; faceChecked: boolean; onDone: () => void }) {
  const toast = useToast();
  const sheet = useSheet();
  const [photo, setPhoto] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const first = String(f.get("first") || "").trim();
    const last = String(f.get("last") || "").trim();
    const dob = String(f.get("dob") || "");
    if (!first || !last) return toast("Enter your first and last name");
    if (!dob) return toast("Enter your date of birth");
    const a = age(dob);
    if (!(a >= 18 && a < 120)) return toast("You must be 18 or older");
    if (!f.get("terms")) return toast("Please agree to the terms");

    setBusy(true);
    const b = backend();
    const now = new Date().toISOString();
    const priv = await b.from("profiles_private").upsert({
      id: userId,
      first_name: first,
      last_name: last,
      date_of_birth: dob,
      terms_accepted_at: now,
      face_checked_at: faceChecked ? now : null,
    });
    if (priv.error) {
      setBusy(false);
      return toast(priv.error.code === "23514" ? "You must be 18 or older" : "Could not save. Try again.");
    }
    const pub = await b.from("profiles").upsert({
      id: userId,
      display_name: `${first} ${last}`,
      photo: photo || null,
      verified: faceChecked,
    });
    setBusy(false);
    if (pub.error) return toast("Could not save. Try again.");
    onDone();
  }

  return (
    <div className="ob">
      <Bars n={2} />
      <h1 className="large pad">About you</h1>
      <p className="lead">Tell readers who they are meeting.</p>
      <label style={{ display: "block", textAlign: "center", marginTop: 18, cursor: "pointer" }}>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="av" src={photo} alt="" style={{ width: 88, height: 88, margin: "0 auto" }} />
        ) : (
          <span className="av" style={{ width: 88, height: 88, margin: "0 auto", background: "var(--tinted)", color: "var(--teal)" }}>
            <Icon name="camera" size={30} />
          </span>
        )}
        <span className="link" style={{ display: "block", marginTop: 8, fontSize: 15 }}>{photo ? "Change photo" : "Add photo"}</span>
        <span className="small">Optional, you can skip</span>
        <input
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) readPhoto(file).then(setPhoto, (err) => toast(err.message));
          }}
        />
      </label>
      <form onSubmit={submit} noValidate style={{ display: "contents" }}>
        <div className="caps">Name</div>
        <div className="group">
          <input className="field" name="first" placeholder="First name" maxLength={30} aria-label="First name" autoComplete="given-name" />
          <input className="field" name="last" placeholder="Last name" maxLength={30} aria-label="Last name" autoComplete="family-name" />
        </div>
        <div className="caps">Date of birth</div>
        <div className="group">
          <input className="field" name="dob" type="date" aria-label="Date of birth" />
        </div>
        <p className="foot">You must be 18 or older.</p>
        <div className="group" style={{ marginTop: 20 }}>
          <label className="row" style={{ cursor: "pointer" }}>
            <span className="grow" style={{ fontSize: 15 }}>
              I agree to the{" "}
              <button
                type="button"
                className="link"
                style={{ fontSize: 15 }}
                onClick={(e) => {
                  e.preventDefault();
                  sheet.open("medium", () => <TermsSheet />, { z: 70 });
                }}
              >
                Terms and Privacy
              </button>
            </span>
            <input type="checkbox" className="switch" name="terms" aria-label="I agree to the Terms and Privacy" />
          </label>
        </div>
        <div className="push">
          <button className="btn" disabled={busy}>Continue</button>
        </div>
      </form>
    </div>
  );
}
