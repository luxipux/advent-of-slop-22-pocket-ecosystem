// Six species built from balls and cones. They walk, hop, flap, chew and lie down in the vertex shader.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Group, InstancedBufferAttribute, InstancedMesh,
  Matrix4, MeshDepthMaterial, MeshStandardMaterial, Object3D, RGBADepthPacking, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { FOX, GER, GUL, NIB, PUF, SPECIES, STI, YEAR } from '../rules.ts';
import type { Animal, Sim } from '../sim.ts';
import { patch } from './shared.ts';

const BODY = 0, LEG = 1, HEAD = 2, TAIL = 3, WING = 4;
const ROOM = 320;

/** How big an average adult looks on the island. */
export const SCALE = [1.55, 1.45, 1.2, 1.55, 1.6, 1.5];
/** Rough height of the eyes, for the camera. */
export const EYE = [1.1, 1.6, 4.6, 0.9, 1.2, 1];

type V3 = [number, number, number];
interface Opt {
  part?: number;
  pivot?: V3;
  phase?: number;
  rot?: V3;
  /** Length of the hair. */
  hair?: number;
  /** Second colour, for the lower side. */
  belly?: string;
}

class Kit {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly part: number[] = [];
  private readonly pivot: number[] = [];
  private readonly fur: number[] = [];
  private readonly index: number[] = [];

  constructor(private readonly shells: number) {}

  add(g: BufferGeometry, at: V3, scale: V3, color: string, o: Opt = {}): this {
    const m = new Object3D();
    m.position.set(...at);
    m.scale.set(...scale);
    if (o.rot) m.rotation.set(...o.rot);
    m.updateMatrix();
    const nm = new Matrix4().copy(m.matrix).invert().transpose();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const c = new Color(color);
    const b = new Color(o.belly ?? color);
    const layers = o.hair ? this.shells : 0;
    for (let s = 0; s <= layers; s++) {
      const start = this.pos.length / 3;
      for (let i = 0; i < p.count; i++) {
        const v = new Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrix);
        const q = new Vector3().fromBufferAttribute(n, i).transformDirection(nm);
        const k = Math.min(1, Math.max(0, 0.5 - q.y * 1.4));
        this.pos.push(v.x, v.y, v.z);
        this.nor.push(q.x, q.y, q.z);
        this.col.push(c.r + (b.r - c.r) * k, c.g + (b.g - c.g) * k, c.b + (b.b - c.b) * k);
        this.part.push(o.part ?? BODY, o.phase ?? 0);
        this.pivot.push(...(o.pivot ?? [0, 0, 0]));
        this.fur.push(layers ? s / layers : 0, o.hair ?? 0);
      }
      const idx = g.getIndex()!;
      for (let i = 0; i < idx.count; i++) this.index.push(start + idx.getX(i));
    }
    return this;
  }

  ball(at: V3, r: V3 | number, color: string, o: Opt = {}, detail = 14): this {
    return this.add(new SphereGeometry(1, detail, Math.ceil(detail * 0.7)), at, typeof r === 'number' ? [r, r, r] : r, color, o);
  }

  /** A round leg from the hip to the ground, with a foot. */
  leg(x: number, z: number, hip: number, r: number, color: string, foot: string, phase: number): this {
    const o: Opt = { part: LEG, pivot: [x, hip, z], phase };
    this.add(new CylinderGeometry(1, 0.72, 1, 8), [x, hip / 2 + 0.04, z], [r, hip * 0.95, r], color, o);
    return this.ball([x, r * 0.6, z + r * 0.45], [r * 1.05, r * 0.65, r * 1.45], foot, o, 8);
  }

  eyes(x: number, y: number, z: number, r: number, o: Opt, look = 0.35): this {
    for (const s of [-1, 1]) {
      this.ball([x * s, y, z], r, '#fffdf6', o, 10);
      this.ball([x * s + s * r * look * 0.5, y + r * 0.05, z + r * 0.62], r * 0.56, '#15110f', o, 8);
      this.ball([x * s + s * r * 0.3, y + r * 0.34, z + r * 1.06], r * 0.15, '#ffffff', o, 6);
    }
    return this;
  }

  done(): BufferGeometry {
    const g = new BufferGeometry();
    const f = (a: number[], n: number): BufferAttribute => new BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.pos, 3));
    g.setAttribute('normal', f(this.nor, 3));
    g.setAttribute('color', f(this.col, 3));
    g.setAttribute('aPart', f(this.part, 2));
    g.setAttribute('aPivot', f(this.pivot, 3));
    g.setAttribute('aFur', f(this.fur, 2));
    g.setIndex(this.index);
    return g;
  }
}

const cone = (): BufferGeometry => new ConeGeometry(1, 1, 10);

function nibblet(k: Kit): Kit {
  const head: Opt = { part: HEAD, pivot: [0, 0.72, 0.45] };
  k.ball([0, 0.6, -0.05], [0.5, 0.46, 0.66], '#e9c9a0', { hair: 0.1, belly: '#fff3e0' }, 18);
  k.ball([0, 0.86, 0.62], [0.41, 0.38, 0.4], '#efd3ad', { ...head, hair: 0.07, belly: '#fff6e8' }, 16);
  for (const s of [-1, 1]) {
    k.ball([0.19 * s, 1.32, 0.48], [0.12, 0.36, 0.07], '#e3bd90', { ...head, rot: [-0.3, 0, -0.22 * s] }, 10);
    k.ball([0.19 * s, 1.32, 0.53], [0.07, 0.27, 0.05], '#f3a6a0', { ...head, rot: [-0.3, 0, -0.22 * s] }, 8);
    k.ball([0.2 * s, 0.76, 0.84], [0.17, 0.14, 0.14], '#fff6e8', head, 10);
  }
  k.eyes(0.21, 0.96, 0.9, 0.105, head, 0.1);
  k.ball([0, 0.84, 1.02], [0.055, 0.045, 0.045], '#e2727a', head, 8);
  k.add(new BoxGeometry(1, 1, 1), [0, 0.68, 0.99], [0.09, 0.1, 0.03], '#ffffff', head);
  k.ball([0, 0.68, -0.72], 0.18, '#fff8ec', { part: TAIL, pivot: [0, 0.6, -0.6], hair: 0.08 }, 10);
  for (const [x, z, p] of [[0.26, 0.34, 0], [-0.26, 0.34, 0.5], [0.28, -0.36, 3.1], [-0.28, -0.36, 3.6]] as const) {
    k.leg(x, z, 0.34, 0.11, '#e2bd90', '#fff0dc', p);
  }
  return k;
}

function puffalo(k: Kit): Kit {
  const head: Opt = { part: HEAD, pivot: [0, 1.25, 0.85] };
  k.ball([0, 1.42, -0.1], [0.98, 0.86, 1.18], '#7c4a9e', { hair: 0.36, belly: '#5d3480' }, 24);
  k.ball([0, 1.16, 1.12], [0.42, 0.44, 0.42], '#4b2b5e', head, 14);
  k.ball([0, 1.5, 1.0], [0.42, 0.24, 0.36], '#9a63bb', { ...head, hair: 0.26 }, 14);
  k.ball([0, 0.98, 1.44], [0.27, 0.2, 0.2], '#d9b3c9', head, 12);
  for (const s of [-1, 1]) {
    k.ball([0.1 * s, 1.0, 1.62], [0.045, 0.055, 0.03], '#3a2147', head, 6);
    k.add(new TorusGeometry(0.34, 0.085, 8, 12, 2.4), [0.52 * s, 1.52, 1.06], [1, 1, 1], '#f2e3c4', { ...head, rot: [0.1, s > 0 ? 0 : Math.PI, -0.75] });
  }
  k.eyes(0.25, 1.26, 1.42, 0.1, head, 0.1);
  k.ball([0, 1.3, -1.3], [0.09, 0.3, 0.09], '#5d3480', { part: TAIL, pivot: [0, 1.5, -1.25], hair: 0.12 }, 8);
  for (const [x, z, p] of [[0.46, 0.55, 0], [-0.46, 0.55, 3.14], [0.46, -0.65, 3.14], [-0.46, -0.65, 0]] as const) {
    k.leg(x, z, 0.72, 0.21, '#4b2b5e', '#2c1a38', p);
  }
  return k;
}

function stiltneck(k: Kit): Kit {
  const head: Opt = { part: HEAD, pivot: [0, 2.5, 0.55] };
  k.ball([0, 2.42, -0.1], [0.5, 0.47, 0.88], '#f0a328', { belly: '#ffe3ac' }, 18);
  // The neck, a stack of slowly shrinking balls.
  for (let i = 0; i <= 9; i++) {
    const f = i / 9;
    const r = 0.3 - f * 0.13;
    k.ball([0, 2.62 + f * 2.35, 0.58 + f * 0.62], [r, 0.24, r], i % 3 === 1 ? '#c9751a' : '#f2ab35', head, 10);
    if (i > 0) k.ball([0, 2.72 + f * 2.35, 0.36 + f * 0.62], [0.06, 0.17, 0.12], '#7b3f17', head, 6);
  }
  k.ball([0, 5.12, 1.36], [0.25, 0.23, 0.36], '#f2ab35', head, 14);
  k.ball([0, 5.03, 1.68], [0.18, 0.14, 0.19], '#ffe3ac', head, 12);
  for (const s of [-1, 1]) {
    k.add(new CylinderGeometry(1, 1, 1, 6), [0.1 * s, 5.42, 1.2], [0.028, 0.26, 0.028], '#c9751a', head);
    k.ball([0.1 * s, 5.56, 1.2], 0.065, '#7b3f17', head, 8);
    k.ball([0.33 * s, 5.18, 1.14], [0.18, 0.08, 0.06], '#f0a328', { ...head, rot: [0, 0, 0.4 * s] }, 8);
    for (const [y, z, r] of [[2.55, 0.35, 0.19], [2.5, -0.12, 0.23], [2.35, -0.55, 0.19], [2.2, 0.15, 0.15]] as const) {
      k.ball([0.4 * s, y, z], [0.12, r, r], '#c06a17', {}, 8);
    }
  }
  k.eyes(0.19, 5.2, 1.5, 0.095, head, 0.8);
  k.ball([0, 2.2, -1.02], [0.05, 0.36, 0.05], '#c9751a', { part: TAIL, pivot: [0, 2.5, -0.95] }, 6);
  k.ball([0, 1.86, -1.04], [0.09, 0.13, 0.09], '#7b3f17', { part: TAIL, pivot: [0, 2.5, -0.95] }, 8);
  for (const [x, z, p] of [[0.27, 0.42, 0], [-0.27, 0.42, 3.14], [0.27, -0.6, 3.6], [-0.27, -0.6, 0.5]] as const) {
    k.leg(x, z, 2.2, 0.115, '#f2ab35', '#5b3115', p);
  }
  return k;
}

function gerald(k: Kit): Kit {
  const head: Opt = { part: HEAD, pivot: [0, 0.5, 0.1] };
  k.ball([0, 0.5, -0.12], [0.72, 0.42, 0.78], '#2a9a92', { belly: '#cfe9b8' }, 18);
  k.ball([0, 0.58, 0.42], [0.62, 0.34, 0.5], '#34b0a5', { ...head, belly: '#d8efc0' }, 16);
  // A mouth that has given up.
  k.add(new TorusGeometry(0.4, 0.028, 6, 16, 2.2), [0, 0.28, 0.82], [1, 0.62, 0.8], '#0f4a4a', { ...head, rot: [-0.25, 0, 0.47] });
  for (const s of [-1, 1]) {
    k.ball([0.33 * s, 0.94, 0.5], 0.225, '#f7f1cf', head, 12);
    k.ball([0.34 * s, 0.93, 0.69], [0.13, 0.075, 0.06], '#14110d', head, 10);
    // Heavy eyelids.
    k.add(new SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.46), [0.33 * s, 0.95, 0.5], [0.245, 0.24, 0.245], '#23847f', { ...head, rot: [0.18, 0, -0.16 * s] });
    k.ball([0.62 * s, 0.3, -0.42], [0.26, 0.22, 0.42], '#2a9a92', { part: LEG, pivot: [0.6 * s, 0.4, -0.5], phase: 0 }, 10);
    k.ball([0.74 * s, 0.07, -0.18], [0.17, 0.06, 0.3], '#1f7772', { part: LEG, pivot: [0.6 * s, 0.4, -0.5], phase: 0 }, 8);
    k.leg(0.5 * s, 0.42, 0.34, 0.1, '#2a9a92', '#1f7772', 3.14);
  }
  for (const [x, y, z, r] of [[0.3, 0.84, -0.3, 0.09], [-0.22, 0.88, -0.12, 0.07], [0.05, 0.85, -0.5, 0.1], [-0.42, 0.75, -0.45, 0.08]] as const) {
    k.ball([x, y, z], [r, r * 0.6, r], '#1d6f6b', {}, 8);
  }
  return k;
}

function fox(k: Kit): Kit {
  const head: Opt = { part: HEAD, pivot: [0, 1.0, 0.6] };
  const orange = '#d9481f';
  k.ball([0, 0.88, -0.05], [0.38, 0.38, 0.82], orange, { hair: 0.09, belly: '#fbe9d4' }, 18);
  k.ball([0, 0.92, 0.6], [0.3, 0.34, 0.26], '#fbe9d4', { hair: 0.14 }, 12);
  k.ball([0, 1.22, 0.86], [0.38, 0.33, 0.34], orange, { ...head, hair: 0.06, belly: '#fff0de' }, 16);
  k.add(cone(), [0, 1.12, 1.3], [0.17, 0.52, 0.15], '#fbe9d4', { ...head, rot: [Math.PI / 2 + 0.06, 0, 0] });
  k.ball([0, 1.13, 1.55], [0.07, 0.06, 0.06], '#1a1412', head, 8);
  for (const s of [-1, 1]) {
    k.add(cone(), [0.24 * s, 1.62, 0.78], [0.15, 0.42, 0.09], orange, { ...head, rot: [-0.08, 0, -0.2 * s] });
    k.add(cone(), [0.275 * s, 1.76, 0.775], [0.078, 0.18, 0.06], '#241713', { ...head, rot: [-0.08, 0, -0.2 * s] });
    k.ball([0.3 * s, 1.08, 0.98], [0.15, 0.13, 0.17], '#fff0de', { ...head, hair: 0.09 }, 10);
    // The grumble.
    k.add(new BoxGeometry(1, 1, 1), [0.155 * s, 1.41, 1.14], [0.21, 0.055, 0.07], '#241713', { ...head, rot: [0.2, 0, 0.42 * s] });
  }
  k.eyes(0.15, 1.3, 1.12, 0.088, head, -0.25);
  const tail: Opt = { part: TAIL, pivot: [0, 0.95, -0.75] };
  for (let i = 0; i < 6; i++) {
    const f = i / 5;
    const r = 0.13 + Math.sin(f * 2.7) * 0.15;
    k.ball([0, 0.95 + f * 0.32, -0.85 - f * 0.95], [r, r, 0.22], i > 3 ? '#fff4e6' : orange, { ...tail, hair: 0.13 }, 10);
  }
  for (const [x, z, p] of [[0.2, 0.5, 0], [-0.2, 0.5, 3.14], [0.2, -0.55, 3.14], [-0.2, -0.55, 0]] as const) {
    k.leg(x, z, 0.7, 0.095, '#5a2415', '#241713', p);
  }
  return k;
}

function gullible(k: Kit): Kit {
  const head: Opt = { part: HEAD, pivot: [0, 0.8, 0.4] };
  k.ball([0, 0.62, -0.05], [0.33, 0.31, 0.66], '#f4f6f8', { belly: '#ffffff' }, 16);
  k.ball([0, 1.02, 0.56], [0.27, 0.27, 0.28], '#ffffff', head, 14);
  k.ball([0, 0.82, 0.44], [0.2, 0.26, 0.2], '#ffffff', head, 10);
  k.add(cone(), [0, 0.96, 1.0], [0.1, 0.5, 0.09], '#f3a81c', { ...head, rot: [Math.PI / 2 + 0.12, 0, 0] });
  k.ball([0, 0.89, 1.12], [0.05, 0.05, 0.08], '#d1451b', head, 8);
  // Two big eyes that do not agree.
  for (const s of [-1, 1]) {
    k.ball([0.15 * s, 1.16, 0.72], 0.135, '#fffdf6', head, 12);
    k.ball([0.15 * s - 0.05, 1.16 + 0.045 * s, 0.835], 0.052, '#15110f', head, 8);
    const w: Opt = { part: WING, pivot: [0.25 * s, 0.76, 0], phase: s };
    k.ball([0.72 * s, 0.77, 0.0], [0.56, 0.055, 0.34], '#aab6c2', { ...w, belly: '#eef2f5' }, 12);
    k.ball([1.36 * s, 0.77, -0.1], [0.5, 0.045, 0.24], '#93a1af', { ...w, belly: '#dfe6ec' }, 12);
    k.ball([1.86 * s, 0.77, -0.2], [0.26, 0.04, 0.13], '#22262b', w, 10);
    k.leg(0.13 * s, -0.05, 0.38, 0.035, '#f08a24', '#f08a24', s > 0 ? 0 : 3.14);
  }
  k.ball([0, 0.62, -0.78], [0.2, 0.05, 0.28], '#e6ebef', { part: TAIL, pivot: [0, 0.62, -0.6] }, 10);
  return k;
}

const BUILD = [nibblet, puffalo, stiltneck, gerald, fox, gullible];
// leg length, how far the head goes when eating, hop height, turn of a step
const TRAITS: [number, number, number, number][] = [
  [0.34, 0.75, 0.42, 5.2], [0.72, 0.6, 0.04, 3.0], [2.2, -0.12, 0.05, 1.7], [0.34, 0.35, 0.75, 4.2], [0.7, 0.75, 0.07, 3.6], [0.38, 0.95, 0, 3],
];

const VERTEX_HEAD = /* glsl */ `
attribute vec2 aPart; attribute vec3 aPivot; attribute vec2 aFur;
attribute vec4 iAnim; attribute vec4 iGene;
uniform vec4 uTrait; uniform float uSpecies;
varying vec3 vHair; varying vec2 vFur; varying float vGrey;
vec3 rotX(vec3 v, float a){ float s = sin(a), c = cos(a); return vec3(v.x, c*v.y - s*v.z, s*v.y + c*v.z); }
vec3 rotY(vec3 v, float a){ float s = sin(a), c = cos(a); return vec3(c*v.x + s*v.z, v.y, c*v.z - s*v.x); }
vec3 rotZ(vec3 v, float a){ float s = sin(a), c = cos(a); return vec3(c*v.x - s*v.y, s*v.x + c*v.y, v.z); }
`;
// iAnim: step phase, gait 0..1, eating 0..1, resting 0..1. iGene: fur, legs, childhood 0..1, own number (negative when dead).
const VERTEX = /* glsl */ `
{ float id = abs(iGene.w); float alive = step(0., iGene.w);
  float L = iGene.y; float part = aPart.x; float walk = iAnim.x; float gait = iAnim.y; float eat = iAnim.z; float rest = iAnim.w;
  vHair = position; vFur = aFur; vGrey = 1. - alive;
  float len = aFur.y * aFur.x * iGene.x * iGene.x;
  transformed += objectNormal * len; transformed.y -= aFur.x * aFur.x * aFur.y * .32 * iGene.x;
  vec3 p = transformed; vec3 n = objectNormal;
  float breathe = sin(uTime * 2.1 + id * 1.7) * alive;
  if (part < .5) { p.xy *= 1. + breathe * .012; }
  else if (part < 1.5) {
    float a = sin(walk + aPart.y) * .75 * gait;
    p = aPivot + rotX(p - aPivot, a); n = rotX(n, a);
    p.y *= L * (1. - .72 * rest);
  } else if (part < 2.5) {
    float grow = 1. + iGene.z * .3;
    float a = uTrait.y * eat * (.88 + .12 * sin(uTime * 9. + id)) + sin(uTime * .9 + id * 2.3) * .05 * alive;
    float b = sin(uTime * .53 + id * 5.1) * .42 * (1. - gait) * (1. - eat) * alive;
    p = aPivot + rotY(rotX((p - aPivot) * grow, a), b); n = rotY(rotX(n, a), b);
    if (uSpecies > 1.5 && uSpecies < 2.5) p.z += sin(walk) * .05 * gait * (p.y - 2.5);
  } else if (part < 3.5) {
    float b = sin(uTime * 3.1 + id * 3. + p.z) * .3 * alive;
    p = aPivot + rotY(p - aPivot, b); n = rotY(n, b);
  } else {
    float side = aPart.y; float fold = 1. - gait;
    float out1 = abs(p.x) - .25;
    float flap = sin(uTime * 7. + id * 2.) * .5 * gait * alive * (.25 + .75 * step(.35, fract(uTime * .11 + id * .37)));
    float a = side * (flap * (1. + out1 * .3) + .08);
    p = aPivot + rotZ(p - aPivot, a); n = rotZ(n, a);
    vec3 q = aPivot + rotY(p - aPivot, side * 1.35); q.x = mix(q.x, side * .3, .55);
    p = mix(p, q, fold);
  }
  if (part > 1.5 || part < .5) p.y += uTrait.x * (L * (1. - .72 * rest) - 1.);
  p.y += abs(sin(walk * .5)) * uTrait.z * gait;
  transformed = p; objectNormal = normalize(n); }
`;

/** What the renderer remembers about an animal between simulation steps. */
export interface Puppet {
  id: number;
  sp: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  walk: number;
  gait: number;
  eat: number;
  rest: number;
  size: number;
  lift: number;
  seen: number;
  /** Set when it died: how long ago, in steps. */
  gone: number;
  fur: number;
  legs: number;
  child: number;
}

export class Critters {
  readonly group = new Group();
  readonly puppets = new Map<number, Puppet>();
  private readonly meshes: InstancedMesh[] = [];
  private readonly anim: InstancedBufferAttribute[] = [];
  private readonly gene: InstancedBufferAttribute[] = [];
  private stamp = 0;
  /** Called when an animal has just died. */
  onDeath: (p: Puppet) => void = () => {};

  constructor(shells: number) {
    BUILD.forEach((build, sp) => {
      const g = build(new Kit(sp === PUF ? Math.round(shells * 1.5) : shells)).done();
      const a = new InstancedBufferAttribute(new Float32Array(ROOM * 4), 4);
      const b = new InstancedBufferAttribute(new Float32Array(ROOM * 4), 4);
      g.setAttribute('iAnim', a);
      g.setAttribute('iGene', b);
      const t = TRAITS[sp]!;
      const uniforms = { uTrait: { value: t }, uSpecies: { value: sp } };
      const wet = sp === GER;
      const mat = patch(new MeshStandardMaterial({ vertexColors: true, roughness: wet ? 0.28 : 0.82, metalness: 0 }), {
        key: `critter`,
        uniforms,
        vertexHead: VERTEX_HEAD,
        vertex: VERTEX,
        fragmentHead: 'varying vec3 vHair; varying vec2 vFur; varying float vGrey;',
        color: /* glsl */ `
          if (vFur.y > 0.) {
            vec3 q = vHair * 21.;
            float far = smoothstep(.3, .95, max(length(dFdx(q)), length(dFdy(q))));
            float strand = hash13(floor(q));
            vec3 f = fract(q) - .5;
            float keep = step(vFur.x, strand * 1.15) * step(length(f), .82 - vFur.x * .35);
            keep = mix(keep, step(vFur.x, .5), far);
            if (keep < .5) discard;
            diffuseColor.rgb *= mix(mix(.42, 1.22, vFur.x) * (.86 + .28 * strand), 1., far);
          }
          float grey = dot(diffuseColor.rgb, vec3(.35,.5,.15));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey) * vec3(.8,.84,.95), vGrey * .75);`,
      });
      const mesh = new InstancedMesh(g, mat, ROOM);
      mesh.customDepthMaterial = patch(new MeshDepthMaterial({ depthPacking: RGBADepthPacking }), {
        key: 'critterdepth', uniforms, vertexHead: VERTEX_HEAD, vertex: VERTEX,
      });
      mesh.setColorAt(0, new Color(1, 1, 1));
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.meshes.push(mesh);
      this.anim.push(a);
      this.gene.push(b);
      this.group.add(mesh);
    });
  }

  reset(): void {
    this.puppets.clear();
  }

  /** `steps`: how many simulation steps this frame stands for. */
  update(sim: Sim, dt: number, steps: number, size: number): void {
    this.stamp++;
    const follow = 1 - Math.exp(-dt * (3 + Math.min(steps / Math.max(dt, 0.001), 90) * 0.45));
    const soft = 1 - Math.exp(-dt * 7);
    for (const a of sim.animals) {
      let p = this.puppets.get(a.id);
      const child = 1 - Math.min(1, a.age / (SPECIES[a.sp]!.mature * YEAR));
      const big = SCALE[a.sp]! * size * sim.bulk(a);
      if (p === undefined || p.sp !== a.sp) {
        p = {
          id: a.id, sp: a.sp, x: a.x, y: sim.h(a.x, a.z), z: a.z, yaw: Math.atan2(a.dx, a.dz) || (a.id * 2.4) % 6.28, walk: a.id, gait: 0, eat: 0, rest: 0,
          size: this.stamp < 3 ? big : big * 0.2, lift: 0, seen: 0, gone: -1, fur: a.fur, legs: a.legs, child,
        };
        this.puppets.set(a.id, p);
      }
      p.seen = this.stamp;
      p.gone = -1;
      const ox = p.x;
      const oz = p.z;
      p.x += (a.x - p.x) * follow;
      p.z += (a.z - p.z) * follow;
      const moved = Math.hypot(p.x - ox, p.z - oz);
      const pace = moved / Math.max(dt, 0.001);
      const [, , , stride] = TRAITS[a.sp]!;
      // Legs keep up with the ground at any speed of time, within reason.
      p.walk += Math.min((moved * stride) / p.size, 0.9);
      p.gait += (Math.min(1, pace / 1.1) - p.gait) * soft;
      p.eat += ((a.eating ? 1 : 0) - p.eat) * soft;
      p.rest += ((a.rest > 0 && a.sp !== GUL ? 1 : 0) - p.rest) * soft;
      p.size += (big - p.size) * soft;
      p.child = child;
      if (moved > 0.0015 || a.eating) {
        let d = Math.atan2(a.dx, a.dz) - p.yaw;
        d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
        p.yaw += d * (1 - Math.exp(-dt * 6));
      }
      const ground = sim.h(p.x, p.z);
      let y = ground;
      const water = sim.water;
      if (a.sp === GUL) {
        const up = a.eating || (a.rest > 0 && ground > water) ? 0 : 5.5 + (a.id % 5) * 0.9;
        p.lift += (up - p.lift) * (1 - Math.exp(-dt * 1.6));
        y = Math.max(ground, water) + p.lift;
        p.gait = Math.min(1, p.lift / 2);
      } else y = Math.max(ground, water - (a.sp === GER ? 0.55 : 0.7) * p.size);
      p.y += (y - p.y) * Math.min(1, soft * 2.5);
    }
    const n = SPECIES.map(() => 0);
    const o = new Object3D();
    const tint = new Color();
    for (const p of this.puppets.values()) {
      if (p.seen !== this.stamp) {
        if (p.gone < 0) {
          p.gone = 0;
          this.onDeath(p);
        }
        p.gone += Math.max(steps, dt * 6);
        if (p.gone > 60) {
          this.puppets.delete(p.id);
          continue;
        }
      }
      const mesh = this.meshes[p.sp]!;
      const i = n[p.sp]!;
      if (i >= ROOM) continue;
      n[p.sp] = i + 1;
      const dead = p.gone >= 0;
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(0, p.yaw, 0);
      if (dead) {
        // Falls on its side, then sinks into the ground.
        const fall = Math.min(1, p.gone / 9);
        const ground = sim.h(p.x, p.z);
        p.y += (ground - p.y) * Math.min(1, dt * 4);
        o.rotation.set(0, p.yaw, fall * fall * 1.5, 'YXZ');
        o.position.y = p.y + fall * 0.32 * p.size - Math.max(0, p.gone - 28) * 0.07 * p.size;
        p.gait *= 0.9;
        p.eat = p.rest = 0;
      }
      o.scale.setScalar(p.size);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      this.anim[p.sp]!.setXYZW(i, p.walk % 628.3185, p.gait, p.eat, p.rest);
      this.gene[p.sp]!.setXYZW(i, p.fur, p.legs, p.child, dead ? -1 - (p.id % 97) : 1 + (p.id % 97));
      const v = ((p.id * 0.61803) % 1) - 0.5;
      tint.setRGB(1 + v * 0.24, 1 + v * 0.16, 1 - v * 0.1);
      mesh.setColorAt(i, tint);
    }
    this.meshes.forEach((m, sp) => {
      m.count = n[sp]!;
      m.instanceMatrix.needsUpdate = this.anim[sp]!.needsUpdate = this.gene[sp]!.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  }

  /** One animal alone, for its passport photo. */
  pose(sp: number): void {
    this.meshes.forEach((m, i) => {
      m.count = i === sp ? 1 : 0;
      m.setMatrixAt(0, new Matrix4());
      m.setColorAt(0, new Color(1, 1, 1));
      this.anim[i]!.setXYZW(0, 0.4, sp === GUL ? 0 : 0.12, 0, 0);
      this.gene[i]!.setXYZW(0, 1, 1, 0, 3);
      m.instanceMatrix.needsUpdate = this.anim[i]!.needsUpdate = this.gene[i]!.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    });
  }
}

export type { Animal };
export { FOX, GER, GUL, NIB, PUF, STI };
