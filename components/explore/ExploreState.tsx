"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { backend } from "@/lib/backend";
import type { LatLng } from "@/lib/geo";
import type { Place } from "@/lib/types";

type HolderBook = { id: number; title: string; author: string; cover_url: string | null };

type Api = {
  places: Place[]; // every reader and library with a spot, sorted by distance
  books: Map<string, HolderBook[]>; // what each place has (public shelf / library shelves)
  q: string;
  setQ: (q: string) => void;
  matches: (p: Place) => boolean;
  nearby: Place[]; // within the radius and matching the search
  route: Place | null;
  setRoute: (p: Place | null) => void;
  large: boolean;
  setLarge: (v: boolean) => void;
  view: { at: LatLng; zoom: number; n: number };
  recenter: (at: LatLng, zoom?: number) => void;
  reload: () => Promise<void>;
};

const Ctx = createContext<Api | null>(null);
export function useExplore() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useExplore outside ExploreProvider");
  return c;
}

export function ExploreProvider({ children }: { children: React.ReactNode }) {
  const { radius, center, me } = useApp();
  const [places, setPlaces] = useState<Place[]>([]);
  const [books, setBooks] = useState<Map<string, HolderBook[]>>(new Map());
  const [q, setQ] = useState("");
  const [route, setRoute] = useState<Place | null>(null);
  const [large, setLarge] = useState(false);
  const [view, setView] = useState({ at: center, zoom: 15, n: 0 });

  const reload = useCallback(async () => {
    const b = backend();
    // Everything with a spot (pins); the list below filters by the chosen radius.
    const { data } = await b.rpc("nearby", { radius_km: 20000 });
    const ps = (data || []) as Place[];
    setPlaces(ps);
    const readers = ps.filter((p) => p.kind === "reader").map((p) => p.id);
    const libs = ps.filter((p) => p.kind === "library").map((p) => Number(p.id));
    const [sh, pb] = await Promise.all([
      readers.length
        ? b.from("shelf").select("owner_id, book:books(id,title,author,cover_url)").in("owner_id", readers).in("status", ["finished", "reading"])
        : Promise.resolve({ data: [] as never[] }),
      libs.length ? b.from("partner_books").select("partner_id, book:books(id,title,author,cover_url)").in("partner_id", libs) : Promise.resolve({ data: [] as never[] }),
    ]);
    const m = new Map<string, HolderBook[]>();
    for (const r of (sh.data || []) as { owner_id: string; book: HolderBook }[]) m.set(r.owner_id, [...(m.get(r.owner_id) || []), r.book]);
    for (const r of (pb.data || []) as { partner_id: number; book: HolderBook }[])
      m.set(String(r.partner_id), [...(m.get(String(r.partner_id)) || []), r.book]);
    setBooks(m);
  }, []);

  useEffect(() => {
    reload();
  }, [reload, me.spot_lat, me.spot_lng]);

  // Move the map when the meeting spot changes.
  const [lastCenter, setLastCenter] = useState(center);
  if (lastCenter[0] !== center[0] || lastCenter[1] !== center[1]) {
    setLastCenter(center);
    setView((v) => ({ at: center, zoom: 15, n: v.n + 1 }));
  }

  const matches = useCallback(
    (p: Place) => {
      const s = q.trim().toLowerCase();
      if (!s) return true;
      return p.name.toLowerCase().includes(s) || (books.get(p.id) || []).some((b) => `${b.title} ${b.author}`.toLowerCase().includes(s));
    },
    [q, books],
  );

  const recenter = useCallback((at: LatLng, zoom = 15) => setView((v) => ({ at, zoom, n: v.n + 1 })), []);

  const api = useMemo<Api>(
    () => ({
      places,
      books,
      q,
      setQ,
      matches,
      nearby: places.filter((p) => p.km <= radius && matches(p)),
      route,
      setRoute,
      large,
      setLarge,
      view,
      recenter,
      reload,
    }),
    [places, books, q, matches, radius, route, large, view, recenter, reload],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
