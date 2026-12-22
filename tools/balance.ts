// node tools/balance.ts [seeds] [name filter] [v]: how the default world and every law behave, without graphics.
import { END, LAWS, SPECIES, YEAR, defaultRules, type Rules } from '../src/rules.ts';
import { play } from '../src/sim.ts';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';

const seeds = Number(process.argv[2] ?? 40);
const only = process.argv[3] ?? '';
const verbose = process.argv[4] === 'v';
const out: string[] = [];
const say = (s: string): void => void out.push(s);
function world(name: string, rules: Rules, isBase: boolean, base: string[]): string[] {
  const keys: string[] = [];
  const lost = SPECIES.map(() => 0);
  const hist = SPECIES.map(() => 0);
  const firsts: number[] = [];
  const causes: Record<string, number> = {};
  const dist = Array(7).fill(0) as number[];
  let changed = 0, cap = 0, ms = 0, total = 0;
  for (let i = 0; i < seeds; i++) {
    const t0 = performance.now();
    const sim = play({ seed: 1000 + i * 7, rules, bet: -1, journal: [] });
    ms += performance.now() - t0;
    cap += sim.capHits > 0 ? 1 : 0;
    const key = sim.count.map((n) => (n > 0 ? 1 : 0)).join('');
    keys.push(key);
    if (!isBase && key !== base[i]) changed++;
    let gone = 0;
    let first = END;
    for (const f of sim.fates) {
      hist[f.sp]! += f.alive / seeds;
      if (f.extinctAt !== null) {
        gone++;
        lost[f.sp]!++;
        first = Math.min(first, f.extinctAt);
        const c = `${SPECIES[f.sp]!.name.slice(0, 4)}:${f.cause}`;
        causes[c] = (causes[c] ?? 0) + 1;
      }
    }
    dist[gone]!++;
    if (gone > 0) firsts.push(first / YEAR);
    total += sim.animals.length;
    if (verbose && isBase && i < 4) for (let k = 0; k < sim.history.length; k += 5) say(sim.history[k]!.map((n) => String(n).padStart(4)).join(''));
    if (verbose && isBase && i < 4) say('--');
  }
  firsts.sort((a, b) => a - b);
  say(
    `${name.padEnd(12)} lost ${SPECIES.map((s, i) => `${s.name.slice(0, 4)} ${String(Math.round((lost[i]! / seeds) * 100)).padStart(3)}%`).join('  ')}` +
      ` | gone0-6 ${dist.join(',')} | first med ${(firsts[firsts.length >> 1] ?? NaN).toFixed(1)} min ${(firsts[0] ?? NaN).toFixed(1)} <1.5y ${firsts.filter((f) => f < 1.5).length}` +
      ` | changed ${Math.round((changed / seeds) * 100)}% cap ${cap} n ${Math.round(total / seeds)} ${Math.round(ms / seeds)}ms | end ${hist.map((n) => Math.round(n)).join('/')}`,
  );
  say('             ' + Object.entries(causes).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, v]) => `${k} ${v}`).join(', '));
  return keys;
}

const worlds: [string, Rules][] = [['default', defaultRules()]];
for (const l of LAWS) {
  const r = defaultRules();
  r.laws[l.id] = true;
  worlds.push([l.id, r]);
}
for (const [n, p] of [
  ['sun0', { sun: 0 }], ['sun25', { sun: 25 }], ['sun75', { sun: 75 }], ['sun100', { sun: 100 }],
  ['sea0', { sea: 0 }], ['sea70', { sea: 70 }], ['sea100', { sea: 100 }], ['green0', { green: 0 }], ['green100', { green: 100 }],
] as const) worlds.push([n, { ...defaultRules(), ...p }]);

function run(i: number, base: string[]): Promise<{ keys: string[]; text: string }> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { i, base }, argv: process.argv.slice(2) });
    w.on('message', ok);
    w.on('error', no);
  });
}
if (isMainThread) {
  const first = await run(0, []);
  if ('default'.includes(only)) console.log(first.text);
  const queue = worlds.map((_, i) => i).slice(1).filter((i) => worlds[i]![0].includes(only));
  const texts: string[] = [];
  const lane = async (): Promise<void> => {
    for (let i = queue.shift(); i !== undefined; i = queue.shift()) texts[i] = (await run(i, first.keys)).text;
  };
  await Promise.all(Array.from({ length: Math.max(2, availableParallelism() >> 1) }, lane));
  console.log(texts.filter(Boolean).join('\n'));
} else {
  const { i, base } = workerData as { i: number; base: string[] };
  const [name, rules] = worlds[i]!;
  const keys = world(name, rules, i === 0, base);
  parentPort!.postMessage({ keys, text: out.join('\n') });
}
