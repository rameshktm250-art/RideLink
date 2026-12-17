import { Capacitor } from '@capacitor/core';
import { useState } from 'react';
import { useAuth } from '../lib/auth/AuthContext';
import { GenIcon } from '../components/Splash';

type Tab = 'in' | 'up' | 'reset';

export default function Login() {
  const a = useAuth();
  const [tab, setTab] = useState<Tab>('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>, okText?: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); if (okText) setMsg({ ok: true, t: okText }); }
    catch (e: any) { setMsg({ ok: false, t: String(e?.code ?? e?.message ?? e).replace('auth/', '').replace(/-/g, ' ') }); }
    finally { setBusy(false); }
  };

  return (
    <div className="safe-t mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 px-5 py-10" style={{ background: 'radial-gradient(90% 45% at 50% 22%, rgba(255,106,0,.28), transparent 70%)' }}>
      <div>
        <div className="mb-4 inline-block rounded-[24px] shadow-[0_0_40px_rgba(255,106,0,.55)]"><GenIcon size={84} /></div>
        <h1 className="text-[40px] font-extrabold leading-none">Gen3 <span className="text-accent">Connect</span></h1>
        <p className="mt-2 text-muted">Free navigation and motorcycle toolkit. No subscription, no ads, and no VIN or chassis number needed.</p>
      </div>

      {a.cloudAvailable ? (
        <div className="card space-y-4 p-5">
          <div className="grid grid-cols-3 rounded-[14px] bg-panel2 p-[3px] text-sm font-semibold">
            {([['in', 'Sign in'], ['up', 'Create'], ['reset', 'Reset']] as const).map(([k, l]) => (
              <button key={k} onClick={() => { setTab(k); setMsg(null); }} className={`rounded-[11px] py-2 transition-all duration-300 ${tab === k ? 'bg-accent text-white shadow-[0_0_14px_rgba(255,106,0,.5)]' : 'text-muted'}`}>{l}</button>
            ))}
          </div>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            if (tab === 'in') run(() => a.signIn(email, pw));
            if (tab === 'up') run(() => a.signUp(email, pw, name));
            if (tab === 'reset') run(() => a.reset(email), 'If that address has an account, a reset link is on its way.');
          }}>
            {tab === 'up' && <input className="input" placeholder="Name or nickname" value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />}
            <input className="input" type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            {tab !== 'reset' && <input className="input" type="password" required minLength={6} placeholder="Password (6+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={tab === 'up' ? 'new-password' : 'current-password'} />}
            <button className="btn btn-primary w-full" disabled={busy}>{tab === 'in' ? 'Sign in' : tab === 'up' ? 'Create free account' : 'Send reset link'}</button>
          </form>
          {/* Google blocks its sign-in pop-up inside apps, so on iPhone you sign in with your Gmail address + a password */}
          {tab !== 'reset' && !Capacitor.isNativePlatform() && <button className="btn w-full" disabled={busy} onClick={() => run(a.signInGoogle)}>Continue with Google</button>}
          {tab === 'up' && <p className="text-xs text-muted">Use your Gmail address. Your data is saved to your own account and follows you to any phone.</p>}
          {msg && <div className={`rounded-xl p-3 text-sm ${msg.ok ? 'bg-green-950/60 text-green-300' : 'bg-red-950/60 text-red-300'}`}>{msg.t}</div>}
        </div>
      ) : (
        <div className="card p-4 text-sm text-muted">Cloud accounts are not configured in this build (see <code>.env.example</code>). You can still use everything on this device.</div>
      )}

      <button className="btn w-full" onClick={a.useLocal}>Continue on this device only</button>
      <p className="text-center text-xs text-muted">Independent app — not affiliated with, endorsed by or connected to KTM. Brand names belong to their owners.</p>
    </div>
  );
}
