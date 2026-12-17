import type { Maneuver } from '../nav/types';

/** SF Symbols for each turn */
export function symbolFor(m: Maneuver | undefined): string {
  switch (m) {
    case 'TURN_RIGHT': case 'TURN_SHARP_RIGHT': return 'arrow.turn.up.right';
    case 'TURN_LEFT': case 'TURN_SHARP_LEFT': return 'arrow.turn.up.left';
    case 'TURN_SLIGHT_RIGHT': case 'RAMP_RIGHT': case 'FORK_RIGHT': return 'arrow.up.right';
    case 'TURN_SLIGHT_LEFT': case 'RAMP_LEFT': case 'FORK_LEFT': return 'arrow.up.left';
    case 'UTURN_RIGHT': return 'arrow.uturn.right';
    case 'UTURN_LEFT': return 'arrow.uturn.left';
    case 'ROUNDABOUT_LEFT': case 'ROUNDABOUT_RIGHT': return 'arrow.triangle.turn.up.right.circle';
    case 'MERGE': return 'arrow.merge';
    case 'FERRY': case 'FERRY_TRAIN': return 'ferry';
    case 'ARRIVE': return 'flag.checkered';
    default: return 'arrow.up';
  }
}

