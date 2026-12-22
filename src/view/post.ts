// The lens. Renders the scene in high dynamic range, blurs what is out of focus, adds glow, then develops the film.
import {
  DepthTexture, HalfFloatType, LinearFilter, NoBlending, ShaderMaterial, UnsignedIntType, Vector2, WebGLRenderTarget, type PerspectiveCamera, type Scene,
  type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const COC = /* glsl */ `
uniform sampler2D tDepth; uniform float uNear, uFar, uFocus, uAperture, uFlat;
float dist(vec2 uv){ float z = texture2D(tDepth, uv).r; return uNear * uFar / (uFar - z * (uFar - uNear)); }
float coc(vec2 uv){ float d = dist(uv); float s = sign(d - uFocus); float o = max(0., abs(d - uFocus) - uFlat); return clamp(s * o / d * uAperture, -1., 1.); }
`;
const pass = (fragmentShader: string, uniforms: Record<string, unknown>): ShaderMaterial =>
  new ShaderMaterial({
    vertexShader: VERT, fragmentShader: `varying vec2 vUv;\n${fragmentShader}`, depthTest: false, depthWrite: false, blending: NoBlending,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
  });

const LEVELS = 6;

export class Lens {
  /** Distance to what is sharp, half the depth that stays sharp around it, and how strongly the rest melts. */
  focus = 180;
  flat = 20;
  aperture = 1.4;
  taps = 42;
  blur = true;
  exposure = 1;
  flash = 0;

  private readonly scene: WebGLRenderTarget;
  private readonly half: WebGLRenderTarget;
  private readonly soft: WebGLRenderTarget;
  private readonly mix: WebGLRenderTarget;
  private readonly mips: WebGLRenderTarget[] = [];
  private readonly ups: WebGLRenderTarget[] = [];
  private readonly quad = new FullScreenQuad();
  private readonly prep = pass(
    `${COC} uniform sampler2D tScene; uniform vec2 uTexel;
     void main(){ vec3 c = vec3(0.); float w = 0.;
       for(int i=0;i<4;i++){ vec2 o = vec2(i&1, i>>1) - .5; vec3 s = min(texture2D(tScene, vUv + o * uTexel * 1.).rgb, vec3(14.)); c += s; w += 1.; }
       gl_FragColor = vec4(c / w, coc(vUv)); }`,
    { tScene: null, tDepth: null, uNear: 1, uFar: 1, uFocus: 1, uFlat: 0, uAperture: 1, uTexel: new Vector2() },
  );
  private readonly gather = pass(
    `uniform sampler2D tHalf; uniform vec2 uTexel; uniform float uMax; uniform int uTaps;
     void main(){ vec4 c = texture2D(tHalf, vUv); float r0 = abs(c.a) * uMax; vec3 acc = c.rgb; float tot = 1.; float near = 0.;
       for(int i=0;i<64;i++){ if(i >= uTaps) break;
         float r = sqrt((float(i) + .5) / float(uTaps)) * uMax; float a = float(i) * 2.39996323;
         vec4 s = texture2D(tHalf, vUv + vec2(cos(a), sin(a)) * r * uTexel);
         float sr = abs(s.a) * uMax; if (s.a > c.a) sr = min(sr, r0 * 2.);
         float w = smoothstep(r - 1.5, r + 1.5, sr);
         acc += mix(acc / tot, s.rgb, w); tot += 1.; near += w * step(s.a, -.02); }
       gl_FragColor = vec4(acc / tot, near / float(uTaps)); }`,
    { tHalf: null, uTexel: new Vector2(), uMax: 16, uTaps: 42 },
  );
  private readonly blend = pass(
    `${COC} uniform sampler2D tScene, tSoft; uniform float uMax; uniform vec2 uTexel; uniform bool uOn;
     void main(){ vec3 c = texture2D(tScene, vUv).rgb; if (uOn) {
       vec4 b = texture2D(tSoft, vUv); vec4 t = vec4(uTexel, -uTexel) * 1.6;
       vec3 s = (b.rgb * 2. + texture2D(tSoft, vUv + t.xy).rgb + texture2D(tSoft, vUv + t.zw).rgb + texture2D(tSoft, vUv + t.xw).rgb + texture2D(tSoft, vUv + t.zy).rgb) / 6.;
       float k = max(smoothstep(.6, 2.4, abs(coc(vUv)) * uMax * 2.), smoothstep(.02, .3, b.a));
       c = mix(c, s, k); }
       gl_FragColor = vec4(c, 1.); }`,
    { tScene: null, tSoft: null, tDepth: null, uNear: 1, uFar: 1, uFocus: 1, uFlat: 0, uAperture: 1, uMax: 16, uTexel: new Vector2(), uOn: true },
  );
  private readonly down = pass(
    `uniform sampler2D tMap; uniform vec2 uTexel; uniform bool uFirst;
     vec3 at(vec2 o){ return texture2D(tMap, vUv + o * uTexel).rgb; }
     void main(){ vec3 c = at(vec2(0.)) * .25 + (at(vec2(-1.,-1.)) + at(vec2(1.,-1.)) + at(vec2(-1.,1.)) + at(vec2(1.,1.))) * .125
       + (at(vec2(-2.,0.)) + at(vec2(2.,0.)) + at(vec2(0.,-2.)) + at(vec2(0.,2.))) * .0625;
       if (uFirst) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.95, 2.2, l); c = min(c, vec3(9.)); }
       gl_FragColor = vec4(c, 1.); }`,
    { tMap: null, uTexel: new Vector2(), uFirst: false },
  );
  private readonly up = pass(
    `uniform sampler2D tMap, tBase; uniform vec2 uTexel;
     vec3 at(vec2 o){ return texture2D(tMap, vUv + o * uTexel).rgb; }
     void main(){ vec3 c = (at(vec2(-1.,-1.)) + at(vec2(1.,-1.)) + at(vec2(-1.,1.)) + at(vec2(1.,1.))) * .0625
       + (at(vec2(-1.,0.)) + at(vec2(1.,0.)) + at(vec2(0.,-1.)) + at(vec2(0.,1.))) * .125 + at(vec2(0.)) * .25;
       gl_FragColor = vec4(c * .85 + texture2D(tBase, vUv).rgb, 1.); }`,
    { tMap: null, tBase: null, uTexel: new Vector2() },
  );
  private readonly film = pass(
    `uniform sampler2D tMap, tGlow; uniform float uTime, uExposure, uFlash; uniform vec2 uSize;
     vec3 aces(vec3 x){ const mat3 a = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); const mat3 b = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
       x = a * x; x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081); return clamp(b * x, 0., 1.); }
     float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
     void main(){
       vec2 d = vUv - .5; float r2 = dot(d, d);
       vec3 c; c.g = texture2D(tMap, vUv).g; c.r = texture2D(tMap, vUv - d * r2 * .005).r; c.b = texture2D(tMap, vUv + d * r2 * .005).b;
       c += texture2D(tGlow, vUv).rgb * .13;
       c *= uExposure * (1. - smoothstep(.12, .62, r2 * 1.25) * .62);
       c += uFlash * vec3(1., .96, .9);
       c = aces(c * 1.32);
       float l = dot(c, vec3(.2126,.7152,.0722));
       c = mix(vec3(l), c, 1.1);
       c = mix(c, c * vec3(1.04, 1.0, .95) + vec3(.004, .002, .008), .8);
       c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, c));
       c += (hash(vUv * uSize + fract(uTime) * 91.) - .5) * .018;
       gl_FragColor = vec4(c, 1.); }`,
    { tMap: null, tGlow: null, uTime: 0, uExposure: 1, uFlash: 0, uSize: new Vector2() },
  );

  constructor(samples: number) {
    const o = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false } as const;
    this.scene = new WebGLRenderTarget(4, 4, { ...o, depthBuffer: true, samples });
    this.scene.depthTexture = new DepthTexture(4, 4, UnsignedIntType);
    this.half = new WebGLRenderTarget(4, 4, o);
    this.soft = new WebGLRenderTarget(4, 4, o);
    this.mix = new WebGLRenderTarget(4, 4, o);
    for (let i = 0; i < LEVELS; i++) {
      this.mips.push(new WebGLRenderTarget(4, 4, o));
      this.ups.push(new WebGLRenderTarget(4, 4, o));
    }
  }

  resize(w: number, h: number): void {
    this.scene.setSize(w, h);
    this.mix.setSize(w, h);
    const hw = Math.max(2, w >> 1);
    const hh = Math.max(2, h >> 1);
    this.half.setSize(hw, hh);
    this.soft.setSize(hw, hh);
    for (let i = 0; i < LEVELS; i++) {
      const a = Math.max(2, w >> (i + 1));
      const b = Math.max(2, h >> (i + 1));
      this.mips[i]!.setSize(a, b);
      this.ups[i]!.setSize(a, b);
    }
  }

  private run(gl: WebGLRenderer, m: ShaderMaterial, to: WebGLRenderTarget | null, set: Record<string, unknown>): void {
    for (const k in set) m.uniforms[k]!.value = set[k];
    this.quad.material = m;
    gl.setRenderTarget(to);
    this.quad.render(gl);
  }

  render(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, time: number): void {
    gl.setRenderTarget(this.scene);
    gl.clear();
    gl.render(scene, camera);
    const w = this.scene.width;
    const h = this.scene.height;
    const px = new Vector2(1 / w, 1 / h);
    const hp = new Vector2(1 / this.half.width, 1 / this.half.height);
    const lens = {
      tDepth: this.scene.depthTexture, uNear: camera.near, uFar: camera.far, uFocus: this.focus, uFlat: this.flat, uAperture: this.aperture,
    };
    const max = (h / 1080) * 15;
    if (this.blur) {
      this.run(gl, this.prep, this.half, { tScene: this.scene.texture, uTexel: px, ...lens });
      this.run(gl, this.gather, this.soft, { tHalf: this.half.texture, uTexel: hp, uMax: max, uTaps: this.taps });
    }
    this.run(gl, this.blend, this.mix, { tScene: this.scene.texture, tSoft: this.soft.texture, uMax: max, uTexel: hp, uOn: this.blur, ...lens });
    let from = this.mix;
    for (let i = 0; i < LEVELS; i++) {
      this.run(gl, this.down, this.mips[i]!, { tMap: from.texture, uTexel: new Vector2(1 / from.width, 1 / from.height), uFirst: i === 0 });
      from = this.mips[i]!;
    }
    for (let i = LEVELS - 2; i >= 0; i--) {
      this.run(gl, this.up, this.ups[i]!, { tMap: from.texture, tBase: this.mips[i]!.texture, uTexel: new Vector2(1 / from.width, 1 / from.height) });
      from = this.ups[i]!;
    }
    this.run(gl, this.film, null, {
      tMap: this.mix.texture, tGlow: from.texture, uTime: time, uExposure: this.exposure, uFlash: this.flash, uSize: new Vector2(w, h),
    });
  }

  dispose(): void {
    for (const t of [this.scene, this.half, this.soft, this.mix, ...this.mips, ...this.ups]) t.dispose();
  }
}
