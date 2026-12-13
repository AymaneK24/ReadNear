import type { Tables } from "./db.types";

export type Profile = Omit<Tables<"profiles">, "links"> & { links: Record<string, string> };
export type PrivateProfile = Tables<"profiles_private">;
export type Book = Tables<"books">;
export type ShelfStatus = "finished" | "reading" | "will" | "interested";
export type Request = Tables<"requests">;
export type Message = Tables<"messages">;
export type Article = Tables<"articles">;
export type Partner = Omit<Tables<"partners">, "contact_email">;

/** A row from the nearby() function: a reader or a partner library. */
export type Place = {
  kind: "reader" | "library";
  id: string;
  name: string;
  photo: string | null;
  spot_name: string | null;
  lat: number;
  lng: number;
  km: number;
  book_count: number;
  verified: boolean;
};

export const STATUS: Record<ShelfStatus, { tab: string; label: string; head: string }> = {
  finished: { tab: "Finished", label: "I have it, finished", head: "Visible to readers near you" },
  reading: { tab: "Reading", label: "I have it, reading now", head: "Shown as reading" },
  will: { tab: "Will have", label: "I will have it", head: "Only you can see these" },
  interested: { tab: "Interested", label: "Interested, I don’t have it", head: "Only you can see these" },
};

export const REQUEST_STEP: Record<string, number> = { asked: 1, declined: 1, accepted: 2, on_the_way: 3, done: 4 };
export const REQUEST_LABEL: Record<string, string> = {
  asked: "Pending",
  accepted: "Accepted",
  on_the_way: "On the way",
  done: "Done",
  declined: "Declined",
};
