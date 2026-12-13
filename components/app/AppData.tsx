"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useMe, useSession } from "@/components/auth/Session";
import { backend } from "@/lib/backend";
import type { Book, Profile, ShelfStatus } from "@/lib/types";
import type { OLDoc } from "@/lib/openlibrary";
import { bookFromDoc } from "@/lib/openlibrary";
import { DEFAULT_CENTER, type LatLng } from "@/lib/geo";

export type ShelfItem = { status: ShelfStatus; book: Book; updated_at: string };

type Api = {
  me: Profile;
  userId: string;
  firstName: string;
  shelf: Map<number, ShelfItem>;
  following: Set<string>;
  radius: number;
  setRadius: (r: number) => void;
  spot: { name: string; at: LatLng } | null;
  center: LatLng;
  pending: number;
  reload: () => Promise<void>;
  setStatus: (bookId: number, status: ShelfStatus | null) => Promise<boolean>;
  addBook: (doc: OLDoc) => Promise<Book | null>;
  toggleFollow: (id: string) => Promise<boolean>;
  saveProfile: (patch: Partial<Profile>) => Promise<boolean>;
  reloadRequests: () => Promise<void>;
};

const Ctx = createContext<Api | null>(null);
export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside AppDataProvider");
  return c;
}

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const { refresh } = useSession();
  const { user, profile, priv } = useMe();
  const me = profile as Profile;
  const [shelf, setShelf] = useState<Map<number, ShelfItem>>(new Map());
  const [following, setFollowing] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState(0);
  const [radius, setRadiusState] = useState(50);

  const loadShelf = useCallback(async () => {
    const { data } = await backend().from("shelf").select("status, updated_at, book:books(*)").eq("owner_id", user.id);
    setShelf(new Map((data || []).map((r) => [r.book!.id, { status: r.status as ShelfStatus, book: r.book as Book, updated_at: r.updated_at }])));
  }, [user.id]);
  const loadFollows = useCallback(async () => {
    const { data } = await backend().from("follows").select("followee_id").eq("follower_id", user.id);
    setFollowing(new Set((data || []).map((r) => r.followee_id)));
  }, [user.id]);
  const reloadRequests = useCallback(async () => {
    const { count } = await backend().from("requests").select("id", { count: "exact", head: true }).eq("owner_id", user.id).eq("status", "asked");
    setPending(count || 0);
  }, [user.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved radius once on mount
    setRadiusState(Number(localStorage.getItem("bookhop-radius")) || 50);
    loadShelf();
    loadFollows();
    reloadRequests();
    const t = setInterval(reloadRequests, 20000);
    return () => clearInterval(t);
  }, [loadShelf, loadFollows, reloadRequests]);

  const setRadius = useCallback((r: number) => {
    localStorage.setItem("bookhop-radius", String(r));
    setRadiusState(r);
  }, []);

  const setStatus = useCallback(
    async (bookId: number, status: ShelfStatus | null) => {
      const b = backend();
      const { error } = status
        ? await b.from("shelf").upsert({ owner_id: user.id, book_id: bookId, status })
        : await b.from("shelf").delete().eq("owner_id", user.id).eq("book_id", bookId);
      if (!error) await loadShelf();
      return !error;
    },
    [user.id, loadShelf],
  );

  const addBook = useCallback(async (doc: OLDoc) => {
    const b = backend();
    const row = bookFromDoc(doc);
    await b.from("books").upsert(row, { onConflict: "dedupe_key", ignoreDuplicates: true });
    const { data } = await b
      .from("books")
      .select("*")
      .eq("dedupe_key", `${row.title.toLowerCase()}|${row.author.toLowerCase()}`)
      .maybeSingle();
    return (data as Book) || null;
  }, []);

  const toggleFollow = useCallback(
    async (id: string) => {
      const on = !following.has(id);
      const b = backend();
      const { error } = on
        ? await b.from("follows").insert({ follower_id: user.id, followee_id: id })
        : await b.from("follows").delete().eq("follower_id", user.id).eq("followee_id", id);
      if (!error) await loadFollows();
      return on;
    },
    [following, user.id, loadFollows],
  );

  const saveProfile = useCallback(
    async (patch: Partial<Profile>) => {
      const { error } = await backend().from("profiles").update(patch).eq("id", user.id);
      if (!error) await refresh();
      return !error;
    },
    [user.id, refresh],
  );

  const reload = useCallback(async () => {
    await Promise.all([refresh(), loadShelf(), loadFollows(), reloadRequests()]);
  }, [refresh, loadShelf, loadFollows, reloadRequests]);

  const spot = me.spot_lat != null && me.spot_lng != null ? { name: me.spot_name || "My spot", at: [me.spot_lat, me.spot_lng] as LatLng } : null;

  const api = useMemo<Api>(
    () => ({
      me,
      userId: user.id,
      firstName: priv?.first_name || me.display_name.split(" ")[0] || "reader",
      shelf,
      following,
      radius,
      setRadius,
      spot,
      center: spot?.at || DEFAULT_CENTER,
      pending,
      reload,
      setStatus,
      addBook,
      toggleFollow,
      saveProfile,
      reloadRequests,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [me, user.id, priv, shelf, following, radius, pending, reload, setStatus, addBook, toggleFollow, saveProfile, reloadRequests, setRadius],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
