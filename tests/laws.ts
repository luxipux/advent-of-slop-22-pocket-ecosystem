import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultRules, type LawId, type Rules } from '../src/rules.ts';
import { play } from '../src/sim.ts';

const SEEDS = 16;
export const survivors = (seed: number, rules: Rules): string =>
  play({ seed, rules, bet: -1, journal: [] }).count.map((n) => (n > 0 ? 1 : 0)).join('');

/** With the same seed, a law has to change who is left in at least three worlds out of ten. */
export function lawMatters(law: LawId): void {
  test(`"${law}" changes who survives`, () => {
    let changed = 0;
    for (let i = 0; i < SEEDS; i++) {
      const rules = defaultRules();
      rules.laws[law] = true;
      if (survivors(5000 + i * 13, rules) !== survivors(5000 + i * 13, defaultRules())) changed++;
    }
    assert.ok(changed >= SEEDS * 0.3, `${changed} of ${SEEDS}`);
  });
}
