"use client";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { useExplore } from "@/components/explore/ExploreState";
import { useToast } from "@/components/shell/Toast";
import { Cover, Empty, Navbar } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { backend } from "@/lib/backend";
import { dirUrl, gap, travelMode, trip, type LatLng } from "@/lib/geo";
import { notify, type NotifyEvent } from "@/lib/notify";
import { REQUEST_STEP, type Book, type Message, type Place, type Request } from "@/lib/types";

type Full = Request & { book: Book; give: Book | null };
type Other = { id: string; display_name: string; photo: string | null; spot_name: string | null; spot_lat: number | null; spot_lng: number | null };

/** One request: steps (asked, accepted, on the way, done), actions for each side, chat and directions. */
export default function RequestPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { userId, center, setStatus, reloadRequests, shelf } = useApp();
  const ex = useExplore();
  const [r, setR] = useState<Full | null | undefined>(undefined);
  const [other, setOther] = useState<Other | null>(null);
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const screen = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const b = backend();
    const { data } = await b
      .from("requests")
      .select("*, book:books!requests_book_id_fkey(*), give:books!requests_give_book_id_fkey(*)")
      .eq("id", Number(id))
      .maybeSingle();
    if (!data) return setR(null);
    setR(data as unknown as Full);
    const oid = data.requester_id === userId ? data.owner_id : data.requester_id;
    const [{ data: p }, { data: m }] = await Promise.all([
      b.from("profiles").select("id, display_name, photo, spot_name, spot_lat, spot_lng").eq("id", oid).maybeSingle(),
      b.from("messages").select("*").eq("request_id", Number(id)).order("id"),
    ]);
    setOther(p as Other);
    setMsgs((old) => {
      if (m && m.length !== old.length) setTimeout(() => screen.current?.scrollTo({ top: screen.current.scrollHeight, behavior: "smooth" }), 50);
      return (m || []) as Message[];
    });
  }, [id, userId]);

  // Chat has no live connection on this backend, so it refreshes every few seconds.
  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);

  // When a swap is done, the borrower's shelf updates once (the owner's updates when they hand it over).
  useEffect(() => {
    if (!r || r.status !== "done" || r.requester_id !== userId || r.requester_shelf_applied) return;
    (async () => {
      if (r.give_book_id && shelf.has(r.give_book_id)) await setStatus(r.give_book_id, null);
      await setStatus(r.book_id, r.kind === "exchange" ? "finished" : "reading");
      await backend().from("requests").update({ requester_shelf_applied: true }).eq("id", r.id);
    })();
  }, [r, userId, shelf, setStatus]);

  if (r === undefined) return <div className="screen pushed" />;
  if (r === null)
    return (
      <div className="screen pushed">
        <Navbar back="Requests" href="/requests" />
        <Empty>This request is not available.</Empty>
      </div>
    );

  const incoming = r.owner_id === userId;
  const name = other?.display_name.split(" ")[0] || "the reader";
  const there: LatLng | null = other?.spot_lat != null && other?.spot_lng != null ? [other.spot_lat, other.spot_lng] : null;
  const km = there ? gap(center, there) : 0;
  const step = REQUEST_STEP[r.status];

  async function move(status: Request["status"], event: NotifyEvent) {
    const { data, error } = await backend().from("requests").update({ status }).eq("id", r!.id).eq("status", r!.status).select("id");
    if (error || !data?.length) {
      toast("That step is not possible now.");
      return load();
    }
    notify(r!.id, event);
    if (status === "done" && incoming) {
      // Owner handed the book over: it leaves their shelf; in an exchange they get the other book.
      await setStatus(r!.book_id, null);
      if (r!.give_book_id) await setStatus(r!.give_book_id, "finished");
    }
    reloadRequests();
    load();
  }

  function goGet() {
    move("on_the_way", "on_the_way");
    if (there && other) {
      const place: Place = { kind: "reader", id: other.id, name: other.display_name, photo: other.photo, spot_name: other.spot_name, lat: there[0], lng: there[1], km, book_count: 0, verified: false };
      ex.setLarge(false);
      ex.setRoute(place);
      router.push("/explore");
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    const { error } = await backend().from("messages").insert({ request_id: r!.id, sender_id: userId, body: t.slice(0, 1000) });
    if (error) return toast("Message not sent. Try again.");
    notify(r!.id, "message");
    load();
  }

  let act: React.ReactNode = null;
  if (r.status === "asked")
    act = incoming ? (
      <div className="pad" style={{ display: "flex", gap: 10, marginTop: 16 }}>
        <button className="btn tinted" onClick={() => move("declined", "declined")}>Decline</button>
        <button className="btn" onClick={() => move("accepted", "accepted")}>Accept</button>
      </div>
    ) : (
      <p className="secsub" style={{ marginTop: 14 }}>Waiting for {name} to answer…</p>
    );
  else if (r.status === "accepted")
    act = incoming ? (
      <div className="pad" style={{ marginTop: 16 }}>
        <button className="btn" onClick={() => move("done", "done")}>I handed over the book</button>
      </div>
    ) : (
      <div className="pad" style={{ marginTop: 16 }}>
        <button className="btn" onClick={goGet}>Go and get it</button>
      </div>
    );
  else if (r.status === "on_the_way")
    act = (
      <>
        <div className="caps">
          {there ? trip(km) : ""}
          {other?.spot_name ? ` · ${other.spot_name}` : ""}
        </div>
        <div className="pad" style={{ display: "grid", gap: 10 }}>
          {there && (
            <a className="btn tinted" href={dirUrl(center, there, km)} target="_blank" rel="noopener noreferrer">
              {travelMode(km) === "walking" ? "Walking" : "Driving"} directions
            </a>
          )}
          {incoming ? (
            <p className="secsub">{name} is on the way.</p>
          ) : (
            <button className="btn" onClick={() => move("done", "done")}>
              {r.kind === "exchange" ? "We swapped books" : "I got the book"}
            </button>
          )}
        </div>
      </>
    );
  else if (r.status === "done") act = <Empty>Done. Enjoy your reading!</Empty>;
  else act = <Empty>Request declined.</Empty>;

  return (
    <>
      <div className="screen pushed" ref={screen} style={{ paddingBottom: "calc(var(--bottom) + 80px)" }}>
        <Navbar back="Requests" href="/requests" title={other?.display_name.split(" ")[0] || ""} />
        <div className="group" style={{ marginTop: 8 }}>
          <div className="row">
            <Cover book={r.book} cls="s" />
            <span className="grow">
              <span className="t" style={{ display: "block" }}>{r.book.title}</span>
              <span className="s" style={{ display: "block" }}>
                {r.kind === "borrow" ? "Borrow" : "Exchange"} {incoming ? "request from" : "with"} {name}
                {r.give ? ` · ${incoming ? "they give" : "you give"} ${r.give.title}` : ""}
              </span>
            </span>
          </div>
        </div>
        <div className="steps">
          {["Asked", "Accepted", "On the way", "Done"].map((l, n) => (
            <span key={l} className={n < step ? "on" : ""}>{l}</span>
          ))}
        </div>
        {act}
        <div className="bubbles">
          {msgs.map((m) => (
            <div key={m.id} className={`bub ${m.sender_id === userId ? "me" : ""}`}>{m.body}</div>
          ))}
        </div>
      </div>
      <form className="composer" onSubmit={send} style={{ position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 6 }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message" autoComplete="off" aria-label="Message" maxLength={1000} />
        <button aria-label="Send">
          <Icon name="up" size={18} w={2.6} />
        </button>
      </form>
    </>
  );
}
