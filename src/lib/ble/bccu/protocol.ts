/**
 * BCCU GATT layout and payload builders, ported from NavGen3 (MIT) BccuProtocol.kt. Unverified on hardware by RideLink.
 * Only the navigation subset is ported. Telemetry/RPC/handlebar-remote are intentionally left out.
 */
import type { Maneuver } from '../../nav/types';

const u = (suffix: string) => `71ced1ac-${suffix}-44f5-9454-806ff70b3e02`;

export const SVC_MAIN = u('0700');
export const CH = {
  AUTH_REQUEST: u('0701'), AUTH_REPLY: u('0702'), NAVIGATION_STATE: u('0703'), TURN_ICON: u('0704'),
  TURN_DISTANCE: u('0705'), TURN_INFO: u('0706'), TURN_ROAD: u('0707'), ETA: u('0708'),
  REMAINING_DISTANCE: u('0709'), NOTIFICATION: u('070a'),
  /** dash → phone: navigation requests (the working Gen-3 apps subscribe to this right after the handshake) */
  TBT_NAV_REQUEST: u('070b'),
  /** phone → dash: answers to those requests */
  TBT_NAV_RESPONSE: u('070c'),
} as const;
/** handlebar remote (both working Gen-3 apps subscribe to its 0103 indications after the handshake) */
export const SVC_RCM = u('0100');
export const CH_RCM = u('0103');

export const CMD_HELLO = 0;
export const CMD_GENERATE_KEYS = 1;
export const CMD_KEY_ACK_BASE = 16;

export const MAX = { DISTANCE: 8, INFO: 16, ROAD: 32, ETA: 8, REMAINING: 8, NOTIFICATION: 16 } as const;

export const Visibility = { UNKNOWN: -1, FULL: 3, HALF: 2, OFF: 1 } as const;
export type Vis = (typeof Visibility)[keyof typeof Visibility];

/** Subset of the dash's turn-icon codes that RideLink uses (values from BccuProtocol.TurnIcon). */
export const Icon = {
  UNDEFINED: 1, GO_STRAIGHT: 2, UTURN_RIGHT: 3, UTURN_LEFT: 4, KEEP_RIGHT: 5, LIGHT_RIGHT: 6, QUITE_RIGHT: 7,
  HEAVY_RIGHT: 8, KEEP_MIDDLE: 9, KEEP_LEFT: 10, LIGHT_LEFT: 11, QUITE_LEFT: 12, HEAVY_LEFT: 13,
  LEAVE_HIGHWAY_RIGHT_LANE: 16, LEAVE_HIGHWAY_LEFT_LANE: 17, START: 20, END: 21, FERRY: 22,
  RAB_SECT_8_RH: 33, RAB_SECT_8_LH: 49,
} as const;

/** Routes API maneuver → dash icon. `leftHandTraffic` (Sri Lanka) selects the LH roundabout glyph. */
export function iconFor(m: Maneuver, leftHandTraffic = true): number {
  switch (m) {
    case 'DEPART': return Icon.START;
    case 'STRAIGHT': case 'NAME_CHANGE': case 'MERGE': return Icon.GO_STRAIGHT;
    case 'TURN_LEFT': return Icon.QUITE_LEFT;
    case 'TURN_RIGHT': return Icon.QUITE_RIGHT;
    case 'TURN_SLIGHT_LEFT': return Icon.LIGHT_LEFT;
    case 'TURN_SLIGHT_RIGHT': return Icon.LIGHT_RIGHT;
    case 'TURN_SHARP_LEFT': return Icon.HEAVY_LEFT;
    case 'TURN_SHARP_RIGHT': return Icon.HEAVY_RIGHT;
    case 'UTURN_LEFT': return Icon.UTURN_LEFT;
    case 'UTURN_RIGHT': return Icon.UTURN_RIGHT;
    case 'RAMP_LEFT': return Icon.LEAVE_HIGHWAY_LEFT_LANE;
    case 'RAMP_RIGHT': return Icon.LEAVE_HIGHWAY_RIGHT_LANE;
    case 'FORK_LEFT': return Icon.KEEP_LEFT;
    case 'FORK_RIGHT': return Icon.KEEP_RIGHT;
    case 'ROUNDABOUT_LEFT': case 'ROUNDABOUT_RIGHT': return leftHandTraffic ? Icon.RAB_SECT_8_LH : Icon.RAB_SECT_8_RH;
    case 'FERRY': case 'FERRY_TRAIN': return Icon.FERRY;
    case 'ARRIVE': return Icon.END;
    default: return Icon.UNDEFINED;
  }
}

export function ellipsize(text: string, max: number): string {
  if (text.length <= max) return text;
  if (max <= 3) return text.slice(0, max);
  return text.slice(0, max - 3) + '...';
}

const enc = new TextEncoder();
export function labelPayload(text: string, max: number, vis: Vis = Visibility.FULL): Uint8Array {
  const t = enc.encode(ellipsize(text, max));
  const out = new Uint8Array(1 + t.length);
  out[0] = vis & 0xff; out.set(t, 1);
  return out;
}
/** NOTIFICATION (070a) bottom banner: [visibility][icon][text ≤16] (icons: 6 = information, 3 = target reached) */
export function notificationPayload(text: string, icon = 6, vis: Vis = Visibility.FULL): Uint8Array {
  const t = enc.encode(text.slice(0, 16));
  const out = new Uint8Array(2 + t.length);
  out[0] = vis & 0xff; out[1] = icon & 0xff; out.set(t, 2);
  return out;
}
export const turnIconPayload = (icon: number, vis: Vis = Visibility.FULL) => Uint8Array.of(vis & 0xff, icon & 0xff);
export const navigationStatePayload = (guidanceOn: boolean, gpsIconOn: boolean, volume = 255) =>
  Uint8Array.of((guidanceOn ? 1 : 0) | ((gpsIconOn ? 1 : 0) << 1), volume & 0xff);

// ───────── Engine data (read-only "telemetry" RPC), ported from NavGen3 (MIT); exploratory upstream too ─────────
export const SVC_PRPC = u('0600');
export const PRPC = { REQUEST: u('0601'), RESPONSE: u('0602'), NOTIFICATION: u('0603') } as const;
export const RPC_TELEMETRY_CONFIGURE = 3;
export const RPC_TELEMETRY_CONTROL = 4;
export const TELEMETRY_START = 1;
export const TELEMETRY_STOP = 0;

export type DpType = 'u8' | 'u16' | 'f32';
/** Only the datapoints RideLink displays. Ids/types as published by NavGen3; all little-endian. */
export const DATAPOINTS: Record<number, { key: 'rpm' | 'gear' | 'wheelKmh' | 'coolantC' | 'fuelRaw' | 'voltage'; type: DpType; rateMs: number }> = {
  303: { key: 'rpm', type: 'u16', rateMs: 300 },
  314: { key: 'gear', type: 'u8', rateMs: 500 },
  326: { key: 'wheelKmh', type: 'f32', rateMs: 300 },
  302: { key: 'coolantC', type: 'f32', rateMs: 5000 },
  355: { key: 'fuelRaw', type: 'u8', rateMs: 10000 },
  202: { key: 'voltage', type: 'f32', rateMs: 5000 },
};
const LEN: Record<DpType, number> = { u8: 1, u16: 2, f32: 4 };

/** opcode u16 | sid u8 | len u8 | datapointId u16 | sampleRateMs u32 */
export function telemetryConfigure(sid: number, id: number, rateMs: number): Uint8Array {
  const b = new Uint8Array(10); const v = new DataView(b.buffer);
  v.setUint16(0, RPC_TELEMETRY_CONFIGURE, true); b[2] = sid & 0xff; b[3] = 6; v.setUint16(4, id, true); v.setUint32(6, rateMs, true);
  return b;
}
/** opcode u16 | sid u8 | len u8 | command u16 */
export function telemetryControl(sid: number, cmd: number): Uint8Array {
  const b = new Uint8Array(6); const v = new DataView(b.buffer);
  v.setUint16(0, RPC_TELEMETRY_CONTROL, true); b[2] = sid & 0xff; b[3] = 2; v.setUint16(4, cmd, true);
  return b;
}
/** notifyCode u16 (7 = telemetry) | len u8 | { timestamp u64, datapointId u16, value N }* */
export function parseTelemetry(d: Uint8Array): { id: number; value: number }[] {
  if (d.length < 4) return [];
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  if (v.getUint16(0, true) !== 7) return [];
  const out: { id: number; value: number }[] = [];
  let o = 3;
  while (d.length - o >= 10) {
    const id = v.getUint16(o + 8, true);
    const dp = DATAPOINTS[id];
    o += 10;
    if (!dp || d.length - o < LEN[dp.type]) break; // unknown length → cannot continue safely
    const value = dp.type === 'u8' ? v.getUint8(o) : dp.type === 'u16' ? v.getUint16(o, true) : v.getFloat32(o, true);
    out.push({ id, value });
    o += LEN[dp.type];
  }
  return out;
}
