/**
 * Bike photos live in IndexedDB on this phone (free, private, no cloud storage bill).
 * Images are downscaled to ≤1600 px JPEG before saving, so a photo is ~200–400 KB.
 */
const DB = 'rl-photos', STORE = 'photos';
let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbp = null; rej(r.error); };
  });
  return dbp;
}
const tx = async <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
  const d = await db();
  return new Promise<T>((res, rej) => { const q = fn(d.transaction(STORE, mode).objectStore(STORE)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
};

const urls = new Map<string, string>();

export async function savePhoto(file: Blob, maxSide = 1600): Promise<string> {
  const blob = await downscale(file, maxSide);
  const id = `ph_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  await tx('readwrite', (s) => s.put(blob, id));
  return id;
}
/** Keep a file as it is (a PDF, for instance): no resizing. */
export async function saveRaw(file: Blob): Promise<string> {
  const id = `fl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  await tx('readwrite', (s) => s.put(file, id));
  return id;
}
export async function photoUrl(id: string): Promise<string | null> {
  if (urls.has(id)) return urls.get(id)!;
  try {
    const b = await tx<Blob | undefined>('readonly', (s) => s.get(id));
    if (!b) return null;
    const u = URL.createObjectURL(b); urls.set(id, u); return u;
  } catch { return null; }
}
export async function deletePhoto(id: string) {
  const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); }
  try { await tx('readwrite', (s) => s.delete(id)); } catch { /* ignore */ }
}

async function downscale(file: Blob, maxSide: number): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? file), 'image/jpeg', 0.82));
  } catch { return file; } // e.g. HEIC the WebView can't decode: keep original
}
