"use client";
import { useState } from "react";
import { useToast } from "@/components/shell/Toast";
import { backend } from "@/lib/backend";
import { CATEGORIES } from "@/lib/catalog";
import { Bars } from "./Bars";

/** Pick up to 4 interests; finishing marks the profile onboarded. */
export function InterestsStep({ userId, initial, onDone }: { userId: string; initial: string[]; onDone: () => void }) {
  const toast = useToast();
  const [picked, setPicked] = useState<string[]>(initial.slice(0, 4));
  const [busy, setBusy] = useState(false);

  function toggle(c: string) {
    if (picked.includes(c)) setPicked(picked.filter((x) => x !== c));
    else if (picked.length < 4) setPicked([...picked, c]);
    else toast("Pick up to 4");
  }

  async function done() {
    setBusy(true);
    const { error } = await backend().from("profiles").update({ interests: picked, onboarded: true }).eq("id", userId);
    setBusy(false);
    if (error) return toast("Could not save. Try again.");
    onDone();
  }

  return (
    <div className="ob">
      <Bars n={4} />
      <h1 className="large pad">What do you love?</h1>
      <p className="lead">Pick up to 4. Your assistant uses them for ideas.</p>
      <div className="cats" style={{ paddingTop: 20 }}>
        {CATEGORIES.map((c) => (
          <button key={c} className={picked.includes(c) ? "on" : ""} onClick={() => toggle(c)} aria-pressed={picked.includes(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="push">
        <p className="small" style={{ textAlign: "center", marginBottom: 12 }}>{picked.length} of 4 selected</p>
        <button className="btn" onClick={done} disabled={!picked.length || busy}>Open ReadNear</button>
      </div>
    </div>
  );
}
