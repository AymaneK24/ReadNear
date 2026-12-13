"use client";
import { SheetProvider } from "./Sheets";
import { ToastProvider } from "./Toast";

/** The prototype's #app: a phone-width column with the stage, scrim, sheets and toast. */
export function Frame({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div id="app" className={className}>
      <ToastProvider>
        <SheetProvider>
          <div id="stage">{children}</div>
        </SheetProvider>
      </ToastProvider>
    </div>
  );
}
