"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { useToast } from "@/components/shell/Toast";
import { clearDeviceData, hasDeviceData, importDeviceData } from "@/lib/deviceImport";

/** One-time offer, on the first sign-in from a browser that still holds data from an older version. */
export function DeviceImport() {
  const app = useApp();
  const toast = useToast();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!hasDeviceData()) return;
    // Already imported on this account (from another browser): this browser's copy is stale.
    if (app.deviceImportDone) return clearDeviceData();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser storage once
    setShow(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!show) return null;

  async function run() {
    setBusy(true);
    try {
      const { settings, count } = await importDeviceData({ userId: app.userId, me: app.me, hasSpot: !!app.spot, saveProfile: app.saveProfile });
      await app.saveSettings({ ...settings, device_import_done_at: new Date().toISOString() });
      clearDeviceData();
      await app.reload();
      toast(count ? "Imported to your account" : "Settings imported");
      setShow(false);
    } catch {
      toast("Import failed. Try again.");
    }
    setBusy(false);
  }
  async function skip() {
    clearDeviceData();
    await app.saveSettings({ device_import_done_at: new Date().toISOString() });
    setShow(false);
  }

  return (
    <div className="group" role="region" aria-label="Import data" style={{ margin: "0 16px 18px", padding: 16 }}>
      <b style={{ display: "block", marginBottom: 4 }}>Data found on this device</b>
      <p className="small" style={{ margin: "0 0 12px" }}>
        This browser has books, quotes or settings from an earlier version. Import them into your account so they appear on every device.
      </p>
      <div style={{ display: "flex", gap: 10 }}>
        <button className="btn" disabled={busy} onClick={run} style={{ flex: 1 }}>
          {busy ? "Importing…" : "Import data from this device"}
        </button>
        <button className="btn plain" disabled={busy} onClick={skip} style={{ width: "auto", padding: "0 14px" }}>
          Not now
        </button>
      </div>
    </div>
  );
}
