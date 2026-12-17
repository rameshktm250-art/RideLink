import { Icon } from '../components/Icon';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCollection } from '../state/data';
import type { Bike, FuelEntry, MaintItem, MaintType, ServiceRecord } from '../lib/data/types';
import { DEFAULT_ITEMS, dueInfo, fuelStats } from '../lib/data/maintenance';
import { uid } from '../lib/format';
import { Page, PageHeader } from '../components/Header';
import { useSettings } from '../state/settings';

const iso = () => new Date().toISOString().slice(0, 10);
const TYPES: MaintType[] = ['oil', 'chain', 'tyre', 'brake', 'coolant', 'service', 'other'];

const TABS = ['Reminders', 'Fuel', 'Service'] as const;

export default function Maintenance() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Reminders');
  const [qs] = useSearchParams();
  const bikes = useCollection<Bike>('bikes');
  const items = useCollection<MaintItem>('maintItems');
  const records = useCollection<ServiceRecord>('serviceRecords');
  const fuel = useCollection<FuelEntry>('fuel');
  const notify = useSettings((s) => s.notifyMaintenance);
  const bike = bikes.items.find((b) => b.id === qs.get('bike')) ?? bikes.items[0];
  const [fuelForm, setFuelForm] = useState({ litres: '', cost: '', odo: '' });
  const [rec, setRec] = useState({ type: 'service' as MaintType, notes: '', cost: '' });

  const mine = items.items.filter((i) => i.bikeId === bike?.id);
  const myFuel = fuel.items.filter((f) => f.bikeId === bike?.id);
  const myRecs = records.items.filter((r) => r.bikeId === bike?.id).sort((a, b) => b.date.localeCompare(a.date));
  const stats = useMemo(() => fuelStats(myFuel), [myFuel]);

  if (!bike) return (<><PageHeader title="Service log" back /><Page><div className="card p-6 text-center text-sm text-muted">Add a motorcycle in the Garage first.</div></Page></>);

  const seed = () => DEFAULT_ITEMS.forEach((d) => items.upsert({ ...d, id: uid(), bikeId: bike.id, lastDoneKm: bike.odometerKm, lastDoneDate: iso() }));
  const done = (i: MaintItem) => {
    items.upsert({ ...i, lastDoneKm: bike.odometerKm, lastDoneDate: iso() });
    records.upsert({ id: uid(), bikeId: bike.id, date: iso(), odometerKm: bike.odometerKm, type: i.type, notes: i.title, cost: 0 });
  };
  const dueCount = mine.filter((i) => dueInfo(i, bike.odometerKm).status !== 'ok').length;

  const askNotify = async () => { if ('Notification' in window) await Notification.requestPermission(); };

  return (
    <>
      <PageHeader title="Service log" back sub={`${bike.nickname} · ${bike.odometerKm.toLocaleString()} km`} />
      <Page>
        {bikes.items.length > 1 && (
          <div className="no-scrollbar flex gap-2 overflow-x-auto">{bikes.items.map((b) => <a key={b.id} href={`#/maintenance?bike=${b.id}`} className={`chip ${b.id === bike.id ? '!border-accent text-accent' : ''}`}>{b.nickname}</a>)}</div>
        )}
        <div className="card flex items-center gap-3 p-3">
          <span className="pm-ic"><Icon name="gauge" size={17} /></span>
          <span className="flex-1"><b className="block text-[14px]">Odometer</b><span className="block text-[11px] text-muted">Counts up by itself while you ride</span></span>
          <input className="input !min-h-10 !w-28 text-right" type="number" inputMode="numeric" value={bike.odometerKm} onChange={(e) => bikes.upsert({ ...bike, odometerKm: +e.target.value })} aria-label="Odometer" />
        </div>
        <div className="kseg !mb-1" role="tablist">
          <span className="kseg-glow" style={{ transform: `translateX(${TABS.indexOf(tab) * 100}%)` }} />
          {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}{t === 'Reminders' && dueCount > 0 ? ` · ${dueCount}` : ''}</button>)}
        </div>
        <div key={tab} className="kfade space-y-3">

        {tab === 'Reminders' && <section className="space-y-2">
          <div className="flex items-center justify-between"><div className="label">Reminders {dueCount > 0 && <span className="ml-1 text-red-400">· {dueCount} due</span>}</div>
            {notify && 'Notification' in window && Notification.permission === 'default' && <button className="text-xs text-accent underline" onClick={askNotify}>Enable alerts</button>}</div>
          {mine.length === 0 && <button className="btn btn-primary w-full" onClick={seed}>Add standard reminders (oil, chain, tyres…)</button>}
          {mine.map((i) => {
            const d = dueInfo(i, bike.odometerKm);
            return (
              <div key={i.id} className={`card flex items-center justify-between gap-2 p-3 ${d.status === 'overdue' ? '!border-red-600' : d.status === 'soon' ? '!border-amber-500' : ''}`}>
                <div className="min-w-0">
                  <div className="truncate font-bold">{i.title}</div>
                  <div className="text-xs text-muted">
                    {d.kmLeft != null && (d.kmLeft > 0 ? `${d.kmLeft.toLocaleString()} km left` : `${Math.abs(d.kmLeft).toLocaleString()} km overdue`)}
                    {d.kmLeft != null && d.daysLeft != null && ' · '}
                    {d.daysLeft != null && (d.daysLeft > 0 ? `${d.daysLeft} days left` : `${Math.abs(d.daysLeft)} days overdue`)}
                  </div>
                </div>
                <div className="flex gap-1"><button className="btn !min-h-10 !px-3" onClick={() => done(i)}>Done</button><button className="text-muted" aria-label="Delete" onClick={() => items.remove(i.id)}>✕</button></div>
              </div>
            );
          })}
        </section>}

        {tab === 'Fuel' && <section className="card space-y-3 p-4">
          <div className="font-bold">Fuel log</div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-panel2 p-2"><div className="label">km / L</div><div className="display text-xl">{stats.kmPerL ? stats.kmPerL.toFixed(1) : '—'}</div></div>
            <div className="rounded-xl bg-panel2 p-2"><div className="label">Cost / km</div><div className="display text-xl">{stats.costPerKm ? stats.costPerKm.toFixed(1) : '—'}</div></div>
            <div className="rounded-xl bg-panel2 p-2"><div className="label">Total spent</div><div className="display text-xl">{stats.totalCost.toFixed(0)}</div></div>
          </div>
          <div className="flex gap-2">
            <input className="input" inputMode="decimal" placeholder="Litres" value={fuelForm.litres} onChange={(e) => setFuelForm({ ...fuelForm, litres: e.target.value })} />
            <input className="input" inputMode="decimal" placeholder="Cost" value={fuelForm.cost} onChange={(e) => setFuelForm({ ...fuelForm, cost: e.target.value })} />
            <input className="input" inputMode="numeric" placeholder={`Odo ${bike.odometerKm}`} value={fuelForm.odo} onChange={(e) => setFuelForm({ ...fuelForm, odo: e.target.value })} />
          </div>
          <button className="btn w-full" disabled={!fuelForm.litres} onClick={() => {
            const odo = +fuelForm.odo || bike.odometerKm;
            fuel.upsert({ id: uid(), bikeId: bike.id, date: iso(), odometerKm: odo, litres: +fuelForm.litres, cost: +fuelForm.cost || 0 });
            if (odo > bike.odometerKm) bikes.upsert({ ...bike, odometerKm: odo });
            setFuelForm({ litres: '', cost: '', odo: '' });
          }}>Add fill-up</button>
          <p className="text-xs text-muted">km/L needs at least two fill-ups; each fill is measured against the distance since the previous one.</p>
        </section>}

        {tab === 'Service' && <section className="card space-y-3 p-4">
          <div className="font-bold">Service & tyre history</div>
          <div className="flex gap-2">
            <select className="input !w-28" value={rec.type} onChange={(e) => setRec({ ...rec, type: e.target.value as MaintType })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
            <input className="input" placeholder="Notes (e.g. front tyre replaced)" value={rec.notes} onChange={(e) => setRec({ ...rec, notes: e.target.value })} />
            <input className="input !w-24" inputMode="decimal" placeholder="Cost" value={rec.cost} onChange={(e) => setRec({ ...rec, cost: e.target.value })} />
          </div>
          <button className="btn w-full" disabled={!rec.notes} onClick={() => { records.upsert({ id: uid(), bikeId: bike.id, date: iso(), odometerKm: bike.odometerKm, type: rec.type, notes: rec.notes, cost: +rec.cost || 0 }); setRec({ type: 'service', notes: '', cost: '' }); }}>Add record</button>
          <div className="divide-y divide-line">
            {myRecs.length === 0 && <div className="py-2 text-sm text-muted">No records yet.</div>}
            {myRecs.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <div className="min-w-0"><span className="chip !py-0.5 mr-2 text-[11px] uppercase">{r.type}</span>{r.notes}<div className="text-xs text-muted">{r.date} · {r.odometerKm.toLocaleString()} km{r.cost ? ` · ${r.cost}` : ''}</div></div>
                <button className="text-muted" aria-label="Delete" onClick={() => records.remove(r.id)}>✕</button>
              </div>
            ))}
          </div>
        </section>}
        </div>
      </Page>
    </>
  );
}
