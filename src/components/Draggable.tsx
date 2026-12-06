import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

type Pos = { x: number; y: number }; // fractions of the parent's width/height (top-left corner)
const load = (k: string): Pos | null => { try { const v = JSON.parse(localStorage.getItem(k) ?? 'null'); return v && typeof v.x === 'number' ? v : null; } catch { return null; } };

/**
 * Drag anywhere on the screen; position is remembered. A short tap still reaches the child (e.g. to expand),
 * a drag does not. Fire `window.dispatchEvent(new Event(resetEvent))` to snap back to the default spot.
 */
export function Draggable({ storageKey, defaultStyle, resetEvent, children }: { storageKey: string; defaultStyle: CSSProperties; resetEvent: string; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Pos | null>(() => load(storageKey));
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean; id: number } | null>(null);
  const justDragged = useRef(false);

  useEffect(() => {
    const r = () => { setPos(null); try { localStorage.removeItem(storageKey); } catch { /* ignore */ } };
    window.addEventListener(resetEvent, r);
    return () => window.removeEventListener(resetEvent, r);
  }, [resetEvent, storageKey]);

  const parentRect = () => (el.current?.offsetParent as HTMLElement | null)?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight);
  const clamp = (x: number, y: number): Pos => {
    const p = parentRect(), w = el.current?.offsetWidth ?? 0, h = el.current?.offsetHeight ?? 0;
    return { x: Math.min(Math.max(0, x), Math.max(0, p.width - w)) / p.width, y: Math.min(Math.max(0, y), Math.max(0, p.height - h)) / p.height };
  };

  const onDown = (e: React.PointerEvent) => {
    const r = el.current!.getBoundingClientRect(), p = parentRect();
    drag.current = { sx: e.clientX, sy: e.clientY, ox: r.left - p.left, oy: r.top - p.top, moved: false, id: e.pointerId };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 8) return;
    if (!d.moved) { d.moved = true; setDragging(true); try { el.current!.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
    setPos(clamp(d.ox + dx, d.oy + dy));
  };
  const onUp = () => {
    const d = drag.current; drag.current = null;
    if (d?.moved) { justDragged.current = true; setTimeout(() => (justDragged.current = false), 50); setDragging(false); setPos((p) => { try { if (p) localStorage.setItem(storageKey, JSON.stringify(p)); } catch { /* ignore */ } return p; }); }
  };

  const style: CSSProperties = pos ? { left: `${pos.x * 100}%`, top: `${pos.y * 100}%` } : defaultStyle;
  return (
    <div ref={el} className={`absolute z-10 touch-none select-none ${dragging ? 'dragging' : ''}`} style={{ ...style, transition: dragging || pos ? 'none' : 'bottom .42s var(--spring)' }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onClickCapture={(e) => { if (justDragged.current) { e.stopPropagation(); e.preventDefault(); } }}>
      {children}
    </div>
  );
}
