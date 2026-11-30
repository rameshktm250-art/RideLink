import type { FuelEntry, MaintItem } from './types';

export interface DueInfo { status: 'ok' | 'soon' | 'overdue'; kmLeft?: number; daysLeft?: number }

export function dueInfo(item: MaintItem, odometerKm: number, today = new Date()): DueInfo {
  let kmLeft: number | undefined, daysLeft: number | undefined;
  if (item.everyKm) kmLeft = item.lastDoneKm + item.everyKm - odometerKm;
  if (item.everyDays) {
    const due = new Date(item.lastDoneDate).getTime() + item.everyDays * 86400000;
    daysLeft = Math.ceil((due - today.getTime()) / 86400000);
  }
  const overdue = (kmLeft != null && kmLeft <= 0) || (daysLeft != null && daysLeft <= 0);
  const soon = (kmLeft != null && kmLeft <= (item.everyKm ?? 0) * 0.1) || (daysLeft != null && daysLeft <= 14);
  return { status: overdue ? 'overdue' : soon ? 'soon' : 'ok', kmLeft, daysLeft };
}

/** Fill-to-fill consumption: litres of each fill cover the distance *since the previous fill*. */
export function fuelStats(entries: FuelEntry[]) {
  const s = [...entries].sort((a, b) => a.odometerKm - b.odometerKm);
  let km = 0, litres = 0, cost = 0;
  for (let i = 1; i < s.length; i++) {
    km += s[i].odometerKm - s[i - 1].odometerKm;
    litres += s[i].litres;
    cost += s[i].cost;
  }
  return {
    kmPerL: litres > 0 ? km / litres : null,
    costPerKm: km > 0 ? cost / km : null,
    totalCost: entries.reduce((a, e) => a + e.cost, 0),
    totalLitres: entries.reduce((a, e) => a + e.litres, 0),
  };
}

export const DEFAULT_ITEMS: Omit<MaintItem, 'id' | 'bikeId' | 'lastDoneKm' | 'lastDoneDate'>[] = [
  { type: 'oil', title: 'Engine oil & filter', everyKm: 5000, everyDays: 365 },
  { type: 'chain', title: 'Chain clean & lube', everyKm: 500 },
  { type: 'chain', title: 'Chain tension / wear check', everyKm: 2500 },
  { type: 'tyre', title: 'Tyre pressure & wear check', everyKm: 1000, everyDays: 30 },
  { type: 'brake', title: 'Brake pads & fluid check', everyKm: 5000, everyDays: 365 },
  { type: 'coolant', title: 'Coolant', everyDays: 730 },
  { type: 'service', title: 'Scheduled service (per your owner’s manual)', everyKm: 5000, everyDays: 365 },
];
