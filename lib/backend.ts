"use client";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import type { Database } from "./db.types";

let client: ReturnType<typeof createClient<Database>> | undefined;

/**
 * The browser's backend client (sign-in + data). Call only from effects or event handlers.
 * sessionStore "cookie" keeps a deployed (token-mode) session where our own API routes
 * can also read it; locally the backend's cookie is used either way.
 */
export function backend() {
  if (!client) {
    client = createClient<Database>(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, {
      auth: { sessionStore: "cookie" },
    });
  }
  return client;
}

/** fetch() to our own API routes, carrying the user's JWT so the server acts as them (RLS applies). */
export async function api(path: string, init: RequestInit = {}) {
  const { data } = await backend().auth.getSession();
  const token = (data?.session as { access_token?: string } | null)?.access_token;
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(path, { ...init, headers });
}

/** A plain sentence for a backend error, never the raw message. */
export function errorText(e: { code?: string; status?: number; message?: string } | null | undefined): string {
  if (!e) return "";
  if (e.status === 0) return "Can’t reach the server. Check your connection.";
  switch (e.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "Wrong email or password";
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "That email already has an account. Sign in instead.";
    case "PASSWORD_TOO_SHORT":
      return "Password needs 8 characters";
    case "INVALID_EMAIL":
      return "Enter a valid email";
    default:
      return "Something went wrong. Try again.";
  }
}
