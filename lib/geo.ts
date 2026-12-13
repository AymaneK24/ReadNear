/** Distance helpers from the prototype. Every distance is between meeting spots, never live GPS. */
export type LatLng = [number, number];

export const CITIES: Record<string, LatLng> = { Marrakesh: [31.6295, -7.989] };
export const DEFAULT_CENTER: LatLng = CITIES.Marrakesh;

export function gap(a: LatLng, b: LatLng) {
  return Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * Math.cos((b[0] * Math.PI) / 180));
}
export const fmtKm = (k: number) => (k < 1 ? Math.round(k * 100) * 10 + " m" : k < 50 ? k.toFixed(1) + " km" : Math.round(k) + " km");
export const mins = (k: number) => Math.max(2, Math.round(k * 13));
export const travelMode = (k: number) => (k <= 3 ? "walking" : "driving");
export const dirUrl = (from: LatLng, to: LatLng, k: number) =>
  `https://www.google.com/maps/dir/?api=1&origin=${from.join(",")}&destination=${to.join(",")}&travelmode=${travelMode(k)}`;
export const trip = (k: number) => (travelMode(k) === "walking" ? `About ${mins(k)} min walk · ${fmtKm(k)}` : `${fmtKm(k)} away · too far to walk`);
export const count = (n: number) => n + (n === 1 ? " book" : " books");
