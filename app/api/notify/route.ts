import { SendEmailCommand } from "@aws-sdk/client-sesv2";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { sesClient } from "@/lib/server/aws";
import { unauthorized, userFromRequest } from "@/lib/server/user";

const EVENTS = {
  asked: (who: string, book: string, kind: string) => [`${who} wants to ${kind} ${book}`, `${who} asked to ${kind} “${book}” on BookHop.`],
  accepted: (who: string, book: string) => [`${who} accepted your request`, `${who} accepted your request for “${book}”. Agree on a public place in the chat.`],
  declined: (who: string, book: string) => [`Request for ${book} declined`, `${who} declined the request for “${book}”.`],
  on_the_way: (who: string, book: string) => [`${who} is on the way`, `${who} is on the way to get “${book}”.`],
  done: (who: string, book: string) => [`Swap done: ${book}`, `${who} marked the swap for “${book}” as done. Enjoy your reading!`],
  message: (who: string, book: string) => [`New message from ${who}`, `${who} sent you a message about “${book}”.`],
} as const;
type Event = keyof typeof EVENTS;

/**
 * Emails the other person about a request (Amazon SES). Runs as the signed-in user, so they can
 * only notify about requests they are part of, and only for something that just happened.
 * Does nothing when NOTIFY_FROM_EMAIL is not set.
 */
export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  const { requestId, event } = (await req.json().catch(() => ({}))) as { requestId?: number; event?: Event };
  if (!requestId || !event || !(event in EVENTS)) return Response.json({ error: "Bad request" }, { status: 400 });
  const from = process.env.NOTIFY_FROM_EMAIL;
  if (!from) return Response.json({ sent: false, reason: "email not configured" });

  const { data: r } = await user.db.from("requests").select("*, book:books!requests_book_id_fkey(title)").eq("id", requestId).maybeSingle();
  if (!r) return Response.json({ error: "Not found" }, { status: 404 });

  // Only for what just happened: the current status, or a message this user just sent.
  if (event === "message") {
    const { data: last } = await user.db.from("messages").select("sender_id, created_at").eq("request_id", requestId).order("id", { ascending: false }).limit(1).maybeSingle();
    if (!last || last.sender_id !== user.id || Date.now() - new Date(last.created_at).getTime() > 60_000) return Response.json({ sent: false });
  } else if (r.status !== event || Date.now() - new Date(r.updated_at).getTime() > 60_000) {
    return Response.json({ sent: false });
  }

  const to = user.id === r.requester_id ? r.owner_id : r.requester_id;
  const { data: sender } = await user.db.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
  const admin = createServerAdmin({ baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth` });
  const { data: recipient } = await admin.getUser({ id: to });
  const email = (recipient as { email?: string } | null)?.email;
  if (!email || email.endsWith("@demo.bookhop.app")) return Response.json({ sent: false });

  const who = sender?.display_name?.split(" ")[0] || "A reader";
  const book = (r.book as { title: string } | null)?.title || "a book";
  const [subject, text] = EVENTS[event](who, book, r.kind);
  const link = `${process.env.APP_URL || new URL(req.url).origin}/requests/${requestId}`;
  try {
    await sesClient().send(
      new SendEmailCommand({
        FromEmailAddress: `BookHop <${from}>`,
        Destination: { ToAddresses: [email] },
        Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: `${text}\n\nOpen the request: ${link}\n\n– BookHop` } } } },
      }),
    );
    return Response.json({ sent: true });
  } catch (e) {
    console.error("notify: SES send failed", (e as Error).name);
    return Response.json({ sent: false }, { status: 502 });
  }
}
