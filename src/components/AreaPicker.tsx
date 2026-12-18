import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { BBox } from '../lib/maps/offline';
import type { LatLng } from '../lib/geo';

/**
 * Full-screen map with a box: move / zoom the map until the box covers the area to save.
 * Uses the plain picture-tile map (works on every phone and with either map engine), so it never shows black.
 */
export function AreaPicker({ center, dark, onPick, onClose }: { center: LatLng; dark: boolean; onPick: (b: BBox) => void; onClose: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const [km, setKm] = useState(0);
  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true, center: [center.lat, center.lng], zoom: 11, minZoom: 7, maxZoom: 15 });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    map.current = m;
    const upd = () => { const b = boxBounds(); if (b) setKm(Math.max(1, Math.round((b.e - b.w) * 111 * Math.cos(((b.n + b.s) / 2) * Math.PI / 180)))); };
    m.on('move', upd); m.whenReady(() => { m.invalidateSize(); upd(); });
    const t = setTimeout(() => { m.invalidateSize(); upd(); }, 300);
    return () => { clearTimeout(t); m.remove(); map.current = null; };
  }, []); // eslint-disable-line
  const boxBounds = (): BBox | null => {
    const m = map.current, b = box.current, c = el.current; if (!m || !b || !c) return null;
    const r = b.getBoundingClientRect(), o = c.getBoundingClientRect();
    const nw = m.containerPointToLatLng([r.left - o.left, r.top - o.top]), se = m.containerPointToLatLng([r.right - o.left, r.bottom - o.top]);
    return { w: nw.lng, n: nw.lat, e: se.lng, s: se.lat };
  };
  return createPortal(
    <div className={`area-pick ${dark ? 'dark-tiles' : ''}`}>
      <div ref={el} className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 z-[500] grid place-items-center">
        <div ref={box} className="area-box"><span>{km ? `${km} km wide` : ''}</span></div>
      </div>
      <div className="absolute inset-x-3 z-[600] flex items-center gap-2 rounded-[18px] bg-panel px-3 py-2.5 shadow-lg" style={{ top: 'calc(var(--safe-area-inset-top, env(safe-area-inset-top)) + 10px)' }}>
        <button className="press px-1 text-[24px] leading-none text-accent" onClick={onClose} aria-label="Back">‹</button>
        <div className="text-[13px] font-semibold">Move and zoom the map so the box covers your area</div>
      </div>
      <div className="absolute inset-x-4 z-[600]" style={{ bottom: 'calc(var(--safe-area-inset-bottom, env(safe-area-inset-bottom)) + 18px)' }}>
        <button className="gobtn press w-full" onClick={() => { const b = boxBounds(); if (b) onPick(b); }}>Use this area</button>
      </div>
    </div>, document.body);
}
