import { ShiftLeds } from '../components/ShiftLight';
import { crashLog } from '../lib/native/crashGuard';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useSettings, type WidgetId } from '../state/settings';
import { useAuth } from '../lib/auth/AuthContext';
import { Page, PageHeader } from '../components/Header';
import { hasMapsKey, mapsKeySource, MAPS_KEY, MAP_ID, setRuntimeMapsKey } from '../lib/maps/loader';
import { firebaseConfigured } from '../lib/auth/firebase';
import { engine, ENGINE_LABEL } from '../lib/maps/engine';
import { getRenderer, setRenderer, diag } from '../lib/maps/tileProtocol';

const Row = ({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) => (
  <div className="flex items-center justify-between gap-3 py-3"><div><div className="font-semibold">{label}</div>{hint && <div className="text-xs text-muted">{hint}</div>}</div>{children}</div>
);
const Toggle = ({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) => (
  <button role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} className={`h-[26px] w-[44px] shrink-0 rounded-full p-[3px] transition ${on ? 'bg-accent shadow-[0_0_12px_rgba(255,106,0,.5)]' : 'bg-panel2'}`}><span className={`block h-5 w-5 rounded-full bg-white transition ${on ? 'translate-x-[18px]' : ''}`} /></button>
);

export default function Settings() {
  const [liveEngine, setLiveEngine] = useState(() => localStorage.getItem('rl.liveEngine') === '1');
  const s = useSettings();
  const { user, mode, signOut } = useAuth();
  const [prompt, setPrompt] = useState<any>(null);
  useEffect(() => { const h = (e: Event) => { e.preventDefault(); setPrompt(e); }; window.addEventListener('beforeinstallprompt', h); return () => window.removeEventListener('beforeinstallprompt', h); }, []);
  const [key, setKey] = useState(mapsKeySource === 'phone' ? MAPS_KEY : '');
  const [mapId, setMapId] = useState(MAP_ID === 'DEMO_MAP_ID' ? '' : MAP_ID);
  useEffect(() => { if (/offline/.test(window.location.hash)) setTimeout(() => document.getElementById('offline')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250); }, []);
  const ACCENTS = ['#ff6a00', '#f43f5e', '#22c55e', '#3b82f6', '#eab308', '#a855f7', '#14b8a6'];
  const widgets: [WidgetId, string][] = [['tft', 'Dashboard preview'], ['eta', 'ETA'], ['remaining', 'Distance & time left'], ['speed', 'Speed']];

  return (
    <>
      <PageHeader title="Profile & settings" back />
      <Page>
        <section className="rise flex flex-col items-center pb-2 pt-1 text-center">
          <div className="home-avatar !h-[78px] !w-[78px]"><div className="grid h-full w-full place-items-center rounded-full bg-panel2 text-[30px] font-extrabold">{(user?.name ?? 'R').slice(0, 1).toUpperCase()}</div></div>
          <div className="mt-2 text-[19px] font-bold">{user?.name ?? 'Rider'}</div>
          <div className="text-xs text-muted">{user?.email ?? ''}{user?.email ? ' · ' : ''}{mode === 'local' ? 'saved on this phone' : 'synced to your account'}</div>
          <button className="btn press mt-3 !min-h-10 px-5 text-sm" onClick={signOut}>{mode === 'local' ? 'Leave local mode' : 'Log out'}</button>
        </section>

        <section className="card space-y-3 p-4">
          <div className="label">Maps & routing engine</div>
          <div className="grid gap-2">
            {([['osm', 'OpenStreetMap', 'Free, no key, no card. Motorcycle routes, search, nearby places. No live traffic.'],
               ['google', 'Google Maps', 'Needs your own API key (Google requires a billing card). Live traffic.'],
               ['demo', 'Offline demo', 'Synthetic map for testing without internet.']] as const).map(([id, name, hint]) => (
              <button key={id} className={`press rounded-2xl p-3 text-left transition-shadow ${s.engine === id ? 'bg-accent/10 shadow-[0_0_16px_rgba(255,106,0,.4)]' : 'bg-panel2'}`} onClick={() => { s.set('engine', id); setTimeout(() => location.reload(), 150); }}>
                <div className="flex items-center justify-between font-bold">{name}{s.engine === id && <span className="badge bg-accent text-accentfg">Active</span>}</div>
                <div className="text-xs text-muted">{hint}</div>
              </button>
            ))}
          </div>
          {s.engine === 'osm' && (
            <div className="space-y-2 pt-1">
              <div className="label">Map drawing</div>
              <div className="grid grid-cols-2 gap-2">
                {([['vector', '3D map', 'Sharp, rotates with you'], ['simple', 'Simple map', 'Most compatible']] as const).map(([id, name, hint]) => (
                  <button key={id} className={`press rounded-2xl border p-3 text-left ${getRenderer() === id ? 'border-accent bg-accent/10' : 'border-line'}`} onClick={() => { setRenderer(id); location.reload(); }}>
                    <div className="text-sm font-bold">{name}</div><div className="text-[11px] text-muted">{hint}</div>
                  </button>
                ))}
              </div>
              <div className="label pt-3">Routes from Google (optional)</div>
              <p className="text-[11px] text-muted">Keep the free map but ask Google for the route (traffic-aware times). Needs your own Google API key with the Routes API on. If Google fails or you're offline, the free router takes over by itself. The dashboard gets the same turns either way.</p>
              <div className="seg">
                {([['osm', 'Free · OSM'], ['google', 'Google']] as const).map(([id, name]) => (
                  <button key={id} className={`press ${s.routeSource === id ? 'on' : ''}`} onClick={() => s.set('routeSource', id)} aria-pressed={s.routeSource === id} disabled={id === 'google' && !hasMapsKey}>{name}</button>))}
              </div>
              {!hasMapsKey && <div className="text-[11px] text-amber-400">Add a key below to turn on Google routes.</div>}
              <input className="input font-mono text-sm" type="password" autoComplete="off" placeholder="Paste Google API key (AIza…)" value={key} onChange={(e) => setKey(e.target.value)} />
              <div className="flex gap-2">
                <button className="btn btn-primary press flex-1" disabled={!key.trim()} onClick={() => { setRuntimeMapsKey(key, mapId); s.set('routeSource', 'google'); setTimeout(() => location.reload(), 150); }}>Save key</button>
                {mapsKeySource === 'phone' && <button className="btn press" onClick={() => { setRuntimeMapsKey('', ''); s.set('routeSource', 'osm'); setTimeout(() => location.reload(), 150); }}>Remove</button>}
              </div>
              <p className="text-[11px] text-muted">If the 3D map stays black, the app switches to the simple map by itself. Last map check: {diag.tilesOk} tiles loaded{diag.lastError ? `, last error: ${diag.lastError}` : ''}.</p>
            </div>
          )}
          {s.engine === 'google' && (
            <div className="space-y-2 pt-1">
              <div className={`text-sm ${hasMapsKey ? 'text-green-400' : 'text-amber-400'}`}>
                {hasMapsKey ? `Google key found (${mapsKeySource === 'phone' ? 'this phone' : 'app build'}).` : 'No Google key yet: using OpenStreetMap until you add one.'}
              </div>
              <input className="input font-mono text-sm" type="password" autoComplete="off" placeholder="Paste API key (AIza…)" value={key} onChange={(e) => setKey(e.target.value)} />
              <input className="input font-mono text-sm" placeholder="Map ID (optional)" value={mapId} onChange={(e) => setMapId(e.target.value)} />
              <div className="flex gap-2">
                <button className="btn btn-primary press flex-1" onClick={() => { setRuntimeMapsKey(key, mapId); location.reload(); }}>Save & restart</button>
                {mapsKeySource === 'phone' && <button className="btn press" onClick={() => { setRuntimeMapsKey('', ''); location.reload(); }}>Remove</button>}
              </div>
            </div>
          )}
          <p className="text-[11px] text-muted">OpenStreetMap mode uses free community services: OpenFreeMap tiles, Valhalla routing (FOSSGIS), Photon search and Overpass. Map data © OpenStreetMap contributors.</p>
        </section>

        <Link to="/data" className="om-card press !flex"><Icon name="cloud" size={19} className="text-sky-400" /><span className="flex-1 text-[14.5px] font-semibold">Back up to iCloud / Google Drive</span><span className="text-xs font-semibold text-muted">›</span></Link>
        <Link to="/updates" className="om-card press !flex"><Icon name="refresh" size={19} className="text-accent" /><span className="flex-1 text-[14.5px] font-semibold">App updates</span><span className="text-xs font-semibold text-muted">›</span></Link>
        <Link to="/offline" className="om-card press !flex"><Icon name="download" size={19} className="text-accent" /><span className="flex-1 text-[14.5px] font-semibold">Offline maps</span><span className="text-xs font-semibold text-muted">{s.useOffline === false ? 'Off' : 'On'} ›</span></Link>
        {crashLog().length > 0 && (
          <details className="card p-4 text-xs">
            <summary className="label cursor-pointer">Restart report ({crashLog().length}) · screenshot this for support</summary>
            {crashLog().map((c, i) => (
              <div key={i} className="mt-2 rounded-xl bg-panel2 p-2"><div className="font-bold">{new Date(c.t).toLocaleString()} · map: {c.renderer}</div>
                <div className="mt-1 space-y-0.5 font-mono text-[10px] text-muted">{c.trail.map((l, k) => <div key={k}>{l}</div>)}</div></div>))}
          </details>
        )}


        <a href="#/garage" className="card block p-4"><div className="label">Rider profiles</div><div className="text-sm text-muted">Create riders, pick who is riding and set emergency details → Garage</div></a>

        <section className="card divide-y divide-line px-4">
          <div className="pt-3 label">Speed & engine gauges</div>
          <Row label="Speed bar scale" hint="Full bar at this speed"><select className="input !w-28" value={s.speedScaleKmh} onChange={(e) => s.set('speedScaleKmh', +e.target.value)}>{[100, 120, 140, 160, 180, 200].map((r) => <option key={r} value={r}>{r} km/h</option>)}</select></Row>
          <Row label="Speed alert" hint={s.speedAlertKmh ? `Speed turns orange and you hear a warning above ${s.speedAlertKmh} km/h` : 'Off'}>
            <div className="flex items-center gap-2"><input type="range" min={0} max={140} step={5} value={s.speedAlertKmh} onChange={(e) => s.set('speedAlertKmh', +e.target.value)} className="w-28 accent-orange-500" aria-label="Speed alert threshold" /><span className="display w-10 text-right text-lg">{s.speedAlertKmh || 'Off'}</span></div>
          </Row>
          <Row label="Live engine data" hint="RPM, gear and temperatures from the bike (experimental). Leave off if the TFT stops showing directions.">
            <Toggle label="Live engine data" on={liveEngine} set={(v) => { setLiveEngine(v); localStorage.setItem('rl.liveEngine', v ? '1' : '0'); }} />
          </Row>
          <Row label="Shift light" hint={s.shiftLight ? `Small LEDs in the speed card strobe at ${s.shiftRpm.toLocaleString()} rpm` : 'Off'}>
            <div className="flex items-center gap-2">
              <ShiftLeds />
              <select className="input !w-28" value={s.shiftLight ? s.shiftRpm : 0} aria-label="Shift light RPM"
                onChange={(e) => { const v = +e.target.value; s.set('shiftLight', v > 0); if (v) { s.set('shiftRpm', v); setTimeout(() => window.dispatchEvent(new Event('rl:shift-preview')), 50); } }}>
                <option value={0}>Off</option>
                {Array.from({ length: 18 }, (_, k) => 3000 + k * 500).map((r) => <option key={r} value={r}>{r.toLocaleString()}</option>)}
              </select>
            </div>
          </Row>
          <Row label="Redline" hint="Blades turn red from here">
            <select className="input !w-28" value={s.redlineRpm} onChange={(e) => s.set('redlineRpm', +e.target.value)}>{[8000, 8500, 9000, 9500, 10000, 10500, 11000, 12000].map((r) => <option key={r} value={r}>{r.toLocaleString()}</option>)}</select>
          </Row>
          <Row label="Tachometer scale"><select className="input !w-28" value={s.rpmMax} onChange={(e) => s.set('rpmMax', +e.target.value)}>{[10000, 11000, 12000, 13000, 14000].map((r) => <option key={r} value={r}>{(r / 1000)}k</option>)}</select></Row>
          <div className="py-3 text-xs text-muted">RPM and gear come live from your bike through the dashboard link, if the bike streams them (this channel is exploratory, so not every bike or firmware may send it). During a test ride they are simulated and marked SIM.</div>
        </section>

        <section className="card divide-y divide-line px-4">
          <div className="pt-3 label">Motorcycle routing · Sri Lanka</div>
          <Row label="Go straight to navigation" hint="Tapping a place or Go starts turn-by-turn at once on the fastest route. Off: see the route preview first."><Toggle label="Go straight to navigation" on={s.directNav} set={(v) => s.set('directNav', v)} /></Row>
          {s.engine === 'google' && <Row label="Motorcycle (two-wheeler) routes" hint="Google supports two-wheeler routing in Sri Lanka"><Toggle label="Two-wheeler routing" on={s.preferTwoWheeler} set={(v) => s.set('preferTwoWheeler', v)} /></Row>}
          <Row label="Block expressways" hint="Routes touching E-roads are never shown or sent to the dash"><span className="badge bg-sky-950 text-sky-300">Always on</span></Row>
          <Row label="Avoid toll roads" hint="Sri Lankan tolls are on the expressways"><Toggle label="Avoid tolls" on={s.avoidTolls} set={(v) => s.set('avoidTolls', v)} /></Row>
          <Row label="Avoid highways"><Toggle label="Avoid highways" on={s.avoidHighways} set={(v) => s.set('avoidHighways', v)} /></Row>
          {s.engine === 'google' && <Row label="Live traffic" hint="Traffic-aware ETA and coloured route"><Toggle label="Live traffic" on={s.trafficAware} set={(v) => s.set('trafficAware', v)} /></Row>}
        </section>

        <section className="card p-4">
          <div className="label">Accent colour</div>
          <div className="mt-3 flex flex-wrap gap-3">
            {ACCENTS.map((c) => <button key={c} className={`press h-10 w-10 rounded-full border-2 ${s.accent === c ? 'scale-110 border-fg' : 'border-transparent'}`} style={{ background: c }} onClick={() => s.set('accent', c)} aria-label={`Accent ${c}`} />)}
          </div>
        </section>

        <section className="card divide-y divide-line px-4">
          <Row label="Theme" hint={s.theme === 'auto' ? 'Dark after sunset, light after sunrise' : undefined}>
            <select className="input !w-32" value={s.theme} onChange={(e) => s.set('theme', e.target.value as any)}><option value="auto">Auto</option><option value="light">Light</option><option value="dark">Dark</option></select>
          </Row>
          <Row label="Units"><select className="input !w-32" value={s.units} onChange={(e) => s.set('units', e.target.value as any)}><option value="metric">Metric</option><option value="imperial">Imperial</option></select></Row>
          <Row label="Voice guidance"><Toggle label="Voice guidance" on={s.voice} set={(v) => s.set('voice', v)} /></Row>
          <Row label="Search region" hint="2-letter country code bias (Sri Lanka = lk)"><input className="input !w-20 text-center uppercase" maxLength={2} value={s.region} onChange={(e) => s.set('region', e.target.value.toLowerCase())} /></Row>
        </section>

        <section className="card divide-y divide-line px-4">
          <div className="pt-3 label">Navigation widgets</div>
          {widgets.map(([id, l]) => <Row key={id} label={l}><Toggle label={l} on={s.widgets[id]} set={() => s.toggleWidget(id)} /></Row>)}
        </section>

        <section className="card divide-y divide-line px-4">
          <div className="pt-3 label">Rider safety</div>
          <Row label="Lock controls while moving" hint="Above ~15 km/h only End is available"><Toggle label="Safety lock" on={s.safetyLock} set={(v) => s.set('safetyLock', v)} /></Row>
          <Row label="Maintenance alerts"><Toggle label="Maintenance alerts" on={s.notifyMaintenance} set={(v) => s.set('notifyMaintenance', v)} /></Row>
        </section>

        {prompt && <button className="btn btn-primary w-full" onClick={() => { prompt.prompt(); setPrompt(null); }}>Install app on this phone</button>}

        <section className="card space-y-2 p-4 text-xs text-muted">
          <div className="font-bold text-fg">Build status</div>
          <div>Map engine: {ENGINE_LABEL[engine()]}</div>
          <div>Cloud accounts: {firebaseConfigured ? 'configured' : 'not configured → on-device storage'}</div>
          <Link to="/maintenance" className="text-accent underline">Open service & fuel log</Link>
        </section>

        <p className="px-2 text-center text-xs text-muted">Gen3 Connect is a free, independent project. It is not affiliated with, endorsed by or connected to KTM AG or any motorcycle maker. Do not operate the phone while riding; set up the route and pair Bluetooth while parked.</p>
      </Page>
    </>
  );
}
