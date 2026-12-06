import { useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';

const tabs = [
  { to: '/', label: 'Navigate', d: 'M12 2l7 19-7-4-7 4z' },
  { to: '/garage', label: 'Garage', d: 'M5 17a3 3 0 100-6 3 3 0 000 6zm14 0a3 3 0 100-6 3 3 0 000 6zM8 14h6l3-6h-4M10 8h3' },
  { to: '/connect', label: 'Connect', d: 'M7 7l10 10-5 5V2l5 5L7 17' },
  { to: '/places', label: 'Places', d: 'M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11zm0-8.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z' },
  { to: '/rides', label: 'Timeline', d: 'M4 19h16M6 15l4-5 3 3 5-7' },
];

/**
 * Floating "liquid glass" tab bar: a frosted capsule with a glass lens behind the active tab.
 * The lens stretches as it slides, lifts when pressed, and can be dragged across tabs (release to switch).
 */
export function BottomNav() {
  const { pathname } = useLocation();
  const go = useNavigate();
  const idx = Math.max(0, tabs.findIndex((t) => (t.to === '/' ? pathname === '/' : pathname.startsWith(t.to))));
  const track = useRef<HTMLUListElement>(null);
  const g = useRef<{ x: number; id: number; dragging: boolean } | null>(null);
  const [pressed, setPressed] = useState(false);
  const [dragX, setDragX] = useState<number | null>(null); // lens offset in px while dragging
  const suppressClick = useRef(false);

  const cell = () => (track.current?.clientWidth ?? 0) / tabs.length;
  const nearest = (x: number) => Math.min(tabs.length - 1, Math.max(0, Math.round(x / cell())));

  const onDown = (e: React.PointerEvent) => { g.current = { x: e.clientX, id: e.pointerId, dragging: false }; setPressed(true); };
  const onMove = (e: React.PointerEvent) => {
    const s = g.current; if (!s || !track.current) return;
    if (!s.dragging && Math.abs(e.clientX - s.x) > 8) { s.dragging = true; track.current.setPointerCapture(s.id); }
    if (s.dragging) {
      const left = track.current.getBoundingClientRect().left;
      setDragX(Math.min(cell() * (tabs.length - 1), Math.max(0, e.clientX - left - cell() / 2)));
    }
  };
  const onUp = () => {
    const s = g.current; g.current = null; setPressed(false);
    if (s?.dragging && dragX != null) {
      suppressClick.current = true;
      const i = nearest(dragX);
      setDragX(null);
      if (i !== idx) go(tabs[i].to);
    } else setDragX(null);
  };

  const lensStyle = dragX != null
    ? { width: `${100 / tabs.length}%`, transform: `translateX(${dragX}px)`, transition: 'none' }
    : { width: `${100 / tabs.length}%`, transform: `translateX(${idx * 100}%)` };
  const hover = dragX != null ? nearest(dragX) : idx;

  return (
    <nav className="glass-dock" aria-label="Main">
      <div className="glass-bar">
        <ul ref={track} className="relative flex h-full touch-none select-none"
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          onClickCapture={(e) => { if (suppressClick.current) { suppressClick.current = false; e.preventDefault(); e.stopPropagation(); } }}>
          <span aria-hidden className={`glass-lens-track ${pressed || dragX != null ? 'lifted' : ''}`} style={lensStyle}>
            {/* re-keyed on every move so the lens does a quick liquid stretch */}
            <span key={idx} className="glass-lens" />
          </span>
          {tabs.map((t, i) => (
            <li key={t.to} className="relative z-[1] flex-1">
              <NavLink to={t.to} end={t.to === '/'} draggable={false} aria-label={t.label}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-semibold tracking-wide transition-colors duration-300 ${i === hover ? 'text-accent' : 'text-fg/70'}`}>
                <svg className={`transition-transform duration-300 ${i === hover ? 'scale-110' : ''}`} width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={i === hover ? 2.3 : 1.9} strokeLinecap="round" strokeLinejoin="round"><path d={t.d} /></svg>
                {t.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
