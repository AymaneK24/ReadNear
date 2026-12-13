"use client";
import { useEffect } from "react";
import { Oops } from "@/components/ui/ErrorBoundary";

/** Explore failed to render: a friendly message with Retry instead of the browser's error page. */
export default function ExploreError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => console.error("ReadNear: Explore failed", error), [error]);
  return (
    <div className="screen">
      <Oops label="map" onRetry={retry} />
    </div>
  );
}
