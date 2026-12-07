import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { applyUpdate, autoCheckOn, checkForUpdate, resetToInstalled, setAutoCheck, useUpdates, WEB_BUILD } from '../lib/native/updates';
import { Icon } from '../components/Icon';

/** App updates: download the newest version from GitHub straight into the app, no PC. */
export default function Updates() {
  const go = useNavigate();
  const u = useUpdates();
  const [auto, setAuto] = useState(autoCheckOn());
  useEffect(() => { if (u.status === 'idle') void checkForUpdate(); }, []); // eslint-disable-line
  const current = Math.max(WEB_BUILD, Number(localStorage.getItem('rl.appliedBuild') ?? 0));
  const when = (t?: number | string) => (t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '');

  return (
    <div className="mx-auto max-w-xl px-4 pb-32 pt-[calc(env(safe-area-inset-top)+12px)]">
      <div className="flex items-center gap-2 px-1 pb-3">
        <button className="press -ml-1 px-1 text-[26px] leading-none text-accent" onClick={() => go(-1)} aria-label="Back">‹</button>
        <h1 className="text-[19px] font-bold">App updates</h1>
      </div>

      <div className="om-card !block text-center">
        <div className={`mx-auto mb-2 grid h-14 w-14 place-items-center rounded-full ${u.status === 'available' ? 'bg-accent text-black' : 'bg-panel2 text-accent'}`}><Icon name={u.status === 'latest' ? 'check' : 'refresh'} size={26} /></div>
        <div className="text-[16px] font-bold">
          {u.status === 'checking' ? 'Checking GitHub…' : u.status === 'latest' ? 'You have the latest version' : u.status === 'available' ? `Update available · build ${u.remote?.build}` : u.status === 'needs-reinstall' ? `Build ${u.remote?.build} needs a reinstall` : u.status === 'downloading' ? `Downloading… ${u.progress}%` : u.status === 'ready' ? 'Installing… the app restarts' : u.status === 'error' ? 'Could not check' : 'Updates'}
        </div>
        <div className="mt-1 text-xs text-muted">Installed: build {current || 'dev'}{u.checkedAt ? ` · checked ${when(u.checkedAt)}` : ''}</div>
        {u.status === 'downloading' && <div className="speedbar mx-auto mt-3 max-w-xs"><span className="fill" style={{ transform: `scaleX(${u.progress / 100})` }} /></div>}
        {u.status === 'error' && <div className="mt-2 text-xs text-red-400">{u.error}</div>}
        {u.status === 'needs-reinstall' && (
          <div className="mt-3 rounded-xl bg-panel2 p-3 text-left text-xs text-muted">This update changes the app's built-in parts (icon, permissions or Bluetooth/GPS plugins), so iPhone needs the new file installed once with Sideloadly. Your data stays.
            {u.remote?.ipaUrl && <a className="mt-2 block font-semibold text-accent" href={u.remote.ipaUrl}>Download the new .ipa</a>}</div>
        )}
        {u.status === 'available' && <button className="start-big press mt-4" onClick={() => void applyUpdate()} disabled={!Capacitor.isNativePlatform()}><Icon name="download" size={18} /> Update now</button>}
        {u.status !== 'available' && u.status !== 'downloading' && <button className="btn press mt-4 w-full" onClick={() => void checkForUpdate()} disabled={u.status === 'checking'}><Icon name="refresh" size={17} /> Check for updates</button>}
      </div>

      {u.remote?.notes && (u.status === 'available' || u.status === 'needs-reinstall') && (
        <><div className="bp-sec !px-1.5">WHAT'S NEW</div><div className="om-card !block whitespace-pre-line text-[13px] text-muted">{u.remote.notes}</div></>
      )}

      <div className="om-card mt-2.5">
        <div className="min-w-0 flex-1"><div className="text-[14.5px] font-semibold">Check automatically</div><div className="text-[11.5px] text-muted">Looks for a new version each time you open the app.</div></div>
        <button className={`tog press ${auto ? 'on' : ''}`} role="switch" aria-checked={auto} aria-label="Check for updates automatically" onClick={() => { setAutoCheck(!auto); setAuto(!auto); }} />
      </div>

      <div className="mt-4 space-y-2 px-1 text-[11.5px] leading-relaxed text-muted">
        <p>Updates come straight from the Gen3 Connect GitHub page. Screen and feature changes install here in a few seconds, no PC needed.</p>
        <p>The free Apple ID 7-day signing still applies: keep Sideloadly's auto-refresh on.</p>
        {current > WEB_BUILD && <button className="font-semibold text-accent" onClick={() => { if (confirm('Go back to the version you installed with Sideloadly?')) void resetToInstalled(); }}>Go back to the installed version</button>}
      </div>
    </div>
  );
}
