import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { auth, firebaseConfigured, initFirebase } from './firebase';

/** firebase/auth is imported on demand — see firebase.ts */
const fa = async () => { await initFirebase(); return import('firebase/auth'); };

export interface AppUser { uid: string; name: string; email: string | null }
interface Ctx {
  user: AppUser | null;
  mode: 'firebase' | 'local';
  loading: boolean;
  cloudAvailable: boolean;
  signUp(email: string, password: string, name: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signInGoogle(): Promise<void>;
  reset(email: string): Promise<void>;
  useLocal(): void;
  signOut(): Promise<void>;
}

const C = createContext<Ctx>(null!);
export const useAuth = () => useContext(C);
const LOCAL: AppUser = { uid: 'local', name: 'Rider', email: null };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [mode, setMode] = useState<'firebase' | 'local'>(firebaseConfigured ? 'firebase' : 'local');
  const [loading, setLoading] = useState(firebaseConfigured);

  useEffect(() => {
    if (localStorage.getItem('rl.localMode') === '1') { setUser(LOCAL); setMode('local'); setLoading(false); return; }
    if (!firebaseConfigured) { setLoading(false); return; }
    let off = () => {}; let dead = false;
    fa().then((m) => {
      if (dead) return;
      off = m.onAuthStateChanged(auth!, (u) => {
        setUser(u ? { uid: u.uid, name: u.displayName ?? u.email?.split('@')[0] ?? 'Rider', email: u.email } : null);
        setMode('firebase');
        setLoading(false);
      });
    }).catch(() => setLoading(false));
    return () => { dead = true; off(); };
  }, []);

  const value = useMemo<Ctx>(() => ({
    user, mode, loading, cloudAvailable: firebaseConfigured,
    async signUp(email, password, name) {
      const m = await fa();
      const c = await m.createUserWithEmailAndPassword(auth!, email, password);
      if (name) await m.updateProfile(c.user, { displayName: name });
      setUser({ uid: c.user.uid, name: name || email.split('@')[0], email });
    },
    async signIn(email, password) { const m = await fa(); await m.signInWithEmailAndPassword(auth!, email, password); },
    async signInGoogle() { const m = await fa(); await m.signInWithPopup(auth!, new m.GoogleAuthProvider()); },
    async reset(email) { const m = await fa(); await m.sendPasswordResetEmail(auth!, email); },
    useLocal() { localStorage.setItem('rl.localMode', '1'); setUser(LOCAL); setMode('local'); },
    async signOut() {
      localStorage.removeItem('rl.localMode');
      if (firebaseConfigured) { const m = await fa(); await m.signOut(auth!); }
      setUser(null);
      setMode(firebaseConfigured ? 'firebase' : 'local');
    },
  }), [user, mode, loading]);

  return <C.Provider value={value}>{children}</C.Provider>;
}
