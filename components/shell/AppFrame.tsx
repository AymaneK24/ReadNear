"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/components/auth/Session";
import { AppDataProvider, useApp } from "@/components/app/AppData";
import { ExploreProvider } from "@/components/explore/ExploreState";
import { MapLayer } from "@/components/explore/MapLayer";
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

  return (
    <Frame className={pushed ? "hide-tabs" : undefined}>
      {ready ? (
        <AppDataProvider>
          <ExploreProvider>
            <MapLayer visible={path === "/explore"} />
            <div id="view">{children}</div>
            <Tabs />
          </ExploreProvider>
        </AppDataProvider>
      ) : (
        <TabBar />
      )}
    </Frame>
  );
}

function Tabs() {
  const { pending } = useApp();
  return <TabBar pending={pending} />;
}
