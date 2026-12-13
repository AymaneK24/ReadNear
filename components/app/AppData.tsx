"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type Theme, useTheme } from "@/components/shell/ThemeProvider";
import { useMe, useSession } from "@/components/auth/Session";
import { backend } from "@/lib/backend";
import type { Book, Profile, ShelfStatus } from "@/lib/types";
import type { OLDoc } from "@/lib/openlibrary";
import { bookFromDoc, describe } from "@/lib/openlibrary";
import { DEFAULT_CENTER, type LatLng } from "@/lib/geo";

export type VoiceLang = "en-US" | "fr-FR" | "ar-MA";
/** Per-user settings, stored in profiles_private (only the owner can read them). */
export type Settings = { theme: Theme; radius_km: number; voice_on: boolean; voice_lang: VoiceLang; auto_send: boolean };
export type ShelfItem = { status: ShelfStatus; book: Book; updated_at: string };

type Api = {
  me: Profile;
  userId: string;
  firstName: string;
  shelf: Map<number, ShelfItem>;
  following: Set<string>;
  radius: number;
  setRadius: (r: number) => void;
  settings: Settings;
  saveSettings: (patch: Partial<Settings> & { device_import_done_at?: string }) => Promise<boolean>;
  deviceImportDone: boolean;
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
  const fromPriv = (): Settings => ({
    theme: (priv?.theme as Theme) || "system",
    radius_km: priv?.radius_km || 50,
    voice_on: !!priv?.voice_on,
    voice_lang: (priv?.voice_lang as VoiceLang) || guessLang(),
    auto_send: !!priv?.auto_send,
  });
  const [settings, setSettings] = useState<Settings>(fromPriv);
  const [importDone, setImportDone] = useState(!!priv?.device_import_done_at);
  const radius = settings.radius_km;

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
    loadShelf();
    loadFollows();
    reloadRequests();
    const t = setInterval(reloadRequests, 20000);
    const back = () => {
      if (document.visibilityState === "visible") {
        loadShelf();
        loadFollows();
        reloadRequests();
      }
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("pageshow", back); // iOS Safari restores pages from its back/forward cache
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("pageshow", back);
    };
  }, [loadShelf, loadFollows, reloadRequests]);

  const saveSettings = useCallback(
    async (patch: Partial<Settings> & { device_import_done_at?: string }) => {
      const { device_import_done_at, ...rest } = patch;
      setSettings((cur) => ({ ...cur, ...rest }));
      if (device_import_done_at) setImportDone(true);
      const { error } = await backend().from("profiles_private").update(patch).eq("id", user.id);
      return !error;
    },
    [user.id],
  );
  const setRadius = useCallback((r: number) => void saveSettings({ radius_km: r }), [saveSettings]);

  // Theme: the account's setting wins after sign-in; later changes are saved to the account.
  // (The browser keeps a copy only so the next page load starts in the right theme.)
  const { theme, setTheme } = useTheme();
  const themeReady = useRef(false);
  useEffect(() => {
    if (!themeReady.current) {
      themeReady.current = true;
      if (theme !== settings.theme) setTheme(settings.theme);
      return;
    }
    if (theme !== settings.theme) saveSettings({ theme });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  const setStatus = useCallback(
    async (bookId: number, status: ShelfStatus | null) => {
      const b = backend();
      // Done only when the server returns the saved/removed row (a refused write returns none).
      const { data, error } = status
        ? await b.from("shelf").upsert({ owner_id: user.id, book_id: bookId, status }).select("book_id")
        : await b.from("shelf").delete().eq("owner_id", user.id).eq("book_id", bookId).select("book_id");
      const ok = !error && !!data?.length;
      await loadShelf(); // the list always shows what the database holds
      return ok;
    },
    [user.id, loadShelf],
  );

  const addBook = useCallback(async (doc: OLDoc) => {
    const b = backend();
    const row = { ...bookFromDoc(doc), description: null as string | null };
    row.description = (await describe(row.ol_key).catch(() => "")) || null;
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
      if (id === user.id) return false; // you can't follow yourself (the database refuses it too)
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
      settings,
      saveSettings,
      deviceImportDone: importDone,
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
    [me, user.id, priv, shelf, following, radius, pending, reload, setStatus, addBook, toggleFollow, saveProfile, reloadRequests, setRadius, settings, saveSettings, importDone],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

function guessLang(): VoiceLang {
  const l = typeof navigator !== "undefined" ? navigator.language.toLowerCase() : "en";
  return l.startsWith("fr") ? "fr-FR" : l.startsWith("ar") ? "ar-MA" : "en-US";
}
