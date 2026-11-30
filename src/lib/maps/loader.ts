export const MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';
export const MAP_ID = (import.meta.env.VITE_GOOGLE_MAP_ID as string | undefined) || 'DEMO_MAP_ID';
export const hasMapsKey = MAPS_KEY.length > 10;

let loading: Promise<void> | null = null;

/** Loads the Maps JavaScript API once (dynamic library import). Rejects if no key is configured. */
export function loadGoogleMaps(): Promise<void> {
  if (!hasMapsKey) return Promise.reject(new Error('No Google Maps API key configured'));
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    if ((window as any).google?.maps?.importLibrary) return resolve();
    const cb = '__gmapsReady';
    (window as any)[cb] = () => resolve();
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&loading=async&v=weekly&callback=${cb}`;
    s.async = true;
    s.onerror = () => { loading = null; reject(new Error('Failed to load Google Maps')); };
    document.head.appendChild(s);
  });
  return loading;
}
