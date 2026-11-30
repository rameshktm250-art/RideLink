import { useEffect, useState } from 'react';
import { photoUrl } from '../lib/data/photos';
import { Icon } from './Icon';

/** Loads a photo id from IndexedDB into an object URL. */
export function usePhoto(id?: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let on = true; setUrl(null); if (id) photoUrl(id).then((u) => on && setUrl(u)); return () => { on = false; }; }, [id]);
  return url;
}

export function BikePhoto({ id, className = '', rounded = 'rounded-2xl' }: { id?: string; className?: string; rounded?: string }) {
  const url = usePhoto(id);
  if (!url) return <div className={`grid place-items-center bg-panel2 text-muted ${rounded} ${className}`}><Icon name="bike" size={34} /></div>;
  return <img src={url} alt="" className={`object-cover ${rounded} ${className}`} draggable={false} />;
}

/** Normalises Sri Lankan plates: "wpbkx1234" → "WP BKX-1234". Free text is kept if it doesn't fit the pattern. */
export function formatPlate(raw: string): string {
  const t = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = /^([A-Z]{2})?([A-Z]{2,3})(\d{4})$/.exec(t);
  if (!m) return raw.toUpperCase().trim();
  return `${m[1] ? m[1] + ' ' : ''}${m[2]}-${m[3]}`;
}
export const PROVINCES: Record<string, string> = { WP: 'Western', CP: 'Central', SP: 'Southern', NP: 'Northern', EP: 'Eastern', NW: 'North Western', NC: 'North Central', UP: 'Uva', SG: 'Sabaragamuwa' };

export function Plate({ value, className = '' }: { value: string; className?: string }) {
  if (!value) return null;
  const f = formatPlate(value);
  const prov = f.slice(0, 2);
  const hasProv = PROVINCES[prov] && f[2] === ' ';
  return (
    <span className={`plate ${className}`} aria-label={`Number plate ${f}`}>
      {hasProv && <small>{prov}</small>}
      <span>{hasProv ? f.slice(3) : f}</span>
    </span>
  );
}
