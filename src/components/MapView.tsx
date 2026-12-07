import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useIsDark } from '../lib/theme';
import type { LatLng } from '../lib/geo';
import type { Place, Route } from '../lib/nav/types';
import { hasMapsKey, loadGoogleMaps, MAP_ID } from '../lib/maps/loader';
import { DEFAULT_CENTRE } from '../lib/maps/demoPlaces';
import { DemoMap } from './DemoMap';
import { useSettings } from '../state/settings';
import { engine } from '../lib/maps/engine';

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
      restarts.current++; setGen((g) => g + 1);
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

function GoogleMapView({ routes, selected, onSelectRoute, position, heading, destination, via, pins = [], following, onMapClick, onPinClick, recenterSignal, dark, accuracy, traffic, mapType = 'roadmap', bottomInset = 360 }: Props & { dark: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const lines = useRef<google.maps.Polyline[]>([]);
  const markers = useRef<Record<string, google.maps.marker.AdvancedMarkerElement>>({});
  const pinMarkers = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const rider = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const riderArrow = useRef<HTMLDivElement | null>(null);
  const accCircle = useRef<google.maps.Circle | null>(null);
  const trafficLayer = useRef<google.maps.TrafficLayer | null>(null);
  const [ready, setReady] = useState(false);
  const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff6a00';
  const [err, setErr] = useState<string | null>(null);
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
  }, [routes, selected, ready, following, onSelectRoute]); // eslint-disable-line

  // destination + via markers
  useEffect(() => {
    if (!ready || !map.current) return;
    Object.values(markers.current).forEach((m) => (m.map = null));
    markers.current = {};
    const set = (id: string, pos: LatLng, content: HTMLElement) => {
      markers.current[id] = new google.maps.marker.AdvancedMarkerElement({ map: map.current!, position: pos, content });
    };
    if (destination) set('dest', destination.location, dot('#22c55e', 22));
    via.forEach((v, i) => set(`via${i}`, v.location, dot('#3b82f6', 16)));
  }, [destination, via, ready]);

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
    if (following) map.current.moveCamera({ center: position, zoom: 17, heading: heading ?? 0, tilt: 45 });
  }, [position, heading, following, ready, accuracy]); // eslint-disable-line

  useEffect(() => {
    if (!recenterSignal || !map.current || !position) return;
    map.current.panTo(position);
    map.current.setZoom(16);
  }, [recenterSignal]); // eslint-disable-line

  if (err) return <div className="grid h-full place-items-center bg-bg p-6 text-center text-sm text-muted">Map failed to load: {err}<br />Check the API key, billing and referrer restrictions.</div>;
  return <div ref={el} className="h-full w-full" />;
}
