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

/**
 * Opening intro, "Route" (plays on every open, ~2.4 s, tap to skip). Built from the app's own look:
 * a glowing orange route draws itself up the screen like a ride on the map, the Gen 3 icon lands where the route ends,
 * "Gen3 Connect" and the tagline rise in, then everything gently zooms and fades into the app.
 * Only opacity / transform / stroke animations, no skews or masks, so it looks the same on every iPhone.
 */
export function Splash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  // the app re-renders often while starting (location, sign-in, bike); keep the timers running through that
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t1 = setTimeout(() => setLeaving(true), reduce ? 700 : 2000);
    const t2 = setTimeout(() => done.current(), reduce ? 900 : 2450);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);
  const skip = () => { if (leaving) return; setLeaving(true); setTimeout(() => done.current(), 420); };

  return (
    <div className={`rt-intro ${leaving ? 'leave' : ''}`} onClick={skip} role="dialog" aria-label="Gen3 Connect intro">
      {/* the route: from the bottom-left corner, sweeping up to where the icon lands */}
      <svg className="rt-route" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path className="rt-glow" pathLength={1} d="M40 900 C 34 700, 28 470, 52 382 S 104 341, 142 341" />
        <path className="rt-line" pathLength={1} d="M40 900 C 34 700, 28 470, 52 382 S 104 341, 142 341" />
        <circle className="rt-start" cx="37" cy="790" r="9" />
      </svg>
      <div className="rt-core">
        <div className="rt-icon"><GenIcon size={108} /></div>
        <div className="rt-name">Gen3 <span>Connect</span></div>
        <div className="rt-tag">{TAGLINE}</div>
      </div>
      <div className="rt-by">POWERED BY <b>{POWERED_BY}</b></div>
    </div>
  );
}
