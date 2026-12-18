import { useState } from 'react';
import { PHONE, isAndroid } from '../lib/native/platform';
import { createPortal } from 'react-dom';
import { useBle } from '../lib/ble/store';
import { ktmGen3, useDashLink } from '../lib/ble/dashLink';
import { useNav } from '../state/nav';
import { autoDashOn, setAutoDash, relink } from '../lib/ble/autoDash';
import { useActiveRider } from './Riders';
import { modelById } from '../lib/data/models';
import { formatPlate } from './BikeBits';
import { Icon } from './Icon';

/** A friendly name: your bike as you know it, never a raw Bluetooth id. */
export function useKtmName() {
  const { bike, rider } = useActiveRider();
  try { if (rider?.name) localStorage.setItem('rl.greetName', rider.name.split(' ')[0]); } catch { /* */ }
  const ble = useBle();
  const model = bike ? modelById(bike.modelId) : null;
  const title = model ? `KTM ${model.label.replace(/\s*\(.*\)/, '').replace(/^KTM\s+/i, '')}` : 'My KTM';
  const raw = ble.deviceName ?? '';
  const looksTechnical = !raw || /^[0-9A-F:-]{8,}$/i.test(raw) || raw === 'Saved motorcycle' || raw === 'Unnamed device';
  return { title, plate: bike?.plate ? formatPlate(bike.plate) : '', dashName: looksTechnical ? 'KTM dashboard' : raw };
}

type Phase = 'off' | 'searching' | 'linking' | 'ready' | 'problem';

/** One card, one button: connect my KTM, with the status in plain words. */
export function KtmConnectCard() {
  const ble = useBle();
  const dash = useDashLink();
  const { title, plate, dashName } = useKtmName();
  const [guide, setGuide] = useState(false);
  const [auto, setAuto] = useState(autoDashOn());
  const [testing, setTesting] = useState(false);
  const navigating = useNav((n) => n.mode === 'navigating');
  const runTest = () => {
    if (!ktmGen3.test()) return;
    setTesting(true);
    setTimeout(() => { setTesting(false); if (useNav.getState().mode !== 'navigating') ktmGen3.clear(); }, 10_000);
  };
  /** New security keys: forget the saved ones and relink, so the TFT hands out fresh keys (it may ask "add device"). */
  const repair = () => relink(true);


  const phase: Phase =
    ble.state === 'connected' ? (dash.state === 'ready' ? 'ready' : dash.state === 'failed' ? 'problem' : 'linking')
      : ble.state === 'connecting' || ble.state === 'choosing' || ble.state === 'reconnecting' ? 'searching'
        : ble.state === 'error' ? 'problem' : 'off';
  const words: Record<Phase, [string, string]> = {
    off: ['Not connected', 'Switch the bike on and tap Connect.'],
    searching: ['Looking for your KTM…', 'Keep the ignition on and the bike close.'],
    linking: ['Linking the dashboard…', 'First time? Approve “add device” on the TFT.'],
    ready: ['Ready ✓', 'Directions will show on your TFT when you navigate.'],
    problem: ['Not linked yet', dash.state === 'failed' ? 'Gen3 Connect will retry by itself. If it keeps failing, see the guide.' : (ble.error ?? 'See the guide below.')],
  };
  const tone = phase === 'ready' ? 'text-green-400' : phase === 'problem' ? 'text-amber-300' : phase === 'off' ? 'text-muted' : 'text-accent';
  const busy = phase === 'searching' || phase === 'linking';

  const connect = async () => {
    if (ble.state === 'connected') { if (dash.state !== 'ready') relink(); return; }
    const ok = await ble.autoConnect(true);
    if (!ok) useBle.setState({ state: 'error', error: 'No KTM found nearby. Turn the ignition on, close the official KTM app, then try again.' });
  };

  return (
    <section className="card ktm-cut space-y-4 p-5" aria-label="Connect my KTM">
      <div className="flex items-center gap-4">
        <div className={`ktm-link-orb ${phase}`}><Icon name="bike" size={28} /></div>
        <div className="min-w-0">
          <div className="display truncate text-2xl">{title}</div>
          <div className="truncate text-xs text-muted">{plate ? `${plate} · ` : ''}{ble.state === 'connected' ? dashName : 'Gen 3 TFT'}</div>
        </div>
      </div>
      <div role="status" aria-live="polite">
        <div className={`text-lg font-extrabold ${tone}`}>{words[phase][0]}</div>
        <div className="text-sm text-muted">{words[phase][1]}</div>
      </div>
      {ble.state === 'connected' && dash.state === 'ready'
        ? <button className="btn press w-full" onClick={ble.disconnect}>Disconnect</button>
        : <button className="btn btn-primary press w-full !min-h-14 text-lg" disabled={busy} onClick={connect}>{busy ? <><span className="spinner" /> {words[phase][0]}</> : <><Icon name="bluetooth" size={20} /> Connect my KTM</>}</button>}
      {(() => {
        const why = ble.state !== 'connected' ? 'Connect the bike first' : dash.state !== 'ready' ? 'Wait for Ready ✓ (approve “add device” on the TFT)' : navigating ? 'End the current navigation first' : '';
        return (
        <div className="space-y-2 rounded-2xl bg-panel2 p-3">
          <button className="btn btn-primary press w-full" disabled={testing || !!why} onClick={runTest}>{testing ? 'Look at the TFT now…' : 'Test TFT (show a sample arrow)'}</button>
          {why && <div className="text-xs font-semibold text-amber-300">{why}</div>}
          <div className="text-xs text-muted">On the TFT for 10 s: a right-turn arrow with 150 m and “Gen3 Connect test”.</div>
          <details className="text-xs text-muted"><summary className="cursor-pointer font-semibold">What did you see?</summary>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li><b>Arrow shows:</b> all good, navigation will show when you ride.</li>
              <li><b>Nothing:</b> tap Re-pair below, approve “add device” on the TFT, wait for Ready ✓, then test again.</li>
            </ul>
          </details>
          {dash.stats && (
            <div className="rounded-xl bg-panel px-3 py-2 font-mono text-[11px] leading-5" aria-label="Link self-check">
              <div>Keys: <b className={dash.stats.keys === 'fresh' ? 'text-green-400' : 'text-amber-300'}>{dash.stats.keys === 'fresh' ? 'fresh from the TFT' : dash.stats.keys === 'saved' ? 'saved earlier (may be stale)' : 'not set'}</b></div>
              <div>Messages accepted by the TFT: <b className="text-green-400">{dash.stats.ok}</b> · rejected: <b className={dash.stats.failed ? 'text-red-400' : ''}>{dash.stats.failed}</b></div>
              {dash.stats.lastError && <div className="text-red-300">Last error: {dash.stats.lastError}</div>}
            </div>
          )}
          <button className="btn press w-full !border-accent text-accent" onClick={repair}>No arrow? Re-pair (new keys)</button>
          <div className="text-xs text-muted">Using the official KTM app gives the TFT new keys for your phone, so Gen3 Connect’s saved ones stop working. Re-pair fixes that: tap it, approve “add device” on the TFT if it asks, wait for Ready ✓, then Test again. </div>
        </div>
        );
      })()}
      <div className="flex items-center justify-between gap-3">
        <button className="qa press !py-1.5 text-xs" onClick={() => setGuide(true)}><Icon name="info" size={14} /> How to connect</button>
        <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); setAutoDash(e.target.checked); }} /> Auto-connect</label>
      </div>
      <ConnectGuide open={guide} onClose={() => setGuide(false)} onConnect={connect} />
    </section>
  );
}

/** Step-by-step, like the Google Maps paste guide. */
export function ConnectGuide({ open, onClose, onConnect }: { open: boolean; onClose: () => void; onConnect: () => void }) {
  if (!open) return null;
  const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
    <li className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-extrabold text-black">{n}</span><span className="pt-0.5 text-sm">{children}</span></li>
  );
  return createPortal(
    <div className="backdrop grid place-items-end p-3 sm:place-items-center" onClick={onClose}>
      <div className="card modal ktm-cut max-h-[85dvh] w-full max-w-md space-y-4 overflow-y-auto p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="How to connect your KTM">
        <div className="display text-2xl">Connect your KTM</div>
        <div className="space-y-2">
          <div className="label">First time only</div>
          <ol className="space-y-2.5">
            <Step n={1}>Turn the <b>ignition on</b> (engine can stay off).</Step>
            <Step n={2}>On the TFT open <b>Settings → Phone pairing</b> (or Connectivity) and pair your {PHONE}. Tap <b>Pair</b> when the {PHONE} asks.</Step>
            <Step n={3}>Close the <b>official KTM app</b>, and in {isAndroid ? <><b>Settings → Apps → KTMconnect → Permissions → Nearby devices</b> choose Don’t allow.</> : <>iPhone <b>Settings → KTMconnect → Bluetooth</b> switch it off.</>} The dashboard talks to one app at a time.</Step>
          </ol>
        </div>
        <div className="space-y-2">
          <div className="label">Every ride</div>
          <ol className="space-y-2.5">
            <Step n={1}>Ignition on, open Gen3 Connect. It connects by itself (or tap <b>Connect my KTM</b>).</Step>
            <Step n={2}>Wait for <b>Ready ✓</b>. The first time, approve <b>add device</b> on the TFT if it asks.</Step>
            <Step n={3}>Start navigation. Arrows, distance and street appear on the TFT until you arrive.</Step>
          </ol>
        </div>
        <div className="rounded-xl bg-panel2 p-3 text-xs text-muted">
          Not working? Switch the ignition off and on, keep the phone near the bike, and don't press <b>Delete pairing</b> on the TFT. Gen3 Connect keeps retrying by itself.
          No chassis/VIN number is needed.
        </div>
        <div className="flex gap-2">
          <button className="btn btn-primary press flex-1" onClick={() => { onClose(); onConnect(); }}><Icon name="bluetooth" size={18} /> Connect my KTM</button>
          <button className="btn press" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>, document.body);
}
