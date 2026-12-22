import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NIB, NOBODY, YEAR, defaultRules, type Setup } from '../src/rules.ts';
import { Sim, play } from '../src/sim.ts';
import { betWon, digest, extinctNote, firstLost, grave, isDefault, report, tally, twinLine } from '../src/story.ts';

const setup = (over: Partial<Setup> = {}): Setup => ({ seed: 11, rules: defaultRules(), bet: -1, journal: [], ...over });

test('the report agrees with the simulation, and every sentence is complete', () => {
  for (const seed of [3, 11]) {
    const s = setup({ seed, journal: [{ t: 200, kind: 'sun', value: 80 }, { t: 400, kind: 'drop' }] });
    const sim = play(s);
    const r = report(sim, s);
    assert.equal(r.rows.filter((x) => x.alive > 0).length, sim.fates.filter((f) => f.extinctAt === null).length);
    const lines = [r.headline, r.bet, ...r.rows.map((x) => x.text), ...r.facts, twinLine(s, sim.fates, sim.fates)];
    for (const e of sim.events) if (e.kind === 'extinct') lines.push(extinctNote(e).title, extinctNote(e).line);
    for (const f of sim.fates) if (f.extinctAt !== null) lines.push(grave(f).line);
    for (const l of lines) assert.doesNotMatch(l, /undefined|null|NaN|Infinity|\u2014/, l);
    assert.ok(r.facts.some((f) => f.includes('once') && f.includes('dropped')));
  }
});

test('bets: a tie counts for everybody in it, and Nobody wins only when nobody is gone', () => {
  const sim = new Sim(1, defaultRules());
  assert.equal(betWon(NOBODY, sim.fates), true);
  assert.equal(betWon(NIB, sim.fates), false);
  assert.equal(betWon(-1, sim.fates), null);
  sim.fates[1]!.extinctAt = sim.fates[4]!.extinctAt = 300;
  sim.fates[0]!.extinctAt = 500;
  assert.deepEqual(firstLost(sim.fates), [1, 4]);
  assert.equal(betWon(4, sim.fates), true);
  assert.equal(betWon(NIB, sim.fates), false);
  assert.equal(betWon(NOBODY, sim.fates), false);
});

test('the yearly digest counts only what is new', () => {
  const sim = new Sim(5, defaultRules());
  const a = tally(sim);
  assert.equal(digest(a, tally(sim)), null);
  while (sim.t < YEAR) sim.step();
  const b = tally(sim);
  assert.match(digest(a, b)!, /^\d+ [A-Z]/);
  assert.equal(digest(b, tally(sim)), null);
});

test('an untouched watch is recognised as untouched', () => {
  assert.equal(isDefault(setup()), true);
  assert.equal(isDefault(setup({ journal: [{ t: 5, kind: 'drop' }] })), false);
  const r = defaultRules();
  r.laws.moon = true;
  assert.equal(isDefault(setup({ rules: r })), false);
});
