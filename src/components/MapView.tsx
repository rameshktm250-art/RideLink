import { useConnectivity } from '../lib/native/connectivity';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { glowAt, reducedMotion } from '../lib/nav/routeGlow';
import { useIsDark } from '../lib/theme';
import type { LatLng } from '../lib/geo';
import type { Place, Route } from '../lib/nav/types';
import { hasMapsKey, loadGoogleMaps, MAP_ID } from '../lib/maps/loader';
import { DEFAULT_CENTRE } from '../lib/maps/demoPlaces';
import { DemoMap } from './DemoMap';
import { useSettings } from '../state/settings';
import { engine } from '../lib/maps/engine';
import { makeMeMarker, type MeMarker } from '../lib/maps/meMarker';
import { navZoom } from '../lib/maps/navCam';

const OsmMap = lazy(() => import('./OsmMap'));
const SimpleMap = lazy(() => import('./SimpleMap'));
import { getRenderer, setRenderer, type Renderer } from '../lib/maps/tileProtocol';

interface Props {
  routes: Route[];
  selected: number;
  onSelectRoute?: (i: number) => void;
  position: LatLng | null;
  heading: number | null;
  destination: Place | null;
  via: Place[];
  pins?: Place[];
  following: boolean;
  onMapClick?: (p: LatLng) => void;
  onPinClick?: (p: Place) => void;
  recenterSignal?: number;
  accuracy?: number | null;
  traffic?: boolean;
  mapType?: 'roadmap' | 'hybrid';
  /** px hidden by the bottom sheet, so fitted routes stay visible */
  bottomInset?: number;
  onFreeCamera?: (free: boolean) => void;
  /** metres ridden along the selected route */
  progressM?: number;
  speedKmh?: number;
  droppedPin?: boolean;
  /** bump to show the whole route (Overview) */
  overviewSignal?: number;
}

const dot = (color: string, size = 18) => {
  const d = document.createElement('div');
  d.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.5)`;
  return d;
};

export function MapView(p: Props) {
  const isDark = useIsDark();
  useSettings((s) => s.engine); // re-render on engine change
  // no signal + a downloaded offline map: Google can't draw anything, so show the free map from the saved tiles
  const offlineSwap = useConnectivity((c) => !c.online && c.packs.some((pk) => pk.complete));
  const e = engine() === 'google' && offlineSwap ? 'osm' : engine();
  const [renderer, setR] = useState<Renderer>(getRenderer);
  const [failNote, setFailNote] = useState('');
  const [gen, setGen] = useState(0);
  const restarts = useRef(0);
  useEffect(() => { if (!failNote) return; const t = setTimeout(() => setFailNote(''), 9000); return () => clearTimeout(t); }, [failNote]);
  if (e === 'osm') {
    // The 3D map is always the default. A hiccup (GPU context lost after the phone was busy) is cured by starting the
    // 3D map again; only if WebGL can't start at all do we show the simple map, for this session only — never saved.
    const fallback = (reason: string) => {
      if (/^WebGL:/.test(reason) || restarts.current >= 3) { setR('simple'); setFailNote(reason); return; }
      const again = () => { restarts.current++; setGen((g) => g + 1); };
      if (!document.hidden) { again(); return; }
      const v = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', v); again(); } };
      document.addEventListener('visibilitychange', v);
    };
    return (
      <div className="relative isolate h-full w-full">
        <Suspense fallback={<div className="h-full w-full shimmer" />}>
          {renderer === 'vector' ? <OsmMap key={gen} {...p} dark={isDark} onFail={fallback} /> : <SimpleMap {...p} dark={isDark} />}
        </Suspense>
        {failNote && (
          <div className="pop pointer-events-none absolute left-3 right-[76px] z-[600] rounded-2xl bg-black/85 px-4 py-2 text-center text-xs text-white/85" style={{ top: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 130px)' }}>
            Showing the simple map for now (3D couldn't start: {failNote}). The 3D map comes back next time you open the app.
          </div>
        )}
      </div>
    );
  }
  if (e === 'demo' || !hasMapsKey) return <DemoMap routes={p.routes} selected={p.selected} position={p.position} dest={p.destination?.location ?? null} onPick={p.onSelectRoute} follow={p.following} />;
  return <GoogleMapView {...p} dark={isDark} />;
}

function GoogleMapView({ routes, selected, onSelectRoute, position, heading, destination, via, pins = [], following, onMapClick, onPinClick, recenterSignal, dark, accuracy, traffic, mapType = 'roadmap', bottomInset = 360, onFreeCamera, progressM = 0, speedKmh = 0, droppedPin, overviewSignal }: Props & { dark: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const lines = useRef<google.maps.Polyline[]>([]);
  const markers = useRef<Record<string, google.maps.marker.AdvancedMarkerElement>>({});
  const pinMarkers = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const rider = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const meMk = useRef<MeMarker | null>(null);
  const headingRef = useRef<number | null>(null);
  const accCircle = useRef<google.maps.Circle | null>(null);
  const trafficLayer = useRef<google.maps.TrafficLayer | null>(null);
  const [ready, setReady] = useState(false);
  const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff6a00';
  const [err, setErr] = useState<string | null>(null);
  // free camera: once you drag or pinch, the map stops following until you tap Re-center (same as the free map)
  const free = useRef(false);
  const ours = useRef(0);
  const freeCb = useRef(onFreeCamera); freeCb.current = onFreeCamera;
  const goFree = () => { if (!free.current) { free.current = true; freeCb.current?.(true); } };
  const clickRef = useRef(onMapClick);
  clickRef.current = onMapClick;

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        await loadGoogleMaps();
        const { Map } = (await google.maps.importLibrary('maps')) as google.maps.MapsLibrary;
        await google.maps.importLibrary('marker');
        if (dead || !el.current) return;
        map.current = new Map(el.current, {
          center: position ?? DEFAULT_CENTRE, zoom: 15, mapId: MAP_ID, disableDefaultUI: true,
          gestureHandling: 'greedy', clickableIcons: false,
          colorScheme: dark ? google.maps.ColorScheme.DARK : google.maps.ColorScheme.LIGHT,
        });
        map.current.addListener('click', (e: google.maps.MapMouseEvent) => e.latLng && clickRef.current?.({ lat: e.latLng.lat(), lng: e.latLng.lng() }));
        map.current.addListener('dragstart', goFree);
        // pinch / zoom buttons: a zoom change we didn't make ourselves means the rider took over
        map.current.addListener('zoom_changed', () => { if (Date.now() - ours.current > 700) goFree(); });
        setReady(true);
      } catch (e: any) { setErr(e.message); }
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { map.current?.setOptions({ colorScheme: dark ? google.maps.ColorScheme.DARK : google.maps.ColorScheme.LIGHT }); }, [dark, ready]);
  useEffect(() => { if (ready) map.current?.setMapTypeId(mapType === 'hybrid' ? 'hybrid' : 'roadmap'); }, [mapType, ready]);
  useEffect(() => {
    if (!ready || !map.current) return;
    if (traffic && !trafficLayer.current) trafficLayer.current = new google.maps.TrafficLayer();
    trafficLayer.current?.setMap(traffic ? map.current : null);
  }, [traffic, ready]);

  // routes
  useEffect(() => {
    if (!ready || !map.current) return;
    lines.current.forEach((l) => l.setMap(null));
    const acc = accent();
    lines.current = routes.flatMap((r, i) => {
      const sel = i === selected;
      if (following && !sel) return [];
      // while riding, only the road ahead is drawn (ridden part disappears, like Google Maps)
      if (following && sel && progressM > 0 && r.cum?.length === r.path.length) r = { ...r, path: aheadOf(r.path, r.cum, progressM), traffic: undefined };
      const casing = new google.maps.Polyline({ path: r.path, map: map.current!, zIndex: sel ? 9 : 0, strokeColor: sel ? '#000' : '#3f3f46', strokeOpacity: sel ? 0.55 : 0.5, strokeWeight: sel ? 12 : 9 });
      const line = new google.maps.Polyline({ path: r.path, map: map.current!, zIndex: sel ? 10 : 1, strokeColor: sel ? acc : '#9aa0aa', strokeOpacity: sel ? 1 : 0.85, strokeWeight: sel ? 8 : 6 });
      line.addListener('click', () => onSelectRoute?.(i));
      casing.addListener('click', () => onSelectRoute?.(i));
      const out = [casing, line];
      if (sel && r.traffic) {
        for (const t of r.traffic) {
          if (t.speed === 'NORMAL') continue;
          out.push(new google.maps.Polyline({ path: r.path.slice(t.start, t.end + 1), map: map.current!, zIndex: 11, strokeColor: t.speed === 'TRAFFIC_JAM' ? '#ef4444' : '#f59e0b', strokeOpacity: 1, strokeWeight: 8 }));
        }
      }
      return out;
    });
    if (!following && routes[selected]) {
      const b = new google.maps.LatLngBounds();
      routes[selected].path.forEach((pt) => b.extend(pt));
      map.current.fitBounds(b, { top: 140, bottom: Math.round(bottomInset) + 20, left: 40, right: 70 });
    }
  }, [routes, selected, ready, following, onSelectRoute, following ? Math.round(progressM / 5) : 0]); // eslint-disable-line
  // route glow (same as the free map): the route lights up start to end, then a comet keeps running along it
  useEffect(() => {
    const r = !following ? routes[Math.max(0, selected)] : undefined;
    if (!ready || !map.current || !r || r.path.length < 2 || reducedMotion()) return;
    const cum = r.cum?.length === r.path.length ? r.cum : r.path.map((_, i) => i);
    const total = cum[cum.length - 1] || 1;
    const lit = new google.maps.Polyline({ map: map.current, zIndex: 12, path: [], strokeColor: '#ffb066', strokeOpacity: 0.85, strokeWeight: 4 });
    const dot = (scale: number, op: number) => ({ path: google.maps.SymbolPath.CIRCLE, scale, fillColor: '#fff0de', fillOpacity: op, strokeColor: '#ff6a00', strokeOpacity: op * 0.55, strokeWeight: scale * 2.2 });
    const comet = new google.maps.Polyline({ map: map.current, zIndex: 13, path: r.path, strokeOpacity: 0, icons: [] });
    const t0 = performance.now(); let raf = 0; let lastN = -1; let drew = false;
    const tick = (now: number) => {
      const g = glowAt(now - t0);
      if (g.draw) {
        const at = g.t * total; let n = 1; while (n < cum.length && cum[n] <= at) n++;
        if (n !== lastN) { lastN = n; lit.setPath(r.path.slice(0, Math.min(r.path.length, n + 1))); }
      } else {
        if (!drew) { drew = true; lit.setMap(null); }
        comet.set('icons', g.t < 0 ? [] : [0, 1.2, 2.4, 3.6, 4.8].map((back, k) => ({ icon: dot(4.5 - k * 0.7, 1 - k * 0.18), offset: `${Math.max(0, g.t * 100 - back)}%` })));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); lit.setMap(null); comet.setMap(null); };
  }, [routes, selected, ready, following]); // eslint-disable-line

  // destination + via markers
  useEffect(() => {
    if (!ready || !map.current) return;
    Object.values(markers.current).forEach((m) => (m.map = null));
    markers.current = {};
    const set = (id: string, pos: LatLng, content: HTMLElement) => {
      markers.current[id] = new google.maps.marker.AdvancedMarkerElement({ map: map.current!, position: pos, content });
    };
    if (destination) set('dest', destination.location, droppedPin ? dropPinEl() : dot('#22c55e', 22));
    via.forEach((v, i) => set(`via${i}`, v.location, dot('#3b82f6', 16)));
  }, [destination, via, ready, droppedPin]);

  // nearby pins
  useEffect(() => {
    if (!ready || !map.current) return;
    pinMarkers.current.forEach((m) => (m.map = null));
    pinMarkers.current = pins.map((pl) => {
      const m = new google.maps.marker.AdvancedMarkerElement({ map: map.current!, position: pl.location, content: dot('#fbbf24', 16), title: pl.name });
      m.addListener('click', () => onPinClick?.(pl));
      return m;
    });
  }, [pins, ready, onPinClick]);

  // rider
  useEffect(() => {
    if (!ready || !map.current || !position) return;
    if (!rider.current) {
      const mk = makeMeMarker(); meMk.current = mk;
      rider.current = new google.maps.marker.AdvancedMarkerElement({ map: map.current, position, content: mk.el, zIndex: 100 });
      map.current.addListener('heading_changed', () => meMk.current?.set(headingRef.current, map.current?.getHeading() ?? 0));
    }
    rider.current.position = position;
    if (accuracy != null && accuracy > 8 && !following) {
      if (!accCircle.current) accCircle.current = new google.maps.Circle({ map: map.current, strokeOpacity: 0.4, strokeWeight: 1, strokeColor: accent(), fillColor: accent(), fillOpacity: 0.12, clickable: false });
      accCircle.current.setCenter(position); accCircle.current.setRadius(accuracy); accCircle.current.setMap(map.current);
    } else accCircle.current?.setMap(null);
    headingRef.current = heading ?? null;
    if (following && !free.current) follow();
    meMk.current?.set(heading ?? null, map.current.getHeading() ?? 0);
  }, [position, heading, following, ready, accuracy]); // eslint-disable-line

  // Google-style riding camera: tilted, heading-up, zoom eases out with speed, bike low on screen
  function follow() {
    if (!map.current || !position) return;
    const zoom = navZoom(speedKmh), h = heading ?? 0;
    const ahead = 70 * Math.pow(2, 17 - zoom); // metres: centre the camera ahead so the bike sits low
    const rad = (h * Math.PI) / 180;
    const center = { lat: position.lat + (ahead * Math.cos(rad)) / 111320, lng: position.lng + (ahead * Math.sin(rad)) / (111320 * Math.cos((position.lat * Math.PI) / 180)) };
    ours.current = Date.now();
    map.current.moveCamera({ center, zoom, heading: h, tilt: 55 });
  }
  useEffect(() => {
    if (free.current) { free.current = false; freeCb.current?.(false); }
    // navigation starts: straight into the tilted, zoomed-in riding view (same as the free map)
    if (following) follow();
  }, [following]); // eslint-disable-line

  useEffect(() => {
    if (!recenterSignal || !map.current || !position) return;
    free.current = false; freeCb.current?.(false);
    // the same swoop as the free map: pull back, glide, dive in
    const m = map.current, from = { c: m.getCenter()!, z: m.getZoom() ?? 15, t: m.getTilt() ?? 0, h: m.getHeading() ?? 0 };
    const toZ = following ? navZoom(speedKmh) : 16, toT = following ? 55 : 0, toH = following ? heading ?? 0 : 0;
    const t0 = performance.now(), ms = 900;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      ours.current = Date.now();
      m.moveCamera({
        center: { lat: from.c.lat() + (position.lat - from.c.lat()) * e, lng: from.c.lng() + (position.lng - from.c.lng()) * e },
        zoom: from.z + (toZ - from.z) * e - 1.4 * Math.sin(Math.PI * k), tilt: from.t + (toT - from.t) * e, heading: from.h + (((toH - from.h + 540) % 360) - 180) * e,
      });
      if (k < 1) requestAnimationFrame(step); else if (following) follow();
    };
    requestAnimationFrame(step);
  }, [recenterSignal]); // eslint-disable-line

  // Overview: whole remaining route in view (camera goes free until Re-center)
  useEffect(() => {
    if (!overviewSignal || !map.current || !routes[selected]) return;
    goFree();
    const b = new google.maps.LatLngBounds();
    routes[selected].path.forEach((pt) => b.extend(pt));
    map.current.moveCamera({ tilt: 0, heading: 0 });
    map.current.fitBounds(b, { top: 150, bottom: 140, left: 40, right: 40 });
  }, [overviewSignal]); // eslint-disable-line

  if (err) return <div className="grid h-full place-items-center bg-bg p-6 text-center text-sm text-muted">Map failed to load: {err}<br />Check the API key, billing and referrer restrictions.</div>;
  return <div ref={el} className="h-full w-full" />;
}

/** the part of the route still ahead of the rider */
function aheadOf(path: LatLng[], cum: number[], alongM: number): LatLng[] {
  if (alongM <= 0) return path;
  let i = 0;
  while (i < cum.length - 2 && cum[i + 1] <= alongM) i++;
  const seg = cum[i + 1] - cum[i] || 1, t = Math.min(1, Math.max(0, (alongM - cum[i]) / seg));
  const cut = { lat: path[i].lat + (path[i + 1].lat - path[i].lat) * t, lng: path[i].lng + (path[i + 1].lng - path[i].lng) * t };
  return [cut, ...path.slice(i + 1)];
}
function dropPinEl() {
  const el = document.createElement('div');
  el.innerHTML = '<div class="drop-pin"><svg width="40" height="52" viewBox="0 0 24 32"><path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z" fill="#ff6a00"/><circle cx="12" cy="12" r="4.5" fill="#111"/></svg></div>';
  return el;
}
