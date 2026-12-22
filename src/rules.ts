// What the player can decide, the six species, and the share link.

export const YEAR = 120; // simulation steps
export const YEARS = 12;
export const END = YEAR * YEARS;
export const STEPS_PER_SECOND = 10;

export type LawId = 'nohunt' | 'triplets' | 'immortal' | 'moon' | 'huge' | 'winter';
export const LAWS: { id: LawId; name: string; note: string }[] = [
  { id: 'nohunt', name: 'No hunting', note: 'Predators must eat salad. They will hate it.' },
  { id: 'triplets', name: 'Triplets for everyone', note: 'Every litter gets two more mouths.' },
  { id: 'immortal', name: 'Old age is cancelled', note: 'Nobody retires. Nobody leaves the table.' },
  { id: 'moon', name: 'Moon gravity', note: 'Moving is cheap, pouncing is hard.' },
  { id: 'huge', name: 'Everything is huge', note: 'Twice the animal, twice the lunch.' },
  { id: 'winter', name: 'Winter is most of the year', note: 'Spring is a rumour.' },
];

export type DialId = 'sun' | 'sea' | 'green';
export const DIALS: { id: DialId; name: string; low: string; high: string }[] = [
  { id: 'sun', name: 'Sun', low: 'freezer', high: 'oven' },
  { id: 'sea', name: 'Sea', low: 'dry', high: 'flood' },
  { id: 'green', name: 'Greenery', low: 'barren', high: 'jungle' },
];

export interface Rules {
  sun: number; // all dials 0..100, whole numbers
  sea: number;
  green: number;
  laws: Record<LawId, boolean>;
}

export function defaultRules(): Rules {
  return {
    sun: 50,
    sea: 40,
    green: 50,
    laws: { nohunt: false, triplets: false, immortal: false, moon: false, huge: false, winter: false },
  };
}

export const cloneRules = (r: Rules): Rules => ({ ...r, laws: { ...r.laws } });

export type Cause = 'hunger' | 'cold' | 'heat' | 'drowned' | 'eaten' | 'age' | 'dropped';
export const CAUSES: Cause[] = ['hunger', 'cold', 'heat', 'drowned', 'eaten', 'age', 'dropped'];

export interface Species {
  name: string;
  plural: string;
  diet: string;
  eats: 'grass' | 'leaves' | 'bugs' | 'meat' | 'carrion';
  color: string;
  start: number;
  speed: number;
  burn: number; // energy per step
  bite: number; // energy per step while eating
  life: number; // years
  mature: number; // years
  litter: number;
  rest: number; // steps between litters
  lo: number; // comfortable temperature, °C
  hi: number;
  sense: number;
  room: number; // head count at which litters come half as often
}

export const NIB = 0;
export const PUF = 1;
export const STI = 2;
export const GER = 3;
export const FOX = 4;
export const GUL = 5;

export const SPECIES: Species[] = [
  {
    name: 'Nibblet', plural: 'Nibblets', diet: 'eats grass', eats: 'grass', color: '#f3dfc6',
    start: 60, speed: 0.34, burn: 0.95, bite: 5, life: 2.4, mature: 0.35, litter: 2, rest: 52, lo: -1, hi: 30, sense: 9, room: 80,
  },
  {
    name: 'Puffalo', plural: 'Puffalo', diet: 'eats grass', eats: 'grass', color: '#8d5aa8',
    start: 26, speed: 0.2, burn: 0.75, bite: 4.5, life: 5, mature: 0.9, litter: 1, rest: 80, lo: -16, hi: 18, sense: 10, room: 30,
  },
  {
    name: 'Stiltneck', plural: 'Stiltnecks', diet: 'eats leaves', eats: 'leaves', color: '#f0a92e',
    start: 16, speed: 0.26, burn: 0.7, bite: 5, life: 5.5, mature: 1, litter: 1, rest: 80, lo: 7, hi: 36, sense: 20, room: 22,
  },
  {
    name: 'Damp Gerald', plural: 'Damp Geralds', diet: 'eats shore bugs', eats: 'bugs', color: '#2fa7a0',
    start: 34, speed: 0.24, burn: 0.7, bite: 5, life: 3, mature: 0.5, litter: 2, rest: 75, lo: 4, hi: 33, sense: 9, room: 30,
  },
  {
    name: 'Grumblefox', plural: 'Grumblefoxes', diet: 'eats the others', eats: 'meat', color: '#e0542b',
    start: 12, speed: 0.46, burn: 0.62, bite: 60, life: 4.2, mature: 0.8, litter: 2, rest: 90, lo: -10, hi: 31, sense: 17, room: 16,
  },
  {
    name: 'Gullible', plural: 'Gullibles', diet: 'eats leftovers', eats: 'carrion', color: '#dfe6ec',
    start: 10, speed: 0.75, burn: 0.55, bite: 5, life: 4.6, mature: 0.8, litter: 2, rest: 90, lo: -14, hi: 34, sense: 45, room: 12,
  },
];

export const NAMES = (
  'Doreen Trevor Maureen Nigel Beryl Clive Sheila Gary Brenda Keith Linda Barry Sandra Colin Janet Derek Pauline Roger ' +
  'Yvonne Norman Hilda Kevin Gladys Terry Mavis Bogdan Halina Zbigniew Grażyna Janusz Bożena Wiesław Krystyna Mirek ' +
  'Teresa Edek Jadwiga Olaf Ingrid Sven Helga Otto Greta Horst Uschi Marcel Odette Gaston Yvette Bruno Carla Dino Rosa ' +
  'Pablo Inez Hector Dolores Morag Hamish Fergus Una Declan Siobhan Agnes Bert Cyril Doris Enid Frank Geoff Harriet Ivor ' +
  'Joyce Ken Lorna Mungo Nora Oswald Phyllis Quentin Rita Stanley Thelma Ursula Vernon Wanda Xavier Yolanda Zelda'
).split(' ');

/** Every individual is called something. */
export const nameOf = (id: number): string => NAMES[(id * 37 + 11) % NAMES.length] as string;

// ---- Changes while the watch runs, and the link that replays them ----

export type Change =
  | { t: number; kind: DialId; value: number }
  | { t: number; kind: 'law'; law: LawId; on: boolean }
  | { t: number; kind: 'drop' };

/** Species index, 6 for "Nobody", -1 for no bet. */
export const NOBODY = 6;

export interface Setup {
  seed: number;
  rules: Rules;
  bet: number;
  journal: Change[];
}

const dialKey: Record<DialId, string> = { sun: 's', sea: 'w', green: 'g' };
const keyDial: Record<string, DialId> = { s: 'sun', w: 'sea', g: 'green' };
const clampInt = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, Math.round(v)));

export function encodeSetup(s: Setup): string {
  const mask = LAWS.reduce((m, l, i) => m | (s.rules.laws[l.id] ? 1 << i : 0), 0);
  const parts = [s.seed.toString(36), s.rules.sun, s.rules.sea, s.rules.green, mask, s.bet];
  const j = s.journal.map((c) => {
    if (c.kind === 'drop') return `${c.t}d`;
    if (c.kind === 'law') return `${c.t}l${LAWS.findIndex((l) => l.id === c.law)}${c.on ? 1 : 0}`;
    return `${c.t}${dialKey[c.kind]}${c.value}`;
  });
  return `w=${parts.join('.')}${j.length > 0 ? `&j=${j.join('_')}` : ''}`;
}

/** Null for anything that is not a complete, valid setup. */
export function decodeSetup(hash: string): Setup | null {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const w = q.get('w');
  if (w === null) return null;
  const p = w.split('.');
  if (p.length !== 6) return null;
  const seed = parseInt(p[0] as string, 36);
  const [sun, sea, green, mask, bet] = p.slice(1).map(Number) as [number, number, number, number, number];
  if (![seed, sun, sea, green, mask, bet].every(Number.isFinite)) return null;
  const rules = defaultRules();
  rules.sun = clampInt(sun, 0, 100);
  rules.sea = clampInt(sea, 0, 100);
  rules.green = clampInt(green, 0, 100);
  LAWS.forEach((l, i) => (rules.laws[l.id] = ((mask >> i) & 1) === 1));
  const journal: Change[] = [];
  let last = 0;
  // Each change: the step, a letter for the kind, the value.
  for (const item of (q.get('j') ?? '').split('_').filter(Boolean).slice(0, 400)) {
    const m = /^(\d{1,5})(?:(d)|l(\d)([01])|([swg])(\d{1,3}))$/.exec(item);
    if (m === null) return null;
    const t = Number(m[1]);
    if (!Number.isFinite(t) || t < last || t >= END) return null;
    last = t;
    if (m[2] !== undefined) journal.push({ t, kind: 'drop' });
    else if (m[3] !== undefined) {
      const law = LAWS[Number(m[3])];
      if (law === undefined) return null;
      journal.push({ t, kind: 'law', law: law.id, on: m[4] === '1' });
    } else {
      journal.push({ t, kind: keyDial[m[5] as string] as DialId, value: clampInt(Number(m[6]), 0, 100) });
    }
  }
  return { seed: seed >>> 0, rules, bet: clampInt(bet, -1, NOBODY), journal };
}
