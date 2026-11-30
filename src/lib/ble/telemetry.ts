import { create } from 'zustand';

/** Live engine values. `source` says where they came from; nothing here is ever invented for a real ride. */
export interface Telemetry {
  rpm: number | null;
  gear: number | null;
  wheelKmh: number | null;
  coolantC: number | null;
  fuelRaw: number | null;
  voltage: number | null;
  source: 'bike' | 'sim' | null;
  ts: number;
  /** 'unsupported' = the bike has no engine-data channel; 'waiting' = asked, nothing yet */
  status: 'off' | 'waiting' | 'live' | 'unsupported';
  set(p: Partial<Telemetry>): void;
  reset(): void;
}
const blank = { rpm: null, gear: null, wheelKmh: null, coolantC: null, fuelRaw: null, voltage: null, source: null, ts: 0, status: 'off' as const };
export const useTelemetry = create<Telemetry>((set) => ({
  ...blank,
  set: (p) => set({ ...p, ts: Date.now() }),
  reset: () => set(blank),
}));
export const isFresh = (t: Pick<Telemetry, 'ts'>, ms = 4000) => Date.now() - t.ts < ms;

/** Test-ride only: a plausible 6-speed RPM/gear for the simulated speed. Shown as SIM, never mixed with bike data. */
export function simulatedEngine(speedKmh: number, redline = 10000): { rpm: number; gear: number } {
  if (speedKmh < 2) return { rpm: 1500, gear: 0 };
  const topOfGear = [0, 32, 55, 78, 100, 122, 160]; // km/h at ~redline
  let g = 1; while (g < 6 && speedKmh > topOfGear[g] * 0.78) g++;
  const rpm = Math.round(Math.min(redline * 1.05, 2200 + (speedKmh / topOfGear[g]) * (redline - 2200)));
  return { rpm, gear: g };
}
