import "server-only";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import type { Database } from "@/lib/db.types";

export type UserClient = ReturnType<typeof createClient<Database>>;

/**
 * The signed-in user behind an API request. The browser sends its JWT (Authorization: Bearer);
 * we query the backend *as that user*, so row-level security applies to everything the route does.
 * The backend validates the token on that first query: an invalid one finds no own row.
 */
export async function userFromRequest(req: Request): Promise<{ id: string; db: UserClient } | null> {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") || "");
  if (!m) return null;
  const jwt = m[1];
  let sub = "";
  try {
    sub = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).sub || "";
  } catch {
    return null;
  }
  const db = createClient<Database>(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, {
    webTokenProvider: () => jwt,
  });
  const { data } = await db.from("profiles").select("id").eq("id", sub).maybeSingle();
  if (!data) {
    // Not onboarded yet: the private row proves the token as well.
    const p = await db.from("profiles_private").select("id").eq("id", sub).maybeSingle();
    if (!p.data) return null;
  }
  return { id: sub, db };
}

export const unauthorized = () => Response.json({ error: "Sign in first." }, { status: 401 });
