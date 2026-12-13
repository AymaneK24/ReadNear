/** Deterministic colours for covers and initials, as in the prototype. */
const COLORS = ["#294246", "#E8694A", "#8DAF8B", "#452F29", "#6A4B8F", "#655150"];
export const color = (s: string) => COLORS[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const when = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const plain = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
export const readMins = (html: string) => Math.max(1, Math.round(plain(html).split(/\s+/).filter(Boolean).length / 220));
export const safeUrl = (v: string): string | null => {
  v = String(v || "").trim();
  if (!v) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : "https://" + v);
    return u.hostname.includes(".") && /^https?:$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};
