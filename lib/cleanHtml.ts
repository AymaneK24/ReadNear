/**
 * The prototype's cleanHTML allow-list. Runs in the browser (DOMParser) on every article
 * before it is shown and before it is saved, so stored HTML can never inject script.
 * Images may only come from our own media route or be small inline images.
 */
const ALLOWED: Record<string, string[]> = {
  P: [], H2: [], B: [], STRONG: [], I: [], EM: [], BLOCKQUOTE: [], UL: [], OL: [], LI: [], BR: [], IMG: ["src", "alt"],
};
const SRC_OK = /^(\/api\/media\/media\/[A-Za-z0-9/_.-]+|data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+)$/i;

export function cleanHtml(html: string): string {
  if (typeof window === "undefined") return "";
  const doc = new DOMParser().parseFromString(`<div>${html || ""}</div>`, "text/html");
  const box = doc.body.firstElementChild as HTMLElement;
  (function walk(n: Node) {
    [...n.childNodes].forEach((c) => {
      if (c.nodeType === 3) return;
      if (c.nodeType !== 1) return (c as ChildNode).remove();
      const el0 = c as HTMLElement;
      const tag = el0.tagName === "DIV" ? "P" : /^H[1-6]$/.test(el0.tagName) ? "H2" : el0.tagName;
      walk(el0);
      if (!(tag in ALLOWED)) return el0.replaceWith(...el0.childNodes);
      const el = doc.createElement(tag);
      for (const a of ALLOWED[tag]) {
        const v = el0.getAttribute(a);
        if (v != null && (a !== "src" || SRC_OK.test(v))) el.setAttribute(a, v);
      }
      if (tag === "IMG" && !el.getAttribute("src")) return el0.remove();
      el.append(...el0.childNodes);
      el0.replaceWith(el);
    });
  })(box);
  return box.innerHTML.replace(/(<p><br><\/p>)+$/, "");
}

/** URL for a stored media key (cover photos, article images) or an inline image. */
export const mediaUrl = (k: string | null | undefined) => (!k ? "" : k.startsWith("media/") ? `/api/media/${k}` : k);
