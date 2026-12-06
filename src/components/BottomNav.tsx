import { NavLink, useLocation } from 'react-router-dom';

const tabs = [
  { to: '/', label: 'Navigate', d: 'M12 2l7 19-7-4-7 4z' },
  { to: '/garage', label: 'Garage', d: 'M5 17a3 3 0 100-6 3 3 0 000 6zm14 0a3 3 0 100-6 3 3 0 000 6zM8 14h6l3-6h-4M10 8h3' },
  { to: '/connect', label: 'Connect', d: 'M7 7l10 10-5 5V2l5 5L7 17' },
  { to: '/places', label: 'Places', d: 'M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11zm0-8.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z' },
  { to: '/rides', label: 'Timeline', d: 'M4 19h16M6 15l4-5 3 3 5-7' },
];

export function BottomNav() {
  const { pathname } = useLocation();
  const idx = Math.max(0, tabs.findIndex((t) => (t.to === '/' ? pathname === '/' : pathname.startsWith(t.to))));
  return (
    <nav className="safe-b fixed inset-x-0 bottom-0 z-30 border-t border-line bg-panel/95 backdrop-blur" aria-label="Main">
      <ul className="relative mx-auto flex max-w-xl">
        {/* sliding highlight that glides to the active tab */}
        <span aria-hidden className="tab-slider" style={{ width: `${100 / tabs.length}%`, transform: `translateX(${idx * 100}%)` }}><span /></span>
        {tabs.map((t) => (
          <li key={t.to} className="flex-1">
            <NavLink to={t.to} end={t.to === '/'} className={({ isActive }) => `press flex flex-col items-center gap-1 py-2 text-[11px] font-semibold tracking-wide ${isActive ? 'text-accent' : 'text-muted'}`}>
              {({ isActive }) => (
                <>
                  <span className={`relative z-[1] grid h-8 w-14 place-items-center transition-transform duration-300 ${isActive ? 'scale-110 -translate-y-0.5' : 'scale-95'}`}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={t.d} /></svg>
                  </span>
                  {t.label.toUpperCase()}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
