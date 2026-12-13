"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/components/auth/Session";
import { AppDataProvider, useApp } from "@/components/app/AppData";
import { ExploreProvider } from "@/components/explore/ExploreState";
import { MapLayer } from "@/components/explore/MapLayer";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { Frame } from "./Frame";
import { TabBar, TABS } from "./TabBar";

/**
 * Signed-in app: map layer (kept alive, shown on Explore), the view and the tab bar.
 * Routes that are not a tab root are "pushed" pages and hide the tab bar, as in the prototype.
 * Sends signed-out users to sign-in and users who haven't finished onboarding to onboarding.
 */
export function AppFrame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { state } = useSession();
  const pushed = !TABS.some((t) => t.href === path);
  const ready = state.status === "signed-in" && state.profile?.onboarded;

  useEffect(() => {
    if (state.status === "signed-out") router.replace("/sign-in");
    else if (state.status === "signed-in" && !state.profile?.onboarded) router.replace("/onboarding");
  }, [state, router]);

  // The data providers wrap the Frame, because sheets and toasts render inside the Frame
  // (above the page) and sheets such as the meeting-spot picker read app data.
  if (!ready)
    return (
      <Frame className={pushed ? "hide-tabs" : undefined}>
        <TabBar />
      </Frame>
    );
  return (
    <AppDataProvider>
      <ExploreProvider>
        <Frame className={pushed ? "hide-tabs" : undefined}>
          <ErrorBoundary label="map" compact>
            <MapLayer visible={path === "/explore"} />
          </ErrorBoundary>
          <div id="view">{children}</div>
          <Tabs />
        </Frame>
      </ExploreProvider>
    </AppDataProvider>
  );
}

function Tabs() {
  const { pending } = useApp();
  return <TabBar pending={pending} />;
}
