"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import type { PrivateProfile, Profile } from "@/lib/types";

type User = { id: string; email?: string | null; name?: string | null };
type State =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; user: User; profile: Profile | null; priv: PrivateProfile | null };

type Api = { state: State; refresh: () => Promise<void>; signOut: () => Promise<void> };
const Ctx = createContext<Api | null>(null);

export function useSession() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSession outside SessionProvider");
  return c;
}

/** The signed-in user with their profile; the onboarding gate reads it. */
export function useMe() {
  const { state } = useSession();
  if (state.status !== "signed-in") throw new Error("useMe needs a signed-in user");
  return state;
}

async function load(): Promise<State> {
  const b = backend();
  const { data } = await b.auth.getSession();
  const user = data?.session?.user as User | undefined;
  if (!user) return { status: "signed-out" };
  const [p, q] = await Promise.all([
    b.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    b.from("profiles_private").select("*").eq("id", user.id).maybeSingle(),
  ]);
  return { status: "signed-in", user, profile: (p.data as Profile) ?? null, priv: (q.data as PrivateProfile) ?? null };
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const refresh = useCallback(async () => setState(await load()), []);
  useEffect(() => {
    let live = true;
    load().then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, []);
  const signOut = useCallback(async () => {
    await backend().auth.signOut();
    setState({ status: "signed-out" });
  }, []);
  return <Ctx.Provider value={{ state, refresh, signOut }}>{children}</Ctx.Provider>;
}
