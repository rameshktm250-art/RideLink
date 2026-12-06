import { registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin, Location } from '@capacitor-community/background-geolocation';
import { isNative } from './platform';
import type { Fix } from '../nav/engine';

const BG = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');
let watcherId: string | null = null;

export const nativeWatcherActive = () => watcherId != null;

/**
 * Native location updates that keep running while the phone is locked (iOS UIBackgroundModes=location).
 * Only started while navigating, to save battery. iOS shows the blue "location in use" pill while active.
 */
export async function startBackgroundFixes(onFix: (f: Fix) => void, onError: (msg: string) => void, opts: { distanceFilter?: number; message?: string } = {}): Promise<boolean> {
  if (!isNative || watcherId) return false;
  try {
    watcherId = await BG.addWatcher(
      { backgroundTitle: 'RideLink', backgroundMessage: opts.message ?? 'Navigating', requestPermissions: true, stale: false, distanceFilter: opts.distanceFilter ?? 0 },
      (loc: Location | undefined, err) => {
        if (err) { onError(err.code === 'NOT_AUTHORIZED' ? 'Location permission is off. Set Location to “Always” for RideLink in iOS Settings.' : err.message); return; }
        if (!loc) return;
        onFix({ pos: { lat: loc.latitude, lng: loc.longitude }, speed: loc.speed, heading: loc.bearing, accuracy: loc.accuracy, t: loc.time ?? Date.now() });
      },
    );
    return true;
  } catch (e: any) { onError(String(e?.message ?? e)); return false; }
}

export async function stopBackgroundFixes() {
  if (!watcherId) return;
  const id = watcherId; watcherId = null;
  try { await BG.removeWatcher({ id }); } catch { /* already gone */ }
}

export const openLocationSettings = () => BG.openSettings();
