// The island as a map, for browsers without WebGL. Same world, fewer dimensions.
import { SPECIES, YEAR, YEARS } from '../rules.ts';
import { FIELD, RADIUS, type Sim } from '../sim.ts';
import type { View } from './api.ts';

const FACES = ['🐇', '🐃', '🦒', '🐸', '🦊', '🕊️'];
const MAP = 120;

export class FlatView implements View {
  readonly kind = 'flat';
  followed: number | null = null;
  haunted = false;
  onLost = (): void => {};
  onPick: (id: number | null) => void = () => {};
  private readonly c: CanvasRenderingContext2D;
  private readonly map = document.createElement('canvas');
  private left = 0;
  private bottom = 0;
  private top = 0;
  private sim: Sim | null = null;
  private crackAt: { x: number; z: number } | null = null;
  private at: { x: number; y: number } | null = null;
  private clock = 0;
  private painted: Sim | null = null;
  private paint = '';

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.c = canvas.getContext('2d')!;
    this.map.width = this.map.height = MAP;
    canvas.addEventListener('click', (e) => {
      const { x, y, s } = this.box();
      let best: number | null = null;
      let near = 24;
      for (const a of this.sim?.animals ?? []) {
        const d = Math.hypot(x + a.x * s - e.clientX, y + a.z * s - e.clientY);
        if (d < near) {
          near = d;
          best = a.id;
        }
      }
      this.onPick(best);
    });
  }

  private box(): { x: number; y: number; s: number } {
    const top = this.top;
    const w = this.canvas.clientWidth - this.left;
    const h = this.canvas.clientHeight - this.bottom - top;
    return { x: this.left + w / 2, y: top + h / 2, s: Math.max(0.5, Math.min(w, h) / 2 / 64) };
  }

  portraits(): string[] {
    return SPECIES.map((s, i) => {
      const c = document.createElement('canvas');
      c.width = c.height = 120;
      const g = c.getContext('2d')!;
      g.fillStyle = s.color;
      g.fillRect(0, 0, 120, 120);
      g.font = '70px serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(FACES[i]!, 60, 66);
      return c.toDataURL();
    });
  }

  load(sim: Sim): void {
    this.sim = sim;
    this.crackAt = null;
    this.followed = null;
  }

  open(): void {}
  resize(): void {
    const r = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = this.canvas.clientWidth * r;
    this.canvas.height = this.canvas.clientHeight * r;
  }

  inset(left: number, bottom: number, top = 0): void {
    this.left = left;
    this.bottom = bottom;
    this.top = top;
  }

  frame(sim: Sim, _dt: number, _steps: number, share: number, clock?: number): void {
    this.sim = sim;
    this.clock = clock ?? sim.t + share;
    const r = this.canvas.width / Math.max(1, this.canvas.clientWidth);
    this.c.setTransform(r, 0, 0, r, 0, 0);
    this.draw(this.c, this.canvas.clientWidth, this.canvas.clientHeight, this.box());
    if (this.followed !== null) {
      const a = sim.animals.find((o) => o.id === this.followed);
      const b = this.box();
      if (a === undefined) {
        this.followed = null;
        this.onLost();
      }
      this.at = a === undefined ? null : { x: b.x + a.x * b.s, y: b.y + a.z * b.s - 12 };
    }
  }

  /** The ground changes slowly, so it is repainted a few times a second at most. That is what keeps old phones cool. */
  private ground(sim: Sim): void {
    const paint = `${Math.floor(sim.t / 6)} ${sim.water.toFixed(1)} ${Math.round(sim.air)}`;
    if (sim === this.painted && paint === this.paint) return;
    this.painted = sim;
    this.paint = paint;
    const m = this.map.getContext('2d')!;
    const img = m.createImageData(MAP, MAP);
    for (let j = 0; j < MAP; j++) {
      for (let i = 0; i < MAP; i++) {
        const x = ((i + 0.5) / MAP) * 2 * RADIUS - RADIUS;
        const z = ((j + 0.5) / MAP) * 2 * RADIUS - RADIUS;
        const up = sim.h(x, z) - sim.water;
        const cold = sim.temp(sim.h(x, z)) < 0;
        const g = sim.grass[Math.floor((j / MAP) * FIELD) * FIELD + Math.floor((i / MAP) * FIELD)]!;
        const p = up < 0 ? (cold ? [200, 224, 236] : up > -1.4 ? [70, 170, 165] : [22, 96, 112])
          : cold ? [236, 241, 248] : up < 0.7 ? [221, 197, 146] : up > 8 ? [122, 113, 106] : [150 - g * 70, 128 + g * 25, 78 - g * 25];
        img.data.set([p[0]!, p[1]!, p[2]!, 255], (j * MAP + i) * 4);
      }
    }
    m.putImageData(img, 0, 0);
  }

  private draw(c: CanvasRenderingContext2D, w: number, h: number, b: { x: number; y: number; s: number }): void {
    const sim = this.sim;
    if (sim === null) return;
    c.fillStyle = '#2b1810';
    c.fillRect(0, 0, w, h);
    this.ground(sim);
    const R = RADIUS * b.s;
    c.save();
    c.fillStyle = '#c79a4b';
    c.beginPath();
    c.arc(b.x, b.y, 63 * b.s, 0, 7);
    c.fill();
    c.fillStyle = '#f3ead7';
    c.beginPath();
    c.arc(b.x, b.y, 60 * b.s, 0, 7);
    c.fill();
    c.fillStyle = '#1d1a16';
    c.font = `${5.4 * b.s}px Georgia, serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => {
      const a = (i / 12) * Math.PI * 2;
      c.fillText(n, b.x + Math.sin(a) * 55 * b.s, b.y - Math.cos(a) * 55 * b.s);
    });
    c.beginPath();
    c.arc(b.x, b.y, R, 0, 7);
    c.clip();
    c.drawImage(this.map, b.x - R, b.y - R, 2 * R, 2 * R);
    for (const t of sim.trees) {
      if (t.grow < 0.05) continue;
      c.fillStyle = t.leaf > 0.2 ? '#2f5c2a' : '#6b4a33';
      c.beginPath();
      c.arc(b.x + t.x * b.s, b.y + t.z * b.s, (0.6 + t.grow) * b.s, 0, 7);
      c.fill();
    }
    for (const a of sim.animals) {
      const size = sim.bulk(a) * b.s * 1.15;
      c.fillStyle = SPECIES[a.sp]!.color;
      c.strokeStyle = a.id === this.followed ? '#fff' : '#1d1a16';
      c.lineWidth = a.id === this.followed ? 3 : 1;
      c.beginPath();
      c.arc(b.x + a.x * b.s, b.y + a.z * b.s, size, 0, 7);
      c.fill();
      c.stroke();
    }
    c.restore();
    const hand = (turn: number, length: number, width: number): void => {
      const a = turn * Math.PI * 2;
      c.strokeStyle = '#223a5e';
      c.lineWidth = width * b.s;
      c.beginPath();
      c.moveTo(b.x, b.y);
      c.lineTo(b.x + Math.sin(a) * length * b.s, b.y - Math.cos(a) * length * b.s);
      c.stroke();
    };
    hand(this.clock / (YEAR * YEARS), 42, 1.4);
    hand((this.clock % YEAR) / YEAR, 57, 0.8);
    if (this.crackAt !== null) {
      c.strokeStyle = 'rgba(255,255,255,.85)';
      c.lineWidth = 1.2;
      for (let i = 0; i < 11; i++) {
        c.beginPath();
        c.moveTo(b.x + this.crackAt.x * b.s, b.y + this.crackAt.z * b.s);
        const l = 12 + ((i * 7) % 5) * 7;
        c.lineTo(b.x + (this.crackAt.x + Math.sin(i * 0.57 + 0.3) * l) * b.s, b.y + (this.crackAt.z + Math.cos(i * 0.57 + 0.3) * l) * b.s);
        c.stroke();
      }
    }
  }

  follow(id: number | null): void {
    this.followed = id;
  }

  tag(): { x: number; y: number } | null {
    return this.followed === null ? null : this.at;
  }

  wind(): void {}
  drop(onHit: () => void): void {
    onHit();
  }

  crack(x: number, z: number): void {
    this.crackAt = { x, z };
  }

  engrave(): void {}
  lid(): void {}
  turn(): void {}
  lean(): void {}

  shot(w: number, h: number): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    this.draw(out.getContext('2d')!, w, h, { x: w * 0.64, y: h / 2, s: h / 2 / 66 });
    return out;
  }

  dispose(): void {}
}
