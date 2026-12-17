import { useEffect, useState } from 'react';

type Blob = { id: number; x: number; y: number; s: number; d: number; delay: number };
let seq = 0;
const make = (first = false): Blob => ({
  id: ++seq, x: 5 + Math.random() * 90, y: 4 + Math.random() * 92, s: 150 + Math.random() * 170,
  d: 3.2 + Math.random() * 2.6, delay: first ? Math.random() * 2.2 : Math.random() * 0.8,
});

/**
 * Soft orange lights that glow up and fade away at random spots behind a page, then appear somewhere else.
 * Sits behind the content (pointer-events off); only opacity/transform animate, so it stays smooth.
 */
export function GlowField({ count = 5, className = '' }: { count?: number; className?: string }) {
  const [blobs, setBlobs] = useState<Blob[]>(() => Array.from({ length: count }, () => make(true)));
  const [off, setOff] = useState(false);
  useEffect(() => { setOff(matchMedia('(prefers-reduced-motion: reduce)').matches); }, []);
  if (off) return null;
  return (
    <div className={`glowfield ${className}`} aria-hidden="true">
      {blobs.map((b, i) => (
        <span key={b.id} style={{ left: `${b.x}%`, top: `${b.y}%`, width: b.s, height: b.s, animationDuration: `${b.d}s`, animationDelay: `${b.delay}s` }}
          onAnimationEnd={() => setBlobs((all) => all.map((x, k) => (k === i ? make() : x)))} />
      ))}
    </div>
  );
}
