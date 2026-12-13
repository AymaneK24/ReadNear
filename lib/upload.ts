"use client";
import { api } from "./backend";
import { readImage } from "./image";

/** Scale an image down in the browser and store it in S3 through /api/upload. Returns its media key. */
export async function uploadImage(file: File, max: number): Promise<string> {
  const blob = await readImage(file, max);
  const fd = new FormData();
  fd.append("file", new File([blob], "photo.jpg", { type: "image/jpeg" }));
  const r = await api("/api/upload", { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.key) throw new Error(j.error || "Upload failed. Try again.");
  return j.key as string;
}
