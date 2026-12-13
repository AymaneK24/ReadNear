"use client";
import { useSheet } from "@/components/shell/Sheets";

/** "Leaving ReadNear" confirmation before opening a partner website. */
export function LeaveSheet({ url }: { url: string }) {
  const { close } = useSheet();
  return (
    <>
      <div className="grabber" />
      <div className="sbody" style={{ padding: "4px 16px 0", textAlign: "center" }}>
        <span className="h2">Leaving ReadNear</span>
        <p className="sub" style={{ marginTop: 8 }}>You will continue on {url}</p>
        <a className="btn" style={{ marginTop: 18 }} href={url} target="_blank" rel="noopener noreferrer" onClick={close}>
          Continue
        </a>
        <button className="btn plain" onClick={close}>Stay here</button>
      </div>
    </>
  );
}
