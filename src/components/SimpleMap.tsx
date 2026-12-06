import { useEffect, useRef, useState } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { OsmMapProps } from './OsmMap';
import { DEFAULT_CENTRE } from '../lib/maps/demoPlaces';

/**
 * The most compatible map: plain <img> tiles from OpenStreetMap, no WebGL, no workers, no CORS.
 * Used automatically when the vector map can't draw on a phone, or when chosen in Settings.
 * Tiles: OpenStreetMap standard layer (attribution kept visible, as its tile policy requires).
 */
const TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const fitOpts = (m: L.Map, bottomInset?: number): L.FitBoundsOptions => (m.getSize().y < 420 ? { padding: [24, 24], maxZoom: 16 } : { paddingTopLeft: [40, 140], paddingBottomRight: [70, Math.round((bottomInset ?? 360) + 20)], maxZoom: 16 });
const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff6a00';
const ll = (p: { lat: number; lng: number }): L.LatLngExpression => [p.lat, p.lng];
const dotIcon = (color: string, size: number, label = '') => L.divIcon({
  className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2],
  html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.5);display:grid;place-items:center;color:#fff;font:700 11px system-ui">${label}</div>`,
});

export default function SimpleMap(p: OsmMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<{ routes: L.LayerGroup; marks: L.LayerGroup; pins: L.LayerGroup } | null>(null);
  const rider = useRef<L.Marker | null>(null);
  const acc = useRef<L.Circle | null>(null);
  const cb = useRef(p); cb.current = p;
  const freeCam = useRef(false);
  const wasFollowing = useRef(false);
  const programmatic = useRef(false);
  const [tileErrors, setTileErrors] = useState(0);
  const [tilesOk, setTilesOk] = useState(0);

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true }).setView(ll(p.position ?? DEFAULT_CENTRE), 15);
    L.tileLayer(TILE, { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors', crossOrigin: false })
      .on('tileerror', () => setTileErrors((n) => n + 1))
      .on('tileload', () => setTilesOk((n) => n + 1))
      .addTo(m);
    layers.current = { routes: L.layerGroup().addTo(m), marks: L.layerGroup().addTo(m), pins: L.layerGroup().addTo(m) };
    // a move counts as "by hand" only right after a finger/mouse/wheel touched the map (our own follow animations don't)
    let touchedAt = 0;
    const touched = () => { touchedAt = Date.now(); };
    for (const ev of ['pointerdown', 'touchstart', 'wheel', 'mousedown']) el.current.addEventListener(ev, touched, { passive: true, capture: true });
    const userMove = () => { if ((Date.now() - touchedAt < 1500 || !programmatic.current) && !freeCam.current && Date.now() - touchedAt < 1500) { freeCam.current = true; cb.current.onFreeCamera?.(true); } };
    m.on('dragstart', userMove); m.on('zoomstart', userMove);
    m.on('moveend', () => { programmatic.current = false; });
    m.on('click', (e: L.LeafletMouseEvent) => cb.current.onMapClick?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; rider.current = null; acc.current = null; };
  }, []); // eslint-disable-line

  // routes
  useEffect(() => {
    const m = map.current, g = layers.current?.routes; if (!m || !g) return;
    g.clearLayers();
    const order = p.routes.map((_, i) => i).sort((a, b) => (a === p.selected ? 1 : b === p.selected ? -1 : 0));
    for (const i of order) {
      const r = p.routes[i]; const sel = i === p.selected || p.selected < 0;
      const pts = r.path.map(ll);
      L.polyline(pts, { color: sel ? '#000' : '#3f3f46', weight: sel ? 11 : 8, opacity: 0.55 }).addTo(g);
      L.polyline(pts, { color: sel ? accent() : '#9aa0aa', weight: sel ? 7 : 5, opacity: 1 }).on('click', (e) => { L.DomEvent.stopPropagation(e); cb.current.onSelectRoute?.(i); }).addTo(g);
    }
    const fit = p.selected < 0 ? p.routes.flatMap((x) => x.path) : (p.routes[p.selected]?.path ?? []);
    if (!p.following && fit.length) { programmatic.current = true; } if (!p.following && fit.length) m.fitBounds(L.latLngBounds(fit.map(ll)), fitOpts(m, p.bottomInset));
  }, [p.routes, p.selected, p.following]); // eslint-disable-line

  // destination / stops
  useEffect(() => {
    const g = layers.current?.marks; if (!g) return;
    g.clearLayers();
    if (p.destination) L.marker(ll(p.destination.location), { icon: dotIcon('#22c55e', 24) }).addTo(g);
    p.via.forEach((v, i) => L.marker(ll(v.location), { icon: dotIcon('#3b82f6', 22, String(i + 1)) }).addTo(g));
  }, [p.destination, p.via]);

  // nearby pins
  useEffect(() => {
    const m = map.current, g = layers.current?.pins; if (!m || !g) return;
    g.clearLayers();
    (p.pins ?? []).forEach((pl) => L.marker(ll(pl.location), { icon: dotIcon('#fbbf24', 18), title: pl.name }).on('click', (e) => { L.DomEvent.stopPropagation(e); cb.current.onPinClick?.(pl); }).addTo(g));
    if (p.pins?.length && !p.following) {
      const b = L.latLngBounds(p.pins.map((x) => ll(x.location)));
      if (p.position) b.extend(ll(p.position));
      programmatic.current = true; m.fitBounds(b, fitOpts(m, p.bottomInset));
    }
  }, [p.pins]); // eslint-disable-line

  // rider, accuracy, follow
  useEffect(() => {
    const m = map.current; if (!m || !p.position) return;
    const rot = p.heading ?? 0;
    const html = `<div class="pulse-ring" style="position:relative;width:24px;height:24px;border-radius:50%;background:${accent()};border:3px solid #fff;display:grid;place-items:center"><span class="me-tag">ME</span>${p.heading != null ? `<div class="me-beam" style="transform:rotate(${rot}deg)"></div>` : ''}<div style="opacity:${p.heading != null ? 1 : 0};width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:12px solid #fff;margin-top:-3px;transform-origin:50% 75%;transform:rotate(${rot}deg)"></div></div>`;
    const icon = L.divIcon({ className: '', html, iconSize: [24, 24], iconAnchor: [12, 12] });
    if (!rider.current) rider.current = L.marker(ll(p.position), { icon, zIndexOffset: 1000, interactive: false }).addTo(m);
    else { rider.current.setLatLng(ll(p.position)); rider.current.setIcon(icon); }
    if (p.accuracy && p.accuracy > 8 && !p.following) {
      if (!acc.current) acc.current = L.circle(ll(p.position), { radius: p.accuracy, color: accent(), weight: 1, opacity: 0.4, fillOpacity: 0.12, interactive: false }).addTo(m);
      else acc.current.setLatLng(ll(p.position)).setRadius(p.accuracy);
    } else { acc.current?.remove(); acc.current = null; }
    if (p.following && !wasFollowing.current && freeCam.current) { freeCam.current = false; cb.current.onFreeCamera?.(false); } // nav start: back to the bike
    wasFollowing.current = p.following;
    if (p.following && !freeCam.current) {
      programmatic.current = true;
      // keep the rider in the lower third so more road ahead is visible
      const z = 17;
      const pt = m.project(ll(p.position), z).add([0, -Math.round(m.getSize().y * 0.18)]);
      m.setView(m.unproject(pt, z), z, { animate: true });
    }
  }, [p.position, p.heading, p.following, p.accuracy]); // eslint-disable-line

  useEffect(() => {
    const m = map.current; if (!p.recenterSignal || !m || !p.position) return;
    if (freeCam.current) { freeCam.current = false; cb.current.onFreeCamera?.(false); }
    programmatic.current = true;
    m.setView(ll(p.position), p.following ? 17 : 16, { animate: true });
  }, [p.recenterSignal]); // eslint-disable-line

  return (
    <div className={`relative isolate h-full w-full ${p.dark ? 'map-dark' : ''}`}>
      <div ref={el} className="h-full w-full" style={{ background: p.dark ? '#1b1d22' : '#ece8df' }} />
      {tileErrors > 3 && tilesOk === 0 && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 z-[500] mx-auto w-fit max-w-[80%] rounded-2xl bg-black/80 px-4 py-2 text-center text-xs text-white/80">
          Map tiles are not loading. Check your mobile data.<br />Routing, voice and the dashboard still work.
        </div>
      )}
    </div>
  );
}
