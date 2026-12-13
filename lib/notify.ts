"use client";
import { api } from "./backend";

export type NotifyEvent = "asked" | "accepted" | "declined" | "on_the_way" | "done" | "message";

/** Ask the server to email the other person about a request (best effort, never blocks the UI). */
export function notify(requestId: number, event: NotifyEvent) {
  api("/api/notify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestId, event }),
  }).catch(() => {});
}
