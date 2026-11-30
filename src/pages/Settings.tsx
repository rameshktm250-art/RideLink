import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSettings, type WidgetId } from '../state/settings';
import { useAuth } from '../lib/auth/AuthContext';
import { Page, PageHeader } from '../components/Header';
import { hasMapsKey } from '../lib/maps/loader';
import { firebaseConfigured } from '../lib/auth/firebase';

const Row = ({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) => (
  <div className="flex items-center justify-between gap-3 py-3"><div><div className="font-semibold">{label}</div>{hint && <div className="text-xs text-muted">{hint}</div>}</div>{children}</div>
);
const Toggle = ({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) => (
  <button role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} className={`h-8 w-14 rounded-full p-1 transition ${on ? 'bg-accent' : 'bg-panel2'}`}><span className={`block h-6 w-6 rounded-full bg-white transition ${on ? 'translate-x-6' : ''}`} /></button>
);

export default function Settings() {
  const s = useSettings();
  const { user, mode, signOut } = useAuth();
  const [prompt, setPrompt] = useState<any>(null);
  useEffect(() => { const h = (e: Event) => { e.preventDefault(); setPrompt(e); }; window.addEventListener('beforeinstallprompt', h); return () => window.removeEventListener('beforeinstallprompt', h); }, []);
  const widgets: [WidgetId, string][] = [['tft', 'Dashboard preview'], ['eta', 'ETA'], ['remaining', 'Distance & time left'], ['speed', 'Speed']];

  return (
    <>
      <PageHeader title="Settings" sub="Preferences" />
      <Page>
        <section className="card p-4">
          <div className="label">Account</div>
          <div className="mt-1 font-bold">{user?.name}{user?.email ? ` · ${user.email}` : ''}</div>
          <div className="text-xs text-muted">{mode === 'local' ? 'Data is stored on this device only.' : 'Synced to your free cloud account.'}</div>
          <button className="btn mt-3 w-full" onClick={signOut}>{mode === 'local' ? 'Leave local mode' : 'Log out'}</button>
        </section>

        <section className="card divide-y divide-line px-4">
          <Row label="Dark theme"><Toggle label="Dark theme" on={s.theme === 'dark'} set={(v) => s.set('theme', v ? 'dark' : 'light')} /></Row>
          <Row label="Units"><select className="input !w-32" value={s.units} onChange={(e) => s.set('units', e.target.value as any)}><option value="metric">Metric</option><option value="imperial">Imperial</option></select></Row>
          <Row label="Voice guidance"><Toggle label="Voice guidance" on={s.voice} set={(v) => s.set('voice', v)} /></Row>
          <Row label="Two-wheeler routing" hint="Where Google supports it"><Toggle label="Two-wheeler routing" on={s.preferTwoWheeler} set={(v) => s.set('preferTwoWheeler', v)} /></Row>
          <Row label="Search region" hint="2-letter country code bias (Sri Lanka = lk)"><input className="input !w-20 text-center uppercase" maxLength={2} value={s.region} onChange={(e) => s.set('region', e.target.value.toLowerCase())} /></Row>
        </section>

        <section className="card divide-y divide-line px-4">
          <div className="pt-3 label">Navigation widgets</div>
          {widgets.map(([id, l]) => <Row key={id} label={l}><Toggle label={l} on={s.widgets[id]} set={() => s.toggleWidget(id)} /></Row>)}
        </section>

        <section className="card divide-y divide-line px-4">
          <div className="pt-3 label">Rider safety</div>
          <Row label="Lock controls while moving" hint="Above ~15 km/h only End is available"><Toggle label="Safety lock" on={s.safetyLock} set={(v) => s.set('safetyLock', v)} /></Row>
          <Row label="Speed alert" hint={s.speedAlertKmh ? `Spoken warning above ${s.speedAlertKmh} km/h` : 'Off'}>
            <input type="range" min={0} max={140} step={10} value={s.speedAlertKmh} onChange={(e) => s.set('speedAlertKmh', +e.target.value)} className="w-32 accent-orange-500" aria-label="Speed alert threshold" />
          </Row>
          <Row label="Maintenance alerts"><Toggle label="Maintenance alerts" on={s.notifyMaintenance} set={(v) => s.set('notifyMaintenance', v)} /></Row>
        </section>

        {prompt && <button className="btn btn-primary w-full" onClick={() => { prompt.prompt(); setPrompt(null); }}>Install app on this phone</button>}

        <section className="card space-y-2 p-4 text-xs text-muted">
          <div className="font-bold text-fg">Build status</div>
          <div>Google Maps: {hasMapsKey ? 'configured' : 'no key → offline demo map & synthetic routes'}</div>
          <div>Cloud accounts: {firebaseConfigured ? 'configured' : 'not configured → on-device storage'}</div>
          <Link to="/maintenance" className="text-accent underline">Open service & fuel log</Link>
        </section>

        <p className="px-2 text-center text-xs text-muted">RideLink is a free, independent project. It is not affiliated with, endorsed by or connected to KTM AG or any motorcycle maker. Do not operate the phone while riding; set up the route and pair Bluetooth while parked.</p>
      </Page>
    </>
  );
}
