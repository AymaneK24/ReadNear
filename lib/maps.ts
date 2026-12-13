"use client";
/*
 * The map: MapLibre GL with OpenFreeMap tiles (free, no account, no key, no daily quota;
 * OpenStreetMap data). Loaded on demand so pages without a map don't download it.
 */
import type { Map as MLMap, MapOptions } from "maplibre-gl";

export type { MLMap };
export const STYLE = {
  light: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

/**
 * Zoom levels: the app keeps Google-style zoom numbers (256 px tiles); MapLibre's are one lower
 * for the same scale (512 px tiles).
 */
export const toML = (z: number) => z - 1;
export const fromML = (z: number) => z + 1;

let lib: Promise<typeof import("maplibre-gl") | null> | null = null;
function load() {
  return (lib ||= import("maplibre-gl").then((m) => (m.default ?? m) as typeof import("maplibre-gl")).catch(() => null));
}

/** A map in `el`, centred on `at` ([lat, lng]); null when the browser can't draw it (no WebGL). */
export async function createMap(el: HTMLElement, at: [number, number], zoom: number, dark: boolean, extra?: Partial<MapOptions>): Promise<MLMap | null> {
  const ml = await load();
  if (!ml) return null;
  try {
    const map = new ml.Map({
      container: el,
      style: dark ? STYLE.dark : STYLE.light,
      center: [at[1], at[0]],
      zoom: toML(zoom),
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      ...extra,
    });
    // Credits (required by OpenStreetMap) start folded into the small ⓘ button.
    map.once("load", () => el.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
    return map;
  } catch {
    return null; // WebGL unavailable
  }
}

/** The prototype's drawn street grid (used when there is no Maps key). */
export function streetsSVG(v: [number, number], z: number, w: number, h: number, f: [number, number]) {
  if (z < 12) return "";
  const k = 2 ** (z - 15), g = 96 * k, s = (256 * 2 ** z) / 360, c = Math.cos((v[0] * Math.PI) / 180);
  const cx = v[1] * s, cy = (-v[0] * s) / c, X = (wx: number) => wx - cx + f[0], Y = (wy: number) => wy - cy + f[1], sw = Math.min(k, 1.4);
  const x0 = Math.floor((cx - f[0]) / g) - 1, x1 = Math.ceil((cx - f[0] + w) / g) + 1, y0 = Math.floor((cy - f[1]) / g) - 1, y1 = Math.ceil((cy - f[1] + h) / g) + 1;
  let o = "";
  for (let ix = x0; ix <= x1; ix++)
    for (let iy = y0; iy <= y1; iy++) {
      const hsh = Math.abs((ix * 73856093) ^ (iy * 19349663)) % 13;
      if (hsh === 0) o += `<rect x="${X(ix * g) + 8}" y="${Y(iy * g) + 8}" width="${g - 16}" height="${g - 16}" rx="10" style="fill:var(--park)"/>`;
      if (hsh === 5 && iy % 7 === 0) o += `<rect x="${X(ix * g)}" y="${Y(iy * g) + 6}" width="${g}" height="${g * 0.5}" style="fill:var(--water)"/>`;
    }
  for (let ix = x0; ix <= x1; ix++) {
    const ww = (ix % 3 ? 6 : 12) * sw;
    o += `<rect x="${X(ix * g) - ww / 2}" y="0" width="${ww}" height="${h}" style="fill:var(--road)"/>`;
  }
  for (let iy = y0; iy <= y1; iy++) {
    const ww = (iy % 4 ? 5 : 11) * sw;
    o += `<rect x="0" y="${Y(iy * g) - ww / 2}" width="${w}" height="${ww}" style="fill:var(--road)"/>`;
  }
  return o;
}
