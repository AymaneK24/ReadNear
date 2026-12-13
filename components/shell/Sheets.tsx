"use client";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";

/**
 * The prototype's sheet system: one sheet at a time, with a history stack
 * (push / back), a scrim, drag-down to close on the grabber, and the "page" kind
 * that scales the app behind it (iOS page sheet).
 */
export type SheetKind = "page" | "medium" | "tall";
type View = () => React.ReactNode;
type Open = { id: number; kind: SheetKind; hist: View[]; onClose?: () => void; z?: number };

type Api = {
  open: (kind: SheetKind, view: View, opts?: { onClose?: () => void; z?: number }) => void;
  push: (view: View) => void;
  back: () => void;
  close: () => void;
  depth: number;
  kind: SheetKind | null;
};

const Ctx = createContext<Api | null>(null);
export const useSheet = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSheet outside SheetProvider");
  return c;
};

let nextId = 1;

export function SheetProvider({ children }: { children: React.ReactNode }) {
  const [cur, setCur] = useState<Open | null>(null);
  const [leaving, setLeaving] = useState<Open[]>([]);
  const curRef = useRef(cur);
  useEffect(() => {
    curRef.current = cur;
  }, [cur]);

  const close = useCallback(() => {
    const c = curRef.current;
    if (!c) return;
    c.onClose?.();
    window.speechSynthesis?.cancel();
    setCur(null);
    setLeaving((l) => [...l, c]);
    setTimeout(() => setLeaving((l) => l.filter((x) => x.id !== c.id)), 350);
  }, []);

  const open = useCallback<Api["open"]>((kind, view, opts = {}) => {
    curRef.current?.onClose?.();
    setCur({ id: nextId++, kind, hist: [view], onClose: opts.onClose, z: opts.z });
  }, []);

  const push = useCallback((view: View) => setCur((c) => (c ? { ...c, hist: [...c.hist, view] } : c)), []);
  const back = useCallback(() => {
    const c = curRef.current;
    if (c && c.hist.length > 1) setCur({ ...c, hist: c.hist.slice(0, -1) });
    else close();
  }, [close]);

  const api = useMemo<Api>(
    () => ({ open, push, back, close, depth: cur?.hist.length ?? 0, kind: cur?.kind ?? null }),
    [open, push, back, close, cur?.hist.length, cur?.kind],
  );

  return <Ctx.Provider value={api}>{children}<SheetLayer cur={cur} leaving={leaving} close={close} /></Ctx.Provider>;
}

/** Rendered by the provider, which sits inside #app, so scrim and sheets land where the prototype puts them. */
function SheetLayer({ cur, leaving, close }: { cur: Open | null; leaving: Open[]; close: () => void }) {
  // #app gets "paged" while a page sheet is open (the app behind scales down).
  useEffect(() => {
    const app = document.getElementById("app");
    app?.classList.toggle("paged", cur?.kind === "page");
    return () => app?.classList.remove("paged");
  }, [cur?.kind]);

  useEffect(() => {
    if (!cur) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [cur, close]);

  return (
    <>
      <div
        id="scrim"
        className={cur ? `on${cur.kind === "medium" ? " dim" : ""}` : ""}
        style={cur?.z ? { zIndex: cur.z - 1 } : undefined}
        onClick={close}
      />
      <div id="sheets">
        {leaving.map((s) => (
          <SheetEl key={s.id} s={s} open={false} close={close} />
        ))}
        {cur && <SheetEl key={cur.id} s={cur} open close={close} />}
      </div>
    </>
  );
}

function SheetEl({ s, open, close }: { s: Open; open: boolean; close: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!open) return;
    let b = 0;
    const a = requestAnimationFrame(() => (b = requestAnimationFrame(() => setShown(true))));
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
    };
  }, [open]);

  // Scroll the body to the top when a view is pushed or popped.
  const depth = s.hist.length;
  useEffect(() => {
    ref.current?.querySelector(".sbody")?.scrollTo(0, 0);
  }, [depth]);

  const drag = useRef<number | null>(null);
  const onDown = (e: React.PointerEvent) => {
    if (!(e.target as HTMLElement).closest(".grabber") || !ref.current) return;
    drag.current = e.clientY;
    ref.current.style.transition = "none";
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (drag.current == null || !ref.current) return;
    ref.current.style.transform = `translateY(${Math.max(0, e.clientY - drag.current)}px)`;
  };
  const onUp = (e: React.PointerEvent) => {
    if (drag.current == null || !ref.current) return;
    const moved = e.clientY - drag.current;
    drag.current = null;
    ref.current.style.transition = "";
    ref.current.style.transform = "";
    if (moved > 110) close();
  };

  return (
    <section
      ref={ref}
      className={`sheet ${s.kind}${open && shown ? " open" : ""}`}
      role="dialog"
      aria-modal="true"
      style={s.z ? { zIndex: s.z } : undefined}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      {/* Earlier views stay mounted (hidden) so their state survives a push, like an iOS navigation stack. */}
      {s.hist.map((View, i) => (
        <div key={i} style={{ display: i === s.hist.length - 1 ? "contents" : "none" }}>
          <ErrorBoundary compact>
            <View />
          </ErrorBoundary>
        </div>
      ))}
    </section>
  );
}

/** The prototype's backBtn(): shown when the sheet has history, else an empty cell. */
export function SheetBack({ label = "Back" }: { label?: string }) {
  const { depth, back } = useSheet();
  if (depth < 2) return <span />;
  return (
    <button className="l" onClick={back} style={{ display: "flex", alignItems: "center", gap: 2 }}>
      <Icon name="back" size={22} w={2.2} />
      {label}
    </button>
  );
}
