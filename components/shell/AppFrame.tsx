"use client";
import { usePathname } from "next/navigation";
import { TabBar, TABS } from "./TabBar";
import { ToastProvider } from "./Toast";

/**
 * The prototype's frame: #app > #stage (map layer, view, tab bar), scrim and sheet host.
 * Routes that are not a tab root are "pushed" pages and hide the tab bar, as in the prototype.
 */
export function AppFrame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const pushed = !TABS.some((t) => t.href === path);
  return (
    <div id="app" className={pushed ? "hide-tabs" : undefined}>
      <ToastProvider>
        <div id="stage">
          <div id="view">{children}</div>
          <TabBar />
        </div>
        <div id="scrim" />
        <div id="sheets" />
      </ToastProvider>
    </div>
  );
}
