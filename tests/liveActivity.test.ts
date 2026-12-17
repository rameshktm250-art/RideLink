import { describe, it, expect } from 'vitest';
import { symbolFor } from '../src/lib/native/laSymbols';

describe('Live Activity turn icons', () => {
  it('maps every turn to an SF Symbol', () => {
    expect(symbolFor('TURN_RIGHT')).toBe('arrow.turn.up.right');
    expect(symbolFor('TURN_LEFT')).toBe('arrow.turn.up.left');
    expect(symbolFor('UTURN_LEFT')).toBe('arrow.uturn.left');
    expect(symbolFor('ARRIVE')).toBe('flag.checkered');
    expect(symbolFor('STRAIGHT')).toBe('arrow.up');
    expect(symbolFor(undefined)).toBe('arrow.up');
  });
});
