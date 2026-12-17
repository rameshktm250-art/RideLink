import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCollection } from '../state/data';
import { useNav } from '../state/nav';
import { SearchBox } from '../components/SearchBox';
import { Page, PageHeader } from '../components/Header';
import { nearby, type NearbyKind } from '../lib/maps/places';
import { haversine } from '../lib/geo';
import { formatDistance, uid } from '../lib/format';
import type { Place } from '../lib/nav/types';
import type { SavedPlace } from '../lib/data/types';
import { FavouriteDialog, favName } from '../components/nav/FavouriteDialog';
import { SearchOverlay } from '../components/nav/SearchOverlay';
import { Icon, type IconName } from '../components/Icon';

interface Contact { id: string; name: string; phone: string }

export default function Places() {
  const places = useCollection<SavedPlace>('places');
  const contacts = useCollection<Contact>('contacts');
  const nav = useNav();
  const go = useNavigate();
  const [setting, setSetting] = useState<'home' | 'work' | null>(null);
  const [list, setList] = useState<{ title: string; items: Place[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [c, setC] = useState({ name: '', phone: '' });
  const [shareMsg, setShareMsg] = useState('');
  const [adding, setAdding] = useState(false);
  const [favFor, setFavFor] = useState<Place | null>(null);
  const [favEdit, setFavEdit] = useState<SavedPlace | undefined>(undefined);

  const route = (p: Place) => { nav.plan(p); go('/'); };
  const home = places.items.find((p) => p.kind === 'home');
  const work = places.items.find((p) => p.kind === 'work');
  const favs = places.items.filter((p) => p.kind === 'favourite');
  const recents = places.items.filter((p) => p.kind === 'recent').sort((a, b) => b.ts - a.ts);

  const setSpecial = (kind: 'home' | 'work', p: Place) => {
    places.items.filter((x) => x.kind === kind).forEach((x) => places.remove(x.id));
    places.upsert({ ...p, id: `${kind}-${uid()}`, kind, ts: Date.now() });
    setSetting(null);
  };

  const find = async (kind: NearbyKind, title: string) => {
    setBusy(true);
    try {
      const at = nav.position ?? { lat: 6.0329, lng: 80.2168 };
      const items = (await nearby(kind, at)).sort((a, b) => haversine(at, a.location) - haversine(at, b.location));
      setList({ title, items });
    } catch (e: any) { setList({ title: `${title} — ${e.message}`, items: [] }); }
    setBusy(false);
  };

  const myLink = () => nav.position ? `https://maps.google.com/?q=${nav.position.lat.toFixed(6)},${nav.position.lng.toFixed(6)}` : null;
  const shareNow = async (viaContact?: Contact) => {
    const link = myLink();
    if (!link) { setShareMsg('No GPS fix yet. Open Navigate and allow location first.'); return; }
    const text = `My current location (shared from Gen3 Connect): ${link}`;
    if (viaContact) { window.open(`sms:${viaContact.phone}?body=${encodeURIComponent(text)}`, '_blank'); return; }
    if (navigator.share) { try { await navigator.share({ text }); } catch { /* cancelled */ } }
    else { await navigator.clipboard?.writeText(text); setShareMsg('Link copied.'); }
  };

  return (
    <>
      <PageHeader title="My places" />
      <Page>
        <div className="label px-1 !font-bold">Favourites · tap to ride</div>
        <section className="grid grid-cols-2 gap-2.5">
          {(['home', 'work'] as const).map((k, i) => {
            const p = k === 'home' ? home : work;
            return (
              <div key={k} className="card rise relative p-3" style={{ animationDelay: `${i * 40}ms` }}>
                <button className="w-full text-left" onClick={() => (p ? route(p) : setSetting(k))}>
                  <span className="kic mb-2 !h-10 !w-10 !text-[18px]">{k === 'home' ? '🏠' : '💼'}</span>
                  <span className="block font-bold capitalize">{k}</span>
                  <span className="block truncate text-[11.5px] text-muted">{p ? (nav.position ? formatDistance(haversine(nav.position, p.location)) : p.name) : 'Tap to set'}</span>
                </button>
                {p && <button className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-lg text-muted" onClick={() => setSetting(setting === k ? null : k)} aria-label={`Change ${k}`}><Icon name="edit" size={15} /></button>}
              </div>
            );
          })}
        </section>
        {setting && <div className="card fade-in p-3"><SearchBox bias={nav.position} placeholder={`Search ${setting} address`} onPick={(p) => setSpecial(setting, p)} /></div>}

        <section className="space-y-2">
          <div className="label">Nearby (from your current location)</div>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn" disabled={busy} onClick={() => find('fuel', 'Fuel stations')}>⛽ Fuel</button>
            <button className="btn" disabled={busy} onClick={() => find('workshop', 'Motorcycle workshops')}>🔧 Workshops</button>
            <button className="btn" disabled={busy} onClick={() => find('hospital', 'Hospitals')}>🏥 Hospitals</button>
            <button className="btn" disabled={busy} onClick={() => find('police', 'Police stations')}>🚓 Police</button>
          </div>
          {list && (
            <div className="card fade-in divide-y divide-line">
              <div className="p-3 font-bold">{list.title}</div>
              {list.items.length === 0 && <div className="p-3 text-sm text-muted">Nothing found.</div>}
              {list.items.map((p) => (
                <button key={p.id} className="flex w-full items-center justify-between gap-2 p-3 text-left" onClick={() => route(p)}>
                  <div className="min-w-0"><div className="truncate font-semibold">{p.name}</div><div className="truncate text-xs text-muted">{p.address}</div></div>
                  {nav.position && <div className="text-xs text-muted">{formatDistance(haversine(nav.position, p.location))}</div>}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between"><div className="label">More favourites</div>
            <button className="qa press !py-1.5" onClick={() => setAdding(true)}><Icon name="plus" size={14} />Add favourite</button></div>
          {favs.length === 0 && <div className="card p-4 text-sm text-muted">Save the places you ride to often (your mechanic, a friend's house, a fuel station) with your own name. Search, paste a Google Maps link, or tap ☆ on a route.</div>}
          <div className="grid grid-cols-2 gap-2">
            {favs.sort((a, b) => a.ts - b.ts).map((f, i) => (
              <div key={f.id} className="card rise relative overflow-hidden" style={{ animationDelay: `${i * 40}ms` }}>
                <button className="w-full p-3 text-left" onClick={() => route(f)}>
                  <span className="kic mb-2 !h-10 !w-10 text-accent"><Icon name={(f.icon as IconName) ?? 'star'} size={18} /></span>
                  <span className="block truncate font-extrabold">{favName(f)}</span>
                  <span className="block truncate text-[11px] text-muted">{f.label ? f.name : f.address}</span>
                  {nav.position && <span className="block text-[11px] text-accent">{formatDistance(haversine(nav.position, f.location))}</span>}
                </button>
                <button className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-lg text-muted active:bg-panel2" onClick={() => { setFavEdit(f); setFavFor(f); }} aria-label={`Edit ${favName(f)}`}><Icon name="edit" size={15} /></button>
              </div>
            ))}
          </div>
        </section>
        <SearchOverlay open={adding} title="Add favourite" onClose={() => setAdding(false)} onPick={(p) => { setFavEdit(undefined); setFavFor(p); }} bias={nav.position} saved={places.items.filter((x) => x.kind === 'recent')} />
        <FavouriteDialog place={favFor} existing={favEdit} onClose={() => { setFavFor(null); setFavEdit(undefined); }} onSave={(p) => places.upsert(p)} onDelete={() => favEdit && places.remove(favEdit.id)} />
        <PlaceList title="Recent destinations" items={recents} onGo={route} onRemove={(id) => places.remove(id)} empty="Nothing yet." />

        <section className="card space-y-3 p-4">
          <div className="font-bold">Share my location</div>
          <p className="text-xs text-muted">Sends a one-time map link of where you are right now, only when you tap. Nothing is shared automatically.</p>
          <button className="btn btn-primary w-full" onClick={() => shareNow()}>📍 Share current location</button>
          {contacts.items.map((x) => (
            <div key={x.id} className="flex items-center justify-between gap-2 rounded-xl bg-panel2 p-2 pl-3 text-sm">
              <span className="truncate">{x.name} · {x.phone}</span>
              <span className="flex gap-1"><button className="btn !min-h-9 !px-3" onClick={() => shareNow(x)}>SMS</button><button className="btn !min-h-9 !px-3" onClick={() => contacts.remove(x.id)}>✕</button></span>
            </div>
          ))}
          <div className="flex gap-2">
            <input className="input" placeholder="Trusted contact name" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
            <input className="input" placeholder="Phone" inputMode="tel" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} />
            <button className="btn" disabled={!c.name || !c.phone} onClick={() => { contacts.upsert({ id: uid(), ...c }); setC({ name: '', phone: '' }); }}>Add</button>
          </div>
          {shareMsg && <div className="text-xs text-amber-400">{shareMsg}</div>}
        </section>
      </Page>
    </>
  );
}

function PlaceList({ title, items, onGo, onRemove, empty }: { title: string; items: SavedPlace[]; onGo: (p: Place) => void; onRemove: (id: string) => void; empty: string }) {
  return (
    <section className="space-y-2">
      <div className="label">{title}</div>
      <div className="card divide-y divide-line">
        {items.length === 0 && <div className="p-3 text-sm text-muted">{empty}</div>}
        {items.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-2 p-3">
            <button className="min-w-0 text-left" onClick={() => onGo(p)}><div className="truncate font-semibold">{p.name}</div><div className="truncate text-xs text-muted">{p.address}</div></button>
            <button className="text-muted" aria-label="Remove" onClick={() => onRemove(p.id)}>✕</button>
          </div>
        ))}
      </div>
    </section>
  );
}
