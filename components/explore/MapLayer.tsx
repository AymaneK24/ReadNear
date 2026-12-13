"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useApp } from "@/components/app/AppData";
import { useSheet } from "@/components/shell/Sheets";
import { useTheme } from "@/components/shell/ThemeProvider";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/ui/Icon";
import { DARKMAP, type G, loadMaps, MAPS_KEY, onMapsAuthFailure, streetsSVG } from "@/lib/gmaps";
import { count, gap, travelMode, type LatLng } from "@/lib/geo";
import type { Place } from "@/lib/types";
import { useExplore } from "./ExploreState";
import { ReaderSheet } from "./ReaderSheet";

/**
 * The map behind Explore: Google Maps with the prototype's pins (readers, libraries, groups,
 * "You" at the meeting spot), or the prototype's drawn map when no key is set.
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
  const [gmap, setGmap] = useState<G | null>(null);
  const overlay = useRef<G | null>(null);
  const mock = useRef({ at: center as LatLng, zoom: 15 });
  const [, setTick] = useState(0);
  const redraw = useCallback(() => setTick((t) => t + 1), []);
  const [started, setStarted] = useState(false);

  // Start Google Maps the first time Explore is shown.
  if (visible && !started) setStarted(true);
  useEffect(() => {
    if (!started || !MAPS_KEY) return;
    let live = true;
    const off = onMapsAuthFailure(() => {
      setGmap(null);
      overlay.current = null;
      toast("Google Maps is unavailable. Showing a simple map.");
    });
    loadMaps().then((google) => {
      if (!live || !google || !gdiv.current) return;
      const m = new google.maps.Map(gdiv.current, {
        center: { lat: ex.view.at[0], lng: ex.view.at[1] },
        zoom: ex.view.zoom,
        disableDefaultUI: true,
        gestureHandling: "greedy",
        clickableIcons: false,
      });
      const o = new google.maps.OverlayView();
      o.onAdd = o.onRemove = () => {};
      o.draw = redraw;
      o.setMap(m);
      m.addListener("bounds_changed", redraw);
      overlay.current = o;
      setGmap(m);
    });
    return () => {
      live = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started]);

  useEffect(() => {
    gmap?.setOptions({ styles: dark ? DARKMAP : null });
  }, [gmap, dark]);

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
      const proj = overlay.current?.getProjection?.();
      if (gmap && proj) {
        const pt = proj.fromLatLngToContainerPixel(new window.google.maps.LatLng(lat, lng));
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
      gmap.setZoom(zoom);
      gmap.setCenter({ lat: at[0], lng: at[1] });
      gmap.panBy(w / 2 - f[0], h / 2 - f[1]);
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

  // Route to a library or a reader's spot.
  const routeView = useRef<G | null>(null);
  useEffect(() => {
    routeView.current?.setMap(null);
    routeView.current = null;
    const p = ex.route;
    if (!gmap || !p) return;
    let live = true;
    const google = window.google;
    new google.maps.DirectionsService()
      .route({
        origin: { lat: center[0], lng: center[1] },
        destination: { lat: p.lat, lng: p.lng },
        travelMode: travelMode(p.km) === "walking" ? "WALKING" : "DRIVING",
      })
      .then((res: G) => {
        if (!live) return;
        routeView.current = new google.maps.DirectionsRenderer({
          map: gmap,
          directions: res,
          suppressMarkers: true,
          preserveViewport: true,
          polylineOptions: { strokeColor: "#E8694A", strokeWeight: 6, strokeOpacity: 0.9 },
        });
        const [, h] = size();
        gmap.fitBounds(res.routes[0].bounds, { top: 130, bottom: h * 0.44 + 30, left: 30, right: 70 });
      })
      .catch(() => live && toast("No route found. Use the directions button."));
    return () => {
      live = false;
    };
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
    const z = gmap ? gmap.getZoom() : mock.current.zoom;
    ex.recenter([p.lat, p.lng], Math.min(17, Math.max(fit, z + 2)));
  }

  return (
    <div id="mapwrap" ref={wrap} hidden={!visible}>
      <div id="gmap" ref={gdiv} hidden={!gmap} />
      <div id="mock" hidden={!!gmap} {...mockHandlers}>
        <svg id="streets" ref={svg} />
      </div>
      <div id="pins">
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
