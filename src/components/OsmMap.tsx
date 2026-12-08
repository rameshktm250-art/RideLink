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
import { applyMapLook, type MapLook } from '../lib/maps/mapLook';
import { navZoom } from '../lib/maps/navCam';
import { bubbleSpot, bubbleEl } from '../lib/maps/bubbles';
import { useSettings } from '../state/settings';

/** Google-style riding camera: zoomed in, tilted, heading-up, bike low on screen so you see the road ahead. */
export const NAV_CAM = { zoom: 17, pitch: 55 };
export { navZoom };
/** big top padding pushes the bike down to about two-thirds of the screen, leaving the road ahead in view */
const navPad = () => ({ top: Math.round(window.innerHeight * 0.45), bottom: 130, left: 0, right: 0 });

/** Split a route at the rider's progress: the ridden part goes grey, the road ahead stays orange (like Google). */
export function splitAt(path: LatLng[], cum: number[], alongM: number): { done: LatLng[]; ahead: LatLng[] } {
  if (!path.length || alongM <= 0) return { done: [], ahead: path };
  const total = cum[cum.length - 1] ?? 0;
  if (alongM >= total) return { done: path, ahead: path.slice(-1) };
  let i = 0;
  while (i < cum.length - 2 && cum[i + 1] <= alongM) i++;
  const seg = cum[i + 1] - cum[i] || 1, t = Math.min(1, Math.max(0, (alongM - cum[i]) / seg));
  const cut = { lat: path[i].lat + (path[i + 1].lat - path[i].lat) * t, lng: path[i].lng + (path[i + 1].lng - path[i].lng) * t };
  return { done: [...path.slice(0, i + 1), cut], ahead: [cut, ...path.slice(i + 1)] };
}

export interface OsmMapProps {
  routes: Route[]; selected: number; onSelectRoute?: (i: number) => void;
  position: LatLng | null; accuracy?: number | null; heading: number | null;
  destination: Place | null; via: Place[]; pins?: Place[];
  /** the destination is a long-press dropped pin: draw a big orange pin */
  droppedPin?: boolean;
  following: boolean; onMapClick?: (p: LatLng) => void; onPinClick?: (p: Place) => void;
  recenterSignal?: number; dark: boolean; bottomInset?: number;
  /** called when this phone can't draw the vector map, so the caller can switch renderer */
  onFail?: (reason: string) => void;
  /** the rider moved/zoomed the map by hand: following pauses until ME (recenter) */
  onFreeCamera?: (free: boolean) => void;
  /** metres already ridden along the selected route (navigation only) */
  progressM?: number;
  /** current speed, used for the Google-style zoom while riding */
  speedKmh?: number;
  overviewSignal?: number;
}

/** OpenFreeMap vector styles: free, no key, no limits. Map data © OpenStreetMap contributors. */
export const STYLE = { light: 'https://tiles.openfreemap.org/styles/liberty', dark: 'https://tiles.openfreemap.org/styles/dark' };
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const ll = (p: LatLng): [number, number] => [p.lng, p.lat];
/** generous padding on the full-screen map (search bar, sheet), small padding in small embedded maps */
const pad = (m: MLMap, bottomInset?: number) => (m.getContainer().clientHeight < 420 ? { top: 24, bottom: 24, left: 24, right: 24 } : { top: 200, bottom: Math.round((bottomInset ?? 360) + 20), left: 50, right: 50 });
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
  const bubbles = useRef<Marker[]>([]);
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
  const mapStyle = useSettings((s) => s.mapStyle), buildings3d = useSettings((s) => s.buildings3d), showPois = useSettings((s) => s.showPois), noBikeRoads = useSettings((s) => s.noBikeRoads);
  const look = useRef<MapLook>({ style: 'default', buildings3d: true, pois: true, noBikeRoads: true, dark: p.dark });
  look.current = { style: mapStyle ?? 'default', buildings3d: buildings3d ?? true, pois: showPois ?? true, noBikeRoads: noBikeRoads ?? true, dark: p.dark };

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
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2), maxTileCacheSize: 40, maxPitch: 60, renderWorldCopies: false, refreshExpiredTiles: false, canvasContextAttributes: { antialias: false, powerPreference: 'low-power' } as any,
      });
    } catch (e: any) { setErr(e?.message ?? 'WebGL is not available'); cb.current.onFail?.(`WebGL: ${e?.message ?? e}`); return; }
    map.current = m;
    // only real finger/mouse gestures carry originalEvent; our own easeTo calls do not
    const userMove = (e: any) => { if (e?.originalEvent && !freeCam.current) { freeCam.current = true; cb.current.onFreeCamera?.(true); } };
    m.on('rotate', () => turnMarker());
    m.on('dragstart', userMove); m.on('zoomstart', userMove); m.on('rotatestart', userMove); m.on('pitchstart', userMove);
    // iOS can take the GPU away from a backgrounded app. Rebuilding the map right then (while hidden) doubled memory
    // and got the whole app closed, so wait: MapLibre usually gets the context back by itself once we are visible.
    let lost = false, lostTimer: ReturnType<typeof setTimeout> | undefined;
    const checkLost = () => { clearTimeout(lostTimer); if (!lost || document.hidden) return; lostTimer = setTimeout(() => { if (lost && !document.hidden && !dead) cb.current.onFail?.('WebGL context lost'); }, 1500); };
    m.on('webglcontextlost', () => { lost = true; checkLost(); });
    m.on('webglcontextrestored', () => { lost = false; clearTimeout(lostTimer); });
    // in the background the map is drawn at 1x: a quarter of the GPU memory, so iOS keeps the app alive longer
    const fullRatio = Math.min(window.devicePixelRatio || 1, 2);
    const onVis = () => {
      try { m.setPixelRatio(document.hidden ? 1 : fullRatio); } catch { /* */ }
      if (!document.hidden) { m.triggerRepaint(); checkLost(); }
    };
    document.addEventListener('visibilitychange', onVis);
    const applyStyle = (dark: boolean) => loadOfmStyle(dark ? STYLE.dark : STYLE.light)
      .catch(() => (dark ? loadOfmStyle(STYLE.light) : Promise.reject(new Error('style'))))
      .then((st) => { if (!dead) m.setStyle(st); })
      .catch((e) => { if (!dead) { setTilesDown(true); diag.lastError = String(e?.message ?? e); } });
    applyStyleRef.current = applyStyle;
    void applyStyle(p.dark);
    // if no tile has arrived after 12 s with a working connection, this renderer is not usable here
    const watchdog = setTimeout(() => {
      // slow or no internet is not a reason to leave the 3D map: say so and keep it (saved tiles still draw)
      if (!dead && diag.tilesOk === 0 && diag.offlineHits === 0) setTilesDown(true);
    }, 12000);
    const addLayers = () => {
      if (!m.getSource('routes')) {
        m.addSource('acc', { type: 'geojson', data: EMPTY });
        m.addLayer({ id: 'acc-fill', type: 'fill', source: 'acc', paint: { 'fill-color': accent(), 'fill-opacity': 0.12 } });
        m.addLayer({ id: 'acc-line', type: 'line', source: 'acc', paint: { 'line-color': accent(), 'line-opacity': 0.4, 'line-width': 1 } });
        m.addSource('routes', { type: 'geojson', data: EMPTY });
        const sel = ['>=', ['get', 'sel'], 1] as any;
        const sortKey = ['match', ['get', 'sel'], 1, 3, 2, 2, 0] as any;
        m.addLayer({ id: 'route-case', type: 'line', source: 'routes', layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': sortKey },
          paint: { 'line-color': ['case', sel, '#000000', '#3f3f46'], 'line-opacity': ['case', sel, 0.55, 0.6], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['case', sel, 7, 5], 16, ['case', sel, 14, 10]] } });
        m.addLayer({ id: 'route-line', type: 'line', source: 'routes', layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': sortKey },
          paint: { 'line-color': ['case', sel, accent(), '#9aa0aa'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['case', sel, 4.5, 3], 16, ['case', sel, 9, 6]] } });
        m.on('click', 'route-line', (e) => { const i = e.features?.[0]?.properties?.i; if (i != null) cb.current.onSelectRoute?.(Number(i)); });
        m.on('mouseenter', 'route-line', () => (m.getCanvas().style.cursor = 'pointer'));
        m.on('mouseleave', 'route-line', () => (m.getCanvas().style.cursor = ''));
      }
      try { applyMapLook(m, look.current); } catch (e) { diag.lastError = String((e as any)?.message ?? e); }
      setReady(true);
      setRev((n) => n + 1);
    };
    m.on('style.load', () => { if (diag.styleOk) setTilesDown(false); addLayers(); });
    m.on('click', (e) => {
      if (m.queryRenderedFeatures(e.point, { layers: ['route-line'] }).length) return;
      cb.current.onMapClick?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    });
    m.on('error', (e: any) => { diag.lastError = String(e?.error?.message ?? diag.lastError); });
    return () => { dead = true; clearTimeout(watchdog); clearTimeout(lostTimer); document.removeEventListener('visibilitychange', onVis); m.remove(); map.current = null; };
  }, []); // eslint-disable-line

  const [rev, setRev] = useState(0);

  useEffect(() => {
    const m = map.current; if (!m || !ready || styleDark.current === p.dark) return;
    styleDark.current = p.dark;
    void applyStyleRef.current?.(p.dark);
  }, [p.dark, ready]);

  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    try { applyMapLook(m, look.current); } catch { /* style still loading: re-applied on style.load */ }
  }, [mapStyle, buildings3d, showPois, noBikeRoads, ready]); // eslint-disable-line

  // routes
  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    const src = m.getSource('routes') as GeoJSONSource | undefined; if (!src) return;
    const feats: GeoJSON.Feature[] = [];
    p.routes.forEach((r, i) => {
      const sel = i === p.selected || p.selected < 0;
      if (sel && p.following && (p.progressM ?? 0) > 0 && r.cum?.length === r.path.length) {
        const { done, ahead } = splitAt(r.path, r.cum, p.progressM!);
        void done; // ridden part is not drawn: only the road ahead stays orange (like Google Maps)
        if (ahead.length > 1) feats.push({ type: 'Feature', properties: { i, sel: 1 }, geometry: { type: 'LineString', coordinates: ahead.map(ll) } });
      } else if (!p.following || sel) {
        feats.push({ type: 'Feature', properties: { i, sel: sel ? 1 : 0 }, geometry: { type: 'LineString', coordinates: r.path.map(ll) } });
      }
    });
    src.setData({ type: 'FeatureCollection', features: feats });
    // time bubbles on each route while choosing (Waze-style)
    bubbles.current.forEach((b) => b.remove()); bubbles.current = [];
    if (!p.following && p.routes.length) p.routes.forEach((_, i) => {
      const at = bubbleSpot(p.routes, i); if (!at) return;
      bubbles.current.push(new maplibregl.Marker({ element: bubbleEl(p.routes, i, p.selected, () => cb.current.onSelectRoute?.(i)), anchor: 'bottom-left', offset: [6, -6] }).setLngLat(ll(at)).addTo(m));
    });
    m.setPaintProperty('route-line', 'line-color', ['match', ['get', 'sel'], 1, accent(), 2, '#8b9099', '#9aa0aa']);
    const fit = p.selected < 0 ? p.routes.flatMap((x) => x.path) : (p.routes[p.selected]?.path ?? []);
    if (!p.following && fit.length) {
      const b = new maplibregl.LngLatBounds();
      fit.forEach((pt) => b.extend(ll(pt)));
      m.fitBounds(b, { padding: pad(m, p.bottomInset), duration: 700, maxZoom: 16 });
    }
  }, [p.routes, p.selected, ready, p.following, rev, p.following ? Math.round((p.progressM ?? 0) / 5) : 0]); // eslint-disable-line

  // destination / via / pins
  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    markers.current.forEach((x) => x.remove());
    markers.current = [];
    if (p.destination) markers.current.push(p.droppedPin
      ? new maplibregl.Marker({ element: dropPin(), anchor: 'bottom' }).setLngLat(ll(p.destination.location)).addTo(m)
      : new maplibregl.Marker({ element: dot('#22c55e', 24) }).setLngLat(ll(p.destination.location)).addTo(m));
    p.via.forEach((v, i) => markers.current.push(new maplibregl.Marker({ element: dot('#3b82f6', 22, String(i + 1)) }).setLngLat(ll(v.location)).addTo(m)));
  }, [p.destination, p.via, p.droppedPin, ready]);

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
      m.easeTo({ center: ll(p.position), zoom: navZoom(p.speedKmh), bearing: p.heading ?? m.getBearing(), pitch: NAV_CAM.pitch, duration: 900, padding: navPad() });
    }
  }, [p.position, p.heading, p.following, p.accuracy, ready, rev]); // eslint-disable-line

  useEffect(() => {
    const m = map.current;
    if (freeCam.current) { freeCam.current = false; cb.current.onFreeCamera?.(false); }
    if (m && !p.following) m.easeTo({ pitch: 0, bearing: 0, duration: 500, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    // navigation starts: always fly down to the bike and follow it
    if (m && p.following && p.position) m.easeTo({ center: ll(p.position), zoom: navZoom(p.speedKmh), bearing: p.heading ?? 0, pitch: NAV_CAM.pitch, duration: 1400, padding: navPad() });
  }, [p.following]); // eslint-disable-line

  useEffect(() => {
    const m = map.current; if (!p.recenterSignal || !m || !p.position) return;
    if (freeCam.current) { freeCam.current = false; cb.current.onFreeCamera?.(false); }
    // a little swoop: the camera pulls back, glides over and dives in onto the bike (flyTo arcs the zoom)
    if (p.following) m.flyTo({ center: ll(p.position), zoom: navZoom(p.speedKmh), bearing: p.heading ?? m.getBearing(), pitch: NAV_CAM.pitch, padding: navPad(), curve: 1.6, speed: 1.4, essential: true });
    else m.flyTo({ center: ll(p.position), zoom: 16, curve: 1.6, speed: 1.5, essential: true });
  }, [p.recenterSignal]); // eslint-disable-line

  // Overview: whole route in view, flat; camera stays free until Re-center
  useEffect(() => {
    const m = map.current; const r = p.routes[Math.max(0, p.selected)];
    if (!p.overviewSignal || !m || !r) return;
    if (!freeCam.current) { freeCam.current = true; cb.current.onFreeCamera?.(true); }
    const b = new maplibregl.LngLatBounds();
    r.path.forEach((x) => b.extend(ll(x)));
    // lift up and level out: tilt flattens and the map rises to show the whole route
    const cam = m.cameraForBounds(b, { padding: { top: 160, bottom: 150, left: 40, right: 40 } });
    if (cam) m.flyTo({ ...cam, pitch: 0, bearing: 0, curve: 1.3, speed: 1.2, essential: true, easing: (t) => 1 - Math.pow(1 - t, 3) });
    else m.fitBounds(b, { padding: { top: 160, bottom: 150, left: 40, right: 40 }, pitch: 0, bearing: 0, duration: 1000 });
  }, [p.overviewSignal]); // eslint-disable-line

  if (err) return <div className="grid h-full place-items-center bg-bg p-6 text-center text-sm text-muted">Map could not start: {err}</div>;
  return (
    <div className="relative isolate h-full w-full">
      <div ref={el} className="h-full w-full" />
      {tilesDown && !ready && <div className="pointer-events-none absolute inset-x-0 top-1/3 mx-auto w-fit rounded-2xl bg-black/80 px-4 py-2 text-center text-xs text-white/80">Map tiles need internet.<br />Routing, voice and the dashboard still work once a route is loaded.</div>}
    </div>
  );
}

/** big orange drop pin (mockup 7) with a little drop-in bounce */
function dropPin() {
  const el = document.createElement('div');
  el.innerHTML = '<div class="drop-pin"><svg width="40" height="52" viewBox="0 0 24 32"><path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z" fill="#ff6a00"/><circle cx="12" cy="12" r="4.5" fill="#111"/></svg></div>';
  return el;
}
