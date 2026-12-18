import { Capacitor } from '@capacitor/core';
import { registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin, Location } from '@capacitor-community/background-geolocation';
import { isNative } from './platform';
import type { Fix } from '../nav/engine';

const BG = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');
let watcherId: string | null = null;
let watcherFilter = -1;
let starting: Promise<boolean> | null = null;

export const nativeWatcherActive = () => watcherId != null;

/**
 * Native location updates that keep running while the phone is locked (iOS UIBackgroundModes=location).
 * Only started while navigating, to save battery. iOS shows the blue "location in use" pill while active.
 */
export async function startBackgroundFixes(onFix: (f: Fix) => void, onError: (msg: string) => void, opts: { distanceFilter?: number; message?: string } = {}): Promise<boolean> {
  if (!isNative) return false;
  const filter = opts.distanceFilter ?? 0;
  if (starting) await starting.catch(() => false);
  // already running with the same precision → keep it; a low-power watcher (auto-record) is swapped for a precise one
  if (watcherId && watcherFilter === filter) return true;
  if (watcherId) await stopBackgroundFixes();
  starting = (async () => {
  try {
    watcherFilter = filter;
    watcherId = await BG.addWatcher(
      { backgroundTitle: 'Gen3 Connect', backgroundMessage: opts.message ?? 'Navigating', requestPermissions: true, stale: false, distanceFilter: filter },
      (loc: Location | undefined, err) => {
        if (err) { onError(err.code === 'NOT_AUTHORIZED' ? (Capacitor.getPlatform() === 'android' ? 'Location permission is off. Settings → Apps → Gen3 Connect → Location → Allow all the time.' : 'Location permission is off. Set Location to “Always” for Gen3 Connect in iOS Settings.') : err.message); return; }
        if (!loc) return;
        onFix({ pos: { lat: loc.latitude, lng: loc.longitude }, speed: loc.speed, heading: loc.bearing, accuracy: loc.accuracy, t: loc.time ?? Date.now() });
      },
    );
    return true;
  } catch (e: any) { watcherId = null; watcherFilter = -1; onError(String(e?.message ?? e)); return false; }
  })();
  const ok = await starting; starting = null; return ok;
}

export async function stopBackgroundFixes() {
  if (!watcherId) return;
  const id = watcherId; watcherId = null; watcherFilter = -1;
  try { await BG.removeWatcher({ id }); } catch { /* already gone */ }
}

export const openLocationSettings = () => BG.openSettings();
