"use client";
/* Place search for the meeting spot: Google Places when the Maps key is set, else Open-Meteo geocoding. */
import { loadMaps, MAPS_KEY } from "./gmaps";
import type { LatLng } from "./geo";

export type Hit = { name: string; sub: string; at: LatLng; country?: boolean };
const clean = (t: unknown) => String(t || "").replace(/[<>]/g, "").trim();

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

export async function findPlaces(q: string, near: LatLng): Promise<Hit[]> {
  if (MAPS_KEY) {
    try {
      const google = await loadMaps();
      if (google) {
        const { Place } = await google.maps.importLibrary("places");
        const { places } = await Place.searchByText({
          textQuery: q,
          fields: ["displayName", "formattedAddress", "location"],
          locationBias: { lat: near[0], lng: near[1] },
          maxResultCount: 6,
        });
        if (places.length)
          return places.map((p: { displayName: string; formattedAddress: string; location: { lat(): number; lng(): number } }) => ({
            name: clean(p.displayName),
            sub: clean(p.formattedAddress),
            at: [p.location.lat(), p.location.lng()] as LatLng,
          }));
      }
    } catch {}
  }
  return geocode(q);
}

const LAND = ["street_address", "route", "premise", "point_of_interest", "establishment", "park", "intersection", "neighborhood"];
/** true on land with a street or place, false on water/empty land, null when it can't be checked. */
export async function onLand([lat, lng]: LatLng): Promise<boolean | null> {
  if (!MAPS_KEY) return null;
  const google = await loadMaps();
  if (!google) return null;
  try {
    const { results } = await new google.maps.Geocoder().geocode({ location: { lat, lng } });
    return results.some((r: { types: string[] }) => r.types.some((t) => LAND.includes(t)));
  } catch (e) {
    return (e as { code?: string })?.code === "ZERO_RESULTS" ? false : null;
  }
}
