import { useEffect, useRef, useState } from 'react';

/** Gen3 Connect icon (B3): orange route sweeping up into an arrow, "Gen 3" label. Original artwork. */
export function GenIcon({ size = 64, label = true, rounded = true }: { size?: number; label?: boolean; rounded?: boolean }) {
  const id = `g3${size}${label ? 'l' : ''}`;
  return (
    <svg width={size} height={size} viewBox="0 0 400 400" aria-hidden="true" style={rounded ? { borderRadius: size * 0.225 } : undefined}>
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2b2e35" /><stop offset=".6" stopColor="#15171b" /><stop offset="1" stopColor="#0a0b0d" /></linearGradient>
        <radialGradient id={`${id}h`} cx=".62" cy=".42" r=".55"><stop offset="0" stopColor="#ff6a00" stopOpacity=".32" /><stop offset="1" stopColor="#ff6a00" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}r`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#ff7a10" /><stop offset=".6" stopColor="#ff8a22" /><stop offset="1" stopColor="#ffb055" /></linearGradient>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffb055" /><stop offset="1" stopColor="#ff6a00" /></linearGradient>
        <filter id={`${id}b`}><feGaussianBlur stdDeviation="9" /></filter>
      </defs>
      <rect width="400" height="400" fill={`url(#${id}bg)`} />
      <circle cx="250" cy="170" r="210" fill={`url(#${id}h)`} />
      <path d="M-10 300 L410 220" stroke="#fff" strokeOpacity=".05" strokeWidth="16" />
      <path d="M120 -10 L180 410" stroke="#fff" strokeOpacity=".04" strokeWidth="12" />
      <path d="M92 318 C 92 236, 226 262, 226 176" fill="none" stroke="#ff6a00" strokeWidth="54" strokeLinecap="round" opacity=".35" filter={`url(#${id}b)`} />
      <path className="gi-route" d="M92 318 C 92 236, 226 262, 226 176" fill="none" stroke={`url(#${id}r)`} strokeWidth="32" strokeLinecap="round" />
      <path className="gi-head" d="M226 70 L292 182 Q296 190 288 188 L226 164 L164 188 Q156 190 160 182 Z" fill={`url(#${id}a)`} />
      <path d="M226 70 L292 182 Q296 190 288 188 L226 164 Z" fill="#000" opacity=".12" />
      <circle cx="92" cy="318" r="27" fill="#fff" /><circle cx="92" cy="318" r="12" fill="#ff6a00" />
      {label && <text x="350" y="352" textAnchor="end" fontFamily="Poppins, sans-serif" fontWeight="800" fontSize="46" fill="#fff" letterSpacing="-1">Gen <tspan fill="#ff7a10">3</tspan></text>}
    </svg>
  );
}

/** kept for older imports: the small brand mark is now the Gen3 Connect icon */
export const Mark = ({ size = 64 }: { size?: number }) => <GenIcon size={size} label={false} />;

/** Fixed intro text. Not configurable anywhere in the app. */
const TAGLINE = 'RIDE · LINK · RACE';
const POWERED_BY = 'RoMi';

const NAME = 'Gen3 Connect';
const GLOWS = Array.from({ length: 7 }, (_, i) => ({
  x: 8 + Math.random() * 84, y: 6 + Math.random() * 88, s: 140 + Math.random() * 200, d: 0.05 + i * 0.12 + Math.random() * 0.15,
}));

/**
 * Opening intro, "Glow" (~2.3 s, tap to skip). Orange lights bloom at random spots on a dark screen, the Gen 3 icon
 * floats up in the middle with a soft ring wave, "Gen3 Connect" rises letter by letter and a short orange route streaks
 * under it. Then the dark layer closes into the icon like an iris and the map underneath settles into place.
 * Only opacity / transform / clip-path animate, so it stays smooth on every iPhone.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  // the app re-renders often while starting (location, sign-in, bike); keep the timers running through that
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => {
    const html = document.documentElement; html.classList.add('intro-on');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t1 = setTimeout(() => setLeaving(true), reduce ? 700 : 1750);
    const t2 = setTimeout(() => done.current(), reduce ? 900 : 2350);
    return () => { clearTimeout(t1); clearTimeout(t2); html.classList.remove('intro-on'); };
  }, []);
  useEffect(() => { if (leaving) document.documentElement.classList.remove('intro-on'); }, [leaving]);
  const skip = () => { if (leaving) return; setLeaving(true); setTimeout(() => done.current(), 560); };

  return (
    <div className={`gl-intro ${leaving ? 'leave' : ''}`} onClick={skip} role="dialog" aria-label="Gen3 Connect intro">
      <div className="gl-glows" aria-hidden="true">
        {GLOWS.map((g, i) => <span key={i} style={{ left: `${g.x}%`, top: `${g.y}%`, width: g.s, height: g.s, animationDelay: `${g.d}s` }} />)}
      </div>
      <div className="gl-core">
        <div className="gl-icon"><i /><i /><GenIcon size={104} /></div>
        <div className="gl-name" aria-label={NAME}>
          {NAME.split('').map((c, i) => <span key={i} className={i >= 5 ? 'acc' : ''} style={{ animationDelay: `${0.5 + i * 0.035}s` }}>{c === ' ' ? '\u00a0' : c}</span>)}
        </div>
        <svg className="gl-route" viewBox="0 0 200 14" aria-hidden="true"><path pathLength={1} d="M4 10 C 50 10, 70 4, 110 4 S 170 9, 196 6" /><circle r="3.2" /></svg>
        <div className="gl-tag">{TAGLINE}</div>
      </div>
      <div className="gl-by">POWERED BY <b>{POWERED_BY}</b></div>
    </div>
  );
}
