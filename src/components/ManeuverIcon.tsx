import type { Maneuver } from '../lib/nav/types';

/** One arrow glyph per Routes-API maneuver. Drawn on a 48×48 grid, strokes inherit currentColor. */
const P: Record<string, string> = {
  STRAIGHT: 'M24 40V10 M14 20l10-10 10 10',
  DEPART: 'M24 40V10 M14 20l10-10 10 10',
  NAME_CHANGE: 'M24 40V10 M14 20l10-10 10 10',
  MERGE: 'M16 40c0-10 8-12 8-20V10 M14 20l10-10 10 10',
  TURN_RIGHT: 'M14 40V24a8 8 0 0 1 8-8h14 M28 8l8 8-8 8',
  TURN_LEFT: 'M34 40V24a8 8 0 0 0-8-8H12 M20 8l-8 8 8 8',
  TURN_SLIGHT_RIGHT: 'M16 40V28c0-6 4-8 8-12l8-8 M22 8h10v10',
  TURN_SLIGHT_LEFT: 'M32 40V28c0-6-4-8-8-12l-8-8 M26 8H16v10',
  TURN_SHARP_RIGHT: 'M12 10h14a10 10 0 0 1 10 10v8 M28 20l8 8 8-8',
  TURN_SHARP_LEFT: 'M36 10H22a10 10 0 0 0-10 10v8 M4 28l8 8 8-8',
  UTURN_RIGHT: 'M14 40V18a8 8 0 0 1 16 0v10 M22 22l8 8 8-8',
  UTURN_LEFT: 'M34 40V18a8 8 0 0 0-16 0v10 M10 22l8 8 8-8',
  RAMP_RIGHT: 'M16 40V26c0-6 4-8 8-12l6-6 M22 8h10v10',
  RAMP_LEFT: 'M32 40V26c0-6-4-8-8-12l-6-6 M26 8H16v10',
  FORK_RIGHT: 'M20 40V24l12-14 M24 10h8v8 M20 24L10 12',
  FORK_LEFT: 'M28 40V24L16 10 M24 10h-8v8 M28 24l10-12',
  ROUNDABOUT_RIGHT: 'M24 42v-8 M24 34a9 9 0 1 1 9-9 M33 25v-8 M29 21l4-4 4 4',
  ROUNDABOUT_LEFT: 'M24 42v-8 M24 34a9 9 0 1 0-9-9 M15 25v-8 M11 21l4-4 4 4',
  FERRY: 'M8 30l16 8 16-8-4-10H12z M24 20V8',
  FERRY_TRAIN: 'M8 30l16 8 16-8-4-10H12z M24 20V8',
  ARRIVE: 'M24 8v26 M14 14h20l-4 6 4 6H14',
};

export function ManeuverIcon({ m, size = 64, className = '' }: { m: Maneuver | string; size?: number; className?: string }) {
  const d = P[m] ?? P.STRAIGHT;
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={d} />
    </svg>
  );
}
