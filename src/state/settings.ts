import { create } from 'zustand';
import type { Units } from '../lib/format';

export type WidgetId = 'eta' | 'remaining' | 'speed' | 'tft';

interface Settings {
  /** auto = dark after sunset, light in daylight */
  theme: 'auto' | 'dark' | 'light';
  units: Units;
  voice: boolean;
  /** tapping a place / Go now starts turn-by-turn at once (fastest route), no preview step */
  directNav: boolean;
  preferTwoWheeler: boolean;
  avoidHighways: boolean;
  avoidTolls: boolean;
  avoidFerries: boolean;
  /** hide routes that touch Sri Lankan expressways (motorcycles banned) */
  bikeLegalOnly: boolean;
  /** live-traffic ETA + coloured route */
  trafficAware: boolean;
  /** Google traffic layer on the map */
  trafficLayer: boolean;
  mapType: 'roadmap' | 'hybrid';
  /** free map look on the OpenStreetMap engine */
  mapStyle: 'default' | 'satellite' | 'terrain';
  buildings3d: boolean;
  showPois: boolean;
  /** expressways (no motorcycles in Sri Lanka) drawn in red */
  noBikeRoads: boolean;
  /** where routes come from on the free map: OSM (Valhalla) or Google (needs a key) */
  routeSource: 'osm' | 'google';
  /** use downloaded offline map tiles (off = always load the map online) */
  useOffline: boolean;
  /** only download offline map areas on Wi-Fi */
  offlineWifiOnly: boolean;
  /** rider-chosen accent colour */
  accent: string;
  /** bike shown on the home screen */
  activeBikeId: string;
  v: number;
  /** osm = free OpenStreetMap stack (default, no key); google = needs an API key; demo = offline synthetic */
  engine: 'osm' | 'google' | 'demo';
  rpmMax: number;
  /** shown on the map; falls back to the account name */
  riderName: string;
  /** active rider profile */
  activeRiderId: string;
  /** top of the speed bar, km/h */
  speedScaleKmh: number;
  /** start/stop ride recording automatically (timeline) */
  autoRecord: boolean;
  redlineRpm: number;
  region: string;
  widgets: Record<WidgetId, boolean>;
  safetyLock: boolean;       // lock the UI while the phone is moving fast
  speedAlertKmh: number;     // 0 = off
  shiftLight: boolean;       // flash the screen edges at shiftRpm (KTM-style shift light)
  shiftRpm: number;
  notifyMaintenance: boolean;
  set<K extends keyof Omit<Settings, 'set' | 'toggleWidget'>>(k: K, v: Settings[K]): void;
  toggleWidget(w: WidgetId): void;
}

const KEY = 'rl.settings';
const defaults = {
  theme: 'auto' as Settings['theme'], units: 'metric' as Units, voice: true, directNav: false, preferTwoWheeler: true,
  avoidHighways: true, avoidTolls: true, avoidFerries: false, region: 'lk',
  bikeLegalOnly: true, trafficAware: true, trafficLayer: false, mapType: 'roadmap' as const, mapStyle: 'default' as Settings['mapStyle'], buildings3d: true, showPois: true, noBikeRoads: true, routeSource: 'osm' as Settings['routeSource'], useOffline: true, offlineWifiOnly: false, accent: '#ff6600', activeBikeId: '', v: 5, engine: 'osm' as const, rpmMax: 12000, redlineRpm: 10000, riderName: '', activeRiderId: '', speedScaleKmh: 160, autoRecord: true,
  widgets: { eta: true, remaining: true, speed: true, tft: false },
  safetyLock: true, speedAlertKmh: 70, notifyMaintenance: true, shiftLight: true, shiftRpm: 9000,
};
const load = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    // v2: Sri Lanka bike rules on by default (expressways are closed to motorcycles)
    if (!saved.v || saved.v < 2) { saved.avoidHighways = true; saved.avoidTolls = true; saved.bikeLegalOnly = true; saved.v = 2; }
    // v3: free OpenStreetMap engine by default, speed alert on
    if (saved.v < 3) { saved.engine = 'osm'; if (!saved.speedAlertKmh) saved.speedAlertKmh = 70; saved.v = 3; }
    // v4: KTM-style orange
    if (saved.v < 4) { if (!saved.accent || saved.accent === '#ff6a00') saved.accent = '#ff6600'; saved.v = 4; }
    // v5: theme follows the sun by default
    if (saved.v < 5) { saved.theme = 'auto'; saved.v = 5; }
    return { ...defaults, ...saved };
  } catch { return defaults; }
};
export const applyAccent = (hex: string) => document.documentElement.style.setProperty('--accent', hex);

export const useSettings = create<Settings>((set, get) => ({
  ...load(),
  set: (k, v) => {
    set({ [k]: v } as any);
    const { set: _s, toggleWidget: _t, ...rest } = get();
    localStorage.setItem(KEY, JSON.stringify(rest));
    if (k === 'accent') applyAccent(v as string);
  },
  toggleWidget: (w) => get().set('widgets', { ...get().widgets, [w]: !get().widgets[w] }),
}));
