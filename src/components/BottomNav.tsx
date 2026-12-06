import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';

const tabs = [
  { to: '/', label: 'Navigate', d: 'M12 2l7 19-7-4-7 4z' },
  { to: '/garage', label: 'Garage', d: 'M5 17a3 3 0 100-6 3 3 0 000 6zm14 0a3 3 0 100-6 3 3 0 000 6zM8 14h6l3-6h-4M10 8h3' },
  { to: '/connect', label: 'Connect', d: 'M7 7l10 10-5 5V2l5 5L7 17' },
  { to: '/places', label: 'Places', d: 'M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11zm0-8.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z' },
  { to: '/rides', label: 'Timeline', d: 'M4 19h16M6 15l4-5 3 3 5-7' },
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
