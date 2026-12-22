// The world. No DOM, no Three.js, no Math.sin or Math.pow: only + - * / and Math.sqrt,
// which every browser rounds the same way, so a link replays the same twelve years everywhere.
import { Rng, fbm, noise2 } from './rng.ts';
import {
  CAUSES, END, FOX, GER, GUL, NIB, PUF, SPECIES, STI, YEAR, cloneRules, nameOf,
  type Cause, type Change, type Rules, type Setup,
} from './rules.ts';

export const RADIUS = 50;
export const SHORE = 47.5; // nobody walks further out
const GRID = 40;
const CELL = (RADIUS * 2) / GRID;
export const FIELD = GRID;
const HN = 128;
const FULL = 100; // energy of a full stomach at size 1
const CAP = 260; // emergency brake per species

// Tuned with tools/balance.ts. Growth per step, and how much of a full cell one mouthful takes.
const GROW_GRASS = 0.011;
const GROW_BUGS = 0.013;
const GROW_LEAF = 0.03; // every 4 steps
const EAT_GRASS = 0.05;
const EAT_BUGS = 0.05;
const EAT_LEAF = 0.06;
const MOOD = 10; // °C, the wildest year
const SALAD = 0.8; // what a Grumblefox gets out of a mouthful of grass

export interface Animal {
  id: number;
  sp: number;
  x: number;
  z: number;
  /** Direction of travel, unit length or zero. */
  dx: number;
  dz: number;
  /** Units moved in the last step. */
  v: number;
  energy: number;
  age: number;
  life: number;
  cool: number;
  rest: number;
  size: number;
  fur: number;
  legs: number;
  chill: number;
  sweat: number;
  soak: number;
  eating: boolean;
  dead: boolean;
}

export interface Tree {
  x: number;
  z: number;
  h: number;
  grow: number;
  leaf: number;
}

export interface Carcass {
  x: number;
  z: number;
  meat: number;
  age: number;
  sp: number;
}

export type SimEvent =
  | { t: number; kind: 'extinct'; sp: number; cause: Cause; who: string; by: string | null }
  | { t: number; kind: 'last'; sp: number; who: string; id: number }
  | { t: number; kind: 'drop'; x: number; z: number; deaths: number };

export interface Genes {
  size: number;
  fur: number;
  legs: number;
}

export interface Fate {
  sp: number;
  alive: number;
  peak: number;
  extinctAt: number | null;
  cause: Cause | null;
  who: string | null;
  by: string | null;
  deaths: Record<Cause, number>;
  born: number;
  first: Genes;
  last: Genes;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

// ---- Climate: shared with the renderer ----

/** Where in the seasons we are, 0..1 from the first day of spring, after the winter law bends the calendar. */
export function seasonPhase(t: number, longWinter: boolean): number {
  const p = (t % YEAR) / YEAR;
  if (!longWinter) return p;
  if (p < 0.36) return (p / 0.36) * 0.75;
  return 0.75 + ((p - 0.36) / 0.64) * 0.25;
}

/** -1 in midwinter, 1 in midsummer. Two parabolas instead of a sine. */
export function warmth(phase: number): number {
  let x = phase - 0.125;
  if (x < 0) x += 1;
  return x < 0.5 ? 16 * x * (0.5 - x) : -16 * (x - 0.5) * (1 - x);
}

export const seaLevel = (sea: number): number => -4 + sea * 0.1;

export class Sim {
  readonly seed: number;
  t = 0;
  rules: Rules;
  /** Dials move towards the rules instead of jumping. */
  sun: number;
  sea: number;
  green: number;
  /** How much warmer or colder than usual this year is, °C. Every world has its own twelve. */
  mood = 0;
  readonly moods: number[] = [];
  animals: Animal[] = [];
  trees: Tree[] = [];
  carcasses: Carcass[] = [];
  readonly grass = new Float32Array(GRID * GRID);
  readonly bugs = new Float32Array(GRID * GRID);
  readonly count: number[] = SPECIES.map(() => 0);
  readonly fates: Fate[];
  readonly events: SimEvent[] = [];
  /** Head count of every species, once every 12 steps. */
  readonly history: number[][] = [];
  dropped = false;
  capHits = 0;

  private readonly rng: Rng;
  private readonly height = new Float32Array((HN + 1) * (HN + 1));
  private readonly cellH = new Float32Array(GRID * GRID);
  private readonly inside = new Uint8Array(GRID * GRID);
  private readonly bins: Animal[][] = [];
  private nextId = 1;
  private newborn: Animal[] = [];
  private foxes: Animal[] = [];

  constructor(seed: number, rules: Rules) {
    this.seed = seed >>> 0;
    this.rules = cloneRules(rules);
    this.sun = rules.sun;
    this.sea = rules.sea;
    this.green = rules.green;
    this.rng = new Rng(this.seed);
    const w = new Rng(this.seed ^ 0x1b873593);
    for (let y = 0; y < 14; y++) this.moods.push(y === 0 ? 0 : clamp(w.bell() * MOOD * 2.2, -MOOD, MOOD));
    this.shape();
    for (let i = 0; i < GRID * GRID; i++) this.bins.push([]);
    this.plant();
    const zero = (): Record<Cause, number> => {
      const o = {} as Record<Cause, number>;
      for (const c of CAUSES) o[c] = 0;
      return o;
    };
    SPECIES.forEach((s, sp) => {
      for (let i = 0; i < s.start; i++) this.settle(sp);
    });
    this.fates = SPECIES.map((_, sp) => {
      const g = this.genes(sp);
      return {
        sp, alive: this.count[sp] as number, peak: this.count[sp] as number, extinctAt: null, cause: null, who: null,
        by: null, deaths: zero(), born: 0, first: g, last: g,
      };
    });
    this.history.push([...this.count]);
    this.bin();
  }

  // ---- Land ----

  private shape(): void {
    const s = this.seed;
    const r = new Rng(s ^ 0x5bd1e995);
    // A second hill and a lake, on opposite-ish sides so the island never repeats itself.
    let hx = r.range(-1, 1);
    let hz = r.range(-1, 1);
    const l = Math.sqrt(hx * hx + hz * hz) || 1;
    hx = (hx / l) * 25;
    hz = (hz / l) * 25;
    const lx = -hx * 0.9 + r.range(-6, 6);
    const lz = -hz * 0.9 + r.range(-6, 6);
    for (let j = 0; j <= HN; j++) {
      for (let i = 0; i <= HN; i++) {
        const x = (i / HN) * 2 * RADIUS - RADIUS;
        const z = (j / HN) * 2 * RADIUS - RADIUS;
        const wob = fbm(x * 0.045, z * 0.045, s + 7, 3) * 9;
        const d = Math.sqrt(x * x + z * z);
        const edge = clamp((d + wob - 29) / 17, 0, 1);
        let h = 2.4 - 6.4 * edge * edge * (3 - 2 * edge);
        const pk = clamp(1 - Math.sqrt(x * x + z * z) / 17, 0, 1);
        h += pk * pk * (13 + fbm(x * 0.2, z * 0.2, s + 31, 3) * 7);
        const hd = clamp(1 - Math.sqrt((x - hx) * (x - hx) + (z - hz) * (z - hz)) / 15, 0, 1);
        h += hd * hd * (3 - 2 * hd) * 5.2;
        const ld = clamp(1 - Math.sqrt((x - lx) * (x - lx) + (z - lz) * (z - lz)) / 11, 0, 1);
        h -= ld * ld * (3 - 2 * ld) * 5;
        h += fbm(x * 0.09, z * 0.09, s + 3, 4) * 1.9;
        this.height[j * (HN + 1) + i] = h;
      }
    }
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const x = (i + 0.5) * CELL - RADIUS;
        const z = (j + 0.5) * CELL - RADIUS;
        this.cellH[j * GRID + i] = this.h(x, z);
        this.inside[j * GRID + i] = x * x + z * z < SHORE * SHORE ? 1 : 0;
      }
    }
  }

  /** Height of the ground. */
  h(x: number, z: number): number {
    const u = clamp(((x + RADIUS) / (2 * RADIUS)) * HN, 0, HN - 0.001);
    const v = clamp(((z + RADIUS) / (2 * RADIUS)) * HN, 0, HN - 0.001);
    const i = u | 0;
    const j = v | 0;
    const fu = u - i;
    const fv = v - j;
    const w = HN + 1;
    const a = this.height[j * w + i] as number;
    const b = this.height[j * w + i + 1] as number;
    const c = this.height[(j + 1) * w + i] as number;
    const d = this.height[(j + 1) * w + i + 1] as number;
    return (a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv;
  }

  get water(): number {
    return seaLevel(this.sea);
  }

  get phase(): number {
    return seasonPhase(this.t, this.rules.laws.winter);
  }

  /** Temperature at the shore right now, °C. */
  get air(): number {
    return this.sun * 0.3 + this.mood + warmth(this.phase) * (this.rules.laws.winter ? 11 : 9);
  }

  /** It gets colder uphill. */
  temp(h: number): number {
    const up = h - this.water;
    return this.air - (up > 0 ? up * 0.85 : 0);
  }

  private cell(x: number, z: number): number {
    const i = clamp(((x + RADIUS) / CELL) | 0, 0, GRID - 1);
    const j = clamp(((z + RADIUS) / CELL) | 0, 0, GRID - 1);
    return j * GRID + i;
  }

  grassAt(x: number, z: number): number {
    return this.grass[this.cell(x, z)] as number;
  }

  // ---- Start ----

  private plant(): void {
    const g = this.green / 50;
    for (let k = 0; k < GRID * GRID; k++) {
      if (this.inside[k] === 0) continue;
      const h = this.cellH[k] as number;
      const up = h - this.water;
      this.grass[k] = up > 0 && up < 11 ? clamp(0.42 * (0.4 + 0.6 * g) * this.wet(up), 0.05, 1) : 0;
      this.bugs[k] = up > -1.8 && up < 1.5 ? 0.45 : 0;
    }
    const r = new Rng(this.seed ^ 0x2545f491);
    for (let tries = 0; tries < 4000 && this.trees.length < 210; tries++) {
      const x = r.range(-SHORE, SHORE);
      const z = r.range(-SHORE, SHORE);
      if (x * x + z * z > 45 * 45) continue;
      const h = this.h(x, z);
      if (h < -3 || h > 8.5) continue;
      // Woods, not an orchard.
      const wood = noise2(x * 0.075, z * 0.075, this.seed + 77);
      if (r.next() > (wood - 0.42) * 4) continue;
      if (this.trees.some((o) => (o.x - x) * (o.x - x) + (o.z - z) * (o.z - z) < 3.4)) continue;
      const alive = h > this.water + 0.5 && r.next() < 0.45 + this.green * 0.006;
      this.trees.push({ x, z, h, grow: alive ? r.range(0.45, 1) : 0, leaf: alive ? r.range(0.7, 1) : 0 });
    }
  }

  private settle(sp: number): void {
    const r = this.rng;
    const s = SPECIES[sp]!;
    let bx = 0;
    let bz = 0;
    let best = -1e9;
    for (let k = 0; k < 24; k++) {
      const x = r.range(-44, 44);
      const z = r.range(-44, 44);
      if (x * x + z * z > 44 * 44) continue;
      const score = this.likes(sp, x, z, 1, 1) + r.range(0, 1.5);
      if (score > best) {
        best = score;
        bx = x;
        bz = z;
      }
    }
    const a = this.make(sp, bx, bz, 1 + r.bell() * 0.14, 1 + r.bell() * 0.14, 1 + r.bell() * 0.14);
    a.age = r.range(s.mature * 0.6, s.life * 0.55) * YEAR;
    a.energy = r.range(0.55, 0.85) * FULL * a.size;
    a.cool = r.range(0, s.rest);
    this.animals.push(a);
    this.count[sp] = (this.count[sp] as number) + 1;
  }

  private make(sp: number, x: number, z: number, size: number, fur: number, legs: number): Animal {
    const s = SPECIES[sp]!;
    return {
      id: this.nextId++, sp, x, z, dx: 0, dz: 0, v: 0, energy: 0, age: 0,
      life: s.life * YEAR * (1 + this.rng.bell() * 0.25), cool: s.rest, rest: 0,
      size: clamp(size, 0.55, 1.8), fur: clamp(fur, 0.4, 2), legs: clamp(legs, 0.55, 1.8),
      chill: 0, sweat: 0, soak: 0, eating: false, dead: false,
    };
  }

  /** Average inherited traits of a species. */
  genes(sp: number): Genes {
    let n = 0;
    const g = { size: 0, fur: 0, legs: 0 };
    for (const a of this.animals) {
      if (a.sp !== sp || a.dead) continue;
      n++;
      g.size += a.size;
      g.fur += a.fur;
      g.legs += a.legs;
    }
    if (n === 0) return { size: 1, fur: 1, legs: 1 };
    return { size: g.size / n, fur: g.fur / n, legs: g.legs / n };
  }

  /** Body size on the ground: the gene, how grown up it is, and the law. */
  bulk(a: Animal): number {
    const s = SPECIES[a.sp]!;
    return a.size * clamp(0.45 + (0.55 * a.age) / (s.mature * YEAR), 0.45, 1) * (this.rules.laws.huge ? 1.6 : 1);
  }

  // ---- Rules ----

  apply(c: Change): void {
    if (c.kind === 'drop') this.drop();
    else if (c.kind === 'law') this.rules.laws[c.law] = c.on;
    else this.rules[c.kind] = c.value;
  }

  private drop(): void {
    if (this.dropped) return;
    this.dropped = true;
    const r = this.rng;
    const x = r.range(-26, 26);
    const z = r.range(-26, 26);
    let deaths = 0;
    for (const a of this.animals) {
      const d2 = (a.x - x) * (a.x - x) + (a.z - z) * (a.z - z);
      if (r.next() < (d2 < 17 * 17 ? 0.62 : 0.14) * (a.sp === GUL ? 0.6 : 1)) {
        this.die(a, 'dropped', null);
        deaths++;
      } else a.energy *= 0.85;
    }
    for (const t of this.trees) {
      const d2 = (t.x - x) * (t.x - x) + (t.z - z) * (t.z - z);
      if (r.next() < (d2 < 17 * 17 ? 0.6 : 0.12)) t.grow = t.leaf = 0;
    }
    this.events.push({ t: this.t, kind: 'drop', x, z, deaths });
    this.sweep();
  }

  // ---- One step ----

  step(): void {
    const ease = (v: number, to: number): number => (Math.abs(to - v) <= 1 ? to : v + (to > v ? 1 : -1));
    this.sun = ease(this.sun, this.rules.sun);
    this.sea = ease(this.sea, this.rules.sea);
    this.green = ease(this.green, this.rules.green);
    const mood = this.moods[(this.t / YEAR) | 0] ?? 0;
    this.mood += clamp(mood - this.mood, -0.12, 0.12);
    this.growFields();
    if (this.t % 4 === 0) this.growTrees();
    this.bin();
    for (const a of this.animals) if (!a.dead) this.live(a);
    this.rot();
    this.sweep();
    this.t++;
    if (this.t % 12 === 0) this.history.push([...this.count]);
  }

  private wet(up: number): number {
    // Low land drinks from the sea. A dry world has little of it anywhere.
    return clamp(1.12 - up * 0.07, 0.2, 1) * (0.55 + 0.45 * clamp(this.sea / 35, 0, 1));
  }

  private growFields(): void {
    const g = (0.12 + (this.green / 50) * 0.88) * GROW_GRASS;
    const water = this.water;
    const air = this.air;
    for (let k = 0; k < GRID * GRID; k++) {
      if (this.inside[k] === 0) continue;
      const up = (this.cellH[k] as number) - water;
      const T = air - (up > 0 ? up * 0.85 : 0);
      let v = this.grass[k] as number;
      if (up <= 0) v *= 0.94;
      else {
        const warm = clamp((T - 3) / 12, 0, 1) * clamp((41 - T) / 11, 0, 1);
        const room = this.wet(up);
        v += g * warm * (v + 0.05) * (1 - v / room);
        if (T < -4) v *= 0.9985;
        else if (T > 36) v *= 0.994;
      }
      this.grass[k] = clamp(v, 0, 1);
      let b = this.bugs[k] as number;
      if (up > -1.8 && up < 1.5) {
        const warm = clamp((T - 4) / 12, 0, 1) * clamp((42 - T) / 10, 0, 1);
        b += GROW_BUGS * (0.5 + this.green * 0.01) * (0.15 + 0.85 * clamp(this.sea / 30, 0, 1)) * warm * (b + 0.06) * (1 - b);
        if (T < 0) b *= 0.997;
      } else b *= 0.97;
      this.bugs[k] = clamp(b, 0, 1);
    }
  }

  private growTrees(): void {
    const r = this.rng;
    const green = this.green / 50;
    for (const t of this.trees) {
      const up = t.h - this.water;
      const T = this.temp(t.h);
      const warm = clamp((T - 2) / 12, 0, 1) * clamp((42 - T) / 9, 0, 1);
      if (t.grow <= 0) {
        if (up > 0.4 && warm > 0.2 && r.next() < 0.004 * green * warm && this.woodNear(t)) {
          t.grow = 0.06;
          t.leaf = 0.5;
        }
        continue;
      }
      if (up < 0.1) t.grow -= 0.03;
      else if (T < -9 || T > 38) t.grow -= 0.008;
      else t.grow += 0.012 * warm * (0.3 + 0.7 * green) * (t.leaf > 0.15 ? 1 : -1);
      t.leaf += GROW_LEAF * warm * (0.35 + 0.65 * green) * (1 - t.leaf);
      if (t.leaf < 0.06) t.grow -= 0.012;
      if (t.grow < 0.4) {
        // Grazers do not look where they put their feet.
        let feet = 0;
        for (const a of this.bins[this.cell(t.x, t.z)]!) if (a.sp === PUF) feet += 3; else if (a.sp === NIB) feet++;
        t.grow -= feet * 0.008;
      }
      t.grow = clamp(t.grow, 0, 1);
      t.leaf = t.grow > 0 ? clamp(t.leaf, 0, 1) : 0;
    }
  }

  private woodNear(t: Tree): boolean {
    for (const o of this.trees) {
      if (o.grow > 0.5 && (o.x - t.x) * (o.x - t.x) + (o.z - t.z) * (o.z - t.z) < 150) return true;
    }
    return false;
  }

  private bin(): void {
    for (const b of this.bins) b.length = 0;
    this.foxes.length = 0;
    for (const a of this.animals) {
      this.bins[this.cell(a.x, a.z)]!.push(a);
      if (a.sp === FOX) this.foxes.push(a);
    }
  }

  /** Nearest animal that passes the test. */
  private nearest(a: Animal, reach: number, ok: (o: Animal) => boolean): Animal | null {
    const n = Math.ceil(reach / CELL);
    const ci = clamp(((a.x + RADIUS) / CELL) | 0, 0, GRID - 1);
    const cj = clamp(((a.z + RADIUS) / CELL) | 0, 0, GRID - 1);
    let best: Animal | null = null;
    let bd = reach * reach;
    for (let j = Math.max(0, cj - n); j <= Math.min(GRID - 1, cj + n); j++) {
      for (let i = Math.max(0, ci - n); i <= Math.min(GRID - 1, ci + n); i++) {
        for (const o of this.bins[j * GRID + i]!) {
          if (o === a || o.dead) continue;
          const d = (o.x - a.x) * (o.x - a.x) + (o.z - a.z) * (o.z - a.z);
          if (d < bd && ok(o)) {
            bd = d;
            best = o;
          }
        }
      }
    }
    return best;
  }

  private comfort(sp: number, fur: number): [number, number] {
    const s = SPECIES[sp]!;
    return [s.lo - (fur - 1) * 14, s.hi - (fur - 1) * 11];
  }

  /** How much an animal wants to be at a place. */
  private likes(sp: number, x: number, z: number, fur: number, hunger: number): number {
    const h = this.h(x, z);
    const up = h - this.water;
    const k = this.cell(x, z);
    let v = 0;
    if (sp === GUL) return clamp(up, -2, 2) * 0.2;
    if (sp === GER) {
      v += (this.bugs[k] as number) * 3 * hunger;
      if (up < -2.5) v -= 3;
      if (up > 1.6) v -= (up - 1.6) * 0.7;
    } else {
      if (up < 0.15) v -= 8 - up * 2;
      if (sp === NIB || sp === PUF || (sp === FOX && this.rules.laws.nohunt)) v += (this.grass[k] as number) * 3 * hunger;
    }
    const T = this.temp(h);
    const [lo, hi] = this.comfort(sp, fur);
    if (T < lo) v -= (lo - T) * 0.35;
    if (T > hi) v -= (T - hi) * 0.35;
    return v;
  }

  private live(a: Animal): void {
    const s = SPECIES[a.sp]!;
    const r = this.rng;
    const laws = this.rules.laws;
    const huge = laws.huge ? 1.6 : 1;
    const full = FULL * a.size * huge;
    const h = this.h(a.x, a.z);
    const up = h - this.water;
    const T = this.temp(h);
    const flies = a.sp === GUL;
    a.age++;
    a.cool--;

    // Living costs energy. Being too cold, too hot or too wet costs more.
    const [lo, hi] = this.comfort(a.sp, a.fur);
    const active = a.sp === GER ? clamp((T + 2) / 16, 0.18, 1) : 1; // cold blood runs slowly
    const burn = s.burn * a.size * huge * active * clamp(0.6 + (0.4 * a.age) / (s.mature * YEAR), 0.6, 1) * (0.72 + 0.16 * a.legs + 0.12 * a.fur) * (laws.moon ? 0.86 : 1);
    a.chill *= 0.97;
    a.sweat *= 0.97;
    a.soak *= 0.97;
    let extra = 0;
    if (T < lo) {
      extra = (lo - T) * 0.14 * a.size;
      a.chill += extra;
    } else if (T > hi) {
      extra = (T - hi) * 0.16 * a.size;
      a.sweat += extra;
    }
    if (!flies && a.sp !== GER && up < -0.35) {
      a.soak += 3.2 * a.size;
      extra += 3.2 * a.size;
    }
    a.energy -= burn + extra;

    if (a.energy <= 0) {
      const base = burn * 33; // what the slow average of plain living adds up to
      const worst = Math.max(a.chill, a.sweat, a.soak);
      let cause: Cause = 'hunger';
      if (worst > base * 0.35) cause = worst === a.soak ? 'drowned' : worst === a.chill ? 'cold' : 'heat';
      this.die(a, cause, null);
      return;
    }
    if (!laws.immortal && a.age > a.life) {
      this.die(a, 'age', null);
      return;
    }

    const hungry = a.energy < full * 0.92;
    const need = 1 - a.energy / full;
    a.eating = false;
    if (a.rest > 0) {
      a.rest--;
      a.v = 0;
      a.eating = a.sp === FOX || a.sp === GUL;
    } else {
      this.act(a, s.eats, hungry, need, full, up);
    }

    // Family.
    if (
      a.cool <= 0 && a.age > s.mature * YEAR && a.energy > full * (a.sp === FOX ? 0.5 : 0.62) && warmth(this.phase) > -0.55 &&
      (a.id + this.t) % 5 === 0
    ) {
      const mate = this.nearest(a, 5, (o) => o.sp === a.sp && o.age > s.mature * YEAR && o.energy > full * 0.4);
      if (mate !== null) this.breed(a, mate, full);
      else a.cool = 0;
    }
  }

  private act(a: Animal, eats: string, hungry: boolean, need: number, full: number, up: number): void {
    const s = SPECIES[a.sp]!;
    const laws = this.rules.laws;
    const r = this.rng;
    const k = this.cell(a.x, a.z);
    const adult = a.age > s.mature * YEAR;
    const think = (a.id + this.t) % 7 === 0 || (a.dx === 0 && a.dz === 0);
    let speed = s.speed * (0.45 + 0.55 * a.legs) * (laws.moon ? 1.12 : 1);
    if (a.sp === GER && this.temp(this.h(a.x, a.z)) < 6) speed *= 0.45;
    let chase: { x: number; z: number } | null = null;

    // Something with teeth is coming.
    if (a.sp !== FOX && a.sp !== GUL && !laws.nohunt && !(a.sp === PUF && adult) && a.sp !== STI) {
      let fox: Animal | null = null;
      let fd = 6.5 * 6.5;
      for (const o of this.foxes) {
        if (o.dead || o.rest > 0) continue;
        const d2 = (o.x - a.x) * (o.x - a.x) + (o.z - a.z) * (o.z - a.z);
        if (d2 < fd) {
          fd = d2;
          fox = o;
        }
      }
      if (fox !== null) {
        const ax = a.x - fox.x;
        const az = a.z - fox.z;
        const d = Math.sqrt(ax * ax + az * az) || 1;
        this.steer(a, ax / d, az / d, speed * 1.3);
        return;
      }
    }

    if (eats === 'grass' || (a.sp === FOX && laws.nohunt)) {
      const g = this.grass[k] as number;
      // Puffalo mow what Nibblets leave standing.
      const stub = a.sp === PUF ? 0.05 : 0.1;
      if (hungry && up > 0 && g > stub + 0.03) {
        const take = Math.min(g - stub, (EAT_GRASS * full) / FULL);
        this.grass[k] = g - take;
        a.energy = Math.min(full, a.energy + (take / EAT_GRASS) * (a.sp === FOX ? SALAD : s.bite));
        a.eating = true;
        speed *= g > 0.3 ? 0.12 : 0.4;
      }
    } else if (eats === 'bugs') {
      const b = this.bugs[k] as number;
      if (hungry && b > 0.07) {
        const take = Math.min(b - 0.03, (EAT_BUGS * full) / FULL);
        this.bugs[k] = b - take;
        a.energy = Math.min(full, a.energy + (take / EAT_BUGS) * s.bite);
        a.eating = true;
        speed *= 0.25;
      }
    } else if (eats === 'leaves') {
      let best: Tree | null = null;
      let bs = 0;
      if (hungry && (think || a.eating || need > 0.12)) {
        for (const t of this.trees) {
          if (t.grow < 0.3 || t.leaf < 0.12) continue;
          const d2 = (t.x - a.x) * (t.x - a.x) + (t.z - a.z) * (t.z - a.z);
          if (d2 > s.sense * s.sense) continue;
          const score = (t.leaf * t.grow) / (6 + Math.sqrt(d2));
          if (score > bs) {
            bs = score;
            best = t;
          }
        }
      }
      if (best !== null) {
        const d2 = (best.x - a.x) * (best.x - a.x) + (best.z - a.z) * (best.z - a.z);
        if (d2 < 3.2 * 3.2) {
          const take = Math.min(best.leaf, (EAT_LEAF * full) / FULL);
          best.leaf -= take;
          a.energy = Math.min(full, a.energy + (take / EAT_LEAF) * s.bite);
          a.eating = true;
          a.v = 0;
          const d = Math.sqrt(d2) || 1;
          a.dx = (best.x - a.x) / d;
          a.dz = (best.z - a.z) / d;
          return;
        }
        chase = best;
      }
    } else if (eats === 'carrion') {
      let best: Carcass | null = null;
      let bd = s.sense * s.sense;
      for (const c of this.carcasses) {
        if (c.meat < 2) continue;
        const d2 = (c.x - a.x) * (c.x - a.x) + (c.z - a.z) * (c.z - a.z);
        if (d2 < bd) {
          bd = d2;
          best = c;
        }
      }
      if (best !== null && need > 0.1) {
        if (bd < 1.6) {
          const take = Math.min(best.meat, s.bite * 1.0);
          best.meat -= take;
          a.energy = Math.min(full, a.energy + take);
          a.eating = true;
          a.v = 0;
          return;
        }
        chase = best;
      }
    }

    // A fed fox with nobody around goes looking for company first.
    const courting = a.sp === FOX && adult && a.cool <= 0 && need < 0.5;
    if (a.sp === FOX && !laws.nohunt && need > 0.26 && !(courting && this.foxes.length > 1)) {
      const prey = this.nearest(a, s.sense, (o) => this.huntable(o));
      if (prey !== null) {
        const px = prey.x - a.x;
        const pz = prey.z - a.z;
        const d = Math.sqrt(px * px + pz * pz) || 1;
        if (d < 1.7) {
          this.pounce(a, prey, full);
          return;
        }
        this.steer(a, px / d, pz / d, speed * (d < 8 ? 1.45 : 1));
        return;
      }
    }

    // Lonely adults look for company, so that a small population still has a chance.
    if (chase === null && (think || courting) && adult && a.cool < 12 && need < (courting ? 0.5 : 0.4)) {
      const mate = this.nearest(a, courting ? 45 : 24, (o) => o.sp === a.sp && o.age > s.mature * YEAR);
      if (mate !== null) {
        const d2 = (mate.x - a.x) * (mate.x - a.x) + (mate.z - a.z) * (mate.z - a.z);
        if (d2 > 9) chase = mate;
      }
    }

    if (chase !== null) {
      const px = chase.x - a.x;
      const pz = chase.z - a.z;
      const d = Math.sqrt(px * px + pz * pz) || 1;
      if (think || a.sp === GUL || a.sp === STI) this.steer(a, px / d, pz / d, speed);
      else this.steer(a, a.dx, a.dz, speed);
      return;
    }

    if (think) {
      // Look at a few places and go to the nicest one.
      let bx = 0;
      let bz = 0;
      let best = this.likes(a.sp, a.x, a.z, a.fur, 0.4 + need) + 0.15;
      const reach = s.sense * (r.chance(0.2) ? 1.6 : 0.6);
      for (let i = 0; i < 5; i++) {
        const ox = r.range(-1, 1);
        const oz = r.range(-1, 1);
        const x = a.x + ox * reach;
        const z = a.z + oz * reach;
        if (x * x + z * z > SHORE * SHORE) continue;
        const v = this.likes(a.sp, x, z, a.fur, 0.4 + need) + r.next() * (a.sp === GUL || a.sp === FOX ? 2.2 : 0.9);
        if (v > best) {
          best = v;
          bx = ox;
          bz = oz;
        }
      }
      const d = Math.sqrt(bx * bx + bz * bz);
      if (d > 0) {
        this.steer(a, bx / d, bz / d, speed);
        return;
      }
      if (a.sp !== GUL) speed *= 0.1;
    }
    this.steer(a, a.dx, a.dz, speed);
  }

  private huntable(o: Animal): boolean {
    if (this.h(o.x, o.z) < this.water) return false; // no wet paws
    if (o.sp === NIB || o.sp === GER) return true;
    return o.sp === PUF && o.age < SPECIES[PUF]!.mature * YEAR;
  }

  private pounce(a: Animal, prey: Animal, full: number): void {
    const r = this.rng;
    const cover = (this.grass[this.cell(prey.x, prey.z)] as number) > 0.42 ? 0.45 : 1;
    const p = clamp((0.5 * cover * a.size * (0.5 + 0.5 * a.legs)) / (0.5 + 0.5 * prey.legs), 0.08, 0.85);
    if (r.next() < p * (this.rules.laws.moon ? 0.5 : 1)) {
      const meat = 74 * this.bulk(prey);
      this.die(prey, 'eaten', a);
      a.energy = Math.min(full, a.energy + meat * 0.85);
      const c = this.carcasses[this.carcasses.length - 1];
      if (c !== undefined) c.meat = meat * 0.3;
      a.rest = 26;
    } else a.rest = 7;
    a.v = 0;
  }

  private steer(a: Animal, dx: number, dz: number, speed: number): void {
    // Turn, do not snap.
    let nx = a.dx * 0.55 + dx * 0.45;
    let nz = a.dz * 0.55 + dz * 0.45;
    let l = Math.sqrt(nx * nx + nz * nz);
    if (l < 0.05) {
      nx = dx;
      nz = dz;
      l = Math.sqrt(nx * nx + nz * nz) || 1;
    }
    nx /= l;
    nz /= l;
    let x = a.x + nx * speed;
    let z = a.z + nz * speed;
    const wading = a.sp !== GUL && a.sp !== GER;
    if (x * x + z * z > SHORE * SHORE || (wading && this.h(x, z) < this.water && this.h(a.x, a.z) >= this.water)) {
      // Turn round at the water and at the glass.
      nx = -nx * 0.8 + nz * 0.6;
      nz = -nz * 0.8 - nx * 0.6;
      l = Math.sqrt(nx * nx + nz * nz) || 1;
      nx /= l;
      nz /= l;
      x = a.x;
      z = a.z;
      speed = 0;
    }
    a.dx = nx;
    a.dz = nz;
    a.x = x;
    a.z = z;
    a.v = speed;
  }

  private breed(a: Animal, mate: Animal, full: number): void {
    const s = SPECIES[a.sp]!;
    const r = this.rng;
    const litter = s.litter + (this.rules.laws.triplets ? 2 : 0);
    // Children are paid for from the parent's own stomach.
    const each = Math.min((a.energy - full * 0.22) / litter, full * 0.3);
    for (let i = 0; i < litter; i++) {
      if ((this.count[a.sp] as number) + this.newborn.length >= CAP) {
        this.capHits++;
        break;
      }
      const mix = (p: number, q: number): number => (p + (q - p) * r.next()) * (1 + r.bell() * 0.16);
      const b = this.make(
        a.sp, a.x + r.range(-0.8, 0.8), a.z + r.range(-0.8, 0.8), mix(a.size, mate.size), mix(a.fur, mate.fur),
        mix(a.legs, mate.legs),
      );
      b.energy = each * 1.25;
      b.cool = 10;
      this.newborn.push(b);
      a.energy -= each;
    }
    // The more of them there are, the less romantic it gets.
    const crowd = (this.count[a.sp] as number) / s.room;
    a.cool = s.rest * (0.8 + 0.4 * r.next()) * (1 + crowd * crowd);
    mate.cool = Math.max(mate.cool, s.rest * 0.35);
  }

  private die(a: Animal, cause: Cause, by: Animal | null): void {
    if (a.dead) return;
    a.dead = true;
    const f = this.fates[a.sp]!;
    f.deaths[cause]++;
    const left = (this.count[a.sp] as number) - 1;
    this.count[a.sp] = left;
    // The starved are thin.
    const lean = cause === 'hunger' ? 0.22 : cause === 'cold' || cause === 'heat' ? 0.5 : 0.8;
    this.carcasses.push({ x: a.x, z: a.z, meat: 74 * this.bulk(a) * lean, age: 0, sp: a.sp });
    if (left === 0 && !this.newborn.some((b) => b.sp === a.sp)) {
      f.extinctAt = this.t;
      f.cause = cause;
      f.who = nameOf(a.id);
      f.by = by === null ? null : nameOf(by.id);
      this.events.push({ t: this.t, kind: 'extinct', sp: a.sp, cause, who: f.who, by: f.by });
    }
  }

  private rot(): void {
    for (const c of this.carcasses) {
      c.age++;
      c.meat -= 0.12;
      const k = this.cell(c.x, c.z);
      // What nobody eats feeds the bugs, and the grass.
      if (c.age % 8 === 0) {
        this.bugs[k] = clamp((this.bugs[k] as number) + 0.02, 0, 1);
        if ((this.grass[k] as number) > 0) this.grass[k] = clamp((this.grass[k] as number) + 0.01, 0, 1);
      }
    }
    this.carcasses = this.carcasses.filter((c) => c.meat > 0.5 && c.age < 260);
  }

  private sweep(): void {
    for (const b of this.newborn) {
      const f = this.fates[b.sp]!;
      f.born++;
      this.count[b.sp] = (this.count[b.sp] as number) + 1;
      this.animals.push(b);
    }
    this.newborn = [];
    this.animals = this.animals.filter((a) => !a.dead);
    for (const f of this.fates) {
      const n = this.count[f.sp] as number;
      if (n === 1 && f.alive !== 1) {
        const last = this.animals.find((a) => a.sp === f.sp);
        if (last !== undefined) this.events.push({ t: this.t, kind: 'last', sp: f.sp, who: nameOf(last.id), id: last.id });
      }
      if (n > 0 && this.t % 24 === 0) f.last = this.genes(f.sp);
      f.alive = n;
      if (n > f.peak) f.peak = n;
    }
  }

  /** Fingerprint of everything that moves. */
  hash(): number {
    let h = 2166136261;
    const add = (v: number): void => {
      h = Math.imul(h ^ (Math.round(v * 1024) | 0), 16777619);
    };
    add(this.t);
    for (const a of this.animals) {
      add(a.id);
      add(a.x);
      add(a.z);
      add(a.energy);
    }
    for (const g of this.grass) add(g);
    for (const t of this.trees) add(t.grow + t.leaf);
    return h >>> 0;
  }
}

/** Runs a whole setup, changes included. */
export function play(setup: Setup, until = END): Sim {
  const sim = new Sim(setup.seed, setup.rules);
  let j = 0;
  while (sim.t < until) {
    while (j < setup.journal.length && setup.journal[j]!.t <= sim.t) sim.apply(setup.journal[j++]!);
    sim.step();
  }
  return sim;
}
