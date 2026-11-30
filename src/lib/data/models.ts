export type Evidence = 'official' | 'community' | 'unverified';

export interface BikeModel {
  id: string;
  label: string;
  years: number[];
  /** has a colour TFT with phone connectivity, per the manufacturer's published specs */
  tftBluetooth: Evidence;
  /** third-party (non-KTM) apps are known to show turn-by-turn on the dashboard */
  thirdPartyNav: Evidence;
  notes: string;
}

/**
 * Only claims we have a source for. `thirdPartyNav` describes what *native Android apps* have been reported
 * to achieve — it says nothing about what a web page can do.
 */
export const MODELS: BikeModel[] = [
  { id: 'duke250-gen3', label: '250 Duke (5" TFT)', years: [2025, 2026], tftBluetooth: 'official', thirdPartyNav: 'unverified',
    notes: 'Manufacturer lists a 5" TFT with Bluetooth + navigation. Not named in the community projects we found; test on a real bike.' },
  { id: 'duke390-gen3', label: '390 Duke Gen 3', years: [2024, 2025, 2026], tftBluetooth: 'official', thirdPartyNav: 'community',
    notes: 'Community Android apps list the Gen 3 390 Duke as a target; per-firmware behaviour is not guaranteed.' },
  { id: 'duke200', label: '200 Duke (5" TFT)', years: [2024, 2025, 2026], tftBluetooth: 'official', thirdPartyNav: 'unverified',
    notes: 'TFT derived from the Gen 3 390 Duke, per the manufacturer.' },
  { id: 'adv390', label: '390 Adventure', years: [2022, 2023, 2024, 2025, 2026], tftBluetooth: 'official', thirdPartyNav: 'community',
    notes: 'The most-tested model in community Android projects (2025 model reported working).' },
  { id: 'other', label: 'Other motorcycle', years: [2026, 2025, 2024, 2023, 2022, 2021, 2020], tftBluetooth: 'unverified', thirdPartyNav: 'unverified',
    notes: 'Navigation, trips and maintenance still work; dashboard features depend on the bike.' },
];
export const modelById = (id: string) => MODELS.find((m) => m.id === id) ?? MODELS[MODELS.length - 1];
