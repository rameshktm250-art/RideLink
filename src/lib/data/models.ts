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
  /** short name for chips, e.g. "250 Duke" */
  short?: string;
  group?: 'Duke' | 'Adventure · Enduro · Supermoto' | 'Other';
  /** dash badge in the bike picker */
  dash?: 'TFT nav' | 'LCD' | 'check dash';
  /** official paint schemes (past + current), main colour + accent for the swatch */
  colours?: { name: string; hex: string; accent: string }[];
}

const C = {
  orange: { name: 'Electronic Orange', hex: '#ff6a00', accent: '#1a1a1a' },
  white: { name: 'Ceramic White', hex: '#f2f2ef', accent: '#ff6a00' },
  blue: { name: 'Atlantic Blue', hex: '#1e40af', accent: '#ff6a00' },
  black: { name: 'Ebony Black', hex: '#141414', accent: '#ff6a00' },
  silver: { name: 'Metallic Silver', hex: '#a9adb3', accent: '#1a1a1a' },
  silverMatte: { name: 'Silver Metallic Matte', hex: '#8f9499', accent: '#ff6a00' },
  alpine: { name: 'Alpine Black', hex: '#0f1114', accent: '#ff6a00' },
  galvano: { name: 'Dark Galvano', hex: '#3b3f45', accent: '#ff6a00' },
};

/**
 * Only claims we have a source for. `thirdPartyNav` describes what *native Android apps* have been reported
 * to achieve — it says nothing about what a web page can do.
 */
export const MODELS: BikeModel[] = [
  { id: 'duke125-gen3', label: '125 Duke', short: '125 Duke', group: 'Duke', dash: 'LCD', years: [2024, 2025, 2026], tftBluetooth: 'unverified', thirdPartyNav: 'unverified',
    colours: [C.orange, C.white], notes: 'Gen 3 platform. Most markets get an LCD dash, so turn-by-turn on the dash may not be available.' },
  { id: 'duke160', label: '160 Duke (2025 · 2026)', short: '160 Duke', group: 'Duke', dash: 'LCD', years: [2026, 2025], tftBluetooth: 'unverified', thirdPartyNav: 'unverified',
    colours: [C.orange, C.silverMatte, C.blue, C.alpine], notes: 'Launched in India in Aug 2025 with a 164.2cc engine and a 5" LCD dash; the 2026 update adds a quickshifter and traction control. Navigation, trips, garage and maintenance work on the phone. Turn-by-turn on the dash is built for the Gen 3 TFT (250 / 390) and is not claimed for this model.' },
  { id: 'duke200', label: '200 Duke (5" TFT)', short: '200 Duke', group: 'Duke', dash: 'TFT nav', years: [2024, 2025, 2026], tftBluetooth: 'official', thirdPartyNav: 'unverified',
    colours: [C.orange, C.galvano], notes: 'TFT derived from the Gen 3 390 Duke, per the manufacturer.' },
  { id: 'duke250-gen3', label: '250 Duke (5" TFT)', short: '250 Duke', group: 'Duke', dash: 'TFT nav', years: [2025, 2026], tftBluetooth: 'official', thirdPartyNav: 'community',
    colours: [C.orange, C.black, C.blue, C.white, C.silver], notes: 'Manufacturer lists a 5" TFT with Bluetooth + navigation. Turn-by-turn confirmed on a real bike with this app.' },
  { id: 'duke390-gen3', label: '390 Duke Gen 3', short: '390 Duke', group: 'Duke', dash: 'TFT nav', years: [2024, 2025, 2026], tftBluetooth: 'official', thirdPartyNav: 'community',
    colours: [C.orange, C.blue, C.black], notes: 'Community Android apps list the Gen 3 390 Duke as a target; per-firmware behaviour is not guaranteed.' },
  { id: 'adv250', label: '250 Adventure', short: '250 Adventure', group: 'Adventure · Enduro · Supermoto', dash: 'TFT nav', years: [2025, 2026], tftBluetooth: 'official', thirdPartyNav: 'unverified',
    colours: [C.orange, C.white], notes: 'Gen 3 platform adventure bike.' },
  { id: 'adv390', label: '390 Adventure R / X', short: '390 Adventure', group: 'Adventure · Enduro · Supermoto', dash: 'TFT nav', years: [2025, 2026, 2024, 2023, 2022], tftBluetooth: 'official', thirdPartyNav: 'community',
    colours: [C.orange, C.white], notes: 'The most-tested model in community Android projects (2025 model reported working). Some X versions have an LCD dash.' },
  { id: 'enduro390', label: '390 Enduro R', short: '390 Enduro R', group: 'Adventure · Enduro · Supermoto', dash: 'check dash', years: [2025, 2026], tftBluetooth: 'unverified', thirdPartyNav: 'unverified',
    colours: [C.orange], notes: 'Gen 3 platform. Check whether your dash has phone connectivity.' },
  { id: 'smc390', label: '390 SMC R', short: '390 SMC R', group: 'Adventure · Enduro · Supermoto', dash: 'check dash', years: [2025, 2026], tftBluetooth: 'unverified', thirdPartyNav: 'unverified',
    colours: [C.orange, C.white], notes: 'Gen 3 platform. Check whether your dash has phone connectivity.' },
  { id: 'other', label: 'Other motorcycle', short: 'Other bike', group: 'Other', years: [2026, 2025, 2024, 2023, 2022, 2021, 2020], tftBluetooth: 'unverified', thirdPartyNav: 'unverified',
    notes: 'Navigation, trips and maintenance still work; dashboard features depend on the bike.' },
];
/** friendly paint name for a bike's colour, from its model's official list */
export function paintName(modelId: string, hex?: string): string {
  if (!hex) return '';
  const m = MODELS.find((x) => x.id === modelId);
  return m?.colours?.find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.name
    ?? [...Object.values(C)].find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.name ?? 'Custom';
}
export const modelById = (id: string) => MODELS.find((m) => m.id === id) ?? MODELS[MODELS.length - 1];
