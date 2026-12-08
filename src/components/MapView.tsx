import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useIsDark } from '../lib/theme';
import type { LatLng } from '../lib/geo';
import type { Place, Route } from '../lib/nav/types';
import { hasMapsKey, loadGoogleMaps, MAP_ID } from '../lib/maps/loader';
import { DEFAULT_CENTRE } from '../lib/maps/demoPlaces';
import { DemoMap } from './DemoMap';
import { useSettings } from '../state/settings';
import { engine } from '../lib/maps/engine';
import { bubbleSpot, bubbleEl } from '../lib/maps/bubbles';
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
  const e = engine();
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
          <div className="pop pointer-events-none absolute left-3 right-[76px] z-[600] rounded-2xl bg-black/85 px-4 py-2 text-center text-xs text-white/85" style={{ top: 'calc(env(safe-area-inset-top) + 130px)' }}>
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
  const gBubbles = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const riderArrow = useRef<HTMLDivElement | null>(null);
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
    gBubbles.current.forEach((m) => (m.map = null)); gBubbles.current = [];
    if (!following) routes.forEach((_, i) => {
      const at = bubbleSpot(routes, i); if (!at) return;
      const el = bubbleEl(routes, i, selected, () => onSelectRoute?.(i)); el.style.transform = 'translate(50%, 0)';
      gBubbles.current.push(new google.maps.marker.AdvancedMarkerElement({ map: map.current!, position: at, content: el, zIndex: i === selected ? 60 : 50 }));
    });
    if (!following && routes[selected]) {
      const b = new google.maps.LatLngBounds();
      routes[selected].path.forEach((pt) => b.extend(pt));
      map.current.fitBounds(b, { top: 200, bottom: Math.round(bottomInset) + 20, left: 50, right: 50 });
    }
  }, [routes, selected, ready, following, onSelectRoute, following ? Math.round(progressM / 5) : 0]); // eslint-disable-line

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
      const wrap = document.createElement('div');
      wrap.className = 'pulse-ring';
      wrap.style.cssText = 'width:22px;height:22px;border-radius:50%;background:#ff6a00;border:3px solid #fff;display:grid;place-items:center';
      const arrow = document.createElement('div');
      arrow.style.cssText = 'width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:9px solid #fff;transition:transform .3s';
      wrap.appendChild(arrow);
      riderArrow.current = arrow;
      rider.current = new google.maps.marker.AdvancedMarkerElement({ map: map.current, position, content: wrap, zIndex: 100 });
    }
    rider.current.position = position;
    if (accuracy != null && accuracy > 8 && !following) {
      if (!accCircle.current) accCircle.current = new google.maps.Circle({ map: map.current, strokeOpacity: 0.4, strokeWeight: 1, strokeColor: accent(), fillColor: accent(), fillOpacity: 0.12, clickable: false });
      accCircle.current.setCenter(position); accCircle.current.setRadius(accuracy); accCircle.current.setMap(map.current);
    } else accCircle.current?.setMap(null);
    if (riderArrow.current && heading != null) riderArrow.current.style.transform = `rotate(${heading}deg)`;
    if (following && !free.current) follow();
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
    // navigation starts: straight into the tilted, zoomed-in riding view (like the free map)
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
