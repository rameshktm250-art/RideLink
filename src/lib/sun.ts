
/** Sunrise / sunset (ms epoch) for a day and place — NOAA approximation, good to a couple of minutes. */
export function sunTimes(date: Date, lat: number, lng: number): { rise: number; set: number } {
  const rad = Math.PI / 180;
  const day0 = Date.UTC(date.getUTCFullYear(), 0, 0);
  const n = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - day0) / 86400000);
  const g = ((2 * Math.PI) / 365) * (n - 1);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosH = (Math.cos(90.833 * rad) - Math.sin(lat * rad) * Math.sin(decl)) / (Math.cos(lat * rad) * Math.cos(decl));
  const ha = Math.acos(Math.max(-1, Math.min(1, cosH))) / rad;
  const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const rise = midnight + (720 - 4 * (lng + ha) - eqt) * 60000;
  const set = midnight + (720 - 4 * (lng - ha) - eqt) * 60000;
  return { rise, set };
}

const COLOMBO = { lat: 6.93, lng: 79.85 };
/** Dark from 20 min before sunset until 20 min after sunrise. */
export function isNight(now = Date.now(), at: { lat: number; lng: number } | null = null): boolean {
  const p = at ?? COLOMBO;
  const { rise, set } = sunTimes(new Date(now), p.lat, p.lng);
  return now < rise + 20 * 60000 || now > set - 20 * 60000;
}

export const resolveDark = (theme: string, now = Date.now(), at: { lat: number; lng: number } | null = null) =>
  theme === 'dark' ? true : theme === 'light' ? false : isNight(now, at);

