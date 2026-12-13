"use client";
/* Loads the Google Maps JavaScript API once (key from NEXT_PUBLIC_GOOGLE_MAPS_KEY). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type G = any;
declare global {
  interface Window {
    google?: G;
    __bookhopMapsReady?: () => void;
    gm_authFailure?: () => void;
  }
}

export const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || "";
let loading: Promise<G | null> | null = null;
const failListeners = new Set<() => void>();
export const onMapsAuthFailure = (f: () => void) => (failListeners.add(f), () => failListeners.delete(f));

export function loadMaps(): Promise<G | null> {
  if (!MAPS_KEY) return Promise.resolve(null);
  if (loading) return loading;
  loading = new Promise((resolve) => {
    window.__bookhopMapsReady = () => resolve(window.google);
    window.gm_authFailure = () => {
      failListeners.forEach((f) => f());
      resolve(null);
    };
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&callback=__bookhopMapsReady&loading=async&libraries=places`;
    s.async = true;
    s.onerror = () => resolve(null);
    document.head.append(s);
  });
  return loading;
}

export const DARKMAP = [
  { elementType: "geometry", stylers: [{ color: "#24221f" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#a39c94" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#121110" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#3a3733" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#1e2e33" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#24312f" }] },
];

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
