import { create } from 'zustand';
import type { Units } from '../lib/format';

export type WidgetId = 'eta' | 'remaining' | 'speed' | 'tft';

interface Settings {
  theme: 'dark' | 'light';
  units: Units;
  voice: boolean;
  preferTwoWheeler: boolean;
  avoidHighways: boolean;
  avoidTolls: boolean;
  avoidFerries: boolean;
  region: string;
  widgets: Record<WidgetId, boolean>;
  safetyLock: boolean;       // lock the UI while the phone is moving fast
  speedAlertKmh: number;     // 0 = off
  notifyMaintenance: boolean;
  set<K extends keyof Omit<Settings, 'set' | 'toggleWidget'>>(k: K, v: Settings[K]): void;
  toggleWidget(w: WidgetId): void;
}

const KEY = 'rl.settings';
const defaults = {
  theme: 'dark' as const, units: 'metric' as Units, voice: true, preferTwoWheeler: true,
  avoidHighways: false, avoidTolls: false, avoidFerries: false, region: 'lk',
  widgets: { eta: true, remaining: true, speed: true, tft: false },
  safetyLock: true, speedAlertKmh: 0, notifyMaintenance: true,
};
const load = () => { try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return defaults; } };

export const useSettings = create<Settings>((set, get) => ({
  ...load(),
  set: (k, v) => {
    set({ [k]: v } as any);
    const { set: _s, toggleWidget: _t, ...rest } = get();
    localStorage.setItem(KEY, JSON.stringify(rest));
    if (k === 'theme') document.documentElement.classList.toggle('dark', v === 'dark');
  },
  toggleWidget: (w) => get().set('widgets', { ...get().widgets, [w]: !get().widgets[w] }),
}));
