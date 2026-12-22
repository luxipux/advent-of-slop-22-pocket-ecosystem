// The island and the sea around it.
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { RADIUS, type Sim } from '../sim.ts';
import { patch } from './shared.ts';

/** A round sheet, finer in the middle where the mountain is. */
function disc(rings: number, segments: number): BufferGeometry {
  const pos: number[] = [0, 0, 0];
  const index: number[] = [];
  for (let r = 1; r <= rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const d = (r / rings) * RADIUS;
      pos.push(Math.sin(a) * d, 0, Math.cos(a) * d);
      const next = (s + 1) % segments;
      const at = (ring: number, seg: number): number => (ring === 0 ? 0 : 1 + (ring - 1) * segments + seg);
      if (r === 1) index.push(0, at(1, s), at(1, next));
      else index.push(at(r - 1, s), at(r, s), at(r, next), at(r - 1, s), at(r, next), at(r - 1, next));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export class Land {
  readonly group = new Group();
  private readonly ground: Mesh;

  constructor() {
    const land = patch(new MeshStandardMaterial({ roughness: 0.95, metalness: 0 }), {
      key: 'land',
      vertexHead: 'varying vec3 vP;',
      vertex: 'vP = position;',
      fragmentHead: /* glsl */ `varying vec3 vP;
        float gSnow; float gWet;
        float bumps(vec2 p){ return fbm2(p * 1.7) * .55 + vnoise(p * 7.) * .12; }`,
      color: /* glsl */ `
        float n = fbm2(vP.xz * .55);
        float fine = vnoise(vP.xz * 5.);
        float up = vP.y - uWater;
        vec3 gn = normalize(cross(dFdx(vP), dFdy(vP)));
        float steep = 1. - abs(gn.y);
        vec4 fld = fieldAt(vP.xz + (vec2(vnoise(vP.xz), vnoise(vP.zx + 9.)) - .5) * 2.);
        vec3 soil = mix(vec3(.30,.20,.12), vec3(.42,.30,.18), n);
        soil = mix(soil, vec3(.50,.38,.24), uHeat * .6);
        vec3 lawn = grassTint(n) * .72;
        vec3 c = mix(soil, lawn, smoothstep(.02, .38, fld.r + (fine - .5) * .16));
        vec3 sand = mix(vec3(.74,.62,.42), vec3(.86,.75,.55), fine);
        c = mix(sand, c, smoothstep(.35, 1.25, up + (n - .5) * 1.3));
        float strata = vnoise(vec2(vP.y * 1.9 + n * 2.5, 3.));
        vec3 rock = mix(vec3(.27,.25,.25), vec3(.47,.43,.39), strata * .7 + fine * .3);
        c = mix(c, rock, max(smoothstep(.26, .44, steep + (n - .5) * .14), smoothstep(7., 10.5, up + n * 3.)));
        vec3 bed = mix(vec3(.55,.50,.34), vec3(.16,.25,.26), smoothstep(0., -4., up));
        c = mix(bed, c, smoothstep(-.25, .12, up));
        gWet = smoothstep(.5, .05, up) * smoothstep(-.4, 0., up);
        c *= 1. - gWet * .38;
        gSnow = snowAt(vP.y, n * .7 + fine * .3) * smoothstep(.62, .34, steep) * smoothstep(-.02, .5, up);
        c = mix(c, vec3(.90,.94,1.), gSnow);
        diffuseColor.rgb = c;`,
      roughness: 'roughnessFactor = mix(mix(.96, .35, gWet), .62, gSnow);',
      normal: /* glsl */ `
        { float e = .07; float b0 = bumps(vP.xz);
          vec3 slope = vec3(bumps(vP.xz + vec2(e,0.)) - b0, 0., bumps(vP.xz + vec2(0.,e)) - b0) / e;
          float k = mix(.42, .1, gSnow);
          normal = normalize(normal - (viewMatrix * vec4(slope * k, 0.)).xyz); }`,
    });
    this.ground = new Mesh(disc(150, 260), land);
    this.ground.receiveShadow = true;
    this.ground.castShadow = true;

    const water = patch(new MeshStandardMaterial({ transparent: true, roughness: 0.08, metalness: 0, envMapIntensity: 1.5 }), {
      key: 'water',
      vertexHead: 'varying vec2 vQ;',
      vertex: 'vQ = position.xz; transformed.y = uWater + sin(uTime * .9 + position.x * .21) * cos(uTime * .7 + position.z * .17) * .05;',
      fragmentHead: /* glsl */ `varying vec2 vQ; float gIce; float gFoam;
        float swell(vec2 p){ return vnoise(p * .55 + vec2(uTime * .22, uTime * .13)) * .6 + vnoise(p * 1.6 - vec2(uTime * .31, -uTime * .2)) * .28
          + vnoise(p * 4.2 + vec2(-uTime * .4, uTime * .52)) * .1; }
        float cracks(vec2 p){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.;
          for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g = vec2(x,y); vec2 o = vec2(hash12(i+g), hash12(i+g+71.3));
            float d = length(g + o - f); if(d < a){ b = a; a = d; } else if(d < b) b = d; } return b - a; }`,
      color: /* glsl */ `
        float depth = uWater - heightAt(vQ);
        float n = fbm2(vQ * .6);
        gIce = smoothstep(2.6, -2.5, uCold + (n - .5) * 5. + clamp(depth, 0., 4.) * .5);
        vec3 deep = vec3(.012,.085,.13), mid = vec3(.025,.27,.32), shallow = vec3(.16,.58,.54);
        vec3 c = mix(shallow, mid, smoothstep(.1, 1.5, depth));
        c = mix(c, deep, smoothstep(1.4, 5., depth));
        float lap = sin(depth * 7.5 + uTime * 1.5 + n * 7.);
        gFoam = smoothstep(.62, .0, depth) * smoothstep(-.1, .75, lap + n * .4) + smoothstep(.13, .02, depth);
        gFoam = clamp(gFoam * (.55 + .7 * vnoise(vQ * 5. + uTime * .2)), 0., 1.) * (1. - gIce);
        c = mix(c, vec3(.93,.97,.96), gFoam);
        float cr = cracks(vQ * .32 + n * .4);
        vec3 ice = mix(vec3(.66,.83,.9), vec3(.92,.96,1.), n) * (1. - .35 * smoothstep(.07, .0, cr));
        c = mix(c, ice, gIce);
        diffuseColor.rgb = c;
        diffuseColor.a = max(max(mix(.42, .97, smoothstep(0., 2.6, depth)), gFoam), gIce * .94) * smoothstep(-.03, .05, depth);`,
      roughness: 'roughnessFactor = mix(mix(.07, .7, gFoam), .3, gIce);',
      normal: /* glsl */ `
        { float e = .12; float b0 = swell(vQ);
          vec3 slope = vec3(swell(vQ + vec2(e,0.)) - b0, 0., swell(vQ + vec2(0.,e)) - b0) / e;
          normal = normalize(normal - (viewMatrix * vec4(slope * mix(.34, .03, gIce), 0.)).xyz); }`,
    });
    const sea = new Mesh(disc(24, 128), water);
    sea.receiveShadow = true;
    sea.renderOrder = 1;
    sea.frustumCulled = false;
    this.group.add(this.ground, sea);
  }

  load(sim: Sim): void {
    const g = this.ground.geometry;
    const p = g.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, sim.h(p.getX(i), p.getZ(i)));
    p.needsUpdate = true;
    g.computeVertexNormals();
  }
}
