import { useState } from 'react';
import { useBle } from '../lib/ble/store';
import { parseHex } from '../lib/ble/webBluetooth';
import { bleBackend } from '../lib/ble';
import { hex } from '../lib/ble/backend';
import { isIOSBrowser, isNative } from '../lib/native/platform';
import { ADAPTERS, companion, CompanionBridge, ktmGen3, useDashLink } from '../lib/ble/dashLink';
import { autoDashOn, setAutoDash, relink } from '../lib/ble/autoDash';
import { useCollection } from '../state/data';
import type { Bike } from '../lib/data/types';
import { Page, PageHeader } from '../components/Header';
import { TftDashboard } from '../components/TftDashboard';
import { KtmConnectCard } from '../components/KtmConnect';

const dotColor = { idle: 'bg-zinc-500', choosing: 'bg-amber-400', connecting: 'bg-amber-400', connected: 'bg-green-500', reconnecting: 'bg-amber-400', error: 'bg-red-500' } as const;

export default function Connect() {
  const ble = useBle();
  const bikes = useCollection<Bike>('bikes');
  const support = bleBackend.support();
  const [bikeId, setBikeId] = useState('');
  const [compState, setCompState] = useState<CompanionBridge['state']>(companion.state);
  const [compUrl, setCompUrl] = useState(companion.url);
  companion.onState = setCompState;
  const [, bump] = useState(0);
  ktmGen3.onState = () => bump((n) => n + 1);
  const [gen3Err, setGen3Err] = useState('');
  const dash = useDashLink();
  const [auto, setAuto] = useState(autoDashOn());

  const connect = async () => {
    const d = await ble.scanAndConnect();
    const bike = bikes.items.find((b) => b.id === bikeId) ?? (bikes.items.length === 1 ? bikes.items[0] : undefined);
    if (d && bike) bikes.upsert({ ...bike, bleDeviceId: d.id, bleDeviceName: d.name });
  };
  const bike = bikes.items.find((b) => b.id === bikeId) ?? bikes.items[0];

  return (
    <>
      <PageHeader title="TFT link" sub="Your KTM dashboard" />
      <Page>
        {(() => {
          const ok = dash.state === 'ready';
          const txt = ok ? `Connected · ${bike?.nickname ?? ble.deviceName ?? 'your KTM'}` : dash.state === 'handshaking' ? 'Linking the dashboard…' : ble.state === 'connected' ? 'Bike found · linking dashboard' : ble.state === 'connecting' || ble.state === 'reconnecting' ? 'Connecting…' : 'Not connected';
          return (
            <section className={`tft-hero rise ${ok ? 'on' : ''}`} aria-label={`Dashboard: ${txt}`}>
              <div className="tft-screen"><svg width="64" height="64" viewBox="0 0 24 24"><path d="M6 21V11a4 4 0 014-4h8M14 3l4 4-4 4" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
              <div className={`tft-state ${ok ? 'ok' : ''}`}><i />{txt}</div>
            </section>
          );
        })()}
        {!support.supported && (
          <div className="card border-amber-600/50 p-4 text-sm">
            <div className="mb-1 font-bold text-amber-400">Bluetooth isn’t available in this browser</div>
            <p className="text-muted">{support.reason}</p>
            {isIOSBrowser() && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
                <li><b>Free, 2 minutes:</b> open this same page in the free <b>Bluefy</b> browser from the App Store — it adds Web Bluetooth on iPhone.</li>
                <li><b>Free, full features (screen-off navigation, all Bluetooth services):</b> install the Gen3 Connect iOS app with a free Apple ID. See docs/IOS.md.</li>
              </ul>
            )}
            <p className="mt-2 text-muted">You can still plan routes, navigate on the phone screen and try the simulated dashboard below.</p>
          </div>
        )}
        {support.supported && <KtmConnectCard />}
        <details className="advanced-connect">
          <summary className="label cursor-pointer px-1 py-2">Advanced (testing &amp; diagnostics)</summary>
          <div className="space-y-4 pt-2">
        {isNative && <div className="card p-3 text-xs text-muted">Running as the native app: Bluetooth uses {bleBackend.label} and navigation continues while the phone is locked.</div>}

        <section className="card space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className={`h-3 w-3 rounded-full ${dotColor[ble.state]}`} />
              <div>
                <div className="font-bold">{ble.deviceName ?? 'No motorcycle connected'}</div>
                <div className="text-xs capitalize text-muted">{ble.state}{ble.rssi != null ? ` · ${ble.rssi} dBm` : ''}</div>
              </div>
            </div>
            {ble.state === 'connected' && <button className="btn !min-h-10" onClick={ble.disconnect}>Disconnect</button>}
          </div>
          {ble.state === 'connected' && (
            <div className={`rounded-xl p-3 text-sm ${dash.state === 'ready' ? 'bg-green-950/60 text-green-300' : dash.state === 'failed' ? 'bg-red-950/60 text-red-300' : 'bg-panel2 text-muted'}`}>
              <b>Dashboard: </b>{dash.state === 'ready' ? 'linked ✓ Directions go to the TFT while you navigate.' : dash.state === 'handshaking' ? 'linking… (first time: approve on the bike screen)' : dash.state === 'failed' ? `link failed: ${dash.message || 'try Reconnect'}` : 'starting link…'}
              {dash.state === 'failed' && <button className="btn !min-h-9 mt-2 w-full text-xs" onClick={() => { setGen3Err(''); relink(); }}>Try the dashboard link again</button>}
            </div>
          )}
          {ble.error && <div className="rounded-xl bg-red-950/60 p-3 text-sm text-red-300">{ble.error}</div>}
          {bikes.items.length > 1 && (
            <select className="input" value={bikeId} onChange={(e) => setBikeId(e.target.value)} aria-label="Bike to link">
              <option value="">Link to bike…</option>
              {bikes.items.map((b) => <option key={b.id} value={b.id}>{b.nickname}</option>)}
            </select>
          )}
          <div className="flex gap-2">
            <button className="btn btn-primary flex-[2]" disabled={!support.supported || ble.state === 'connecting' || ble.state === 'choosing'} onClick={connect}>Scan & connect</button>
            <button className="btn flex-1" disabled={!support.supported || !bike?.bleDeviceId} onClick={() => ble.reconnect(bike?.bleDeviceId)}>Reconnect</button>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); setAutoDash(e.target.checked); }} /> Connect to the bike automatically when the app opens</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ble.showAll} onChange={(e) => ble.setShowAll(e.target.checked)} /> Show all nearby Bluetooth devices</label>
          <div className="text-xs text-muted">{ble.showAll ? 'Lists every Bluetooth device so you can pick by hand.' : 'KTM bikes only: finds your dashboard and connects to it by itself.'}</div>
          {!ble.showAll && <input className="input" placeholder="Name prefixes, comma-separated (e.g. the first letters your bike advertises)" value={ble.namePrefixes} onChange={(e) => ble.setNamePrefixes(e.target.value)} />}
          <p className="text-xs text-muted">No VIN, chassis number or manufacturer account is needed to try a connection. If the bike’s own security refuses the link, this app does not and cannot bypass that.</p>
        </section>

        <section className="space-y-2">
          <div className="label">Dashboard output</div>
          {ADAPTERS.map((a) => (
            <div key={a.id} className="card flex items-start justify-between gap-3 p-3">
              <div className="min-w-0">
                <div className="font-semibold">{a.label}</div>
                <div className="text-xs text-muted">{a.note}</div>
              </div>
              <span className={`chip !py-1 text-[11px] font-bold ${a.status === 'simulated' ? '!bg-green-950 text-green-300' : a.status === 'experimental' ? '!bg-amber-950 text-amber-300' : '!bg-red-950 text-red-300'}`}>
                {a.status === 'unavailable' ? 'NOT AVAILABLE' : a.status.toUpperCase()}
              </span>
            </div>
          ))}
          <div className="card space-y-2 p-3">
            <div className="label">Experimental: link to the dashboard</div>
            <div className="text-xs text-muted">Uses a community port of the dashboard protocol (docs/BCCU_PORT.md). Not verified by this project on a real bike. First pairing needs your approval on the bike’s own screen. Use only on your own motorcycle, parked.</div>
            {gen3Err && <div className="text-xs text-red-300">{gen3Err}</div>}
            <div className="flex gap-2">
              <button className="btn flex-[2]" disabled={ble.state !== 'connected' || ktmGen3.state === 'handshaking'} onClick={() => { setGen3Err(''); ktmGen3.start().catch((e) => setGen3Err(String(e?.message ?? e))); }}>{ktmGen3.state === 'ready' ? 'Linked ✓' : ktmGen3.state === 'handshaking' ? 'Handshaking…' : 'Start dashboard link'}</button>
              <button className="btn flex-1" onClick={() => ktmGen3.stop()}>Stop</button>
              <button className="btn flex-1" title="Forget stored keys (use after clearing paired phones on the bike)" onClick={() => ktmGen3.forget()}>Forget keys</button>
            </div>
          </div>
          <div className="card space-y-2 p-3">
            <div className="label">Companion bridge (advanced)</div>
            <div className="flex gap-2">
              <input className="input" value={compUrl} onChange={(e) => setCompUrl(e.target.value)} aria-label="Companion URL" />
              <button className="btn" onClick={() => { companion.url = compUrl; companion.connect().catch(() => {}); }}>{compState === 'open' ? 'Connected' : compState === 'connecting' ? '…' : 'Connect'}</button>
            </div>
            <div className="text-xs text-muted">Only useful if you run a native companion that owns the dashboard link. Protocol: docs/COMPANION.md.</div>
          </div>
        </section>

        <section className="space-y-2">
          <div className="label">Simulated dashboard</div>
          <TftDashboard />
        </section>

        {ble.diagnostics && (
          <section className="card space-y-2 p-4 text-sm">
            <div className="flex items-center justify-between"><div className="font-bold">Connection diagnostics</div><span className="flex gap-2"><button className="btn !min-h-9 !px-3 text-xs" onClick={() => navigator.clipboard?.writeText(JSON.stringify(ble.diagnostics, null, 2))}>Copy report</button><button className="btn !min-h-9 !px-3 text-xs" onClick={ble.refreshDiagnostics}>Refresh</button></span></div>
            <div className="text-xs text-muted">Device: {ble.diagnostics.deviceName} · id {ble.diagnostics.deviceId.slice(0, 10)}… · {ble.diagnostics.backend}</div>
            {Object.entries(ble.diagnostics.info).map(([k, v]) => <div key={k}>{k}: <span className="text-muted">{v}</span></div>)}
            {ble.diagnostics.battery != null && <div>Battery service: {ble.diagnostics.battery}%</div>}
            {ble.diagnostics.services.map((s) => (
              <div key={s.uuid} className="rounded-xl bg-panel2 p-2">
                <div className="break-all font-mono text-xs">{s.uuid}</div>
                {s.error ? <div className="text-xs text-muted">{s.error}</div> : s.chars.map((c) => <div key={c.uuid} className="font-mono text-[11px] text-muted">{c.uuid} · {c.props.join(', ')}</div>)}
              </div>
            ))}
            {ble.diagnostics.notes.map((n) => <div key={n} className="text-xs text-amber-400">{n}</div>)}
          </section>
        )}

        <GattLab />

        <section className="card p-4 text-sm">
          <div className="mb-2 font-bold">Troubleshooting</div>
          <ol className="list-decimal space-y-1 pl-5 text-muted">
            <li>Use <b>Chrome on Android</b>, over HTTPS (or localhost). iPhones can’t run Web Bluetooth in a browser.</li>
            <li>Turn on Bluetooth and Location; allow “Nearby devices” for Chrome.</li>
            <li>Switch the bike on and open its dashboard Bluetooth/connectivity menu. Park first; don’t pair while riding.</li>
            <li>If the bike is already connected to another phone or app, disconnect it there first — most dashboards accept one phone at a time.</li>
            <li>Remove the bike from Android’s Bluetooth list and pair again if the link keeps dropping.</li>
            <li>Keep this page open and the screen on; a browser cannot hold a Bluetooth link once it is suspended.</li>
          </ol>
        </section>

        <details className="card p-4 text-xs text-muted">
          <summary className="cursor-pointer text-sm font-bold text-fg">Event log</summary>
          <pre className="mt-2 whitespace-pre-wrap">{ble.log.join('\n') || 'Nothing yet.'}</pre>
        </details>
          </div>
        </details>
      </Page>
    </>
  );
}

/** Manual GATT explorer for protocol discovery on a parked bike. Writes are off until explicitly enabled. */
function GattLab() {
  const ble = useBle();
  const [svc, setSvc] = useState('');
  const [chr, setChr] = useState('');
  const [hexIn, setHexIn] = useState('');
  const [writeOk, setWriteOk] = useState(false);
  const [out, setOut] = useState<string[]>([]);
  const add = (s: string) => setOut((o) => [`${new Date().toLocaleTimeString()}  ${s}`, ...o].slice(0, 40));

  const need = () => { if (ble.state !== 'connected' || !ble.deviceId) throw new Error('Not connected'); return ble.deviceId; };
  const guard = (f: () => Promise<void>) => async () => { try { await f(); } catch (e: any) { add(`✗ ${e?.name ?? ''} ${e?.message ?? e}`); } };

  return (
    <details className="card p-4 text-sm">
      <summary className="cursor-pointer font-bold">GATT lab (advanced / protocol discovery)</summary>
      <div className="mt-3 space-y-2">
        <p className="text-xs text-muted">{bleBackend.enumeratesAllServices ? 'The native app lists every service in the diagnostics above. Paste a service + characteristic UUID here to read or subscribe.' : 'The browser only exposes services you declare before connecting. Declare a UUID, reconnect, then read/subscribe.'} Use on a parked bike only. This does not defeat pairing or encryption.</p>
        <div className="flex gap-2">
          <input className="input font-mono text-xs" placeholder="Service UUID to declare" value={svc} onChange={(e) => setSvc(e.target.value)} />
          <button className="btn" onClick={() => ble.addService(svc)}>Declare</button>
        </div>
        {ble.extraServices.length > 0 && <div className="font-mono text-[11px] text-muted">Declared: {ble.extraServices.join(', ')}</div>}
        <input className="input font-mono text-xs" placeholder="Characteristic UUID" value={chr} onChange={(e) => setChr(e.target.value)} />
        <div className="flex gap-2">
          <button className="btn flex-1" onClick={guard(async () => add(`read → ${hex(await bleBackend.read(need(), svc, chr))}`))}>Read</button>
          <button className="btn flex-1" onClick={guard(async () => {
            await bleBackend.subscribe(need(), svc, chr, (v) => add(`notify ← ${hex(v)}`)); add('subscribed');
          })}>Subscribe</button>
        </div>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={writeOk} onChange={(e) => setWriteOk(e.target.checked)} /> I understand writes go to the dashboard and I’m parked</label>
        <div className="flex gap-2">
          <input className="input font-mono text-xs" placeholder="Hex bytes, e.g. 01 ff" value={hexIn} onChange={(e) => setHexIn(e.target.value)} />
          <button className="btn" disabled={!writeOk} onClick={guard(async () => {
            const bytes = parseHex(hexIn);
            await bleBackend.write(need(), svc, chr, bytes); add(`write → ${hex(bytes)}`);
          })}>Write</button>
        </div>
        <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-panel2 p-2 font-mono text-[11px]">{out.join('\n') || 'No activity.'}</pre>
      </div>
    </details>
  );
}
