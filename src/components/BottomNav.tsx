import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useOfflineJob } from '../lib/maps/offlineJob';

export const tabs = [
  { to: '/', label: 'Map', d: 'M6 21c0-6 3-9 9-9V7l5 5-5 5v-3' },
  { to: '/garage', label: 'Garage', d: 'M5.5 19.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zm13 0a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM5.5 16l4-6h5l4 6M12 10l2-3h3' },
  { to: '/ktm', label: 'KTM', d: '' },
  { to: '/places', label: 'Places', d: 'M12 21.5s7-6.3 7-11.5A7 7 0 005 10c0 5.2 7 11.5 7 11.5zM12 7.5a2.5 2.5 0 110 5 2.5 2.5 0 010-5z' },
  { to: '/connect', label: 'TFT', d: 'M3.5 6.5a2.5 2.5 0 012.5-2.5h12a2.5 2.5 0 012.5 2.5v8a2.5 2.5 0 01-2.5 2.5H6a2.5 2.5 0 01-2.5-2.5zM8 13a4 4 0 018 0M12 13l2-2M9 21h6' },
];

const Helmet = () => (
  <svg width="25" height="25" viewBox="0 0 24 24"><path d="M3 15a9 9 0 0118 0v2H3z" fill="currentColor" /><path d="M12 8a5 5 0 015 5h-6z" fill="var(--pill-bg)" /></svg>
);
const CELL = 48; // 44 px button + 4 px gap

/**
 * Floating glass bar (icons only). One glowing orange "lens" slides between tabs with a spring, like Apple Music /
 * Photos; drag a finger along the bar and the lens follows, let go and it springs to the nearest tab.
 * While an offline map downloads the bar itself fills up with an orange glow; green flash when done.
 */
export function BottomNav() {
  const { pathname } = useLocation();
  const go = useNavigate();
  const idx = tabs.findIndex((t) => (t.to === '/' ? pathname === '/' : pathname.startsWith(t.to)) || (t.to === '/garage' && /^\/(rides|maintenance)/.test(pathname)));
  const [drag, setDrag] = useState<number | null>(null);
  const [small, setSmall] = useState(false);
  const t2 = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; at: number; moved: boolean } | null>(null);
  const job = useOfflineJob();
  const pct = job.running && job.prog ? job.prog.done / Math.max(1, job.prog.total) : job.running ? 0 : null;
  const [flash, setFlash] = useState<'' | 'ok' | 'warn'>('');
  const wasRunning = useRef(false);
  useEffect(() => {
    if (job.running) { wasRunning.current = true; return; }
    if (!wasRunning.current) return;
    wasRunning.current = false;
    setFlash(job.ok ? 'ok' : 'warn');
    const t = setTimeout(() => setFlash(''), 2600);
    return () => clearTimeout(t);
  }, [job.running, job.ok]);

  // shrink a little while the map is being dragged, come back when you let go
  useEffect(() => {
    const down = (e: PointerEvent) => { if ((e.target as HTMLElement)?.closest?.('canvas, .gm-style, .maplibregl-map')) { window.clearTimeout(t2.current); setSmall(true); } };
    const up = () => { window.clearTimeout(t2.current); t2.current = window.setTimeout(() => setSmall(false), 450); };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true); };
  }, []);

  const onTouchStart = (e: React.TouchEvent) => { start.current = { x: e.touches[0].clientX, at: Math.max(0, idx), moved: false }; };
  const onTouchMove = (e: React.TouchEvent) => {
    const s = start.current; if (!s) return;
    const dx = e.touches[0].clientX - s.x;
    if (!s.moved && Math.abs(dx) < 8) return;
    s.moved = true;
    setDrag(Math.min(tabs.length - 1, Math.max(0, s.at + dx / CELL)));
  };
  const onTouchEnd = () => {
    const s = start.current;
    if (!s || drag == null) { setDrag(null); return; }
    const next = Math.round(drag);
    setDrag(null);
    setTimeout(() => { start.current = null; }, 0);
    if (next !== idx) { try { navigator.vibrate?.(8); } catch { /* */ } go(tabs[next].to); }
  };
  const lens = drag ?? idx;

  return (
    <nav className="dock" aria-label="Main">
      <ul className={`pill-bar ${small ? 'small' : ''} ${pct != null ? 'dl' : ''} ${flash}`} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}
        style={{ ['--dl' as string]: pct ?? 0 }}>
        {pct != null && <li className="pill-fill" aria-label={`Downloading offline map ${Math.floor(pct * 100)}%`} role="status" />}
        {idx >= 0 && <li className={`pill-lens ${drag != null ? 'dragging' : ''}`} style={{ transform: `translateX(${lens * CELL}px)` }} aria-hidden />}
        {tabs.map((t, i) => {
          const on = i === idx;
          return (
            <li key={t.to}>
              <NavLink to={t.to} end={t.to === '/'} aria-label={t.label} className={`pill-i ${on ? 'on' : ''}`} onClick={(e) => { if (start.current?.moved) e.preventDefault(); }}>
                {t.d ? <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={on ? 2.3 : 1.9} strokeLinecap="round" strokeLinejoin="round"><path d={t.d} /></svg> : <Helmet />}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
