"use client";
import { createClient } from "@aws-amplifygen3/backend-client-js";

let client: ReturnType<typeof createClient<any>> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The browser's backend client (sign-in + data). Call only from effects or event handlers. */
export function backend() {
  if (!client) {
    client = createClient(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!);
  }
  return client;
}
