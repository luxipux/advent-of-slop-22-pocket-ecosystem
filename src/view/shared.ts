// What the land, the water, the grass and the trees all need to know: height, biomass and the weather.
import {
  ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, RedFormat, type Material,
} from 'three';
import { FIELD, RADIUS, type Sim } from '../sim.ts';

const HGRID = 257;
const half = DataUtils.toHalfFloat;

const heightData = new Uint16Array(HGRID * HGRID);
export const heightTexture = new DataTexture(heightData, HGRID, HGRID, RedFormat, HalfFloatType);
const fieldData = new Uint16Array(FIELD * FIELD * 4);
export const fieldTexture = new DataTexture(fieldData, FIELD, FIELD, RGBAFormat, HalfFloatType);
for (const t of [heightTexture, fieldTexture]) {
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
}

/** Shared by reference: change the value once and every material sees it. */
export const world = {
  tHeight: { value: heightTexture },
  tField: { value: fieldTexture },
  uWater: { value: 0 },
  uCold: { value: 15 },
  uPhase: { value: 0 },
  uGreen: { value: 0.5 },
  uHeat: { value: 0 },
  uTime: { value: 0 },
  uWind: { value: 1 },
};

export function loadHeights(sim: Sim): void {
  for (let j = 0; j < HGRID; j++) {
    for (let i = 0; i < HGRID; i++) {
      heightData[j * HGRID + i] = half(sim.h((i / (HGRID - 1)) * 2 * RADIUS - RADIUS, (j / (HGRID - 1)) * 2 * RADIUS - RADIUS));
    }
  }
  heightTexture.needsUpdate = true;
}

const grass = new Float32Array(FIELD * FIELD);
const bugs = new Float32Array(FIELD * FIELD);
export function loadFields(sim: Sim, ease: number): void {
  for (let k = 0; k < FIELD * FIELD; k++) {
    grass[k]! += (sim.grass[k]! - grass[k]!) * ease;
    bugs[k]! += (sim.bugs[k]! - bugs[k]!) * ease;
    fieldData[k * 4] = half(grass[k]!);
    fieldData[k * 4 + 1] = half(bugs[k]!);
  }
  fieldTexture.needsUpdate = true;
}

export const NOISE = /* glsl */ `
float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hash13(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), f.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), f.x), f.y); }
float fbm2(vec2 p){ float s = 0., a = .5; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= .5; } return s; }
`;

export const WORLD = /* glsl */ `
uniform sampler2D tHeight; uniform sampler2D tField;
uniform float uWater, uCold, uPhase, uGreen, uHeat, uTime, uWind;
float heightAt(vec2 p){ return texture2D(tHeight, (p / 100. + .5) * (256./257.) + .5/257.).r; }
vec4 fieldAt(vec2 p){ return texture2D(tField, p / 100. + .5); }
/* Distance on the calendar circle. */
float near01(float p, float c, float w){ float d = abs(fract(p - c + .5) - .5); return smoothstep(w, 0., d); }
float snowAt(float h, float n){ float T = uCold - max(0., h - uWater) * .85; return smoothstep(9.5, 1., T + (n - .5) * 7.); }
vec3 grassTint(float n){
  vec3 summer = mix(vec3(.17,.34,.07), vec3(.31,.44,.10), n);
  vec3 spring = mix(vec3(.24,.45,.08), vec3(.42,.58,.14), n);
  vec3 autumn = mix(vec3(.47,.33,.08), vec3(.56,.42,.13), n);
  vec3 winter = mix(vec3(.33,.31,.18), vec3(.42,.38,.24), n);
  vec3 c = summer;
  c = mix(c, spring, near01(uPhase, .1, .24));
  c = mix(c, autumn, near01(uPhase, .62, .2));
  c = mix(c, winter, near01(uPhase, .87, .2));
  return mix(c, vec3(.58,.49,.22), uHeat * .75);
}
`;

interface Patch {
  key: string;
  uniforms?: Record<string, { value: unknown }>;
  vertexHead?: string;
  /** Runs first: may change `transformed` and `objectNormal`. */
  vertex?: string;
  fragmentHead?: string;
  color?: string;
  roughness?: string;
  normal?: string;
  emissive?: string;
}

/** Adds our own lines to one of the built-in materials, so shadows and reflections keep working. */
export function patch<T extends Material>(m: T, p: Patch): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, world, p.uniforms ?? {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${NOISE}${WORLD}${p.vertexHead ?? ''}`);
    if (p.vertex !== undefined) {
      if (!('isMeshDepthMaterial' in m)) {
        s.vertexShader = s.vertexShader
          .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nvec3 transformed = vec3(position);\n${p.vertex}`)
          .replace('#include <begin_vertex>', '');
      } else {
        s.vertexShader = s.vertexShader.replace(
          '#include <begin_vertex>', `vec3 objectNormal = vec3(normal);\nvec3 transformed = vec3(position);\n${p.vertex}`,
        );
      }
    }
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}${WORLD}${p.fragmentHead ?? ''}`);
    if (p.color) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${p.color}`);
    if (p.roughness) f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${p.roughness}`);
    if (p.normal) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${p.normal}`);
    if (p.emissive) f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${p.emissive}`);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => p.key;
  return m;
}
