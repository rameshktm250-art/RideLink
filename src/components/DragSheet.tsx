import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Half sheet that can be pulled down to close (grab the handle or the title), like iOS sheets. */
export function DragSheet({ onClose, label, children }: { onClose: () => void; label: string; children: ReactNode }) {
  const [dy, setDy] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const s = useRef<{ y: number; t: number } | null>(null);
  const close = () => { setLeaving(true); setTimeout(onClose, 220); };
  const down = (e: React.PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); s.current = { y: e.clientY, t: Date.now() }; };
  const move = (e: React.PointerEvent) => { if (s.current) setDy(Math.max(0, e.clientY - s.current.y)); };
  const up = (e: React.PointerEvent) => {
    const st = s.current; s.current = null; if (!st) return;
    const d = e.clientY - st.y, v = d / Math.max(1, Date.now() - st.t);
    if (d > 90 || v > 0.6) close(); else setDy(0);
  };
  return createPortal(
    <div className={`tsheet-dim ${leaving ? 'leave' : ''}`} onClick={close}>
      <div className={`tsheet ${leaving ? 'leave' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={label}
        style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}>
        <div className="tsheet-drag" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><div className="tsheet-grab" /></div>
        {children}
      </div>
    </div>, document.body);
}
