import type { Place } from '../nav/types';

/** Sample places used only when no Google API key is configured (Galle, Sri Lanka). */
export const DEMO_PLACES: Place[] = [
  { id: 'demo-galle-fort', name: 'Galle Fort', address: 'Galle Fort, Galle', location: { lat: 6.0268, lng: 80.2170 } },
  { id: 'demo-galle-stadium', name: 'Galle International Stadium', address: 'Fort Rd, Galle', location: { lat: 6.0343, lng: 80.2166 } },
  { id: 'demo-lighthouse', name: 'Galle Lighthouse', address: 'Church St, Galle', location: { lat: 6.0247, lng: 80.2158 } },
  { id: 'demo-fuel-1', name: 'Sample Fuel Station', address: 'Matara Rd, Galle', location: { lat: 6.0300, lng: 80.2200 } },
  { id: 'demo-workshop-1', name: 'Sample Motorcycle Workshop', address: 'Wakwella Rd, Galle', location: { lat: 6.0450, lng: 80.2120 } },
  { id: 'demo-hospital-1', name: 'Sample Hospital', address: 'Hospital Rd, Galle', location: { lat: 6.0390, lng: 80.2080 } },
];
export const DEFAULT_CENTRE = { lat: 6.0329, lng: 80.2168 }; // Galle
