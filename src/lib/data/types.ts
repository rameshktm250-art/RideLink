import type { LatLng } from '../geo';

export interface Bike {
  id: string;
  nickname: string;
  modelId: string;
  year: number;
  /** Web Bluetooth device id remembered for this bike (browser-local; may change if permissions are reset) */
  bleDeviceId?: string;
  bleDeviceName?: string;
  /** manually entered odometer — live odometer is only shown if the bike exposes it (it doesn't over any verified interface) */
  odometerKm: number;
  createdAt: number;
  /** registration number, e.g. "WP BKX-1234" */
  plate?: string;
  colour?: string;
  /** IndexedDB photo ids (photos stay on this phone) */
  photoIds?: string[];
  coverId?: string;
  tankL?: number;
  kmPerL?: number;
  notes?: string;
}

export interface SavedPlace {
  id: string;
  name: string;
  address: string;
  location: LatLng;
  kind: 'home' | 'work' | 'favourite' | 'recent' | 'parking';
  ts: number;
  /** your own name for it, e.g. "My mechanic" (falls back to name) */
  label?: string;
  /** icon for favourites */
  icon?: string;
}

export interface Trip {
  id: string;
  bikeId?: string;
  startedAt: number;
  endedAt: number;
  destName: string;
  distanceKm: number;
  durationS: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  simulated?: boolean;
  /** recorded GPS track, thinned: [lat, lng, secondsFromStart, speedKmh] */
  track?: [number, number, number, number][];
  fromName?: string;
  destLocation?: LatLng;
  riderId?: string;
  riderName?: string;
  /** seconds actually moving (> 3 km/h) */
  movingS?: number;
  /** 'nav' = followed a route, 'free' = recorded without navigation */
  kind?: 'nav' | 'free';
}

export type MaintType = 'chain' | 'oil' | 'tyre' | 'brake' | 'coolant' | 'service' | 'other';
export interface MaintItem {
  id: string; bikeId: string; type: MaintType; title: string;
  everyKm?: number; everyDays?: number;
  lastDoneKm: number; lastDoneDate: string; // ISO yyyy-mm-dd
}
export interface ServiceRecord { id: string; bikeId: string; date: string; odometerKm: number; type: MaintType; notes: string; cost: number }
export interface FuelEntry { id: string; bikeId: string; date: string; odometerKm: number; litres: number; cost: number }
export type DocKind = 'registration' | 'licence' | 'insurance' | 'revenue' | 'other';
/** A paper document (CR book, licence, insurance, revenue licence) kept on this phone. */
export interface VaultDoc { id: string; bikeId?: string; kind: DocKind; title: string; fileIds: string[]; expires?: string; createdAt: number }
export interface SavedRoute { id: string; name: string; from: SavedPlace | null; to: SavedPlace; via: SavedPlace[]; ts: number }

/** A rider profile: who is riding, which bike, and what a helper needs to know in an emergency. */
export interface Rider {
  id: string;
  name: string;
  bikeId?: string;
  phone?: string;
  bloodGroup?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  colour?: string;
  /** small square profile photo (JPEG data URL, ~20 KB), stays with the rider profile */
  photo?: string;
  createdAt: number;
}
