import { useCollection } from '../state/data';
import type { Trip } from '../lib/data/types';
import { Page, PageHeader } from '../components/Header';
import { formatDuration } from '../lib/format';

export default function Rides() {
  const trips = useCollection<Trip>('trips');
  const real = trips.items.filter((t) => !t.simulated).sort((a, b) => b.startedAt - a.startedAt);
  const sims = trips.items.filter((t) => t.simulated).sort((a, b) => b.startedAt - a.startedAt);
  const km = real.reduce((s, t) => s + t.distanceKm, 0);
  const secs = real.reduce((s, t) => s + t.durationS, 0);
  const max = real.reduce((m, t) => Math.max(m, t.maxSpeedKmh), 0);
  return (
    <>
      <PageHeader title="Rides" sub="History & stats" />
      <Page>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="card p-3"><div className="label">Distance</div><div className="display text-2xl">{km.toFixed(1)} km</div></div>
          <div className="card p-3"><div className="label">Time</div><div className="display text-2xl">{formatDuration(secs)}</div></div>
          <div className="card p-3"><div className="label">Top speed</div><div className="display text-2xl">{max} km/h</div></div>
        </div>
        <TripList title="Navigation history" items={real} onRemove={trips.remove} empty="Complete a navigation to see it here." />
        {sims.length > 0 && <TripList title="Simulated runs (not counted in stats)" items={sims} onRemove={trips.remove} empty="" />}
      </Page>
    </>
  );
}

function TripList({ title, items, onRemove, empty }: { title: string; items: Trip[]; onRemove: (id: string) => void; empty: string }) {
  return (
    <section className="space-y-2">
      <div className="label">{title}</div>
      <div className="card divide-y divide-line">
        {items.length === 0 && <div className="p-4 text-sm text-muted">{empty}</div>}
        {items.map((t) => (
          <div key={t.id} className="flex items-center justify-between gap-2 p-3">
            <div className="min-w-0">
              <div className="truncate font-bold">{t.destName}</div>
              <div className="text-xs text-muted">{new Date(t.startedAt).toLocaleString()} · {t.distanceKm} km · {formatDuration(t.durationS)} · avg {t.avgSpeedKmh} / max {t.maxSpeedKmh} km/h</div>
            </div>
            <button className="text-muted" aria-label="Delete" onClick={() => onRemove(t.id)}>✕</button>
          </div>
        ))}
      </div>
    </section>
  );
}
