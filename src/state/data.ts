import { useEffect, useMemo, useState } from 'react';
import { repo } from '../lib/data/db';
import { useAuth } from '../lib/auth/AuthContext';

/** Live collection for the signed-in user (Firestore) or this device (localStorage). */
export function useCollection<T extends { id: string }>(name: string) {
  const { user, mode } = useAuth();
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const r = useMemo(() => (user ? repo<T>(user.uid, mode, name) : null), [user, mode, name]);
  useEffect(() => {
    if (!r) { setItems([]); return; }
    setLoading(true);
    return r.subscribe((l) => { setItems(l); setLoading(false); });
  }, [r]);
  return { items, loading, upsert: (i: T) => r?.upsert(i), remove: (id: string) => r?.remove(id) };
}
