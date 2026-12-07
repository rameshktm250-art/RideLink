import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * iOS-style back gesture: put your thumb on the left edge and swipe right. The screen follows your finger
 * (with a soft shadow on its edge); let go past ~a third of the screen, or flick, and it goes back. Not on the map screen.
 */
export function EdgeBack() {
  const loc = useLocation();
  const go = useNavigate();
  useEffect(() => {
    if (loc.pathname === '/') return;
    let x0 = 0, y0 = 0, t0 = 0, dx = 0, active = false, decided = false;
    const page = () => document.querySelector<HTMLElement>('.page-anim');
    const set = (x: number, anim = false) => {
      const el = page(); if (!el) return;
      el.style.transition = anim ? 'transform .26s cubic-bezier(.2,.8,.2,1), box-shadow .26s' : 'none';
      el.style.transform = x ? `translate3d(${x}px,0,0)` : '';
      el.style.boxShadow = x ? '-12px 0 28px rgba(0,0,0,.45)' : '';
    };
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      if (e.touches.length !== 1 || t.clientX > 24) return;
      x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); dx = 0; active = true; decided = false;
    };
    const move = (e: TouchEvent) => {
      if (!active) return;
      const t = e.touches[0];
      const mx = t.clientX - x0, my = t.clientY - y0;
      if (!decided) {
        if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
        decided = true;
        if (Math.abs(my) > Math.abs(mx) || mx < 0) { active = false; return; } // a scroll, not a back swipe
      }
      e.preventDefault();
      dx = Math.max(0, mx);
      set(dx);
    };
    const end = () => {
      if (!active) return;
      active = false;
      const fast = dx / Math.max(1, Date.now() - t0) > 0.5;
      if (dx > window.innerWidth * 0.33 || (fast && dx > 40)) {
        set(window.innerWidth, true);
        setTimeout(() => { set(0); if (window.history.length > 1) go(-1); else go('/'); }, 240);
      } else set(0, true);
    };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: false });
    document.addEventListener('touchend', end);
    document.addEventListener('touchcancel', end);
    return () => {
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', end);
      set(0);
    };
  }, [loc.pathname, go]);
  return null;
}
