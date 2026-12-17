/** Room randomness for one action (D108, D230), drawn from an injected source. */
import type { Die, RulesetConfig } from '@rollisle/engine';
import type { Chance } from '../legal.ts';
import type { Rng } from '../types.ts';
import { shuffle } from './rng.ts';

export function die(rng: Rng): Die {
  return (rng.int(6) + 1) as Die;
}

function hex(rng: Rng, n: number): string {
  let s = '';
  for (let i = 0; i < n; i++) s += rng.int(16).toString(16);
  return s;
}

export function drawChance(rng: Rng, config: RulesetConfig): Chance {
  return {
    dice: [die(rng), die(rng)],
    spare: {
      dice: [die(rng), die(rng), die(rng)],
      deckOrder: shuffle(
        rng,
        config.deck.map((c) => c.id),
      ),
    },
    actionId: `${hex(rng, 8)}-${hex(rng, 4)}-4${hex(rng, 3)}-8${hex(rng, 3)}-${hex(rng, 12)}`,
  };
}
