"use client";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/shell/Toast";
import { readPhoto } from "@/lib/image";
import { Bars } from "./Bars";

/** Face check (no face matching yet): a selfie is shown on screen only; it is never uploaded or stored. */
export function FaceStep({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [selfie, setSelfie] = useState("");
  return (
    <div className="ob">
      <Bars n={1} />
      <h1 className="large pad">Verify your face</h1>
      <p className="lead">A quick selfie keeps readers safe. Required to continue.</p>
      <div className="selfie">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {selfie ? <img src={selfie} alt="Your selfie" /> : <Icon name="person" size={110} w={1.2} />}
      </div>
      <p className="sub" style={{ textAlign: "center", marginTop: 18, padding: "0 40px" }}>
        Face the camera in good light and remove sunglasses.
      </p>
      <div className="push">
        <p className="small" style={{ textAlign: "center", marginBottom: 12 }}>
          Your photo stays on this device: it is not saved or sent.
        </p>
        {selfie && (
          <button className="btn" onClick={onDone}>Continue</button>
        )}
        <label className={`btn ${selfie ? "plain" : ""}`} style={{ cursor: "pointer" }}>
          {selfie ? "Retake" : "Take selfie"}
          <input
            type="file"
            accept="image/*"
            capture="user"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) readPhoto(f).then(setSelfie, (err) => toast(err.message));
            }}
          />
        </label>
      </div>
    </div>
  );
}
