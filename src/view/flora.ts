// Grass that is as tall as the simulation says, and trees that lose the leaves somebody has eaten.
import {
  BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, MeshDepthMaterial, MeshLambertMaterial,
  MeshStandardMaterial, Object3D, RGBADepthPacking, Vector3,
} from 'three';
import { Rng } from '../rng.ts';
import { SHORE, type Sim } from '../sim.ts';
import { patch } from './shared.ts';

const TREES = 210;

export class Flora {
  readonly group = new Group();
  private readonly blades: InstancedMesh;
  private readonly wood: InstancedMesh;
  private readonly crown: InstancedMesh;
  private readonly state: InstancedBufferAttribute;
  private readonly shown = new Float32Array(TREES * 2);

  constructor(private readonly max: number) {
    this.blades = this.makeGrass(max);
    const { wood, leaves } = tree();
    this.state = new InstancedBufferAttribute(new Float32Array(TREES * 4), 4);
    const bark = patch(new MeshStandardMaterial({ color: '#6b4a33', roughness: 0.95 }), {
      key: 'bark',
      vertexHead: 'varying vec3 vB;',
      vertex: 'vB = position;',
      fragmentHead: 'varying vec3 vB;',
      color: 'diffuseColor.rgb *= .55 + .7 * vnoise(vec2(atan(vB.x, vB.z) * 5., vB.y * 3.));',
    });
    this.wood = new InstancedMesh(wood, bark, TREES);
    leaves.setAttribute('iTree', this.state);
    const head = /* glsl */ `attribute vec4 aLeaf; attribute vec4 iTree; varying float vL; varying float vN;`;
    const grow = /* glsl */ `
      { float on = smoothstep(aLeaf.w - .08, aLeaf.w + .08, iTree.x * 1.08);
        vec3 c = aLeaf.xyz;
        transformed = c + (transformed - c) * on * (.75 + .5 * aLeaf.w);
        float w = sin(uTime * 1.7 + iTree.y * 9. + c.y * .8) * .05 * uWind;
        transformed.x += w * c.y * .35; transformed.z += w * .6 * c.y * .25;
        vL = aLeaf.w; vN = iTree.y; }`;
    const leaf = patch(new MeshLambertMaterial({ side: DoubleSide }), {
      key: 'leaf',
      vertexHead: head,
      vertex: grow,
      fragmentHead: 'varying float vL; varying float vN;',
      color: /* glsl */ `
        vec3 summer = mix(vec3(.10,.27,.08), vec3(.24,.42,.11), vL);
        vec3 spring = mix(vec3(.28,.50,.13), vec3(.93,.62,.70), step(.5, vN) * step(.35, vL));
        vec3 autumn = mix(vec3(.62,.16,.05), vec3(.90,.50,.09), fract(vL * 3.7 + vN * 5.));
        vec3 c = mix(summer, spring, near01(uPhase, .07, .17));
        c = mix(c, autumn, near01(uPhase, .64, .2));
        c = mix(c, vec3(.33,.24,.15), near01(uPhase, .87, .17) * .8);
        c = mix(c, vec3(.88,.93,1.), smoothstep(8.5, 0., uCold + vL * 6.) * .9);
        diffuseColor.rgb = c;`,
    });
    this.crown = new InstancedMesh(leaves, leaf, TREES);
    this.crown.customDepthMaterial = patch(new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide }), {
      key: 'leafdepth', vertexHead: head, vertex: grow,
    });
    for (const m of [this.wood, this.crown]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
    }
    this.group.add(this.blades, this.wood, this.crown);
  }

  private makeGrass(n: number): InstancedMesh {
    const g = new BufferGeometry();
    const v: number[] = [];
    const idx: number[] = [];
    // Three blades to a tuft.
    for (let b = 0; b < 3; b++) {
      const a = (b / 3) * Math.PI * 2;
      const ox = Math.sin(a) * 0.13;
      const oz = Math.cos(a) * 0.13;
      const s = v.length / 3;
      for (const [w, h] of [[-0.05, 0], [0.05, 0], [-0.035, 0.5], [0.035, 0.5], [0, 1]] as const) {
        v.push(ox + Math.cos(a) * w + Math.sin(a) * h * h * 0.28, h, oz - Math.sin(a) * w + Math.cos(a) * h * h * 0.28);
      }
      idx.push(s, s + 1, s + 2, s + 1, s + 3, s + 2, s + 2, s + 3, s + 4);
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(v.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
    g.setIndex(idx);
    const m = patch(new MeshLambertMaterial({ side: DoubleSide }), {
      key: 'grass',
      vertexHead: 'varying float vH; varying float vG; varying float vSnow;',
      vertex: /* glsl */ `
        { vec2 at = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
          float y = heightAt(at); float up = y - uWater;
          float r = hash12(at * 13.7);
          float bio = fieldAt(at).r;
          float tall = smoothstep(.03 + r * .22, .75, bio) * smoothstep(.45, 1.1, up) * smoothstep(9.5, 7., up);
          vG = r; vH = position.y; vSnow = snowAt(y, r);
          tall *= 1. - vSnow * .55;
          float gust = vnoise(at * .12 + uTime * vec2(.55, .3));
          float bend = (gust - .35) * .55 * uWind + sin(uTime * 3. + r * 6.28) * .05;
          transformed.xz *= .75 + tall * .8;
          transformed.xz += vec2(bend, bend * .6) * position.y * position.y;
          transformed.y = transformed.y * tall * (1.05 + r * .75);
          if (tall < .02) transformed *= 0.;
          transformed.y += y; }`,
      fragmentHead: 'varying float vH; varying float vG; varying float vSnow;',
      color: 'diffuseColor.rgb = mix(grassTint(vG) * mix(.62, 1.35, vH), vec3(.9,.94,1.), vSnow * .85 * vH);',
    });
    // Same light on both sides of a blade, or half of the meadow looks black.
    const before = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => {
      before.call(m, s, r);
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    const mesh = new InstancedMesh(g, m, n);
    const r = new Rng(4);
    const o = new Object3D();
    for (let i = 0; i < n; i++) {
      const a = r.next() * Math.PI * 2;
      const d = Math.sqrt(r.next()) * SHORE;
      o.position.set(Math.sin(a) * d, 0, Math.cos(a) * d);
      o.rotation.y = r.next() * 7;
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return mesh;
  }

  density(share: number): void {
    this.blades.count = Math.round(this.max * share);
  }

  load(): void {
    this.shown.fill(0);
  }

  update(sim: Sim, ease: number): void {
    const o = new Object3D();
    for (let i = 0; i < TREES; i++) {
      const t = sim.trees[i];
      const g = i * 2;
      this.shown[g]! += ((t?.grow ?? 0) - this.shown[g]!) * ease;
      this.shown[g + 1]! += ((t?.leaf ?? 0) - this.shown[g + 1]!) * ease;
      const grow = this.shown[g]!;
      const v = ((i * 7919) % 101) / 101;
      if (t === undefined || grow < 0.02) o.scale.setScalar(0);
      else {
        o.position.set(t.x, t.h - 0.1, t.z);
        o.rotation.set(0, v * 6.28, 0);
        const s = (0.35 + 0.65 * grow) * (0.82 + v * 0.4);
        o.scale.set(s, s * (0.9 + ((i * 31) % 17) / 60), s);
      }
      o.updateMatrix();
      this.wood.setMatrixAt(i, o.matrix);
      this.crown.setMatrixAt(i, o.matrix);
      this.state.setXYZW(i, this.shown[g + 1]!, v, grow, 0);
    }
    this.wood.instanceMatrix.needsUpdate = this.crown.instanceMatrix.needsUpdate = this.state.needsUpdate = true;
  }
}

function tree(): { wood: BufferGeometry; leaves: BufferGeometry } {
  const r = new Rng(12);
  const wv: number[] = [];
  const wn: number[] = [];
  const wi: number[] = [];
  const limb = (from: Vector3, to: Vector3, r0: number, r1: number, bend: number): void => {
    const start = wv.length / 3;
    const rows = 5;
    const sides = 6;
    for (let j = 0; j <= rows; j++) {
      const f = j / rows;
      const c = from.clone().lerp(to, f);
      c.x += Math.sin(f * 3.1) * bend;
      const rad = r0 + (r1 - r0) * f + (j === 0 ? r0 * 0.5 : 0);
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        wv.push(c.x + Math.cos(a) * rad, c.y, c.z + Math.sin(a) * rad);
        wn.push(Math.cos(a), 0.1, Math.sin(a));
        if (j < rows) {
          const n = (i + 1) % sides;
          const p = start + j * sides;
          wi.push(p + i, p + i + sides, p + n, p + n, p + i + sides, p + n + sides);
        }
      }
    }
  };
  limb(new Vector3(0, 0, 0), new Vector3(0.1, 3.4, 0), 0.26, 0.1, 0.16);
  const blobs: [Vector3, number][] = [[new Vector3(0.1, 4.3, 0), 1.25]];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + 0.4;
    const tip = new Vector3(Math.sin(a) * 1.15, 3.2 + (i % 3) * 0.42, Math.cos(a) * 1.15);
    limb(new Vector3(0.08, 1.7 + i * 0.22, 0), tip, 0.1, 0.04, 0.05);
    blobs.push([tip, 0.85 + (i % 2) * 0.2]);
  }
  const wood = new BufferGeometry();
  wood.setAttribute('position', new BufferAttribute(new Float32Array(wv), 3));
  wood.setAttribute('normal', new BufferAttribute(new Float32Array(wn), 3));
  wood.setIndex(wi);

  const v: number[] = [];
  const n: number[] = [];
  const l: number[] = [];
  const idx: number[] = [];
  const mid = new Vector3(0, 3.7, 0);
  for (let i = 0; i < 230; i++) {
    const [c, rad] = blobs[i % blobs.length]!;
    const d = new Vector3(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).normalize();
    const p = c.clone().addScaledVector(d, rad * (0.55 + 0.45 * Math.sqrt(r.next())));
    const out = p.clone().sub(mid).normalize().lerp(d, 0.35).normalize();
    const u = new Vector3(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).cross(d).normalize();
    const w = u.clone().cross(d).normalize();
    const s = r.range(0.24, 0.4);
    const k = v.length / 3;
    const share = r.next() * 0.96 + 0.02;
    // A leaf: a bent rhombus.
    for (const [a, b, up] of [[0, -1, 0], [0.55, 0, 0.12], [0, 1.1, 0], [-0.55, 0, 0.12]] as const) {
      const q = p.clone().addScaledVector(u, a * s).addScaledVector(w, b * s).addScaledVector(d, up * s);
      v.push(q.x, q.y, q.z);
      n.push(out.x, out.y, out.z);
      l.push(p.x, p.y, p.z, share);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const leaves = new BufferGeometry();
  leaves.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
  leaves.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  leaves.setAttribute('aLeaf', new BufferAttribute(new Float32Array(l), 4));
  leaves.setIndex(idx);
  return { wood, leaves };
}
