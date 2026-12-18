import { useEffect, useRef, useState, type ReactNode } from 'react';

export type Snap = 'peek' | 'half' | 'full';
const ORDER: Snap[] = ['peek', 'half', 'full'];

/**
 * Draggable bottom sheet with three snap points. Tap the handle to cycle, drag to move, flick to snap.
 * Height is animated with a spring-like cubic-bezier; content fades in as it expands.
 */
export function Sheet({ snap, onSnap, peek, half = 0.5, full = 0.88, children, header, safeBottom, dock, className = '' }: {
  snap: Snap; onSnap: (s: Snap) => void; peek: number; half?: number; full?: number; children: ReactNode; header?: ReactNode; safeBottom?: boolean; dock?: boolean; className?: string;
}) {
  const vh = () => window.innerHeight;
  const heightFor = (s: Snap) => (s === 'peek' ? peek : s === 'half' ? Math.max(peek + 40, vh() * half) : vh() * full);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; h: number; t: number } | null>(null);
  const [, force] = useState(0);
  useEffect(() => { const r = () => force((n) => n + 1); window.addEventListener('resize', r); return () => window.removeEventListener('resize', r); }, []);

  const h = drag ?? heightFor(snap);
  const onDown = (e: React.PointerEvent) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); start.current = { y: e.clientY, h: heightFor(snap), t: Date.now() }; };
  const onMove = (e: React.PointerEvent) => { if (!start.current) return; const nh = start.current.h + (start.current.y - e.clientY); setDrag(Math.min(vh() * 0.95, Math.max(peek * 0.8, nh))); };
  const onUp = (e: React.PointerEvent) => {
    const s0 = start.current; start.current = null;
    if (!s0) return;
    const dy = s0.y - e.clientY;
    if (Math.abs(dy) < 6) { setDrag(null); onSnap(ORDER[(ORDER.indexOf(snap) + 1) % 3]); return; } // tap → next
    const v = dy / Math.max(1, Date.now() - s0.t); // px/ms, + = up
    const cur = s0.h + dy;
    let target: Snap;
    if (v > 0.6) target = ORDER[Math.min(2, ORDER.indexOf(snap) + 1)];
    else if (v < -0.6) target = ORDER[Math.max(0, ORDER.indexOf(snap) - 1)];
    else target = ORDER.reduce((a, b) => (Math.abs(heightFor(b) - cur) < Math.abs(heightFor(a) - cur) ? b : a));
    setDrag(null); onSnap(target);
  };

  return (
    <section className={`sheet ${safeBottom ? 'safe-b' : ''} ${className}`} style={{ height: dock ? `calc(${h}px + var(--dock-space))` : safeBottom ? `calc(${h}px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom)))` : h, paddingBottom: dock ? 'var(--dock-space)' : undefined, maxHeight: 'calc(100% - var(--safe-area-inset-top, env(safe-area-inset-top)) - 64px)', transition: drag == null ? undefined : 'none' }} data-snap={snap}>
      <div className="touch-none select-none pt-2" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        role="button" aria-label={snap === 'full' ? 'Collapse panel' : 'Expand panel'} tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onSnap(ORDER[(ORDER.indexOf(snap) + 1) % 3]); }}>
        <div className="mx-auto mb-2 h-1.5 w-11 rounded-full bg-muted/40" />
        {header}
      </div>
      <div className={`sheet-body no-scrollbar min-h-0 ${snap === 'peek' && drag == null ? 'invisible overflow-hidden' : 'overflow-y-auto'}`}>{children}</div>
    </section>
  );
}

/** Accordion block that animates open/closed (grid-rows trick, no height measuring). */
export function Expand({ open, children }: { open: boolean; children: ReactNode }) {
  // closed panels are inert: not focusable, not tappable, hidden from screen readers
  return <div className={`expand ${open ? 'open' : ''}`} {...(open ? {} : { inert: '' as any, 'aria-hidden': true })}><div className="min-h-0 overflow-hidden">{children}</div></div>;
}
