import type { Trip } from './data/types';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A recorded ride as a standard GPX 1.1 track (opens in Google Earth, Strava, Garmin, Kurviger…). */
export function tripToGpx(t: Trip): string | null {
  if (!t.track || t.track.length < 2) return null;
  const name = `${t.fromName ? t.fromName + ' → ' : ''}${t.destName || 'Ride'}`;
  const pts = t.track.map(([lat, lng, sec, kmh]) =>
    `<trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"><time>${new Date(t.startedAt + sec * 1000).toISOString()}</time><extensions><speed>${(kmh / 3.6).toFixed(2)}</speed></extensions></trkpt>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Gen3 Connect" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${esc(name)}</name><time>${new Date(t.startedAt).toISOString()}</time></metadata><trk><name>${esc(name)}</name><trkseg>${pts}</trkseg></trk></gpx>\n`;
}

export const gpxFileName = (t: Trip) => `${(t.destName || 'ride').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40) || 'ride'} ${new Date(t.startedAt).toISOString().slice(0, 10)}.gpx`;
