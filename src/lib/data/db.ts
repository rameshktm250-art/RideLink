import { firestore, initFirebase } from '../auth/firebase';

export interface Repo<T extends { id: string }> {
  subscribe(cb: (items: T[]) => void): () => void;
  upsert(item: T): Promise<void>;
  remove(id: string): Promise<void>;
}

const bus = new EventTarget();

function localRepo<T extends { id: string }>(uid: string, name: string): Repo<T> {
  const key = `rl.${uid}.${name}`;
  const read = (): T[] => { try { return JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { return []; } };
  const write = (items: T[]) => { localStorage.setItem(key, JSON.stringify(items)); bus.dispatchEvent(new Event(key)); };
  return {
    subscribe(cb) {
      const h = () => cb(read());
      bus.addEventListener(key, h);
      h();
      return () => bus.removeEventListener(key, h);
    },
    async upsert(item) { const l = read(); const i = l.findIndex((x) => x.id === item.id); if (i >= 0) l[i] = item; else l.push(item); write(l); },
    async remove(id) { write(read().filter((x) => x.id !== id)); },
  };
}

/** Firestore-backed repo at users/{uid}/{name}; the SDK is imported on first use. */
function cloudRepo<T extends { id: string }>(uid: string, name: string): Repo<T> {
  const fs = async () => { await initFirebase(); return import('firebase/firestore'); };
  const col = async () => (await fs()).collection(firestore!, 'users', uid, name);
  return {
    subscribe(cb) {
      let off = () => {}; let dead = false;
      (async () => {
        const m = await fs(); const c = await col();
        if (dead) return;
        off = m.onSnapshot(c, (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }))), () => cb([]));
      })();
      return () => { dead = true; off(); };
    },
    async upsert(item) { const m = await fs(); await m.setDoc(m.doc(await col(), item.id), JSON.parse(JSON.stringify(item))); },
    async remove(id) { const m = await fs(); await m.deleteDoc(m.doc(await col(), id)); },
  };
}

export function repo<T extends { id: string }>(uid: string, mode: 'firebase' | 'local', name: string): Repo<T> {
  return mode === 'firebase' ? cloudRepo<T>(uid, name) : localRepo<T>(uid, name);
}

/** everything that syncs to the cloud account */
export const SYNCED = ['riders', 'bikes', 'places', 'contacts', 'trips', 'fuel', 'maintItems', 'serviceRecords'] as const;

/**
 * First sign-in on a phone that already has data: copy what's saved on this phone into the account
 * (merging by id, so nothing in the cloud is deleted), plus the settings. Runs once per account per phone.
 */
export async function moveLocalToCloud(uid: string): Promise<number> {
  const flag = `rl.movedToCloud.${uid}`;
  if (localStorage.getItem(flag)) return 0;
  let n = 0;
  for (const name of SYNCED) {
    let items: { id: string }[] = [];
    try { items = JSON.parse(localStorage.getItem(`rl.local.${name}`) ?? '[]'); } catch { /* skip */ }
    const r = cloudRepo<{ id: string }>(uid, name);
    for (const it of items) { await r.upsert(it); n++; }
  }
  await pushSettings(uid);
  localStorage.setItem(flag, String(Date.now()));
  return n;
}

/** settings follow you to a new phone (dashboard pairing keys never leave the phone) */
export async function pushSettings(uid: string) {
  const raw = localStorage.getItem('rl.settings'); if (!raw) return;
  await initFirebase(); const m = await import('firebase/firestore');
  await m.setDoc(m.doc(firestore!, 'users', uid, 'kv', 'settings'), { json: raw, at: Date.now() });
}
export async function pullSettings(uid: string): Promise<boolean> {
  await initFirebase(); const m = await import('firebase/firestore');
  const d = await m.getDoc(m.doc(firestore!, 'users', uid, 'kv', 'settings'));
  const json = d.exists() ? (d.data() as any).json : null;
  if (!json || json === localStorage.getItem('rl.settings')) return false;
  localStorage.setItem('rl.settings', json);
  return true;
}
