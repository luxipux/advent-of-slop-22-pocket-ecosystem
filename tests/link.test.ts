import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOBODY, decodeSetup, defaultRules, encodeSetup, type Setup } from '../src/rules.ts';
import { Sim, play } from '../src/sim.ts';

const setup: Setup = {
  seed: 123456789,
  rules: { sun: 61, sea: 22, green: 70, laws: { ...defaultRules().laws, moon: true, triplets: true } },
  bet: NOBODY,
  journal: [
    { t: 120, kind: 'sun', value: 90 },
    { t: 120, kind: 'law', law: 'winter', on: true },
    { t: 300, kind: 'sea', value: 5 },
    { t: 411, kind: 'drop' },
    { t: 700, kind: 'law', law: 'moon', on: false },
    { t: 900, kind: 'green', value: 0 },
  ],
};

test('the same seed gives the same twelve years', () => {
  const s = { seed: 77, rules: defaultRules(), bet: -1, journal: [] };
  assert.equal(play(s).hash(), play(s).hash());
  assert.notEqual(play(s, 300).hash(), play({ ...s, seed: 78 }, 300).hash());
});

test('a link brings back the rules, the bet and every meddling', () => {
  assert.deepEqual(decodeSetup('#' + encodeSetup(setup)), setup);
});

test('replaying a link ends in the same world as playing it by hand', () => {
  const live = new Sim(setup.seed, setup.rules);
  let j = 0;
  while (live.t < 1440) {
    while (setup.journal[j]?.t === live.t) live.apply(setup.journal[j++]!);
    live.step();
  }
  assert.ok(live.dropped);
  assert.equal(play(decodeSetup(encodeSetup(setup))!).hash(), live.hash());
});

test('playing does not change the setup it was given', () => {
  const copy = structuredClone(setup);
  play(setup, 1000);
  assert.deepEqual(setup, copy);
});

test('broken links are refused, wild values are tamed', () => {
  for (const bad of ['', '#', '#w=', '#w=1.2.3', '#w=a.x.1.1.0.0', '#w=a.50.40.50.0.0&j=nope', '#w=a.50.40.50.0.0&j=500s1_400s1', '#w=a.50.40.50.0.0&j=99999d', '#w=a.50.40.50.0.0&j=10l91']) {
    assert.equal(decodeSetup(bad), null, bad);
  }
  const wild = decodeSetup('#w=a.900.-40.50.63.99')!;
  assert.equal(wild.rules.sun, 100);
  assert.equal(wild.rules.sea, 0);
  assert.equal(wild.bet, NOBODY);
});
