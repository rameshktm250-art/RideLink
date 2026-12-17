import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';

export const tabs = [
  { to: '/', label: 'Map', d: 'M6 21c0-6 3-9 9-9V7l5 5-5 5v-3' },
  { to: '/garage', label: 'Garage', d: 'M5.5 19.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zm13 0a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM5.5 16l4-6h5l4 6M12 10l2-3h3' },
  { to: '/ktm', label: 'KTM', d: '' },
  { to: '/places', label: 'Places', d: 'M12 21.5s7-6.3 7-11.5A7 7 0 005 10c0 5.2 7 11.5 7 11.5zM12 7.5a2.5 2.5 0 110 5 2.5 2.5 0 010-5z' },
  { to: '/connect', label: 'TFT', d: 'M3.5 6.5a2.5 2.5 0 012.5-2.5h12a2.5 2.5 0 012.5 2.5v8a2.5 2.5 0 01-2.5 2.5H6a2.5 2.5 0 01-2.5-2.5zM8 13a4 4 0 018 0M12 13l2-2M9 21h6' },
];

/** KTM community: a helmet with an orange visor */
const Helmet = () => (
  <svg width="25" height="25" viewBox="0 0 24 24"><path d="M3 15a9 9 0 0118 0v2H3z" fill="currentColor" /><path d="M12 8a5 5 0 015 5h-6z" fill="var(--pill-bg)" /></svg>
);

/**
 * Small floating glass bar, icons only (mockup). The selected icon glows orange with no frame and blinks once.
 * Tap the bar and the selected tab stretches to show its name for a moment. It shrinks a little while you drag the map.
 */
export function BottomNav() {
  const { pathname } = useLocation();
  const idx = (tabs.findIndex((t) => (t.to === '/' ? pathname === '/' : pathname.startsWith(t.to)) || (t.to === '/garage' && /^\/(rides|maintenance)/.test(pathname))));
  const [named, setNamed] = useState(false);
  const go = useNavigate();
  // slide a finger left/right along the bar to move to the next / previous tab
  const sw = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { const t = e.touches[0]; sw.current = { x: t.clientX, y: t.clientY }; };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s0 = sw.current; sw.current = null; if (!s0) return;
    const t = e.changedTouches[0]; const dx = t.clientX - s0.x, dy = t.clientY - s0.y;
    if (Math.abs(dx) < 36 || Math.abs(dy) > 40) return;
    const next = Math.min(tabs.length - 1, Math.max(0, (idx < 0 ? 0 : idx) + (dx < 0 ? 1 : -1)));
    if (next !== idx) { try { navigator.vibrate?.(8); } catch { /* */ } go(tabs[next].to); }
  };
  const [small, setSmall] = useState(false);
  const t1 = useRef<number | undefined>(undefined);
  const t2 = useRef<number | undefined>(undefined);
  const showName = () => { setNamed(true); window.clearTimeout(t1.current); t1.current = window.setTimeout(() => setNamed(false), 1500); };
  useEffect(() => { showName(); return () => window.clearTimeout(t1.current); }, [pathname]);
  // shrink while the map is being dragged, come back when you let go
  useEffect(() => {
    const down = (e: PointerEvent) => { if ((e.target as HTMLElement)?.closest?.('canvas, .gm-style, .maplibregl-map')) { window.clearTimeout(t2.current); setSmall(true); } };
    const up = () => { window.clearTimeout(t2.current); t2.current = window.setTimeout(() => setSmall(false), 500); };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true); };
  }, []);

  return (
    <nav className="dock" aria-label="Main">
      <ul className={`pill-bar ${small ? 'small' : ''}`} onClick={showName} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {tabs.map((t, i) => {
          const on = i === idx;
          return (
            <li key={t.to}>
              <NavLink to={t.to} end={t.to === '/'} aria-label={t.label} className={`pill-i ${on ? 'on' : ''} ${on && named ? 'wide' : ''}`}>
                {t.d ? <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={on ? 2.3 : 1.9} strokeLinecap="round" strokeLinejoin="round"><path d={t.d} /></svg> : <Helmet />}
                <span className="pill-lbl">{t.label}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
