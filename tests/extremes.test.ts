import assert from 'node:assert/strict';
import { test } from 'node:test';
import { END, FOX, GER, LAWS, NIB, PUF, SPECIES, STI, defaultRules, type Rules } from '../src/rules.ts';
import { SHORE, Sim, play } from '../src/sim.ts';

const with_ = (p: Partial<Rules>): Rules => ({ ...defaultRules(), ...p });
const lostIn = (rules: Rules, sp: number, n = 10): number => {
  let c = 0;
  for (let i = 0; i < n; i++) if (play({ seed: 300 + i, rules, bet: -1, journal: [] }).count[sp] === 0) c++;
  return c;
};

test('no dial or law breaks the numbers', () => {
  const all = defaultRules();
  for (const l of LAWS) all.laws[l.id] = true;
  const worlds: Rules[] = [all];
  for (const sun of [0, 100]) for (const sea of [0, 100]) for (const green of [0, 100]) worlds.push(with_({ sun, sea, green }));
  for (const rules of worlds) {
    const s = new Sim(9, rules);
    while (s.t < END) {
      s.step();
      if (s.t % 40 !== 0) continue;
      for (const a of s.animals) {
        assert.ok([a.x, a.z, a.dx, a.dz, a.energy, a.size, a.fur, a.legs].every(Number.isFinite));
        assert.ok(a.energy >= 0);
        assert.ok(a.x * a.x + a.z * a.z <= (SHORE + 1.5) ** 2);
      }
      for (const v of s.grass) assert.ok(v >= 0 && v <= 1);
      for (const v of s.bugs) assert.ok(v >= 0 && v <= 1);
      for (const t of s.trees) assert.ok(t.grow >= 0 && t.grow <= 1 && t.leaf >= 0 && t.leaf <= 1);
      assert.ok(s.count.every((n) => n >= 0 && n <= 260));
    }
  }
});

test('every dial has its own victims', () => {
  assert.ok(lostIn(with_({ sun: 100 }), PUF) >= 8, 'heat takes the Puffalo');
  assert.ok(lostIn(with_({ sun: 25 }), STI) >= 6, 'cold takes the Stiltnecks');
  assert.ok(lostIn(with_({ sea: 0 }), GER) >= 6, 'drought takes Damp Gerald');
  assert.ok(lostIn(with_({ sea: 75 }), NIB) >= 8, 'a flood takes the Nibblets');
  assert.ok(lostIn(with_({ green: 0 }), STI) >= 8, 'no greenery, no Stiltnecks');
});

test('a hunting ban starves the hunters', () => {
  const rules = defaultRules();
  rules.laws.nohunt = true;
  assert.ok(lostIn(rules, FOX) >= 9);
});

test('every species survives somewhere', () => {
  const alive = SPECIES.map(() => 0);
  for (let i = 0; i < 6; i++) play({ seed: 300 + i, rules: with_({ green: 90 }), bet: -1, journal: [] }).count.forEach((n, sp) => (alive[sp]! += n > 0 ? 1 : 0));
  assert.ok(alive.every((n) => n > 0), alive.join());
});
