"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { useSheet } from "@/components/shell/Sheets";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/ui/Icon";
import { type G, loadMaps, MAPS_KEY, streetsSVG } from "@/lib/gmaps";
import { fmtKm, gap, type LatLng } from "@/lib/geo";
import { findPlaces, type Hit, onLand } from "@/lib/places";

/**
 * Choose the public meeting spot by search (never GPS). Drag the mini map to fine-tune.
 * Saved on the profile as a name + coordinates that other readers can see.
 */
export function SpotSheet({ onSaved }: { onSaved?: (at: LatLng) => void }) {
  const { center, spot, saveProfile } = useApp();
  const sheet = useSheet();
  const toast = useToast();
  const start = useRef<LatLng>(spot?.at || center);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [pick, setPick] = useState<number | null>(null);
  const [name, setName] = useState(spot?.name || "");
  const at = useRef<LatLng>(start.current);
  const fromSearch = useRef(!!spot);
  const mini = useRef<G | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);

  const drawMock = () => {
    const b = box.current;
    if (!b || !svg.current || mini.current) return;
    svg.current.innerHTML = streetsSVG(at.current, 16, b.clientWidth, b.clientHeight, [b.clientWidth / 2, b.clientHeight / 2]);
  };

  // Mini map: Google when available, else the drawn map with drag.
  useEffect(() => {
    let live = true;
    drawMock();
    if (MAPS_KEY)
      loadMaps().then((google) => {
        if (!live || !google || !mapEl.current) return;
        const m = new google.maps.Map(mapEl.current, {
          center: { lat: at.current[0], lng: at.current[1] },
          zoom: 16,
          disableDefaultUI: true,
          gestureHandling: "greedy",
          clickableIcons: false,
        });
        m.addListener("dragend", () => {
          const c = m.getCenter();
          at.current = [c.lat(), c.lng()];
          fromSearch.current = false;
        });
        mini.current = m;
        if (svg.current) svg.current.innerHTML = "";
      });
    return () => {
      live = false;
      mini.current = null;
    };
  }, []);

  // Search as you type.
  useEffect(() => {
    const v = q.trim();
    if (v.length < 3) {
      setHits([]);
      setErr("");
      return;
    }
    let live = true;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const h = await findPlaces(v, start.current);
        if (live) {
          setHits(h);
          setErr("");
        }
      } catch {
        if (live) {
          setHits([]);
          setErr("Search failed. Check your connection.");
        }
      }
      if (live) {
        setBusy(false);
        setPick(null);
      }
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  const drag = useRef<{ x: number; y: number; a: LatLng } | null>(null);

  async function save() {
    const label = name || "My spot";
    if (!fromSearch.current) {
      const land = await onLand(at.current);
      if (land === false) return toast("That looks like water or empty land. Search a café or park.");
    }
    const ok = await saveProfile({ spot_name: label.slice(0, 120), spot_lat: at.current[0], spot_lng: at.current[1] });
    if (!ok) return toast("Could not save your spot. Try again.");
    sheet.close();
    onSaved?.(at.current);
    toast("You now appear at " + label);
  }

  return (
    <>
      <div className="grabber" />
      <div className="snav">
        <button className="l" onClick={sheet.close}>Cancel</button>
        <span className="c">Your meeting spot</span>
        <button className="r" onClick={save}>Done</button>
      </div>
      <div className="sbody">
        <label className="search" style={{ marginTop: 4 }}>
          <Icon name="search" size={17} />
          <input type="search" placeholder="Search a café, park or library" autoComplete="off" aria-label="Search a place" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div>
          {busy ? (
            <p className="foot">Searching…</p>
          ) : err ? (
            <p className="foot">{err}</p>
          ) : hits.length ? (
            <>
              <div className="caps">Public places</div>
              <div className="group" style={{ ["--inset" as string]: "64px" }}>
                {hits.map((h, n) => (
                  <button
                    key={n}
                    className={`row ${pick === n ? "on" : ""}`}
                    onClick={() => {
                      setPick(n);
                      setName(h.name);
                      at.current = [...h.at];
                      fromSearch.current = true;
                      if (mini.current) mini.current.setCenter({ lat: h.at[0], lng: h.at[1] });
                      else drawMock();
                    }}
                  >
                    <span className="placeic">
                      <Icon name="pin" size={20} />
                    </span>
                    <span className="grow">
                      <span className="t ell" style={{ display: "block" }}>{h.name}</span>
                      <span className="s" style={{ display: "block" }}>{h.sub}</span>
                    </span>
                    <span className="small">{fmtKm(gap(h.at, start.current))}</span>
                  </button>
                ))}
              </div>
            </>
          ) : q.trim().length > 2 ? (
            <p className="foot">No place found.</p>
          ) : null}
        </div>
        <p className="foot">Others see this spot, never your live location. Choose a public place, not your home.</p>
        <div
          className="mini"
          ref={box}
          onPointerDown={(e) => {
            if (mini.current) return;
            drag.current = { x: e.clientX, y: e.clientY, a: [...at.current] as LatLng };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const s = (256 * 2 ** 16) / 360;
            at.current = [d.a[0] + ((e.clientY - d.y) * Math.cos((d.a[0] * Math.PI) / 180)) / s, d.a[1] - (e.clientX - d.x) / s];
            fromSearch.current = false;
            drawMock();
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <div id="minimap" ref={mapEl} />
          <svg id="ministreets" ref={svg} />
          <span className="cpin" />
        </div>
        <p className="small" style={{ textAlign: "center", marginTop: 8 }}>Drag the map to fine-tune</p>
      </div>
      <div className="sfoot">
        <button className="btn" onClick={save}>{name ? "Appear at " + name : "Appear here"}</button>
      </div>
    </>
  );
}
