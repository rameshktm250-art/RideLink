import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { lastBackupAt, restoreBackup, saveBackup } from '../lib/backup';
import { firebaseConfigured } from '../lib/auth/firebase';
import { useAuth } from '../lib/auth/AuthContext';
import { Icon } from '../components/Icon';

/** Where your data lives: this phone, an iCloud Drive backup file, or a cloud account. */
export default function DataBackup() {
  const go = useNavigate();
  const { mode, user, signOut } = useAuth();
  const [msg, setMsg] = useState('');
  const [last, setLast] = useState(lastBackupAt());
  const file = useRef<HTMLInputElement>(null);
  const ago = last ? new Date(last).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'never';

  return (
    <div className="mx-auto max-w-xl px-4 pb-32 pt-[calc(var(--safe-area-inset-top, env(safe-area-inset-top))+12px)]">
      <div className="flex items-center gap-2 px-1 pb-3">
        <button className="press -ml-1 px-1 text-[26px] leading-none text-accent" onClick={() => go(-1)} aria-label="Back">‹</button>
        <h1 className="text-[19px] font-bold">Data &amp; backup</h1>
      </div>

      <div className="bp-sec !px-1.5 !pt-0">WHERE YOUR DATA IS SAVED</div>
      <div className="pm-group !mt-0">
        <div className="pm-row !cursor-default"><Icon name="bike" size={20} className="text-accent" /><div className="min-w-0 flex-1"><div className="text-[14.5px] font-semibold">On this phone</div><div className="text-[11.5px] text-muted">Profiles, bikes, places, rides and settings</div></div>{mode === 'local' && <span className="bp-badge ok">In use</span>}</div>
        <div className="pm-row !cursor-default"><Icon name="cloud" size={20} className="text-sky-400" /><div className="min-w-0 flex-1"><div className="text-[14.5px] font-semibold">iCloud Drive backup</div><div className="text-[11.5px] text-muted">Last backup: {ago}</div></div></div>
        <div className="pm-row !cursor-default"><Icon name="user" size={20} className="text-muted" /><div className="min-w-0 flex-1"><div className="text-[14.5px] font-semibold">Cloud account</div><div className="text-[11.5px] text-muted">{mode !== 'local' ? `${user?.email ?? ''} · saved to your account, works offline too` : firebaseConfigured ? 'Sign in with your Gmail to sync across phones' : 'Not set up in this build yet'}</div></div>
          {mode === 'local' && firebaseConfigured && <button className="press text-xs font-semibold text-accent" onClick={() => void signOut()}>Sign in</button>}
          {mode !== 'local' && <span className="bp-badge ok">Syncing</span>}</div>
      </div>

      <button className="start-big press !mt-4" onClick={async () => { const r = await saveBackup(); setLast(lastBackupAt()); setMsg(r === 'shared' ? 'Backup made. If you chose "Save to Files", it is in iCloud Drive.' : r === 'downloaded' ? 'Backup file downloaded.' : 'Backup not saved.'); }}>
        <Icon name="cloud" size={18} /> Back up to iCloud / Google Drive
      </button>
      <button className="btn press mt-2.5 w-full" onClick={() => file.current?.click()}><Icon name="download" size={17} /> Restore from a backup</button>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
        try { const n = await restoreBackup(f); setMsg(`Restored ${n} items. Restarting…`); setTimeout(() => location.reload(), 900); } catch (err: any) { setMsg(String(err?.message ?? err)); }
      }} />
      {msg && <div className="mt-3 px-1 text-xs text-accent">{msg}</div>}

      <div className="mt-5 space-y-2 px-1 text-[11.5px] leading-relaxed text-muted">
        <p><b className="text-fg">How it works:</b> tap Back up, choose <b>Save to Files</b> → <b>iCloud Drive</b> (or <b>Google Drive</b> if you have the Drive app). To restore on this or a new phone, tap Restore and pick that file.</p>
        {mode !== 'local' && <p>Signed in: your profiles, bikes, places, trips, service records and settings sync to your account automatically. Signing in on another phone with the same Gmail brings them all back. <button className="font-semibold text-accent" onClick={() => { if (confirm('Sign out? Your data stays in your account.')) void signOut(); }}>Sign out</button></p>}
        <p>Apps installed with a free Apple ID can't sync to iCloud by themselves, so the backup goes through the Files app. Dashboard (TFT) pairing isn't in the backup: the bike pairs again by itself.</p>
      </div>
    </div>
  );
}
