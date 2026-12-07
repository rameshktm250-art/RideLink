import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Bike, Rider } from '../../lib/data/types';
import { Avatar } from '../Riders';
import type { Maneuver } from '../../lib/nav/types';
import { modelById } from '../../lib/data/models';
import { formatPlate, BikePhoto } from '../BikeBits';
import { ManeuverIcon } from '../ManeuverIcon';
import { Icon } from '../Icon';
import { Expand } from '../Sheet';
import { formatDistance, type Units } from '../../lib/format';

/** Small floating rider card on the map: name, plate, model. Tap to cascade open. */
export function RiderCard({ rider, riders, onSwitch, bike, gps, bt }: {
  rider?: Rider; riders: Rider[]; onSwitch: (r: Rider) => void; bike?: Bike; gps: 'none' | 'coarse' | 'precise'; bt: 'off' | 'bike' | 'dash';
}) {
  const [open, setOpen] = useState(false);
  const model = bike ? modelById(bike.modelId).label.replace(/\s*\(.*\)$/, '') : '';
  return (
    <div className={`ridercard ktm-cut pointer-events-auto ${open ? 'open' : ''}`}>
      <button className="flex w-full items-center gap-2.5 p-1.5 pr-3 text-left" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Rider and bike">
        <span className="relative shrink-0">
          <BikePhoto id={bike?.coverId ?? bike?.photoIds?.[0]} className="h-9 w-9" rounded="rounded-[6px]" />
          <span className={`dot ${gps === 'precise' ? 'bg-green-400' : gps === 'coarse' ? 'bg-amber-400 animate-pulse' : 'bg-zinc-500 animate-pulse'}`} title="GPS" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-extrabold uppercase leading-tight tracking-wide">{rider?.name || 'Rider'}</span>
          <span className="flex items-center gap-1.5 text-[11px] leading-tight">
            {bike?.plate && <span className="mini-plate">{formatPlate(bike.plate)}</span>}
            <span className="truncate opacity-60">{bike ? model : 'Add your bike'}</span>
          </span>
        </span>
        <span className={`ml-1 grid h-5 w-5 shrink-0 place-items-center rounded-full ${bt === 'dash' ? 'bg-green-500/20 text-green-400' : bt === 'bike' ? 'bg-sky-500/20 text-sky-300' : 'text-white/30'}`} title="Bluetooth"><Icon name="bluetooth" size={12} /></span>
      </button>
      <Expand open={open}>
        <div className="space-y-2 px-2 pb-2">
          {bike && <BikePhoto id={bike.coverId ?? bike.photoIds?.[0]} className="h-28 w-full" rounded="rounded-[6px]" />}
          {riders.length > 1 && (
            <div className="space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-[.14em] opacity-50">Who's riding?</div>
              {riders.map((r) => (
                <button key={r.id} className={`flex w-full items-center gap-2 rounded px-1 py-1 text-left text-[12px] font-bold uppercase ${r.id === rider?.id ? 'bg-white/10' : ''}`} onClick={() => onSwitch(r)}>
                  <Avatar r={r} size={22} />{r.name || 'Rider'}{r.id === rider?.id && <Icon name="check" size={14} className="ml-auto text-accent" />}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <Link to="/garage" className="cardbtn">Profiles & bikes</Link>
            <Link to="/connect" className="cardbtn">{bt === 'dash' ? 'Dash linked' : bt === 'bike' ? 'Bike connected' : 'Connect bike'}</Link>
          </div>
        </div>
      </Expand>
    </div>
  );
}

/** Compact KTM-style turn banner: black maneuver block + orange distance/street. "Then" cascades in only when close. */
export function TurnBanner({ maneuver, distanceM, instruction, road, rerouting, then, thenGapM, units, onDash }: {
  maneuver: Maneuver; distanceM: number; instruction: string; road?: string; rerouting: boolean;
  then?: Maneuver; thenGapM?: number; units: Units; onDash: boolean;
}) {
  const showThen = !!then && thenGapM != null && thenGapM < 400 && !rerouting;
  // Google-style: big distance, then just the road name (full sentence only when there's no road name)
  const line = rerouting ? 'Finding a motorcycle route' : streetOf(road, instruction);
  return (
    <div className="pointer-events-auto">
      <div className={`gbanner slide-down ${rerouting ? 'rerouting' : ''} ${showThen ? 'has-then' : ''}`} key={instruction}>
        <ManeuverIcon m={rerouting ? 'STRAIGHT' : maneuver} size={42} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="gbanner-dist">{rerouting ? 'Rerouting…' : formatDistance(distanceM, units)}</div>
          <div className="truncate text-[16px] font-bold leading-tight">{line}</div>
        </div>
        {onDash && <span className="dash-tag" title="Shown on your dashboard"><Icon name="bluetooth" size={11} />TFT</span>}
      </div>
      {showThen && (
        <div className="gthen pop">Then <ManeuverIcon m={then!} size={16} /><span className="opacity-70">{formatDistance(thenGapM!, units)}</span></div>
      )}
    </div>
  );
}

/** Banner shows just the street, like Google ("Wakwella Rd"), not "ROYAL TASTE CAFETERIA onto Wakwella Rd". Display only. */
export function streetOf(road: string | undefined, instruction: string): string {
  const pick = (t: string) => { const m = t.match(/\b(?:onto|on to|on|toward|towards|into)\s+(.+)$/i); return (m ? m[1] : t).replace(/[.。]\s*$/, '').trim(); };
  const r = road?.trim();
  if (r) return / onto | toward /i.test(r) ? pick(r) : r;
  return pick(instruction);
}
