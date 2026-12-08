import type { LatLng } from '../geo';

/** Matches the maneuver enum of the Google Routes API (v2). */
export type Maneuver =
  | 'DEPART' | 'STRAIGHT' | 'NAME_CHANGE'
  | 'TURN_LEFT' | 'TURN_RIGHT' | 'TURN_SLIGHT_LEFT' | 'TURN_SLIGHT_RIGHT'
  | 'TURN_SHARP_LEFT' | 'TURN_SHARP_RIGHT' | 'UTURN_LEFT' | 'UTURN_RIGHT'
  | 'RAMP_LEFT' | 'RAMP_RIGHT' | 'MERGE' | 'FORK_LEFT' | 'FORK_RIGHT'
  | 'ROUNDABOUT_LEFT' | 'ROUNDABOUT_RIGHT' | 'FERRY' | 'FERRY_TRAIN' | 'ARRIVE';

export interface RouteStep {
  maneuver: Maneuver;
  instruction: string;
  roadName: string;
  distanceM: number;
  durationS: number;
  /** distance from the route start to where this step's maneuver happens (= end of previous step) */
  startAlongM: number;
  endAlongM: number;
}

export interface Route {
  id: string;
  summary: string;
  distanceM: number;
  durationS: number;
  /** traffic-aware duration when the API supplied one */
  trafficDurationS?: number;
  path: LatLng[];
  steps: RouteStep[];
  travelMode: 'TWO_WHEELER' | 'DRIVE' | 'DEMO' | 'OSM_MOTORCYCLE';
  warnings: string[];
  /** cumulative metres along path[i] */
  cum: number[];
  /** Google route labels, e.g. DEFAULT_ROUTE, DEFAULT_ROUTE_ALTERNATE, FUEL_EFFICIENT */
  labels?: string[];
  /** traffic speed per polyline span (indices into path), when live traffic was requested */
  traffic?: TrafficSpan[];
  /** main roads, in order, for a "via …" summary */
  roads?: string[];
  /** set when the route uses a road motorcycles may not use (e.g. a Sri Lankan expressway) */
  bikeIssue?: string;
  /** worked out on the phone from the offline road network (no data connection) */
  offline?: boolean;
}

export interface TrafficSpan { start: number; end: number; speed: 'NORMAL' | 'SLOW' | 'TRAFFIC_JAM' }

export interface Place {
  id: string;
  name: string;
  address: string;
  location: LatLng;
}

export interface NavSnapshot {
  /** approach = past the end of the road route, guiding straight to the pin (e.g. a shop set back from the road) */
  status: 'idle' | 'navigating' | 'rerouting' | 'arrived' | 'approach';
  position: LatLng | null;
  snapped: LatLng | null;
  speedKmh: number;
  headingDeg: number | null;
  stepIndex: number;
  nextManeuver: Maneuver;
  nextInstruction: string;
  nextRoad: string;
  /** metres to the next maneuver */
  distanceToTurnM: number;
  remainingDistanceM: number;
  remainingDurationS: number;
  etaMs: number;
  offRouteM: number;
  traveledM: number;
}

export const EMPTY_SNAPSHOT: NavSnapshot = {
  status: 'idle', position: null, snapped: null, speedKmh: 0, headingDeg: null, stepIndex: 0,
  nextManeuver: 'DEPART', nextInstruction: '', nextRoad: '', distanceToTurnM: 0,
  remainingDistanceM: 0, remainingDurationS: 0, etaMs: 0, offRouteM: 0, traveledM: 0,
};

/** What a dashboard adapter receives. Deliberately small: this is what any TFT nav screen needs. */
export interface DashPayload {
  kind: 'turn' | 'idle' | 'arrived' | 'rerouting';
  maneuver: Maneuver;
  distanceToTurnM: number;
  roadName: string;
  etaMs: number;
  remainingDistanceM: number;
  remainingDurationS: number;
  speedKmh: number;
}
