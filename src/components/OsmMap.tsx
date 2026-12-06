import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap, Marker } from 'maplibre-gl';
import type * as GeoJSON from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { LatLng } from '../lib/geo';
import { destination as dest } from '../lib/geo';
import type { Place, Route } from '../lib/nav/types';
import { DEFAULT_CENTRE } from '../lib/maps/demoPlaces';
import { installOfmProtocol, loadOfmStyle, diag } from '../lib/maps/tileProtocol';

export interface OsmMapProps {
  routes: Route[]; selected: number; onSelectRoute?: (i: number) => void;
  position: LatLng | null; accuracy?: number | null; heading: number | null;
  destination: Place | null; via: Place[]; pins?: Place[];
  following: boolean; onMapClick?: (p: LatLng) => void; onPinClick?: (p: Place) => void;
  recenterSignal?: number; dark: boolean; bottomInset?: number;
  /** called when this phone can't draw the vector map, so the caller can switch renderer */
  onFail?: (reason: string) => void;
  /** the rider moved/zoomed the map by hand: following pauses until ME (recenter) */
  onFreeCamera?: (free: boolean) => void;
}

/** OpenFreeMap vector styles: free, no key, no limits. Map data © OpenStreetMap contributors. */
export const STYLE = { light: 'https://tiles.openfreemap.org/styles/liberty', dark: 'https://tiles.openfreemap.org/styles/dark' };
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const ll = (p: LatLng): [number, number] => [p.lng, p.lat];
/** generous padding on the full-screen map (search bar, sheet), small padding in small embedded maps */
const pad = (m: MLMap, bottomInset?: number) => (m.getContainer().clientHeight < 420 ? { top: 24, bottom: 24, left: 24, right: 24 } : { top: 140, bottom: Math.round((bottomInset ?? 360) + 20), left: 40, right: 70 });
const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff6a00';

function circle(c: LatLng, r: number): GeoJSON.Feature {
  const ring = Array.from({ length: 41 }, (_, i) => ll(dest(c, (i * 360) / 40, r)));
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}
function dot(color: string, size: number, label?: string) {
  const d = document.createElement('div');
  d.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.5);display:grid;place-items:center;color:#fff;font:700 11px system-ui;cursor:pointer`;
  if (label) d.textContent = label;
  return d;
}

export default function OsmMap(p: OsmMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tilesDown, setTilesDown] = useState(false);
  const markers = useRef<Marker[]>([]);
  const pinMarkers = useRef<Marker[]>([]);
  const rider = useRef<Marker | null>(null);
  const arrow = useRef<HTMLDivElement | null>(null);
  const cb = useRef(p); cb.current = p;
  const styleDark = useRef(p.dark);
  const freeCam = useRef(false);
  const beamEl = useRef<HTMLDivElement | null>(null);
  const headingRef = useRef<number | null>(null);
  headingRef.current = p.heading ?? null;
  /** point the ME arrow + beam: heading is a compass direction, the map may itself be rotated */
  const turnMarker = () => {
    const m = map.current, h = headingRef.current; if (!m) return;
    const show = h != null;
    if (beamEl.current) { beamEl.current.style.opacity = show ? '1' : '0'; if (show) beamEl.current.style.transform = `rotate(${h! - m.getBearing()}deg)`; }
    if (arrow.current) { arrow.current.style.opacity = show ? '1' : '0'; if (show) arrow.current.style.transform = `rotate(${h! - m.getBearing()}deg)`; }
  };
  const applyStyleRef = useRef<((dark: boolean) => Promise<void>) | null>(null);

  // map + sources/layers (re-added after a style switch)
  useEffect(() => {
    if (!el.current) return;
    let m: MLMap;
    let dead = false;
    installOfmProtocol();
    try {
      m = new maplibregl.Map({
        container: el.current, style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': p.dark ? '#1b1d22' : '#ece8df' } }] },
        center: ll(p.position ?? DEFAULT_CENTRE), zoom: 14, attributionControl: { compact: true, customAttribution: '© OpenStreetMap contributors · OpenFreeMap' },
        pitchWithRotate: true, dragRotate: true, fadeDuration: 150,
        // memory: a 3x iPhone canvas is ~2.3x the pixels of 2x and was enough for iOS to close the web view
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2), maxTileCacheSize: 40, maxPitch: 45, renderWorldCopies: false, refreshExpiredTiles: false, canvasContextAttributes: { antialias: false, powerPreference: 'low-power' } as any,
      });
    } catch (e: any) { setErr(e?.message ?? 'WebGL is not available'); cb.current.onFail?.(`WebGL: ${e?.message ?? e}`); return; }
    map.current = m;
    // only real finger/mouse gestures carry originalEvent; our own easeTo calls do not
    const userMove = (e: any) => { if (e?.originalEvent && !freeCam.current) { freeCam.current = true; cb.current.onFreeCamera?.(true); } };
    m.on('rotate', () => turnMarker());
    m.on('dragstart', userMove); m.on('zoomstart', userMove); m.on('rotatestart', userMove); m.on('pitchstart', userMove);
    m.on('webglcontextlost', () => cb.current.onFail?.('WebGL context lost'));
    const applyStyle = (dark: boolean) => loadOfmStyle(dark ? STYLE.dark : STYLE.light)
      .catch(() => (dark ? loadOfmStyle(STYLE.light) : Promise.reject(new Error('style'))))
      .then((st) => { if (!dead) m.setStyle(st); })
      .catch((e) => { if (!dead) { setTilesDown(true); diag.lastError = String(e?.message ?? e); } });
    applyStyleRef.current = applyStyle;
    void applyStyle(p.dark);
    // if no tile has arrived after 12 s with a working connection, this renderer is not usable here
    const watchdog = setTimeout(() => {
      if (!dead && diag.tilesOk === 0 && navigator.onLine !== false && diag.offlineHits === 0) cb.current.onFail?.(diag.lastError || (diag.styleOk ? 'No map tiles were drawn' : 'Map style did not load'));
    }, 12000);
    const addLayers = () => {
      if (!m.getSource('routes')) {
        m.addSource('acc', { type: 'geojson', data: EMPTY });
        m.addLayer({ id: 'acc-fill', type: 'fill', source: 'acc', paint: { 'fill-color': accent(), 'fill-opacity': 0.12 } });
        m.addLayer({ id: 'acc-line', type: 'line', source: 'acc', paint: { 'line-color': accent(), 'line-opacity': 0.4, 'line-width': 1 } });
        m.addSource('routes', { type: 'geojson', data: EMPTY });
        const sel = ['==', ['get', 'sel'], 1] as any;
        m.addLayer({ id: 'route-case', type: 'line', source: 'routes', layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['get', 'sel'] },
          paint: { 'line-color': ['case', sel, '#000000', '#3f3f46'], 'line-opacity': ['case', sel, 0.55, 0.6], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['case', sel, 7, 5], 16, ['case', sel, 14, 10]] } });
        m.addLayer({ id: 'route-line', type: 'line', source: 'routes', layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['get', 'sel'] },
          paint: { 'line-color': ['case', sel, accent(), '#9aa0aa'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['case', sel, 4.5, 3], 16, ['case', sel, 9, 6]] } });
        m.on('click', 'route-line', (e) => { const i = e.features?.[0]?.properties?.i; if (i != null) cb.current.onSelectRoute?.(Number(i)); });
        m.on('mouseenter', 'route-line', () => (m.getCanvas().style.cursor = 'pointer'));
        m.on('mouseleave', 'route-line', () => (m.getCanvas().style.cursor = ''));
      }
      setReady(true);
      setRev((n) => n + 1);
    };
    m.on('style.load', () => { if (diag.styleOk) setTilesDown(false); addLayers(); });
    m.on('click', (e) => {
      if (m.queryRenderedFeatures(e.point, { layers: ['route-line'] }).length) return;
      cb.current.onMapClick?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    });
    m.on('error', (e: any) => { diag.lastError = String(e?.error?.message ?? diag.lastError); });
    return () => { dead = true; clearTimeout(watchdog); m.remove(); map.current = null; };
  }, []); // eslint-disable-line

  const [rev, setRev] = useState(0);

  useEffect(() => {
    const m = map.current; if (!m || !ready || styleDark.current === p.dark) return;
    styleDark.current = p.dark;
    void applyStyleRef.current?.(p.dark);
  }, [p.dark, ready]);

  // routes
  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    const src = m.getSource('routes') as GeoJSONSource | undefined; if (!src) return;
    src.setData({ type: 'FeatureCollection', features: p.routes.map((r, i) => ({ type: 'Feature', properties: { i, sel: i === p.selected || p.selected < 0 ? 1 : 0 }, geometry: { type: 'LineString', coordinates: r.path.map(ll) } })) });
    m.setPaintProperty('route-line', 'line-color', ['case', ['==', ['get', 'sel'], 1], accent(), '#9aa0aa']);
    const fit = p.selected < 0 ? p.routes.flatMap((x) => x.path) : (p.routes[p.selected]?.path ?? []);
    if (!p.following && fit.length) {
      const b = new maplibregl.LngLatBounds();
      fit.forEach((pt) => b.extend(ll(pt)));
      m.fitBounds(b, { padding: pad(m, p.bottomInset), duration: 700, maxZoom: 16 });
    }
  }, [p.routes, p.selected, ready, p.following, rev]); // eslint-disable-line

  // destination / via / pins
  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    markers.current.forEach((x) => x.remove());
    markers.current = [];
    if (p.destination) markers.current.push(new maplibregl.Marker({ element: dot('#22c55e', 24) }).setLngLat(ll(p.destination.location)).addTo(m));
    p.via.forEach((v, i) => markers.current.push(new maplibregl.Marker({ element: dot('#3b82f6', 22, String(i + 1)) }).setLngLat(ll(v.location)).addTo(m)));
  }, [p.destination, p.via, ready]);

  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    pinMarkers.current.forEach((x) => x.remove());
    pinMarkers.current = (p.pins ?? []).map((pl) => {
      const d = dot('#fbbf24', 18); d.title = pl.name;
      d.addEventListener('click', (e) => { e.stopPropagation(); cb.current.onPinClick?.(pl); });
      return new maplibregl.Marker({ element: d }).setLngLat(ll(pl.location)).addTo(m);
    });
    if (p.pins?.length && !p.following) {
      const b = new maplibregl.LngLatBounds();
      p.pins.forEach((x) => b.extend(ll(x.location)));
      if (p.position) b.extend(ll(p.position));
      m.fitBounds(b, { padding: pad(m, p.bottomInset), duration: 600, maxZoom: 16 });
    }
  }, [p.pins, ready]); // eslint-disable-line

  // rider + accuracy + follow camera
  useEffect(() => {
    const m = map.current; if (!m || !ready || !p.position) return;
    if (!rider.current) {
      const wrap = document.createElement('div');
      wrap.className = 'pulse-ring';
      wrap.style.cssText = `width:24px;height:24px;border-radius:50%;background:${accent()};border:3px solid #fff;display:grid;place-items:center`;
      const a = document.createElement('div');
      a.style.cssText = 'width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:12px solid #fff;margin-top:-3px;transform-origin:50% 75%;transition:transform .25s linear';
      // Google-style heading beam: which way the bike/phone is pointing, live
      const beam = document.createElement('div'); beam.className = 'me-beam'; wrap.appendChild(beam); beamEl.current = beam;
      wrap.appendChild(a); arrow.current = a;
      wrap.style.position = 'relative';
      const tag = document.createElement('span'); tag.className = 'me-tag'; tag.textContent = 'ME'; wrap.appendChild(tag);
      rider.current = new maplibregl.Marker({ element: wrap }).setLngLat(ll(p.position)).addTo(m);
    }
    rider.current!.setLngLat(ll(p.position));
    turnMarker();
    const acc = m.getSource('acc') as GeoJSONSource | undefined;
    acc?.setData(p.accuracy && p.accuracy > 8 && !p.following ? { type: 'FeatureCollection', features: [circle(p.position, p.accuracy)] } : EMPTY);
    if (p.following && !freeCam.current) {
      m.easeTo({ center: ll(p.position), zoom: 17, bearing: p.heading ?? m.getBearing(), pitch: 40, duration: 900, padding: { top: 0, bottom: 260, left: 0, right: 0 } });
    }
  }, [p.position, p.heading, p.following, p.accuracy, ready, rev]); // eslint-disable-line

  useEffect(() => {
    const m = map.current;
    if (freeCam.current) { freeCam.current = false; cb.current.onFreeCamera?.(false); }
    if (m && !p.following) m.easeTo({ pitch: 0, bearing: 0, duration: 500, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    // navigation starts: always fly down to the bike and follow it
    if (m && p.following && p.position) m.easeTo({ center: ll(p.position), zoom: 17, bearing: p.heading ?? 0, pitch: 40, duration: 1100, padding: { top: 0, bottom: 260, left: 0, right: 0 } });
  }, [p.following]); // eslint-disable-line

  useEffect(() => {
    const m = map.current; if (!p.recenterSignal || !m || !p.position) return;
    if (freeCam.current) { freeCam.current = false; cb.current.onFreeCamera?.(false); }
    if (p.following) m.easeTo({ center: ll(p.position), zoom: 17, bearing: p.heading ?? m.getBearing(), pitch: 40, duration: 700, padding: { top: 0, bottom: 260, left: 0, right: 0 } });
    else m.easeTo({ center: ll(p.position), zoom: 16, duration: 600 });
  }, [p.recenterSignal]); // eslint-disable-line

  if (err) return <div className="grid h-full place-items-center bg-bg p-6 text-center text-sm text-muted">Map could not start: {err}</div>;
  return (
    <div className="relative isolate h-full w-full">
      <div ref={el} className="h-full w-full" />
      {tilesDown && !ready && <div className="pointer-events-none absolute inset-x-0 top-1/3 mx-auto w-fit rounded-2xl bg-black/80 px-4 py-2 text-center text-xs text-white/80">Map tiles need internet.<br />Routing, voice and the dashboard still work once a route is loaded.</div>}
    </div>
  );
}
