/** Shapes the assistant route returns and the assistant sheet renders (cards are buttons). */
export type Lang = "en-US" | "fr-FR" | "ar-MA";
export const LANGS: { id: Lang; label: string }[] = [
  { id: "en-US", label: "English" },
  { id: "fr-FR", label: "Français" },
  { id: "ar-MA", label: "العربية" },
];

export type BookCard = {
  type: "book";
  book_id: number;
  title: string;
  author: string;
  cover_url: string | null;
  holder_kind?: string;
  holder_id?: string;
  holder_name?: string;
  km?: number;
};
export type PersonCard = { type: "person"; id: string; name: string };
export type RequestCard = { type: "request"; request_id: number; line: string };
/** A real book (checked on Open Library) that nobody near the user has yet: tap to save it to Want to read. */
export type IdeaCard = { type: "idea"; title: string; author: string; cover_url: string | null; ol_key: string | null; year: number | null; subject: string[] };
export type Card = BookCard | PersonCard | RequestCard | IdeaCard;

/** A request answer waiting for the user's tap: the server never applies it. */
export type ConfirmAction = { type: "respond"; request_id: number; decision: "accepted" | "declined"; label: string; summary: string };

export type AssistantReply = { text: string; cards: Card[]; actions: ConfirmAction[]; basic?: boolean };

/** The first two sentences (chat shows a short version; the book page keeps the full text). */
export function twoSentences(s: string, max = 320): string {
  const flat = s.replace(/\s+/g, " ").trim();
  const out = flat.split(/(?<=[.!?؟])\s+/).slice(0, 2).join(" ");
  return out.length > max ? out.slice(0, max).replace(/\s+\S*$/, "") + "…" : out;
}
