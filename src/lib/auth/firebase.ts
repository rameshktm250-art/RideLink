import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

const env = import.meta.env;
const cfg = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const firebaseConfigured = !!(cfg.apiKey && cfg.projectId && cfg.appId);

export let auth: Auth | null = null;
export let firestore: Firestore | null = null;

/**
 * Firebase is loaded lazily and only when configured, so builds without credentials (and first paint for
 * everyone else) don't pay for ~500 kB of SDK. Call and await before touching `auth` / `firestore`.
 */
let ready: Promise<void> | null = null;
export function initFirebase(): Promise<void> {
  if (!firebaseConfigured) return Promise.resolve();
  ready ??= (async () => {
    const [{ initializeApp }, fauth, fstore] = await Promise.all([
      import('firebase/app'), import('firebase/auth'), import('firebase/firestore'),
    ]);
    const app = initializeApp(cfg as Record<string, string>);
    // inside the iPhone app, getAuth() can hang waiting for a web pop-up helper: use plain on-device persistence instead
    auth = fauth.initializeAuth(app, { persistence: [fauth.indexedDBLocalPersistence, fauth.browserLocalPersistence] });
    // keep a copy on the phone so everything still works with no signal; changes upload when you're back online
    try { firestore = fstore.initializeFirestore(app, { localCache: fstore.persistentLocalCache() }); } catch { firestore = fstore.getFirestore(app); }
  })();
  return ready;
}
