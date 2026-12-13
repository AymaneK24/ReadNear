"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { AssistantSheet } from "@/components/assistant/AssistantSheet";
import { useExplore } from "@/components/explore/ExploreState";
import { ReaderSheet } from "@/components/explore/ReaderSheet";
import { SpotSheet } from "@/components/explore/SpotSheet";
import { useSheet } from "@/components/shell/Sheets";
import { Avatar, Chevron, Empty } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { count, dirUrl, fmtKm, travelMode, trip } from "@/lib/geo";
import { MAPS_KEY } from "@/lib/gmaps";
import { geocode, type Hit } from "@/lib/places";
import type { Place } from "@/lib/types";

/** Explore: search bar, map buttons and the draggable "Nearby" sheet (prototype SCREENS.map + xbody). */
export default function ExplorePage() {
  const { radius, setRadius, spot, center } = useApp();
  const ex = useExplore();
  const sheet = useSheet();
  const [placeHits, setPlaceHits] = useState<Hit[]>([]);
  const xsheet = useRef<HTMLElement>(null);
  const asked = useRef(false);

  // First visit without a spot: ask for one, as the prototype does after onboarding.
  useEffect(() => {
    if (!spot && !asked.current) {
      asked.current = true;
      const t = setTimeout(() => sheet.open("tall", () => <SpotSheet />), 300);
      return () => clearTimeout(t);
    }
  }, [spot, sheet]);

  // Typing a city or address also offers to move the map there.
  useEffect(() => {
    const v = ex.q.trim();
    if (v.length < 3) {
      setPlaceHits([]);
      return;
    }
    let live = true;
    const t = setTimeout(() => geocode(v).then((h) => live && setPlaceHits(h.slice(0, 3)), () => {}), 450);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [ex.q]);

  // Drag between the medium and large detents (a tap toggles).
  const drag = useRef<{ y: number; top: number } | null>(null);
  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest("button") || !xsheet.current) return;
      drag.current = { y: e.clientY, top: xsheet.current.offsetTop };
      xsheet.current.classList.add("drag");
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current, s = xsheet.current;
      if (!d || !s) return;
      const H = s.parentElement!.clientHeight;
      s.style.top = Math.max(60, Math.min(H * 0.8, d.top + e.clientY - d.y)) + "px";
    },
    onPointerUp: (e: React.PointerEvent) => {
      const d = drag.current, s = xsheet.current;
      if (!d || !s) return;
      drag.current = null;
      s.classList.remove("drag");
      const moved = e.clientY - d.y;
      const H = s.parentElement!.clientHeight;
      const large = Math.abs(moved) < 6 ? !ex.large : s.offsetTop < H * 0.4;
      s.style.top = "";
      ex.setLarge(large);
    },
  };

  const large = ex.large;
  const next = [5, 50, 100].find((x) => x > radius);
  const r = ex.route;
  const openPlace = (p: Place) => sheet.open("page", () => <ReaderSheet place={p} />);

  return (
    <>
      <div className="xtop">
        <label className="xsearch">
          <Icon name="search" size={20} />
          <input type="search" placeholder="Search books or readers" value={ex.q} onChange={(e) => ex.setQ(e.target.value)} autoComplete="off" aria-label="Search books or readers" />
        </label>
        <button className="xsq" onClick={() => sheet.open("tall", () => <SpotSheet />)} aria-label="Your meeting spot">
          <Icon name="pin" size={24} />
        </button>
      </div>
      {!MAPS_KEY && <div className="mapnote">Simple map: the Google Maps key is not set.</div>}
      <button
        className="mapbtn"
        onClick={() => sheet.open("page", () => <AssistantSheet />)}
        aria-label="Book assistant"
        style={{ bottom: large ? "-100px" : "calc(44% + 68px)", color: "var(--coral)" }}
      >
        <Icon name="sparkle" size={22} />
      </button>
      <button className="mapbtn" onClick={() => ex.recenter(center, 15)} aria-label="Go to my spot" style={{ bottom: large ? "-100px" : "calc(44% + 12px)" }}>
        <Icon name="locate" size={22} />
      </button>
      <section id="xsheet" ref={xsheet} style={{ top: large ? "calc(var(--top) + 64px)" : "56%" }}>
        <div className="grabber" id="xgrab" aria-hidden="true" {...handlers} />
        <div id="xbody">
          <div className="xhead" id="xhead" {...handlers}>
            <span className="h2">Nearby</span>
            <button className="link" onClick={() => ex.setLarge(!large)}>
              {large ? "Show less" : "Show all"}
            </button>
          </div>
          {r && (
            <>
              <div className="caps">Your route</div>
              <div className="group">
                <div className="row">
                  <span className="circle" style={{ background: "var(--blush)", color: "var(--coral)" }}>
                    <Icon name={travelMode(r.km) === "walking" ? "walk" : "car"} size={20} />
                  </span>
                  <span className="grow">
                    <span className="t" style={{ display: "block" }}>To {r.name}</span>
                    <span className="s" style={{ display: "block" }}>{trip(r.km)}</span>
                  </span>
                  <button className="link" onClick={() => ex.setRoute(null)}>End</button>
                </div>
                <div className="row" style={{ padding: "0 12px 12px" }}>
                  <a className="btn" href={dirUrl(center, [r.lat, r.lng], r.km)} target="_blank" rel="noopener noreferrer">
                    {travelMode(r.km) === "walking" ? "Walking" : "Driving"} directions
                  </a>
                </div>
              </div>
            </>
          )}
          <div className="seg">
            {[5, 50, 100].map((x) => (
              <button key={x} className={radius === x ? "on" : ""} onClick={() => setRadius(x)}>
                {x} km
              </button>
            ))}
          </div>
          {placeHits.length > 0 && (
            <>
              <div className="caps">Places</div>
              <div className="group">
                {placeHits.map((h, n) => (
                  <button
                    key={n}
                    className="row"
                    onClick={() => {
                      ex.setQ("");
                      ex.recenter(h.at, h.country ? 6 : 13);
                    }}
                  >
                    <span className="placeic">
                      <Icon name="pin" size={20} />
                    </span>
                    <span className="grow">
                      <span className="t" style={{ display: "block" }}>{h.name}</span>
                      <span className="s" style={{ display: "block" }}>{h.sub}</span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          {ex.nearby.length ? (
            <div className="group" style={{ marginTop: 12 }}>
              {ex.nearby.map((p) => (
                <button key={p.kind + p.id} className="row" onClick={() => openPlace(p)}>
                  <Avatar name={p.name} photo={p.photo} size={40} library={p.kind === "library"} />
                  <span className="grow">
                    <span className="t ell" style={{ display: "block" }}>{p.name}</span>
                    <span className="s" style={{ display: "block" }}>
                      {p.kind === "library" ? `Partner library · ${fmtKm(p.km)}` : `${count(p.book_count)} · ${fmtKm(p.km)} · ${p.spot_name || ""}`}
                    </span>
                  </span>
                  <Chevron />
                </button>
              ))}
            </div>
          ) : (
            <Empty>
              {ex.q ? `No reader nearby has “${ex.q}”.` : `No readers near you yet (within ${radius} km of ${spot ? spot.name : "your spot"}). Invite a friend who reads.`}
              {next && !ex.q && (
                <button className="btn tinted" onClick={() => setRadius(next)}>
                  Look within {next} km
                </button>
              )}
              <button className="btn plain" onClick={() => sheet.open("tall", () => <SpotSheet />)}>
                Change my spot
              </button>
            </Empty>
          )}
        </div>
      </section>
    </>
  );
}
