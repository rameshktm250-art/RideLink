import { useEffect, useRef, useState } from 'react';
import { useTelemetry, isFresh } from '../lib/ble/telemetry';
import { useSettings } from '../state/settings';
import { Expand } from './Sheet';
import { ShiftLeds } from './ShiftLight';

/** Smoothly chases a target number (critically-damped spring, ~60 fps). */
export function useTween(target: number, stiffness = 14) {
  const [v, setV] = useState(target);
  const cur = useRef(target), vel = useRef(0), raf = useRef(0), last = useRef(0);
  useEffect(() => {
    cancelAnimationFrame(raf.current);
    last.current = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last.current) / 1000); last.current = now;
      const k = stiffness, c = 2 * Math.sqrt(k);
      vel.current += (k * (target - cur.current) - c * vel.current) * dt;
      cur.current += vel.current * dt;
      if (Math.abs(target - cur.current) < 0.05 && Math.abs(vel.current) < 0.05) { cur.current = target; setV(target); return; }
      setV(cur.current);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [target, stiffness]);
  return v;
}

/**
 * Compact floating speed card: big slanted speed number + a progress bar.
 * The bar and number turn orange above the rider's speed alert. Tap to cascade open RPM, gear and ride stats.
 * RPM/gear only come from the bike (BIKE) or a test ride (SIM); never invented.
 */
export function SpeedCard({ speedKmh, maxKmh, plate, simple, round }: { speedKmh: number; maxKmh?: number; plate?: string; simple?: boolean; round?: boolean }) {
  const st = useSettings();
  const tel = useTelemetry();
  const [open, setOpen] = useState(false);
  const live = tel.source != null && isFresh(tel);
  const bikeSpeed = live && tel.source === 'bike' && tel.wheelKmh != null ? tel.wheelKmh : null;
  const raw = Math.max(0, bikeSpeed ?? speedKmh);
  const shown = useTween(raw);
  const scale = Math.max(60, st.speedScaleKmh);
  const over = st.speedAlertKmh > 0 && raw > st.speedAlertKmh;
  const rpm = live ? tel.rpm : null;
  const gear = live ? tel.gear : null;
  const rpmShown = useTween(rpm ?? 0, 22);
  const rpmFrac = Math.min(1, rpmShown / Math.max(4000, st.rpmMax));
  const red = rpm != null && rpm >= st.redlineRpm;
  const nearShift = st.shiftLight && rpm != null && rpm >= st.shiftRpm - 1500;
  const src = tel.source === 'sim' ? 'SIM' : bikeSpeed != null ? 'BIKE' : 'GPS';

  // ride average (only while moving) for the compact drop-down
  const avg = useRef({ sum: 0, n: 0 });
  useEffect(() => { if (raw > 3) { avg.current.sum += raw; avg.current.n++; } }, [raw]);
  const avgKmh = avg.current.n ? avg.current.sum / avg.current.n : null;

  if (round) {
    // Waze-style dial: round speed, your speed-alert limit in a red ring; tap for max / avg / gear / RPM
    const seg = 5, lit = Math.round(rpmFrac * seg);
    return (
      <div className="relative pointer-events-auto" role="group" aria-label={`Speed ${Math.round(raw)} kilometres per hour`}>
        <button className={`speed-dial press ${over ? 'over' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Hide speed details' : 'Show speed details'}>
          <span className="sd-num tabular-nums">{Math.round(shown)}</span><span className="sd-unit">km/h</span>
          {nearShift && <span className="sd-shift" />}
        </button>
        {st.speedAlertKmh > 0 && <span className="speed-limit" aria-label={`Speed alert ${st.speedAlertKmh}`}>{st.speedAlertKmh}</span>}
        {open && (
          <div className="sd-pop pop">
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
              <div>Max <b>{maxKmh != null ? Math.round(maxKmh) : '—'}</b></div>
              <div>Avg <b>{avgKmh != null ? Math.round(avgKmh) : '—'}</b></div>
              <div>Gear <b>{gear == null ? '—' : gear === 0 ? 'N' : gear}</b></div>
              <div>RPM <b className={red ? 'text-red-400' : ''}>{rpm != null ? `${(rpmShown / 1000).toFixed(1)}k` : '—'}</b></div>
            </div>
            <div className="mt-1.5 flex gap-[3px]">{Array.from({ length: seg }, (_, i) => (
              <i key={i} className="h-[5px] flex-1 rounded-full" style={{ background: i < lit ? (i >= seg - 1 ? '#ef4444' : i >= seg - 2 ? '#facc15' : '#22c55e') : 'rgba(255,255,255,.14)' }} />))}
            </div>
            <div className="mt-1 text-[9.5px] opacity-60">{src}{rpm == null ? ' · RPM/gear when the dashboard link is on' : ''}</div>
          </div>
        )}
      </div>
    );
  }

  if (simple) {
    // mockup 5: compact card, compact two-column drop-down
    const seg = 5, lit = Math.round(rpmFrac * seg);
    return (
      <div className={`speedcard simple pointer-events-auto ${over ? 'over' : ''} ${open ? 'open' : ''}`} role="group" aria-label={`Speed ${Math.round(raw)} kilometres per hour`}>
        <button className="block w-full text-left" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Collapse speed details' : 'Expand speed details'}>
          <div className="flex items-baseline gap-1.5 px-2.5 py-1.5">
            <span className="speed-num tabular-nums">{Math.round(shown)}</span>
            <span className="text-[10px] font-semibold opacity-70">KM/H</span>
            {open && <span className={`ml-auto text-[9.5px] font-bold ${src === 'BIKE' ? 'text-green-400' : src === 'SIM' ? 'text-amber-400' : 'opacity-60'}`}>{over ? 'SLOW' : src}</span>}
          </div>
          {!open && nearShift && <div className="flex justify-center px-2 pb-1.5"><ShiftLeds /></div>}
        </button>
        <Expand open={open}>
          <div className="px-2.5 pb-2">
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10.5px] opacity-80">
              <div>Max <b className="text-white">{maxKmh != null ? Math.round(maxKmh) : '—'}</b></div>
              <div>Avg <b className="text-white">{avgKmh != null ? Math.round(avgKmh) : '—'}</b></div>
              <div>Gear <b className="text-white">{gear == null ? '—' : gear === 0 ? 'N' : gear}</b></div>
              <div>RPM <b className={red ? 'text-red-400' : 'text-white'}>{rpm != null ? `${(rpmShown / 1000).toFixed(1)}k` : '—'}</b></div>
            </div>
            <div className="mt-1.5 flex gap-[3px]">{Array.from({ length: seg }, (_, i) => (
              <i key={i} className="h-[5px] flex-1 rounded-full" style={{ background: i < lit ? (i >= seg - 1 ? '#ef4444' : i >= seg - 2 ? '#facc15' : '#22c55e') : 'rgba(255,255,255,.12)' }} />))}
            </div>
            {rpm == null && <div className="mt-1 text-[9.5px] opacity-50">RPM/gear when the dashboard link is on</div>}
          </div>
        </Expand>
      </div>
    );
  }

  return (
    <div className={`speedcard pointer-events-auto ${'ktm-cut'} ${over ? 'over' : ''}`} role="group" aria-label={`Speed ${Math.round(raw)} kilometres per hour`}>
      <button className="block w-full text-left" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Collapse speed details' : 'Expand speed details'}>
        <div className="flex items-end gap-2 px-3 pt-2">
          <span className={simple ? 'speed-num tabular-nums' : 'ktm-num text-[40px] leading-[.85] tabular-nums'}>{Math.round(shown)}</span>
          <span className={simple ? 'pb-0.5 text-[12px] font-semibold opacity-70' : 'pb-0.5 text-[10px] font-extrabold tracking-[.18em] opacity-70'}>KM/H</span>
          <span className="ml-auto flex items-center gap-1.5 pb-1">
            {!simple && gear != null && <span className="gear-chip">{gear === 0 ? 'N' : gear}</span>}
            {!simple && <span className={`src-tag ${src === 'BIKE' ? 'text-green-400' : src === 'SIM' ? 'text-amber-400' : 'opacity-50'}`}>{over ? 'SLOW' : src}</span>}
          </span>
        </div>
        {simple ? (
          // navigation: just the number, like Google. The shift LEDs still show when the bike sends RPM.
          // mockup look: just the speed. The shift LEDs only appear near the shift point, so the light still works.
          <div className={nearShift ? 'mx-3 mb-2 mt-1.5 flex justify-center' : 'pb-2.5'}>{nearShift && <ShiftLeds />}</div>
        ) : (<>
        <div className="mx-3 mt-1.5 flex justify-center"><ShiftLeds /></div>
        <div className="speedbar mx-3 mt-1">
          <span className="fill" style={{ transform: `scaleX(${Math.min(1, shown / scale)})` }} />
          {st.speedAlertKmh > 0 && <span className="notch" style={{ left: `${Math.min(100, (st.speedAlertKmh / scale) * 100)}%` }} />}
        </div>
        <div className="mx-3 mb-2 mt-0.5 flex justify-between text-[8px] font-bold tabular-nums opacity-40"><span>0</span><span>{Math.round(scale / 2)}</span><span>{scale}</span></div>
        </>)}
      </button>
      <Expand open={open}>
        <div className="space-y-2 border-t border-white/10 px-3 pb-3 pt-2 text-xs">
          {simple && <div className="flex items-center justify-between"><span className="font-bold opacity-60">{gear != null ? `Gear ${gear === 0 ? 'N' : gear}` : 'Source'}</span><span className={`src-tag ${src === 'BIKE' ? 'text-green-400' : src === 'SIM' ? 'text-amber-400' : 'opacity-60'}`}>{src}</span></div>}
          {simple && <div className="flex justify-center"><ShiftLeds /></div>}
          <div>
            <div className="flex justify-between font-bold"><span className="opacity-60">RPM</span><span className={`tabular-nums ${red ? 'text-red-400' : ''}`}>{rpm != null ? Math.round(rpmShown).toLocaleString() : '—'}</span></div>
            <div className="rpmbar mt-1"><span className={`fill ${red ? 'red' : ''}`} style={{ transform: `scaleX(${rpmFrac})` }} /><span className="redzone" style={{ left: `${(st.redlineRpm / Math.max(4000, st.rpmMax)) * 100}%` }} /></div>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <Mini l="Max" v={maxKmh != null ? `${Math.round(maxKmh)}` : '—'} />
            <Mini l="Alert" v={st.speedAlertKmh ? `${st.speedAlertKmh}` : 'Off'} />
            <Mini l="Gear" v={gear == null ? '—' : gear === 0 ? 'N' : `${gear}`} />
            {live && tel.coolantC != null && <Mini l="Coolant" v={`${Math.round(tel.coolantC)}°`} />}
            {live && tel.voltage != null && <Mini l="Battery" v={`${tel.voltage.toFixed(1)}V`} />}
          </div>
          {rpm == null && <div className="opacity-60">{tel.status === 'unsupported' ? 'This bike does not send RPM.' : 'RPM and gear appear when the dashboard link is on.'}</div>}
          {plate && <div className="text-center font-extrabold tracking-[.12em] opacity-70">{plate}</div>}
          <div className="text-center text-[10px] opacity-50">Drag to move · <button className="underline" onClick={() => window.dispatchEvent(new Event('rl:speed-reset'))}>reset position</button></div>
        </div>
      </Expand>
    </div>
  );
}

const Mini = ({ l, v }: { l: string; v: string }) => (
  <div className="rounded-md bg-white/5 px-1 py-1"><div className="text-[9px] font-bold uppercase tracking-wider opacity-50">{l}</div><div className="ktm-num text-base leading-tight">{v}</div></div>
);
