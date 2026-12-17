import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';

export const tabs = [
  // one matching set (24 px grid, rounded 2 px strokes, Gen 3 route-to-arrow for Navigate)
  { to: '/', label: 'Navigate', d: 'M6 21c0-5.5 6-5 6-10.5M12 3l5.2 7.4L12 8.6l-5.2 1.8z' },
  { to: '/garage', label: 'Garage', d: 'M5.5 19.5a3 3 0 100-6 3 3 0 000 6zm13 0a3 3 0 100-6 3 3 0 000 6zM3.5 11.5l5.5 1c.9-2.2 2.2-3 4.3-3h2l1.4 2.2-2.6 3.8h-3.6L9 12.5M5.5 16.5l5-1.5M18.5 16.5l-2.4-7.3M14.8 8.4h2.8' },
  { to: '/connect', label: 'Connect', d: 'M3.5 7.5a3 3 0 013-3h11a3 3 0 013 3v7a3 3 0 01-3 3h-11a3 3 0 01-3-3zM8 14.5a4 4 0 018 0M12 14.5l2.6-2.6M9 21h6' },
  { to: '/places', label: 'Places', d: 'M12 21.5s7-6.3 7-11.5A7 7 0 005 10c0 5.2 7 11.5 7 11.5zM12 6.6l1 2 2.2.3-1.6 1.6.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.6 2.2-.3z' },
  { to: '/rides', label: 'Timeline', d: 'M3.6 12a8.4 8.4 0 102.5-6M3 3.8V8h4.2M12 7.6V12l3.2 2' },
];

const CELL = 58; // width of one icon slot when collapsed
const PAD = 6;

/**
 * Icon-only floating tab bar (Meta style).
 * Like Apple Music: a moment after you pick a tab, or when you scroll down, it shrinks to 3 icons
 * (the current tab in the middle with its neighbours). Scroll up or tap it to open all tabs again.
 */
export function BottomNav() {
  const { pathname } = useLocation();
  // the home map has its own compact orange menu button instead (HomeMenu)
  const home = pathname === '/';
  const idx = Math.max(0, tabs.findIndex((t) => (t.to === '/' ? pathname === '/' : pathname.startsWith(t.to))));
  const [collapsed, setCollapsed] = useState(false);
  const [vw, setVw] = useState(window.innerWidth);
  const timer = useRef<number | undefined>(undefined);
  const lastY = useRef(0);

  const collapseSoon = (ms = 2600) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setCollapsed(true), ms); };
  const expand = () => { setCollapsed(false); collapseSoon(4000); };

  // new tab → show all, then tuck away
  useEffect(() => { setCollapsed(false); collapseSoon(); return () => window.clearTimeout(timer.current); }, [pathname]);
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY, dy = y - lastY.current; lastY.current = y;
      if (dy > 6 && y > 40) { window.clearTimeout(timer.current); setCollapsed(true); }
      else if (dy < -10) expand();
    };
    const onResize = () => setVw(window.innerWidth);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onResize); };
  }, []);

  // the 3 icons kept when collapsed: current one plus its neighbours
  const lo = Math.min(Math.max(0, idx - 1), tabs.length - 3);
  const shown = (i: number) => !collapsed || (i >= lo && i < lo + 3);
  const full = Math.min(vw - 28, 440);
  const width = collapsed ? CELL * 3 + PAD * 2 : full;
  const cell = collapsed ? CELL : (full - PAD * 2) / tabs.length;

  if (home) return null;
  return (
    <nav className="dock" aria-label="Main">
      <div className={`dock-bar ${collapsed ? 'small' : ''}`} style={{ width }}
        onClick={(e) => { if (collapsed && (e.target as HTMLElement).closest('a')?.getAttribute('aria-current')) { e.preventDefault(); expand(); } }}>
        <ul className="flex h-full items-center">
          {tabs.map((t, i) => {
            const on = i === idx, vis = shown(i);
            return (
              <li key={t.to} className="dock-item" style={{ width: vis ? cell : 0, opacity: vis ? 1 : 0, transform: vis ? 'none' : 'scale(.4)' }} aria-hidden={!vis}>
                <NavLink to={t.to} end={t.to === '/'} aria-label={t.label} tabIndex={vis ? 0 : -1}
                  className={`dock-btn ${on ? 'on' : ''}`} onClick={() => { if (!on) setCollapsed(false); }}>
                  <svg width="25" height="25" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} fillOpacity={on ? 0.22 : 0} stroke="currentColor" strokeWidth={on ? 2.4 : 1.9} strokeLinecap="round" strokeLinejoin="round"><path d={t.d} /></svg>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
