// End-to-end check of BookHop's data rules and API routes against the LOCAL stack (or preview).
// Creates two throwaway users (printed), checks RLS and the request flow, then prints their emails
// so they can be deleted:  aws amplifygen3 local backend user delete --email <email> --yes
// Run: AMPLIFY_BACKEND_URL=http://localhost:3001 AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local \
//      CHECK_PASSWORD="$(openssl rand -base64 18)" APP=http://localhost:3000 node scripts/check-app.mjs
import { createClientFromEnv } from "@aws-amplifygen3/backend-client-js";

const password = process.env.CHECK_PASSWORD;
const APP = process.env.APP || "http://localhost:3000";
let failed = 0;
const ok = (cond, label) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
  if (!cond) failed++;
};

async function user(tag) {
  const db = createClientFromEnv();
  const email = `check-${tag}-${Date.now()}@example.com`;
  console.log("test user:", email);
  const s = await db.auth.signUp.email({ email, password, name: tag });
  if (s.error) throw new Error(s.error.message);
  const { data } = await db.auth.getSession();
  return { db, id: data.session.user.id, token: data.session.access_token, email };
}

const a = await user("a");
const b = await user("b");
try {
  // Onboarding: under-18 is refused by the database.
  const young = await a.db.from("profiles_private").insert({ id: a.id, first_name: "A", last_name: "Test", date_of_birth: "2015-01-01" });
  ok(!!young.error, "under-18 date of birth is refused");
  for (const u of [a, b]) {
    const p = await u.db.from("profiles_private").insert({ id: u.id, first_name: "T", last_name: u === a ? "A" : "B", date_of_birth: "1990-05-05", face_checked_at: new Date().toISOString() });
    ok(!p.error, `private details saved (${u === a ? "A" : "B"})`);
    const q = await u.db.from("profiles").insert({ id: u.id, display_name: `Tester ${u === a ? "A" : "B"}`, verified: true, onboarded: true, interests: ["Classics", "Science"], spot_name: "Café Test", ...(u === a ? { spot_lat: 31.63, spot_lng: -7.99 } : { spot_lat: 48.8566, spot_lng: 2.3522 }) });
    ok(!q.error, `public profile saved (${u === a ? "A" : "B"})`);
  }
  // Privacy.
  const peek = await b.db.from("profiles_private").select("*").eq("id", a.id);
  ok(peek.data?.length === 0, "B cannot read A's private details (DOB, legal name)");
  const pub = await b.db.from("profiles").select("display_name, spot_name").eq("id", a.id);
  ok(pub.data?.[0]?.spot_name === "Café Test", "B sees A's public profile and meeting spot");
  const hijack = await b.db.from("profiles").update({ display_name: "hacked" }).eq("id", a.id).select();
  ok(hijack.data?.length === 0, "B cannot edit A's profile");
  const anon = await createClientFromEnv().from("profiles").select("id");
  ok(!anon.data?.length, "signed-out visitors see no profiles");

  // Shelf visibility (A adds two books of its own; the catalogue may be empty).
  const tag = Date.now();
  const titles = [`Check Classic ${tag}`, `Check Plan ${tag}`];
  const ins = await a.db.from("books").insert([{ title: titles[0], author: "Tester", category: "Classics" }, { title: titles[1], author: "Tester", category: "Science" }]).select("id, title");
  ok(!ins.error, "a reader can add books to the catalogue");
  const book = ins.data;
  console.log("test books:", titles.join(", "));
  await a.db.from("shelf").insert([{ owner_id: a.id, book_id: book[0].id, status: "finished" }, { owner_id: a.id, book_id: book[1].id, status: "will" }]);
  const seen = await b.db.from("shelf").select("status").eq("owner_id", a.id);
  ok(seen.data?.length === 1 && seen.data[0].status === "finished", "others see only Finished/Reading shelf rows");

  // Nearby, measured between meeting spots (A in Marrakesh, B in Paris).
  const near5 = await b.db.rpc("nearby", { radius_km: 5 });
  ok(!near5.data?.some((p) => p.id === a.id), "nearby(5 km) leaves out a reader 1,900 km away");
  const far = await b.db.rpc("nearby", { radius_km: 20000 });
  ok(far.data?.some((p) => p.id === a.id), "a larger distance includes them");
  const nb = await b.db.rpc("nearby_books", { radius_km: 20000, categories: ["Classics"] });
  ok(nb.data?.some((x) => x.title === titles[0]) && nb.data.every((x) => x.category === "Classics"), "nearby_books finds finished books and filters by interest");
  ok(!nb.data?.some((x) => x.title === titles[1]), "nearby_books never shows a 'Will have' book");

  // Nobody can follow themselves or ask themselves for a book.
  ok(!!(await a.db.from("follows").insert({ follower_id: a.id, followee_id: a.id })).error, "you cannot follow yourself");
  ok(!!(await a.db.from("requests").insert({ requester_id: a.id, owner_id: a.id, book_id: book[0].id, kind: "borrow" })).error, "you cannot ask yourself for a book");

  // Request flow: B asks A, wrong-side steps are refused.
  const r = await b.db.from("requests").insert({ requester_id: b.id, owner_id: a.id, book_id: book[0].id, kind: "borrow" }).select("id").single();
  ok(!r.error, "B can ask A for a book on A's public shelf");
  const bad = await b.db.from("requests").insert({ requester_id: b.id, owner_id: a.id, book_id: book[1].id, kind: "borrow" });
  ok(!!bad.error, "B cannot ask for a book A only plans to have");
  const id = r.data.id;
  const selfAccept = await b.db.from("requests").update({ status: "accepted" }).eq("id", id).select();
  ok(!!selfAccept.error || !selfAccept.data?.length, "requester cannot accept their own request");
  ok(!(await a.db.from("requests").update({ status: "accepted" }).eq("id", id).select()).error, "owner accepts");
  ok(!(await b.db.from("requests").update({ status: "on_the_way" }).eq("id", id).select()).error, "requester is on the way");
  ok(!(await b.db.from("requests").update({ status: "done" }).eq("id", id).select()).error, "requester marks done");
  const swap = await a.db.from("requests").update({ book_id: book[1].id }).eq("id", id).select();
  ok(!!swap.error, "nobody can change the book of a request");

  // Chat is private to the two people.
  ok(!(await b.db.from("messages").insert({ request_id: id, sender_id: b.id, body: "See you at the café" })).error, "B sends a chat message");
  const c = await user("c");
  const spy = await c.db.from("messages").select("*").eq("request_id", id);
  const spyReq = await c.db.from("requests").select("*").eq("id", id);
  ok(spy.data?.length === 0 && spyReq.data?.length === 0, "a third user sees neither the request nor its chat");

  // Drafts are private.
  const art = await a.db.from("articles").insert({ author_id: a.id, title: "Secret draft", html: "<p>x</p>" }).select("id").single();
  ok((await b.db.from("articles").select("id").eq("id", art.data.id)).data?.length === 0, "drafts are visible only to their author");

  // Partners: applications stay pending; contact email unreadable.
  const { data: app, error: appErr } = await b.db.from("partners").insert({ kind: "ebooks", name: "Check Books", website: "https://example.com" }).select("id").single();
  ok(!appErr && !(await b.db.from("partner_contacts").insert({ partner_id: app.id, contact_email: "x@example.com" })).error, "anyone can apply as a partner");
  ok(((await b.db.from("partner_contacts").select("contact_email")).data || []).length === 0, "applicants cannot read contact emails back (admins only)");
  ok(!(await b.db.from("partners").update({ status: "approved" }).eq("id", app.id).select("id")).data?.length, "a non-admin cannot approve an application");
  ok(!!(await b.db.from("partners").insert({ kind: "ebooks", name: "Sneaky", website: "https://example.com", status: "approved" })).error, "an application cannot approve itself");
  ok(!!(await b.db.from("partners").select("contact_email").limit(1)).error, "partner contact emails are not readable");

  // API routes act as the user.
  const noauth = await fetch(`${APP}/api/assistant`, { method: "POST", body: "{}" });
  ok(noauth.status === 401, "assistant refuses signed-out calls");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const fd = new FormData();
  fd.append("file", new File([png], "x.png", { type: "image/png" }));
  const up = await fetch(`${APP}/api/upload`, { method: "POST", body: fd, headers: { Authorization: `Bearer ${a.token}` } });
  const upj = await up.json().catch(() => ({}));
  ok(up.ok && /^media\//.test(upj.key || ""), `photo upload to S3 (${up.status})`);
  if (upj.key) {
    const m = await fetch(`${APP}/api/media/${upj.key}`, { redirect: "manual" });
    ok(m.status === 302 && /X-Amz-Signature/.test(m.headers.get("location") || ""), "photo served through a presigned link");
    const img = await fetch(m.headers.get("location"));
    ok(img.ok && (await img.arrayBuffer()).byteLength === png.length, "S3 returns the same image");
    console.log("uploaded test object:", upj.key);
  }
  const ai = await fetch(`${APP}/api/assistant`, {
    method: "POST",
    headers: { Authorization: `Bearer ${a.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ radius: 5, messages: [{ role: "user", content: "Classics books near me?" }] }),
  });
  const aij = await ai.json().catch(() => ({}));
  console.log(`INFO  assistant answered ${ai.status}: ${(aij.text || aij.error || "").slice(0, 160)}`);
  console.log("test user:", c.email);
} finally {
  console.log(failed ? `\n${failed} check(s) FAILED` : "\nALL CHECKS PASSED");
  process.exitCode = failed ? 1 : 0;
}
