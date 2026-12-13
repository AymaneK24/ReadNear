"use client";
/*
 * Place search for the meeting spot: Photon (komoot), a free OpenStreetMap geocoder with no key,
 * biased towards the user's area; Open-Meteo's city search as a fallback.
 */
import type { LatLng } from "./geo";

export type Hit = { name: string; sub: string; at: LatLng; country?: boolean };
const clean = (t: unknown) => String(t || "").replace(/[<>]/g, "").trim();
const PHOTON = "https://photon.komoot.io";

export async function geocode(q: string): Promise<Hit[]> {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&name=${encodeURIComponent(q)}`);
  const j = await r.json();
  return (j.results || []).map((x: { name: string; admin1?: string; country?: string; latitude: number; longitude: number; feature_code?: string }) => ({
    name: clean(x.name),
    sub: clean([x.admin1, x.country].filter(Boolean).join(", ")),
    at: [+x.latitude, +x.longitude] as LatLng,
    country: String(x.feature_code).startsWith("PCL"),
  }));
}

type PhotonFeature = {
  properties: { name?: string; street?: string; housenumber?: string; district?: string; city?: string; country?: string; type?: string };
  geometry: { coordinates: [number, number] };
};

/** Cafés, parks, libraries, streets… near `near` first. */
export async function findPlaces(q: string, near: LatLng): Promise<Hit[]> {
  try {
    const r = await fetch(`${PHOTON}/api/?q=${encodeURIComponent(q)}&lat=${near[0]}&lon=${near[1]}&limit=6`);
    if (!r.ok) throw new Error(String(r.status));
    const { features } = (await r.json()) as { features: PhotonFeature[] };
    const hits = features
      .map(({ properties: p, geometry: g }) => ({
        name: clean(p.name || [p.street, p.housenumber].filter(Boolean).join(" ")),
        sub: clean([p.name ? [p.street, p.housenumber].filter(Boolean).join(" ") : "", p.district, p.city, p.country].filter(Boolean).join(", ")),
        at: [g.coordinates[1], g.coordinates[0]] as LatLng,
        country: p.type === "country",
      }))
      .filter((h) => h.name);
    if (hits.length) return hits;
  } catch {}
  return geocode(q);
}

/** true when something mapped (a street, building or place) is within ~300 m, false at sea or in empty land, null when it can't be checked. */
export async function onLand([lat, lng]: LatLng): Promise<boolean | null> {
  try {
    const r = await fetch(`${PHOTON}/reverse?lat=${lat}&lon=${lng}&radius=0.3&limit=1`);
    if (!r.ok) return null;
    const { features } = (await r.json()) as { features: unknown[] };
    return features.length > 0;
  } catch {
    return null;
  }
}
