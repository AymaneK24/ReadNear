"use client";
import { useSheet } from "@/components/shell/Sheets";

export function TermsSheet() {
  const { close } = useSheet();
  return (
    <>
      <div className="grabber" />
      <div className="sbody" style={{ padding: "0 16px" }}>
        <span className="h2">Terms and Privacy</span>
        <p className="sub" style={{ marginTop: 10, lineHeight: "22px" }}>
          You must be 18 or older. Meet only in public places. Be honest about the books you list. Others see your
          name, photo, shelf and chosen spot, never your live location. Your date of birth and legal name stay
          private. These terms are a draft and need review for the countries ReadNear serves.
        </p>
        <button className="btn" style={{ marginTop: 18 }} onClick={close}>Close</button>
      </div>
    </>
  );
}
