import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCollection } from '../state/data';
import { useBle } from '../lib/ble/store';
import { MODELS, modelById, type Evidence } from '../lib/data/models';
import type { Bike, Trip } from '../lib/data/types';
import { uid } from '../lib/format';
import { Page, PageHeader } from '../components/Header';
import { useAuth } from '../lib/auth/AuthContext';

const badge: Record<Evidence, string> = { official: 'bg-green-950 text-green-300', community: 'bg-amber-950 text-amber-300', unverified: 'bg-zinc-800 text-zinc-300' };
const label: Record<Evidence, string> = { official: 'Manufacturer-listed', community: 'Community-reported', unverified: 'Unverified' };

export default function Garage() {
  const { user } = useAuth();
  const bikes = useCollection<Bike>('bikes');
  const trips = useCollection<Trip>('trips');
  const ble = useBle();
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ nickname: '', modelId: MODELS[0].id, year: 2026, odometerKm: 0 });
  const model = modelById(f.modelId);

  const save = () => {
    bikes.upsert({ id: uid(), nickname: f.nickname.trim() || model.label, modelId: f.modelId, year: f.year, odometerKm: f.odometerKm, createdAt: Date.now() });
    setAdding(false); setF({ nickname: '', modelId: MODELS[0].id, year: 2026, odometerKm: 0 });
  };

  return (
    <>
      <PageHeader title={`Hello ${user?.name ?? 'Rider'}`} sub="Garage" />
      <Page>
        {bikes.items.length === 0 && !adding && (
          <div className="card p-6 text-center">
            <div className="display text-2xl">No motorcycles yet</div>
            <p className="mt-1 text-sm text-muted">Add yours by model and year. No VIN or chassis number is asked for.</p>
          </div>
        )}

        {bikes.items.map((b) => {
          const m = modelById(b.modelId);
          const tripKm = trips.items.filter((t) => t.bikeId === b.id || !t.bikeId).reduce((s, t) => s + (t.simulated ? 0 : t.distanceKm), 0);
          const linked = ble.deviceId && b.bleDeviceId === ble.deviceId && ble.state === 'connected';
          return (
            <article key={b.id} className="card fade-in space-y-3 overflow-hidden p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="display text-3xl leading-none">{b.nickname}</div>
                  <div className="mt-1 text-sm font-bold text-muted">{m.label} · {b.year}</div>
                </div>
                <span className={`chip !py-1 text-[11px] font-bold ${linked ? '!bg-green-950 text-green-300' : ''}`}>{linked ? 'CONNECTED' : b.bleDeviceName ? `Linked: ${b.bleDeviceName}` : 'Not linked'}</span>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                <span className={`chip !py-1 ${badge[m.tftBluetooth]}`}>TFT + Bluetooth: {label[m.tftBluetooth]}</span>
                <span className={`chip !py-1 ${badge[m.thirdPartyNav]}`}>3rd-party dash nav: {label[m.thirdPartyNav]}</span>
              </div>
              <p className="text-xs text-muted">{m.notes}</p>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-panel2 p-2"><div className="label">Odometer</div><div className="display text-xl">{b.odometerKm.toLocaleString()} km</div></div>
                <div className="rounded-xl bg-panel2 p-2"><div className="label">App rides</div><div className="display text-xl">{tripKm.toFixed(0)} km</div></div>
                <div className="rounded-xl bg-panel2 p-2"><div className="label">Trips</div><div className="display text-xl">{trips.items.length}</div></div>
              </div>
              <div className="flex gap-2">
                <Link to="/connect" className="btn flex-1">Connect</Link>
                <Link to={`/maintenance?bike=${b.id}`} className="btn flex-1">Service</Link>
                <button className="btn btn-danger !px-4" onClick={() => confirm(`Remove ${b.nickname}?`) && bikes.remove(b.id)} aria-label="Remove bike">🗑</button>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted">Odometer (manual)
                <input className="input !min-h-9 !w-28" type="number" inputMode="numeric" value={b.odometerKm} onChange={(e) => bikes.upsert({ ...b, odometerKm: +e.target.value })} />
              </label>
            </article>
          );
        })}

        {adding ? (
          <section className="card fade-in space-y-3 p-4">
            <div className="display text-2xl">Add motorcycle</div>
            <input className="input" placeholder="Nickname (optional)" value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} />
            <select className="input" value={f.modelId} onChange={(e) => setF({ ...f, modelId: e.target.value, year: modelById(e.target.value).years[0] })}>
              {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
            <select className="input" value={f.year} onChange={(e) => setF({ ...f, year: +e.target.value })}>
              {model.years.map((y) => <option key={y}>{y}</option>)}
            </select>
            <input className="input" type="number" inputMode="numeric" placeholder="Current odometer (km)" value={f.odometerKm || ''} onChange={(e) => setF({ ...f, odometerKm: +e.target.value })} />
            <p className="text-xs text-muted">{model.notes}</p>
            <div className="flex gap-2"><button className="btn flex-1" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary flex-1" onClick={save}>Save</button></div>
          </section>
        ) : (
          <button className="btn btn-primary w-full" onClick={() => setAdding(true)}>＋ Add motorcycle</button>
        )}
      </Page>
    </>
  );
}
