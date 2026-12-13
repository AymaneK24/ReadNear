"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { useSheet } from "@/components/shell/Sheets";
import { useTheme } from "@/components/shell/ThemeProvider";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/ui/Icon";
import { createMap, fromML, type MLMap, STYLE, streetsSVG, toML } from "@/lib/maps";
import { count, gap, type LatLng } from "@/lib/geo";
import type { Place } from "@/lib/types";
import { useExplore } from "./ExploreState";
import { ReaderSheet } from "./ReaderSheet";

/**
 * The map behind Explore: MapLibre with OpenFreeMap tiles (free, no key) and the prototype's pins
 * (readers, libraries, groups, "You" at the meeting spot) drawn on top by React. The prototype's
 * drawn map takes over if the map can't load (no WebGL, tiles unreachable).
 * Kept mounted across tabs so the map loads once.
 */
export function MapLayer({ visible }: { visible: boolean }) {
  const { me, center } = useApp();
  const ex = useExplore();
  const sheet = useSheet();
  const toast = useToast();
  const { dark } = useTheme();
  const wrap = useRef<HTMLDivElement>(null);
  const gdiv = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [gmap, setGmap] = useState<MLMap | null>(null);
  const mock = useRef({ at: center as LatLng, zoom: 15 });
  const [, setTick] = useState(0);
  const redraw = useCallback(() => setTick((t) => t + 1), []);
  const [started, setStarted] = useState(false);

  // Start the map the first time Explore is shown.
  if (visible && !started) setStarted(true);
  useEffect(() => {
    if (!started) return;
    let live = true;
    let m: MLMap | null = null;
    const fail = () => {
      if (!live) return;
      m?.remove();
      setGmap(null);
      toast("The map couldn’t load. Showing a simple map.");
    };
    createMap(gdiv.current!, ex.view.at, ex.view.zoom, dark).then((map) => {
      if (!live) return map?.remove();
      if (!map) return fail();
      m = map;
      let loaded = false;
      const slow = setTimeout(() => !loaded && fail(), 15000);
      map.once("load", () => {
        loaded = true;
        clearTimeout(slow);
      });
      map.on("error", (e) => !loaded && /style|fetch|webgl/i.test(String(e.error?.message)) && (clearTimeout(slow), fail()));
      map.on("move", redraw);
      map.on("resize", redraw);
      setGmap(map);
    });
    return () => {
      live = false;
      m?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started]);

  useEffect(() => {
    gmap?.setStyle(dark ? STYLE.dark : STYLE.light);
  }, [gmap, dark]);
  // The map was hidden while on other tabs: measure again when it shows.
  useEffect(() => {
    if (visible) gmap?.resize();
  }, [visible, gmap]);

  const size = () => [wrap.current?.clientWidth || 393, wrap.current?.clientHeight || 800] as const;
  // Where the spot sits: between the search bar and the Nearby sheet (the prototype's focus()).
  const focus = useCallback((): [number, number] => {
    const [w, h] = size();
    const top = 70;
    const sheetY = ex.large ? h : h * 0.56;
    return [w / 2, Math.max(top + 70, (top + sheetY) / 2)];
  }, [ex.large]);

  const project = useCallback(
    ([lat, lng]: LatLng): [number, number] => {
      if (gmap) {
        const pt = gmap.project([lng, lat]);
        return [pt.x, pt.y];
      }
      const { at, zoom } = mock.current;
      const s = (256 * 2 ** zoom) / 360, f = focus();
      return [f[0] + (lng - at[1]) * s, f[1] - ((lat - at[0]) * s) / Math.cos((at[0] * Math.PI) / 180)];
    },
    [gmap, focus],
  );

  // Recenter on request (spot change, "locate", place search, route).
  useEffect(() => {
    const { at, zoom } = ex.view;
    mock.current = { at, zoom };
    if (gmap) {
      const [w, h] = size();
      const f = focus();
      // Put the point at the focus (between the search bar and the Nearby sheet), not the middle.
      gmap.jumpTo({ center: [at[1], at[0]], zoom: toML(zoom) });
      gmap.panBy([w / 2 - f[0], h / 2 - f[1]], { duration: 0 });
    }
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex.view.n, gmap]);

  // Drawn map: streets, drag and wheel zoom.
  useLayoutEffect(() => {
    if (gmap || !svg.current) return;
    const [w, h] = size();
    svg.current.innerHTML = streetsSVG(mock.current.at, mock.current.zoom, w, h, focus());
  });
  const drag = useRef<{ x: number; y: number; at: LatLng } | null>(null);
  const mockHandlers = gmap
    ? {}
    : {
        onPointerDown: (e: React.PointerEvent) => {
          drag.current = { x: e.clientX, y: e.clientY, at: [...mock.current.at] as LatLng };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        },
        onPointerMove: (e: React.PointerEvent) => {
          const d = drag.current;
          if (!d) return;
          const s = (256 * 2 ** mock.current.zoom) / 360;
          mock.current.at = [d.at[0] + ((e.clientY - d.y) * Math.cos((d.at[0] * Math.PI) / 180)) / s, d.at[1] - (e.clientX - d.x) / s];
          redraw();
        },
        onPointerUp: () => (drag.current = null),
        onPointerCancel: () => (drag.current = null),
        onWheel: (e: React.WheelEvent) => {
          mock.current.zoom = Math.min(17, Math.max(5, mock.current.zoom - Math.sign(e.deltaY) * 0.5));
          redraw();
        },
      };

  // Route to a library or a reader's spot: show both ends; the directions button opens turn-by-turn
  // directions in the phone's maps app.
  useEffect(() => {
    const p = ex.route;
    if (!gmap || !p) return;
    const [, h] = size();
    gmap.fitBounds(
      [
        [Math.min(center[1], p.lng), Math.min(center[0], p.lat)],
        [Math.max(center[1], p.lng), Math.max(center[0], p.lat)],
      ],
      { padding: { top: 140, bottom: h * 0.44 + 40, left: 50, right: 80 }, maxZoom: toML(17), duration: 600 },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gmap, ex.route?.id]);

  // Pins, grouped when they overlap (as in the prototype).
  const [w, h] = size();
  const groups: { x: number; y: number; list: Place[] }[] = [];
  if (visible) {
    for (const p of ex.places) {
      const [x, y] = project([p.lat, p.lng]);
      if (x < -60 || y < -60 || x > w + 60 || y > h + 60) continue;
      const g = groups.find((g) => Math.hypot(g.x - x, g.y - y) < 40);
      if (g) g.list.push(p);
      else groups.push({ x, y, list: [p] });
    }
  }
  const [mx, my] = project(center);

  function zoomTo(list: Place[]) {
    const p = list[0];
    const spread = Math.max(0.2, ...list.map((q) => gap([p.lat, p.lng], [q.lat, q.lng])));
    const fit = Math.floor(Math.log2((200 * 40075 * Math.cos((p.lat * Math.PI) / 180)) / (256 * spread)));
    const z = gmap ? fromML(gmap.getZoom()) : mock.current.zoom;
    ex.recenter([p.lat, p.lng], Math.min(17, Math.max(fit, z + 2)));
  }

  return (
    <div id="mapwrap" ref={wrap} hidden={!visible}>
      <div id="gmap" ref={gdiv} hidden={!gmap} />
      <div id="mock" hidden={!!gmap} {...mockHandlers}>
        <svg id="streets" ref={svg} />
      </div>
      <div id="pins">
        {visible && ex.route && (
          <svg className="routeline" aria-hidden="true">
            <line x1={mx} y1={my} x2={project([ex.route.lat, ex.route.lng])[0]} y2={project([ex.route.lat, ex.route.lng])[1]} />
          </svg>
        )}
        {groups.map(({ x, y, list }) => {
          const p = list[0];
          const dim = list.some(ex.matches) ? "" : "dim";
          const style = { left: x, top: y };
          if (list.length > 1)
            return (
              <button key={`g${p.kind}${p.id}`} className={`pin group ${dim}`} style={style} onClick={() => zoomTo(list)} aria-label={`${list.length} places here, zoom in`}>
                {list.length}
              </button>
            );
          const lib = p.kind === "library";
          return (
            <button
              key={`${p.kind}${p.id}`}
              className={`pin ${lib ? "lib" : ""} ${dim} ${ex.route?.id === p.id ? "sel" : ""}`}
              style={style}
              onClick={() => sheet.open("page", () => <ReaderSheet place={p} />)}
              aria-label={`${p.name}, ${count(p.book_count)}`}
            >
              {lib ? <Icon name="store" size={22} w={2} /> : p.photo ? <img src={p.photo} alt="" /> : <span>{p.name[0]}</span>}
              <span className="n">{p.book_count}</span>
            </button>
          );
        })}
        {visible && (
          <div className={`you ${me.photo ? "photo" : ""}`} style={{ left: mx, top: my }}>
            {me.photo && <img src={me.photo} alt="" />}
            <b>You</b>
          </div>
        )}
      </div>
    </div>
  );
}
