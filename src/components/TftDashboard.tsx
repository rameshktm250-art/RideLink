import { useSimTft } from '../lib/ble/dashLink';
import { formatClock, formatDistance, formatDuration, type Units } from '../lib/format';
import { ManeuverIcon } from './ManeuverIcon';

/**
 * Software model of a motorcycle TFT navigation page. It renders the DashPayload exactly as an adapter would
 * receive it. It is generic: it is NOT a copy of any manufacturer's screen layout.
 */
export function TftDashboard({ units = 'metric', compact = false }: { units?: Units; compact?: boolean }) {
  const p = useSimTft((s) => s.payload);
  const idle = !p || p.kind === 'idle';
  return (
    <div className={`tft relative overflow-hidden rounded-2xl text-white ${compact ? 'p-3' : 'p-4'} select-none`} aria-label="Simulated motorcycle dashboard">
      <div className="absolute right-3 top-2 text-[10px] tracking-widest text-orange-400/80">SIMULATED</div>
      {idle ? (
        <div className={`flex ${compact ? 'h-24' : 'h-36'} flex-col items-center justify-center gap-1 text-zinc-500`}>
          <div className="display text-3xl text-zinc-400">{formatClock(new Date())}</div>
          <div className="text-xs">No active navigation</div>
        </div>
      ) : p.kind === 'arrived' ? (
        <div className={`flex ${compact ? 'h-24' : 'h-36'} flex-col items-center justify-center`}>
          <ManeuverIcon m="ARRIVE" size={56} className="text-orange-500" />
          <div className="display text-2xl">Arrived</div>
        </div>
      ) : (
        <div>
          <div className="flex items-center gap-4">
            <ManeuverIcon m={p.maneuver} size={compact ? 64 : 84} className={p.kind === 'rerouting' ? 'text-zinc-600' : 'text-orange-500'} />
            <div className="min-w-0 flex-1">
              <div className={`display leading-none ${compact ? 'text-4xl' : 'text-5xl'}`}>{p.kind === 'rerouting' ? '…' : formatDistance(p.distanceToTurnM, units)}</div>
              <div className="mt-1 truncate text-sm text-zinc-300">{p.kind === 'rerouting' ? 'Rerouting' : p.roadName || ' '}</div>
            </div>
            <div className="text-right">
              <div className="display text-4xl leading-none">{p.speedKmh}</div>
              <div className="text-[10px] text-zinc-500">{units === 'metric' ? 'KM/H' : 'KM/H'}</div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-zinc-800 pt-2 text-center">
            <Stat l="ETA" v={formatClock(new Date(p.etaMs))} />
            <Stat l="Left" v={formatDistance(p.remainingDistanceM, units)} />
            <Stat l="Time" v={formatDuration(p.remainingDurationS)} />
          </div>
        </div>
      )}
    </div>
  );
}
const Stat = ({ l, v }: { l: string; v: string }) => (
  <div><div className="text-[10px] tracking-widest text-zinc-500">{l.toUpperCase()}</div><div className="display text-xl">{v}</div></div>
);
