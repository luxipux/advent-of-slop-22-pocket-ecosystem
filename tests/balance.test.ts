import assert from 'node:assert/strict';
import { test } from 'node:test';
import { END, SPECIES, YEAR, defaultRules } from '../src/rules.ts';
import { play } from '../src/sim.ts';

const SEEDS = 40;
const worlds = Array.from({ length: SEEDS }, (_, i) => play({ seed: 1000 + i * 7, rules: defaultRules(), bet: -1, journal: [] }));
const lost = worlds.map((w) => w.fates.filter((f) => f.extinctAt !== null));

test('the default world usually loses one to three species, never all of them', () => {
  const some = lost.filter((l) => l.length >= 1 && l.length <= 3).length;
  assert.ok(some >= SEEDS * 0.7, `${some} of ${SEEDS}`);
  assert.ok(lost.every((l) => l.length < 6));
});

test('the first goodbye comes in the middle of the game, not at once', () => {
  const firsts = lost.filter((l) => l.length > 0).map((l) => Math.min(...l.map((f) => f.extinctAt as number)) / YEAR);
  firsts.sort((a, b) => a - b);
  const median = firsts[firsts.length >> 1] as number;
  assert.ok(median >= 3 && median <= 8, `median year ${median}`);
  assert.ok(firsts.filter((f) => f < 1.5).length <= SEEDS * 0.05);
});

test('the bet is open: at least three different species can go first', () => {
  const who = new Set(lost.filter((l) => l.length > 0).map((l) => [...l].sort((a, b) => a.extinctAt! - b.extinctAt!)[0]!.sp));
  assert.ok(who.size >= 3, [...who].map((s) => SPECIES[s]!.name).join());
});

test('the head count stays drawable, and the emergency brake is an exception', () => {
  for (const w of worlds) assert.ok(w.fates.every((f) => f.peak <= 260));
  assert.ok(worlds.filter((w) => w.capHits > 0).length <= SEEDS * 0.4);
});

test('the report agrees with the chronicle', () => {
  for (const w of worlds) {
    assert.equal(w.t, END);
    assert.equal(w.history.length, END / 12 + 1);
    for (const f of w.fates) {
      const alive = w.animals.filter((a) => a.sp === f.sp).length;
      assert.equal(f.alive, alive);
      assert.equal(w.history.at(-1)![f.sp], alive);
      const deaths = Object.values(f.deaths).reduce((a, b) => a + b, 0);
      assert.equal(SPECIES[f.sp]!.start + f.born - deaths, alive);
      const goodbyes = w.events.filter((e) => e.kind === 'extinct' && e.sp === f.sp);
      assert.equal(goodbyes.length, f.extinctAt === null ? 0 : 1);
      if (f.extinctAt === null) assert.ok(alive > 0);
      else {
        assert.equal(alive, 0);
        assert.ok(f.who && f.cause);
        // Nobody comes back.
        for (let i = Math.ceil(f.extinctAt / 12) + 1; i < w.history.length; i++) assert.equal(w.history[i]![f.sp], 0);
      }
    }
  }
});
