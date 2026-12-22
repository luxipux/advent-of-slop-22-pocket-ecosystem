// Everything you see. Takes a Sim, never changes it.
import {
  ACESFilmicToneMapping, BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, NoToneMapping,
  NormalBlending, PCFShadowMap, PMREMGenerator, PerspectiveCamera, Points, RingGeometry, Scene, ShaderMaterial, Vector3, WebGLRenderer,
} from 'three';
import { FOX, GER, GUL, SPECIES, YEAR, YEARS } from '../rules.ts';
import { warmth, type Sim } from '../sim.ts';
import type { View } from './api.ts';
import { Rig } from './camera.ts';
import { Critters, EYE, type Puppet } from './critters.ts';
import { Flora } from './flora.ts';
import { Lens } from './post.ts';
import { NOISE, WORLD, loadFields, loadHeights, world } from './shared.ts';
import { Land } from './terrain.ts';
import { FairyLights, Watch, room, type Grave } from './watch.ts';

interface Tier {
  pixels: number;
  shadow: number;
  grass: number;
  taps: number;
  blur: boolean;
}
const TIERS: Tier[] = [
  { pixels: 0.9e6, shadow: 1024, grass: 0.24, taps: 0, blur: false },
  { pixels: 1.9e6, shadow: 2048, grass: 0.55, taps: 26, blur: true },
  { pixels: 4.6e6, shadow: 3072, grass: 1, taps: 60, blur: true },
];
const GHOSTS = 160;
const FLAKES = 2600;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

interface Label {
  x: number;
  y: number;
}

export class World3D implements View {
  readonly kind = '3d';
  haunted = true;
  onPick: (id: number | null) => void = () => {};
  readonly gl: WebGLRenderer;
  readonly rig: Rig;
  readonly small: boolean;
  tier: number;
  followed: number | null = null;
  /** The followed animal has died and its body is gone. */
  onLost: () => void = () => {};

  private readonly scene = new Scene();
  private readonly stage = new Group();
  private readonly sun = new DirectionalLight('#fff', 3);
  private readonly sky = new HemisphereLight('#cfe2ff', '#5a4632', 0.6);
  private readonly land = new Land();
  private readonly flora: Flora;
  private readonly critters: Critters;
  private readonly watch = new Watch();
  private readonly fairies = new FairyLights();
  private readonly lens: Lens;
  private readonly marker: Mesh;
  private readonly ghosts: Points;
  private readonly snow: Points;
  private ghostNext = 0;
  private ghostAt = -9;
  private time = 0;
  private slow = 0;
  private frames = 0;
  private fresh = true;
  private hop: { t: number; hit: boolean; onHit: () => void } | null = null;
  private crackAt: { x: number; z: number; share: number } | null = null;
  private seasonShown = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly reduced: boolean) {
    this.small = Math.min(innerWidth, innerHeight) < 560;
    this.tier = this.small ? 1 : 2;
    this.gl = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    const gl = this.gl;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = PCFShadowMap;
    gl.toneMapping = NoToneMapping;
    gl.setClearColor('#0b0705');
    const mirror = new PMREMGenerator(gl);
    this.scene.environment = mirror.fromScene(room(), 0.012, 0.1, 100).texture;
    this.scene.environmentIntensity = 0.62;
    this.scene.background = new Color('#0b0705');

    this.flora = new Flora(this.small ? 15000 : 46000);
    this.critters = new Critters(this.small ? 5 : 11);
    this.critters.onDeath = (p) => this.haunt(p);
    this.lens = new Lens(4);

    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.07;
    this.sun.shadow.radius = 1.6;
    this.scene.add(this.sun, this.sun.target, this.sky, this.stage, this.fairies.group, this.watch.table);
    const lamp = new DirectionalLight('#ffb066', 0.5);
    lamp.position.set(-160, 60, -120);
    this.scene.add(lamp);

    this.marker = new Mesh(new RingGeometry(0.86, 1, 48), new MeshBasicMaterial({ color: new Color('#ffe2a0').multiplyScalar(1.6), transparent: true, opacity: 0.85, depthWrite: false }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    this.ghosts = ghosts();
    this.snow = snow();
    this.stage.add(this.land.group, this.flora.group, this.critters.group, this.watch.group, this.marker, this.ghosts, this.snow);

    this.rig = new Rig(canvas, reduced);
    this.rig.onTap = (x, y) => this.onPick(this.pick(x, y)?.id ?? null);
    canvas.addEventListener('pointermove', (e) => {
      if (e.buttons === 0 && e.pointerType === 'mouse') canvas.style.cursor = this.pick(e.clientX, e.clientY) ? 'pointer' : 'grab';
    });
    this.setTier(this.tier);
  }

  private setTier(tier: number): void {
    this.tier = tier;
    const t = TIERS[tier]!;
    this.flora.density(this.small ? Math.min(1, t.grass * 1.7) : t.grass);
    this.lens.taps = t.taps;
    this.lens.blur = t.blur;
    this.sun.shadow.mapSize.set(t.shadow, t.shadow);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.resize();
  }

  resize(): void {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    const ratio = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(TIERS[this.tier]!.pixels / (w * h)));
    this.gl.setPixelRatio(ratio);
    this.gl.setSize(w, h, false);
    this.lens.resize(this.canvas.width, this.canvas.height);
    this.rig.resize(w, h);
  }

  /** A new island. */
  load(sim: Sim): void {
    loadHeights(sim);
    this.land.load(sim);
    this.flora.load();
    this.critters.reset();
    this.fresh = true;
    this.rig.floor = (x, z) => Math.max(sim.h(x, z), sim.water);
    this.follow(null);
    this.crackAt = null;
    this.watch.crack(0, 0, 0);
    this.watch.engrave([]);
    (this.ghosts.geometry.getAttribute('aBorn') as BufferAttribute).array.fill(-99);
    this.ghosts.geometry.getAttribute('aBorn')!.needsUpdate = true;
  }

  engrave(graves: Grave[]): void {
    this.watch.engrave(graves);
  }

  wind(turn: number): void {
    this.watch.wind(turn);
  }

  follow(id: number | null): void {
    this.followed = id;
    if (id === null) this.rig.follow(null);
  }

  /** Shows an old crack at once, for a watch that has been dropped before. */
  crack(x: number, z: number): void {
    this.crackAt = { x, z, share: 0 };
  }

  /** Lifts the watch and lets go. `onHit` runs at the moment it lands. */
  drop(onHit: () => void): void {
    this.hop = { t: this.reduced ? 1.05 : 0, hit: false, onHit };
  }

  private haunt(p: Puppet): void {
    // A crowd of ghosts hides the living, so only some of them get to leave in style.
    if (!this.haunted || this.time - this.ghostAt < 0.45) return;
    this.ghostAt = this.time;
    const g = this.ghosts.geometry;
    const i = this.ghostNext++ % GHOSTS;
    (g.getAttribute('position') as BufferAttribute).setXYZ(i, p.x, p.y + 1, p.z);
    (g.getAttribute('aBorn') as BufferAttribute).setX(i, this.time);
    const c = new Color(SPECIES[p.sp]!.color);
    (g.getAttribute('aTint') as BufferAttribute).setXYZ(i, c.r, c.g, c.b);
    for (const k of ['position', 'aBorn', 'aTint']) g.getAttribute(k)!.needsUpdate = true;
  }

  open(quiet = false): void {
    this.rig.open(quiet);
  }

  inset(left: number, bottom: number): void {
    this.rig.inset(left, bottom);
  }

  lid(on: boolean): void {
    this.rig.lid = on;
  }

  turn(az: number, el: number): void {
    this.rig.turn(az, el);
  }

  lean(f: number): void {
    this.rig.lean(f);
  }

  /** The animal under the pointer, or null. */
  pick(clientX: number, clientY: number): Puppet | null {
    const box = this.canvas.getBoundingClientRect();
    let best: Puppet | null = null;
    let near = 30;
    const v = new Vector3();
    for (const p of this.critters.puppets.values()) {
      if (p.gone >= 0) continue;
      const s = this.project(v.set(p.x, p.y + EYE[p.sp]! * p.size * 0.6, p.z), box);
      if (s === null) continue;
      const d = Math.hypot(s.x - clientX, s.y - clientY);
      if (d < near) {
        near = d;
        best = p;
      }
    }
    return best;
  }

  private project(v: Vector3, box: DOMRect): Label | null {
    v.project(this.rig.camera);
    if (v.z > 1) return null;
    return { x: box.left + ((v.x + 1) / 2) * box.width, y: box.top + ((1 - v.y) / 2) * box.height };
  }

  /** Where the name tag of the followed animal goes. */
  tag(): Label | null {
    const p = this.followed === null ? undefined : this.critters.puppets.get(this.followed);
    if (p === undefined) return null;
    return this.project(new Vector3(p.x, p.y + (EYE[p.sp]! * 1.2 + 0.9) * p.size, p.z), this.canvas.getBoundingClientRect());
  }

  /** `steps`: simulation steps since the last frame, with fractions. `share`: 0..1 between two steps. */
  frame(sim: Sim, dt: number, steps: number, share: number, clock?: number): void {
    this.judge(dt);
    const step = Math.min(dt, 0.1);
    this.time += step;
    const T = clock ?? sim.t + share;
    const ease = this.fresh ? 1 : 1 - Math.exp(-step * 5);
    const phase = sim.phase;
    world.uTime.value = this.time;
    world.uWater.value += (sim.water - world.uWater.value) * ease;
    world.uCold.value += (sim.air - world.uCold.value) * (this.fresh ? 1 : 1 - Math.exp(-step * 3));
    world.uPhase.value = phase;
    world.uHeat.value = clamp01((world.uCold.value - 23) / 13);
    world.uGreen.value = sim.green / 100;
    world.uWind.value = 1 + clamp01((6 - world.uCold.value) / 12);
    loadFields(sim, ease);
    this.flora.update(sim, ease);
    this.critters.update(sim, step, steps, this.small ? 1.35 : 1);
    this.fresh = false;

    this.watch.hands(T / (YEAR * YEARS), (T % YEAR) / YEAR);
    this.watch.frost(clamp01((-1 - world.uCold.value) / 9));
    this.fairies.update(this.reduced ? 0 : this.time);
    this.light(phase, sim.sun, step);
    this.jump(step);

    const p = this.followed === null ? undefined : this.critters.puppets.get(this.followed);
    if (this.followed !== null) {
      if (p === undefined) {
        this.follow(null);
        this.onLost();
      } else this.rig.follow({ x: p.x, y: p.y, z: p.z, size: p.size, tall: EYE[p.sp]! });
      this.rig.blocked = p !== undefined && this.crowded(p);
    }
    this.marker.visible = p !== undefined && p.gone < 0;
    if (p !== undefined) {
      const k = (p.sp === GUL ? 1.5 : 1.3) * p.size * (1 + Math.sin(this.time * 4) * 0.05);
      this.marker.position.set(p.x, Math.max(sim.h(p.x, p.z), sim.water) + 0.22, p.z);
      this.marker.scale.set(k, k, 1);
    }
    (this.snow.material as ShaderMaterial).uniforms.uAmount!.value = clamp01((5 - world.uCold.value) / 10);
    this.snow.visible = world.uCold.value < 5;

    this.rig.update(step, this.time);
    const cam = this.rig.camera;
    const d = cam.position.distanceTo(this.rig.target);
    this.lens.focus = d;
    const macro = this.rig.following ? 1 : 0;
    this.lens.flat = macro ? 2.2 + d * 0.05 : 30 + d * 0.06;
    this.lens.aperture = macro ? 1.0 : 1.75;
    const px = this.canvas.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    for (const o of [this.ghosts, this.snow]) (o.material as ShaderMaterial).uniforms.uPx!.value = px;
    // Shadows get finer when we come closer.
    const reach = Math.max(26, Math.min(84, d * 0.45));
    const sc = this.sun.shadow.camera;
    const at = macro ? this.rig.target : new Vector3(0, 0, 0);
    this.sun.target.position.copy(at);
    this.sun.position.copy(this.sunDir).multiplyScalar(210).add(at);
    if (Math.abs(sc.right - reach) > 0.5) {
      sc.left = sc.bottom = -reach;
      sc.right = sc.top = reach;
      sc.near = 40;
      sc.far = 380;
      sc.updateProjectionMatrix();
    }
    this.lens.render(this.gl, this.scene, cam, this.reduced ? 0 : this.time);
  }

  /** Whether another animal blocks the low view of the one we follow. Checked for the low view, or we would bob up and down. */
  private crowded(p: Puppet): boolean {
    const c = this.rig.camera.position;
    const far = Math.hypot(c.x - p.x, c.z - p.z) || 1;
    const ux = (c.x - p.x) / far;
    const uz = (c.z - p.z) / far;
    const reach = 12 + 6 * p.size;
    for (const o of this.critters.puppets.values()) {
      if (o === p || o.gone >= 0 || o.sp === GUL) continue;
      const x = o.x - p.x;
      const z = o.z - p.z;
      const along = x * ux + z * uz;
      const wide = 1.3 * o.size;
      if (along > 0.6 * p.size && along < reach && Math.abs(x * uz - z * ux) < wide && EYE[o.sp]! * o.size > along * 0.3) return true;
    }
    return false;
  }

  private readonly sunDir = new Vector3(0.5, 0.7, 0.4);
  private light(phase: number, dial: number, dt: number): void {
    // The light follows the calendar: high and gold in summer, low and blue in winter.
    const w = warmth(phase);
    let d = phase - this.seasonShown;
    d -= Math.round(d);
    this.seasonShown += d * (1 - Math.exp(-dt * 4));
    const a = -0.95 + Math.sin(this.seasonShown * Math.PI * 2) * 0.55;
    const el = 0.82 + w * 0.16;
    this.sunDir.set(Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el) * 0.75).normalize();
    const heat = dial / 100;
    this.sun.color.setRGB(1, 0.86 + 0.06 * (1 - w) - heat * 0.09, 0.66 + 0.2 * (1 - w) * 0.6 - heat * 0.2);
    this.sun.intensity = 2.5 + heat * 1.7 + w * 0.45;
    this.sky.intensity = 0.62;
    this.sky.color.setRGB(0.66, 0.78, 1);
  }

  private jump(dt: number): void {
    const c = this.crackAt;
    if (c !== null && c.share < 1) {
      c.share = Math.min(1, c.share + dt * 5);
      this.watch.crack(c.share, c.x, c.z);
    }
    this.lens.flash *= Math.exp(-dt * 7);
    const h = this.hop;
    if (h === null) return;
    h.t += dt;
    const UP = 0.75;
    const FALL = 1.05;
    let y = 0;
    let tilt = 0;
    if (h.t < UP) {
      const f = h.t / UP;
      y = 34 * f * f * (3 - 2 * f);
      tilt = Math.sin(h.t * 24) * 0.012 * f;
    } else if (h.t < FALL) {
      const f = (h.t - UP) / (FALL - UP);
      y = 34 * (1 - f * f);
      tilt = 0.05 * f;
    } else {
      if (!h.hit) {
        h.hit = true;
        this.rig.shake = 1;
        this.lens.flash = this.reduced ? 0.15 : 0.55;
        h.onHit();
      }
      const u = h.t - FALL;
      const k = Math.exp(-u * 5);
      y = Math.abs(Math.sin(u * 11)) * 7 * k;
      tilt = Math.sin(u * 17) * 0.05 * k;
      if (u > 1.4) {
        this.hop = null;
        y = tilt = 0;
      }
    }
    if (this.reduced) y = tilt = 0;
    this.stage.position.y = y;
    this.stage.rotation.set(tilt * 0.6, 0, tilt);
  }

  /** Steps down when the machine cannot keep up. Long gaps are a hidden tab, not a slow card. */
  private judge(dt: number): void {
    if (dt > 0.2) return;
    this.frames++;
    this.slow = this.slow * 0.97 + dt * 0.03;
    if (this.frames > 110 && this.slow > 0.026 && this.tier > 0) {
      this.frames = 0;
      this.slow = 0.012;
      this.setTier(this.tier - 1);
    }
  }

  /** Passport photos, one per species. Call before the first frame. */
  portraits(size = 220): string[] {
    const gl = this.gl;
    const s = new Scene();
    s.environment = this.scene.environment;
    s.environmentIntensity = 0.7;
    const key = new DirectionalLight('#ffe6c0', 3.4);
    key.position.set(3, 5, 5);
    const back = new DirectionalLight('#9fc4ff', 2);
    back.position.set(-4, 3, -4);
    s.add(key, back, new HemisphereLight('#dfeaff', '#8a6a4a', 1), this.critters.group);
    gl.setPixelRatio(1);
    gl.setSize(size, size, false);
    gl.toneMapping = ACESFilmicToneMapping;
    const cam = new PerspectiveCamera(24, 1, 0.1, 100);
    const flat = document.createElement('canvas');
    flat.width = flat.height = size;
    const c = flat.getContext('2d')!;
    const back2 = ['#a9b98a', '#d9c08a', '#8fb0b8', '#e2b7a0', '#b9c7a6', '#7f9fc0'];
    // How high to look, how far to stand.
    const view: [number, number][] = [[0.85, 5.1], [1.25, 8.2], [3.7, 11.2], [0.62, 5], [0.98, 6.2], [0.8, 4.7]];
    const out = SPECIES.map((_, sp) => {
      this.critters.pose(sp);
      const [y, d] = view[sp]!;
      s.background = new Color(back2[sp]!);
      const a = sp === FOX ? 0.62 : sp === GER ? 0.22 : 0.5;
      cam.position.set(Math.sin(a) * d, y + d * 0.13, Math.cos(a) * d);
      cam.lookAt(0, y, 0);
      gl.setRenderTarget(null);
      gl.render(s, cam);
      c.drawImage(this.canvas, 0, 0);
      return flat.toDataURL('image/jpeg', 0.88);
    });
    gl.toneMapping = NoToneMapping;
    this.stage.add(this.critters.group);
    this.resize();
    return out;
  }

  /** A clean picture of the watch in the given size. */
  shot(w: number, h: number): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const { rig, gl } = this;
    const keep = { now: { ...rig.now }, target: rig.target.clone(), following: rig.following };
    gl.setPixelRatio(1);
    gl.setSize(w, h, false);
    this.lens.resize(w, h);
    const c = rig.camera;
    c.aspect = w / h;
    c.clearViewOffset();
    c.position.set(60, 245, 262);
    c.near = 8;
    c.lookAt(8, 0, -6);
    c.updateProjectionMatrix();
    this.lens.focus = 360;
    this.lens.flat = 46;
    this.lens.render(gl, this.scene, c, 0);
    out.getContext('2d')!.drawImage(this.canvas, 0, 0);
    Object.assign(rig, { now: keep.now, following: keep.following });
    rig.target.copy(keep.target);
    this.resize();
    return out;
  }

  dispose(): void {
    this.lens.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss(); // hands the graphics memory back at once, which a small phone needs
  }
}

/** What leaves the island when somebody dies. */
function ghosts(): Points {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(GHOSTS * 3), 3));
  g.setAttribute('aBorn', new BufferAttribute(new Float32Array(GHOSTS).fill(-99), 1));
  g.setAttribute('aTint', new BufferAttribute(new Float32Array(GHOSTS * 3), 3));
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: NormalBlending,
    uniforms: { uTime: world.uTime, uPx: { value: 1000 } },
    vertexShader: /* glsl */ `attribute float aBorn; attribute vec3 aTint; uniform float uTime, uPx; varying float vA; varying vec3 vC; varying float vS;
      void main(){ float a = (uTime - aBorn) / 3.2; vec3 p = position; p.y += a * 11.; p.x += sin(a * 9. + aBorn) * .9;
        vA = a > 0. && a < 1. ? smoothstep(0., .12, a) * smoothstep(1., .45, a) : 0.; vC = aTint; vS = uTime * 6. + aBorn;
        vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = vA > 0. ? 2.5 * uPx / -v.z : 0.; }`,
    fragmentShader: /* glsl */ `varying float vA; varying vec3 vC; varying float vS;
      void main(){ vec2 p = gl_PointCoord * 2. - 1.; p.y = -p.y;
        float d = max(length(p - vec2(0., .22)) - .62, 0.); float body = max(abs(p.x) - .62, max(p.y - .22, -.62 + sin(p.x * 15. + vS) * .12 - p.y));
        float s = smoothstep(.04, -.02, min(p.y > .22 ? d - .0 : 9., body));
        if (p.y > .22) s = smoothstep(.64, .58, length(p - vec2(0., .22)));
        float eyes = smoothstep(.14, .1, length((p - vec2(-.2, .26)) * vec2(1., .75))) + smoothstep(.14, .1, length((p - vec2(.24, .26)) * vec2(1., .75)));
        vec3 c = mix(vec3(1.25), vC, .25) * (.8 + .34 * smoothstep(-.7, .8, p.y)) * (1. - eyes * .9);
        if (s * vA < .01) discard; gl_FragColor = vec4(c, s * vA * mix(.42, .8, smoothstep(-.6, .3, p.y))); }`,
  });
  const p = new Points(g, m);
  p.frustumCulled = false;
  p.renderOrder = 8;
  return p;
}

function snow(): Points {
  const g = new BufferGeometry();
  const v = new Float32Array(FLAKES * 3);
  for (let i = 0; i < FLAKES; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt((i + 0.5) / FLAKES) * 47;
    v.set([Math.sin(a) * r, (i * 0.61803) % 1, Math.cos(a) * r], i * 3);
  }
  g.setAttribute('position', new BufferAttribute(v, 3));
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...world, uPx: { value: 1000 }, uAmount: { value: 0 } },
    vertexShader: /* glsl */ `${NOISE}${WORLD} uniform float uPx, uAmount; varying float vA;
      void main(){ vec3 p = position; float top = 27. - length(p.xz) * .32; float f = fract(p.y - uTime * (.05 + .03 * hash12(p.xz)));
        float ground = max(heightAt(p.xz), uWater);
        p.y = mix(ground, top, f); p.x += sin(uTime * .8 + position.y * 40.) * .8; p.z += cos(uTime * .6 + position.y * 31.) * .8;
        vA = step(hash12(position.xz * 3.1), uAmount) * smoothstep(0., .06, f) * smoothstep(1., .86, f);
        vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = vA > 0. ? max(1.5, .34 * uPx / -v.z) : 0.; }`,
    fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .15, d) * vA * .85; if (a < .01) discard; gl_FragColor = vec4(vec3(.95,.98,1.05), a); }',
  });
  const p = new Points(g, m);
  p.frustumCulled = false;
  p.renderOrder = 7;
  return p;
}
