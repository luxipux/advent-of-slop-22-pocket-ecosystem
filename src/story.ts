// Turns numbers into sentences. No DOM, so the tests can read it.
import { CAUSES, DIALS, END, LAWS, NOBODY, SPECIES, YEAR, defaultRules, type Cause, type Change, type Setup } from './rules.ts';
import type { Fate, Sim, SimEvent } from './sim.ts';

export const yearOf = (t: number): number => Math.min(12, Math.floor(t / YEAR) + 1);
export const seasonOf = (phase: number): string => ['Spring', 'Summer', 'Autumn', 'Winter'][Math.min(3, Math.floor(phase * 4))]!;
/** "Nibblet" or "Nibblets", with the number. */
export const heads = (n: number, sp: number): string => `${n} ${n === 1 ? SPECIES[sp]!.name : SPECIES[sp]!.plural}`;

const DID: Record<Cause, string> = {
  hunger: 'starved', cold: 'froze', heat: 'overheated', drowned: 'drowned', eaten: 'got eaten', age: 'died of old age', dropped: 'died in the drop',
};
const OF: Record<Cause, string> = {
  hunger: 'of hunger', cold: 'of cold', heat: 'of heat', drowned: 'by drowning', eaten: 'as lunch', age: 'of old age', dropped: 'in the drop',
};

const LEAD: Record<Cause, string> = {
  hunger: 'hunger', cold: 'cold', heat: 'heat', drowned: 'drowning', eaten: 'being delicious', age: 'old age', dropped: 'the drop',
};
export const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** How the last one went. */
function exit(cause: Cause, by: string | null): string {
  if (cause === 'eaten') return by === null ? 'got eaten' : `got eaten by ${by}`;
  return cause === 'heat' ? 'found it too hot' : cause === 'dropped' ? 'did not survive the drop' : DID[cause];
}

export interface Note {
  title: string;
  line: string;
  sp: number;
}

type Extinct = Extract<SimEvent, { kind: 'extinct' }>;

export const extinctNote = (e: Extinct): Note => ({
  title: `${SPECIES[e.sp]!.plural}: extinct`,
  line: `${e.who} was the last one and ${exit(e.cause, e.by)}.`,
  sp: e.sp,
});

export const lastNote = (e: Extract<SimEvent, { kind: 'last' }>): Note => ({
  title: `One ${SPECIES[e.sp]!.name} left`,
  line: `The name is ${e.who}. Say hello while you can.`,
  sp: e.sp,
});

export const dropLine = (deaths: number): string =>
  deaths === 0 ? 'You dropped it. Nobody died. The glass has notes.' : `You dropped it. ${deaths} dead. The warranty does not cover this.`;

/** For the inside of the lid. */
export const grave = (f: Fate): { title: string; line: string } => ({
  title: SPECIES[f.sp]!.plural,
  line: `${f.who}, year ${yearOf(f.extinctAt!)}, ${OF[f.cause!]}`,
});

export type Tally = number[][];
export const tally = (sim: Sim): Tally => sim.fates.map((f) => CAUSES.map((c) => f.deaths[c]));

/** What most of the dead died of since the last count. Null when it was a quiet season. */
export function digest(before: Tally, now: Tally): string | null {
  const rows: { n: number; sp: number; cause: Cause }[] = [];
  now.forEach((row, sp) => row.forEach((n, c) => {
    const d = n - before[sp]![c]!;
    if (d > 0 && CAUSES[c] !== 'dropped') rows.push({ n: d, sp, cause: CAUSES[c]! });
  }));
  rows.sort((a, b) => b.n - a.n || a.sp - b.sp);
  if (rows.length === 0) return null;
  return rows.slice(0, 2).map((r) => `${heads(r.n, r.sp)} ${DID[r.cause]}`).join(', ') + '.';
}

/** A word about the weather when the year is unusual. */
export function forecast(year: number, mood: number): string | null {
  if (mood <= -7) return `Year ${year} is a very cold one. Knit something.`;
  if (mood <= -4) return `Year ${year} is a cold one.`;
  if (mood >= 7) return `Year ${year} is a very hot one. Puffalo, sit down.`;
  if (mood >= 4) return `Year ${year} is a hot one.`;
  return null;
}

/** Everybody who shares first place in dying out. */
export function firstLost(fates: Fate[]): number[] {
  const at = Math.min(...fates.map((f) => f.extinctAt ?? Infinity));
  return at === Infinity ? [] : fates.filter((f) => f.extinctAt === at).map((f) => f.sp);
}

export function betWon(bet: number, fates: Fate[]): boolean | null {
  if (bet < 0) return null;
  const first = firstLost(fates);
  return bet === NOBODY ? first.length === 0 : first.includes(bet);
}

const list = (a: string[]): string => (a.length < 2 ? (a[0] ?? '') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const many = (a: number[]): string => list(a.map((sp) => SPECIES[sp]!.plural));

export const isDefault = (s: Setup): boolean => {
  const d = defaultRules();
  return s.journal.length === 0 && DIALS.every((x) => s.rules[x.id] === d[x.id]) && LAWS.every((l) => !s.rules.laws[l.id]);
};

/** Compares with the same island under the rules nobody touched. */
export function twinLine(setup: Setup, mine: Fate[], twin: Fate[], own = true): string {
  const You = own ? 'You' : 'They';
  const gone = (f: Fate[]): number[] => f.filter((x) => x.extinctAt !== null).map((x) => x.sp);
  const a = gone(mine);
  const b = gone(twin);
  if (isDefault(setup)) return `${You} left every rule alone, so this one is on nature.`;
  const killed = a.filter((s) => !b.includes(s));
  const saved = b.filter((s) => !a.includes(s));
  const base = `Without ${own ? 'you' : 'them'}, this same island loses ${b.length === 0 ? 'nobody' : many(b)}.`;
  if (killed.length === 0 && saved.length === 0) return b.length === 0 ? `${base} All that power, and it changed nothing.` : `${base} So it was going to happen anyway.`;
  if (killed.length === 0) return `${base} ${You} saved ${many(saved)}.`;
  if (saved.length === 0) return `${base} ${You} finished off ${many(killed)}.`;
  return `${base} ${You} saved ${many(saved)} and finished off ${many(killed)}.`;
}

/** The biggest inherited change among the survivors, if there is one worth a sentence. */
export function evolution(fates: Fate[]): string | null {
  let best = 0.07;
  let out: string | null = null;
  const words = { size: ['bigger', 'smaller'], fur: ['furrier', 'balder'], legs: ['longer in the leg', 'shorter in the leg'] } as const;
  for (const f of fates) {
    if (f.alive < 4) continue;
    for (const g of ['size', 'fur', 'legs'] as const) {
      const d = f.last[g] / f.first[g] - 1;
      if (Math.abs(d) > best) {
        best = Math.abs(d);
        out = `${SPECIES[f.sp]!.plural} ended up ${Math.round(best * 100)}% ${words[g][d > 0 ? 0 : 1]} than they started.`;
      }
    }
  }
  return out;
}

export interface Row {
  sp: number;
  alive: number;
  text: string;
}

export interface Report {
  headline: string;
  bet: string;
  won: boolean | null;
  rows: Row[];
  facts: string[];
}

export function report(sim: Sim, setup: Setup, own = true): Report {
  const You = own ? 'You' : 'They';
  const left = sim.fates.filter((f) => f.alive > 0).length;
  const headline = [
    'Quiet, isn\u2019t it', 'One species, all alone', 'Two out of six', 'Three out of six', 'Four out of six', 'Five out of six', 'Everybody lived. Suspicious',
  ][left]!;
  const won = betWon(setup.bet, sim.fates);
  const first = firstLost(sim.fates);
  const really = first.length === 0 ? 'nobody died out' : `${many(first)} went first`;
  const pick = setup.bet === NOBODY ? 'nobody' : setup.bet >= 0 ? SPECIES[setup.bet]!.plural : '';
  const bet = won === null
    ? `No bet placed. For the record, ${really}.`
    : won ? `${You} bet on ${pick}. ${You} were right, which says something about ${own ? 'you' : 'them'}.` : `${You} bet on ${pick}, but ${really}.`;
  const rows = sim.fates.map((f) => ({
    sp: f.sp,
    alive: f.alive,
    text: f.extinctAt === null ? `${f.alive} alive, ${f.peak} at best` : `Gone in year ${yearOf(f.extinctAt)}. ${f.who} ${exit(f.cause!, f.by)}.`,
  }));
  const facts: string[] = [];
  const sum = CAUSES.map((c) => sim.fates.reduce((n, f) => n + f.deaths[c], 0));
  const dead = sum.reduce((a, b) => a + b, 0);
  const top = sum.indexOf(Math.max(...sum));
  const born = sim.fates.reduce((n, f) => n + f.born, 0);
  if (dead > 0) facts.push(`${born.toLocaleString('en')} born, ${dead.toLocaleString('en')} dead. Leading cause: ${LEAD[CAUSES[top]!]}.`);
  const evo = evolution(sim.fates);
  if (evo !== null) facts.push(evo);
  const m = setup.journal.filter((c) => c.kind !== 'drop').length;
  const hands = m === 0 ? '' : `${You} changed the rules ${times(m)} while it was running.`;
  const dropped = sim.dropped ? `${You} also dropped it.` : '';
  if (hands || dropped) facts.push(hands ? `${hands}${dropped ? ` ${dropped}` : ''}` : `${You} kept ${own ? 'your' : 'their'} hands off the rules, but not off the watch. ${You} dropped it.`);
  if (sim.t < END) facts.push(`The watch stopped early, in year ${yearOf(sim.t)}. Nobody was left to look at it.`);
  return { headline, bet, won, rows, facts };
}

export function changeLine(c: Change): string {
  if (c.kind === 'drop') return 'Drop';
  if (c.kind === 'law') return `${LAWS.find((l) => l.id === c.law)!.name}: ${c.on ? 'now the law' : 'repealed'}.`;
  return `${DIALS.find((d) => d.id === c.kind)!.name} is now ${c.value}.`;
}
