import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { installOfmProtocol, loadOfmStyle } from '../lib/maps/tileProtocol';
import { STYLE } from './OsmMap';
import type { BBox } from '../lib/maps/offline';
import type { LatLng } from '../lib/geo';

/** Full-screen map with a box: move / zoom the map until the box covers the area to save. */
export function AreaPicker({ center, dark, onPick, onClose }: { center: LatLng; dark: boolean; onPick: (b: BBox) => void; onClose: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [km, setKm] = useState(0);
  useEffect(() => {
    if (!el.current) return;
    installOfmProtocol();
    const m = new maplibregl.Map({ container: el.current, style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': dark ? '#1b1d22' : '#ece8df' } }] }, center: [center.lng, center.lat], zoom: 10.5, attributionControl: false, pixelRatio: Math.min(devicePixelRatio || 1, 2), dragRotate: false, pitchWithRotate: false });
    map.current = m;
    // sized after the sheet is on screen; without this the canvas could stay 0×0 (black)
    requestAnimationFrame(() => m.resize()); setTimeout(() => m.resize(), 350);
    void loadOfmStyle(dark ? STYLE.dark : STYLE.light).then((st) => m.setStyle(st)).catch(() => { /* offline: background only */ });
    const upd = () => { const b = boxBounds(); if (b) setKm(Math.round((b.e - b.w) * 111 * Math.cos(((b.n + b.s) / 2) * Math.PI / 180))); };
    m.on('move', upd); m.on('load', upd);
    return () => { m.remove(); map.current = null; };
  }, []); // eslint-disable-line
  const boxBounds = (): BBox | null => {
    const m = map.current, b = box.current, c = el.current; if (!m || !b || !c) return null;
    const r = b.getBoundingClientRect(), o = c.getBoundingClientRect();
    const nw = m.unproject([r.left - o.left, r.top - o.top]), se = m.unproject([r.right - o.left, r.bottom - o.top]);
    return { w: nw.lng, n: nw.lat, e: se.lng, s: se.lat };
  };
  return createPortal(
    <div className="fixed inset-0 z-[3000] bg-bg">
      <div ref={el} className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div ref={box} className="area-box"><span>{km ? `${km} km wide` : ''}</span></div>
      </div>
      <div className="absolute inset-x-3 top-[calc(env(safe-area-inset-top)+10px)] flex items-center gap-2 rounded-[18px] bg-panel px-3 py-2.5 shadow-lg">
        <button className="press px-1 text-[24px] leading-none text-accent" onClick={onClose} aria-label="Back">‹</button>
        <div className="text-[13px] font-semibold">Move and zoom the map so the box covers your area</div>
      </div>
      <div className="absolute inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+18px)]">
        <button className="start-big press !min-h-[52px] !text-[15px]" onClick={() => { const b = boxBounds(); if (b) onPick(b); }}>Use this area</button>
      </div>
    </div>, document.body);
}
