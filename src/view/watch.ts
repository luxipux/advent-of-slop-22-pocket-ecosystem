// The pocket watch the island lives in: case, enamel ring, hands, glass, lid, chain, and the table under it.
import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry,
  DoubleSide, ExtrudeGeometry, Group, InstancedMesh, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Path,
  PlaneGeometry, RingGeometry, SRGBColorSpace, Scene, ShaderMaterial, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { RADIUS } from '../sim.ts';
import { NOISE, patch, world } from './shared.ts';

const RING = 61; // outer edge of the enamel
const CASE = 70;
const TABLE = -17;
const SERIF = '"Didot","Bodoni 72","Bodoni MT","Playfair Display",Georgia,"Times New Roman",serif';
const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

export interface Grave {
  title: string;
  line: string;
}

export class Watch {
  readonly group = new Group();
  readonly table = table();
  private readonly hour = new Group();
  private readonly minute = new Group();
  private readonly crown = new Group();
  private readonly lid = new Group();
  private readonly glass: ShaderMaterial;
  private readonly lidCanvas = canvas(2048);
  private readonly lidTexture: CanvasTexture;
  private crownTurn = 0;

  constructor() {
    const brass = metal('brass', '#d9a441', 0.2);
    const worn = metal('worn', '#c58f35', 0.34);
    const steel = new MeshStandardMaterial({ color: '#2148a4', metalness: 0.78, roughness: 0.24, envMapIntensity: 1.5, emissive: '#0a2260', emissiveIntensity: 0.5 });

    // Case, turned on a lathe: the bowl, the shoulder and the bezel.
    const profile = (pts: [number, number][]): LatheGeometry => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), 200);
    const body = new Mesh(profile([[20, TABLE + 0.4], [44, TABLE + 0.6], [58, TABLE + 3], [66, -9], [CASE - 0.6, -4.6], [CASE, -3.6]]), brass);
    const rim = new Mesh(
      profile([[CASE, 5.4], [CASE - 0.5, 6.6], [CASE - 1.6, 7.6], [CASE - 2.4, 9.2], [CASE - 4, 10.8], [CASE - 5.6, 11], [CASE - 7, 10.1], [CASE - 8, 8.8], [RING, 8]]),
      brass,
    );
    // The milled edge.
    const teeth = 260;
    const edge = new CylinderGeometry(1, 1, 9, teeth * 4, 1, true);
    const ep = edge.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < ep.count; i++) {
      const a = Math.atan2(ep.getZ(i), ep.getX(i));
      const r = CASE + 0.1 + 0.34 * Math.abs(Math.sin((a * teeth) / 2));
      ep.setXYZ(i, Math.cos(a) * r, ep.getY(i) + 0.9, Math.sin(a) * r);
    }
    edge.computeVertexNormals();
    this.group.add(body, rim, new Mesh(edge, worn));

    // Inner wall, down to the sea bed.
    const wall = new Mesh(new CylinderGeometry(RADIUS + 0.05, RADIUS + 0.05, 17, 160, 1, true), worn.clone());
    (wall.material as MeshStandardMaterial).side = BackSide;
    wall.position.y = -2;
    this.group.add(wall);
    const lip = new Mesh(new TorusGeometry(RADIUS + 0.45, 0.62, 12, 200), brass);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 6.7;
    this.group.add(lip);

    // Enamel.
    const ring = new RingGeometry(RADIUS + 0.4, RING + 0.2, 200, 1);
    ring.rotateX(-Math.PI / 2);
    const rp = ring.getAttribute('position') as BufferAttribute;
    const uv = ring.getAttribute('uv') as BufferAttribute;
    for (let i = 0; i < rp.count; i++) {
      uv.setXY(i, rp.getX(i) / (RING * 2) + 0.5, 0.5 - rp.getZ(i) / (RING * 2));
      rp.setY(i, Math.hypot(rp.getX(i), rp.getZ(i)) > 55 ? 8.05 : 6.9);
    }
    ring.computeVertexNormals();
    const face = new CanvasTexture(dial());
    face.colorSpace = SRGBColorSpace;
    face.anisotropy = 16;
    this.group.add(new Mesh(ring, new MeshStandardMaterial({ map: face, roughness: 0.16, metalness: 0, envMapIntensity: 0.85 })));

    // Hands. They leave the post above the summit and come down to the enamel.
    this.hour.add(new Mesh(hand(48.5, 1.9, true), steel));
    this.minute.add(new Mesh(hand(57.5, 1.25, false), steel));
    this.minute.position.y = 0.9;
    const post = new Mesh(new CylinderGeometry(0.62, 0.8, 26, 24), brass);
    post.position.y = 14.6;
    const cap = new Mesh(new SphereGeometry(1.25, 24, 14), brass);
    cap.scale.y = 0.6;
    cap.position.y = 28;
    const hub = new Mesh(new CylinderGeometry(2, 2, 1.5, 32), steel);
    hub.position.y = 26.6;
    this.group.add(this.hour, this.minute, post, cap, hub);

    // Crown on the right, because the lid needs the top.
    const knob = new CylinderGeometry(5.4, 5.8, 7.5, 160, 1);
    const kp = knob.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < kp.count; i++) {
      const r = Math.hypot(kp.getX(i), kp.getZ(i));
      if (r < 1) continue;
      const a = Math.atan2(kp.getZ(i), kp.getX(i));
      const s = (r + 0.42 * Math.abs(Math.sin(a * 16))) / r;
      kp.setX(i, kp.getX(i) * s);
      kp.setZ(i, kp.getZ(i) * s);
    }
    knob.computeVertexNormals();
    this.crown.add(new Mesh(knob, worn));
    const top = new Mesh(new SphereGeometry(5.3, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), brass);
    top.scale.y = 0.3;
    top.position.y = 3.7;
    this.crown.add(top);
    this.crown.rotation.z = -Math.PI / 2;
    this.crown.position.set(CASE + 9.5, 1.2, 0);
    const neck = new Mesh(new CylinderGeometry(3.1, 4, 8, 40), brass);
    neck.rotation.z = -Math.PI / 2;
    neck.position.set(CASE + 2.5, 1.2, 0);
    const bow = new Mesh(new TorusGeometry(10.5, 1.15, 18, 64), brass);
    bow.rotation.x = Math.PI / 2 - 0.42;
    bow.position.set(CASE + 13, 1.2, 0);
    this.group.add(this.crown, neck, bow, chain(worn));

    // Lid.
    const lid = new LatheGeometry(
      [[0.01, 5.2], [30, 4.7], [50, 3.5], [60, 1.9], [64, 0.7], [66.4, 0.6], [67, -0.4], [68.4, -0.6], [69, 0.6], [67.5, 2.4], [60, 4.6], [40, 6.6], [0.01, 7.6]].map(([x, y]) => new Vector2(x, y)),
      200,
    );
    const lp = lid.getAttribute('position') as BufferAttribute;
    const luv = lid.getAttribute('uv') as BufferAttribute;
    for (let i = 0; i < lp.count; i++) luv.setXY(i, lp.getX(i) / 136 + 0.5, lp.getZ(i) / 136 + 0.5);
    this.lidTexture = new CanvasTexture(this.lidCanvas);
    this.lidTexture.anisotropy = 16;
    const inside = metal('lid', '#d3a04a', 0.3);
    inside.side = DoubleSide;
    inside.roughnessMap = this.lidTexture;
    inside.map = this.lidTexture;
    inside.bumpMap = this.lidTexture;
    inside.bumpScale = 1.4;
    inside.roughness = 0.36;
    const plate = new Mesh(lid, inside);
    plate.position.set(0, 0, 69);
    plate.castShadow = true;
    this.lid.add(plate);
    this.lid.position.set(0, 7, -CASE - 0.5);
    this.lid.rotation.x = -2.14;
    const hinge = new Mesh(new CylinderGeometry(1.7, 1.7, 26, 24), worn);
    hinge.rotation.z = Math.PI / 2;
    hinge.position.copy(this.lid.position);
    this.group.add(this.lid, hinge);
    this.engrave([]);

    // Glass.
    const apex = 35;
    const base = 9.4;
    const w = 62.6;
    const sag = apex - base;
    const R = (w * w + sag * sag) / (2 * sag);
    const dome = new SphereGeometry(R, 96, 32, 0, Math.PI * 2, 0, Math.asin(w / R));
    this.glass = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uCrack: { value: 0 }, uAt: { value: new Vector2() }, uTime: world.uTime, uFrost: { value: 0 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ vN = normalize(normalMatrix * normal); vec4 v = modelViewMatrix * vec4(position,1.); vV = -v.xyz; vW = position + vec3(0.,' + (apex - R).toFixed(3) + ',0.); gl_Position = projectionMatrix * v; }',
      fragmentShader: /* glsl */ `
        uniform float uCrack, uTime, uFrost; uniform vec2 uAt; varying vec3 vN; varying vec3 vV; varying vec3 vW; ${NOISE}
        float window(vec2 p, vec2 s){ vec2 d = abs(p) - s; float o = smoothstep(.012, -.012, max(d.x, d.y)); return o * smoothstep(.0, .012, abs(p.x)) * smoothstep(.0, .012, abs(p.y)); }
        void main(){
          vec3 n = normalize(vN), v = normalize(vV);
          float f = pow(1. - abs(dot(n, v)), 3.2);
          vec3 r = reflect(-v, n);
          // The window of the room, and a warm lamp, somewhere behind your shoulder.
          float w1 = window(mat2(.97,.24,-.24,.97) * (r.xy - vec2(-.44,.47)), vec2(.085,.13));
          float lamp = smoothstep(.2, .0, length((r.xy - vec2(.62,.18)) * vec2(1., 2.4)));
          vec3 c = vec3(.75,.85,1.) * f * .5 + vec3(.85,.93,1.) * w1 * .34 + vec3(1.,.72,.4) * lamp * .1;
          float a = f * .26 + w1 * .2 + lamp * .06;
          float rim = smoothstep(56., 62.6, length(vW.xz));
          float ice = uFrost * rim * smoothstep(.3, .75, fbm2(vW.xz * .5) + rim * .35);
          c = mix(c, vec3(.9,.96,1.), ice); a = max(a, ice * .8);
          if (uCrack > 0.) {
            vec2 p = vW.xz - uAt; float d = length(p); float an = atan(p.y, p.x);
            float wob = (vnoise(p * .22) - .5) * .5 + (vnoise(p * .9) - .5) * .09;
            float k = (an + wob) * 13. / 6.2832; float id = floor(k); float len = 9. + 60. * hash12(vec2(id, 3.));
            float ray = smoothstep(.16, .02, abs(fract(k) - .5) * d * .48) * step(d, len * uCrack);
            float web = smoothstep(.2, .04, abs(fract(d * .13 + vnoise(vec2(id * 3.1, d * .06)) * .8) - .5) * 6.) * step(d, 24. * uCrack) * step(.45, hash12(vec2(id, floor(d * .13))));
            float cr = max(ray, web * .8) + smoothstep(2.4, .4, d) * .8;
            c += vec3(.95,.98,1.) * cr; a = max(a, cr * .72);
          }
          gl_FragColor = vec4(c, clamp(a, 0., 1.));
        }`,
    });
    const cover = new Mesh(dome, this.glass);
    cover.position.y = apex - R;
    cover.renderOrder = 10;
    this.group.add(cover);

    for (const c of this.group.children) {
      if (c === cover) continue;
      c.traverse((m) => {
        if ('isMesh' in m) m.castShadow = m.receiveShadow = true;
      });
    }
    wall.castShadow = lip.castShadow = body.castShadow = false;
  }

  /** Lap of the hour hand and of the minute hand, in turns. */
  hands(hour: number, minute: number): void {
    this.hour.rotation.y = -hour * Math.PI * 2;
    this.minute.rotation.y = -minute * Math.PI * 2;
  }

  wind(turn: number): void {
    this.crownTurn += turn;
    this.crown.rotation.set(this.crownTurn, 0, -Math.PI / 2, 'XYZ');
  }

  crack(share: number, x: number, z: number): void {
    this.glass.uniforms.uCrack!.value = share;
    (this.glass.uniforms.uAt!.value as Vector2).set(x, z);
  }

  frost(v: number): void {
    this.glass.uniforms.uFrost!.value = v;
  }

  /** Writes the lost ones on the inside of the lid. */
  engrave(graves: Grave[]): void {
    const c = this.lidCanvas.getContext('2d')!;
    const S = 1024;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.fillStyle = '#e9e4da';
    c.fillRect(0, 0, S, S);
    // Fine turning marks.
    for (let r = 30; r < 512; r += 3) {
      c.strokeStyle = `rgba(90,70,40,${0.05 + (r % 9) * 0.008})`;
      c.beginPath();
      c.arc(512, 512, r, 0, 7);
      c.stroke();
    }
    const ink = 'rgba(38,22,8,0.92)';
    c.strokeStyle = c.fillStyle = ink;
    for (const [r, w] of [[452, 3], [440, 1.5]] as const) {
      c.lineWidth = w;
      c.beginPath();
      c.arc(512, 512, r, 0, 7);
      c.stroke();
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (graves.length === 0) {
      c.font = `italic 46px ${SERIF}`;
      c.fillText('To whom it may concern,', 512, 420);
      c.font = `64px ${SERIF}`;
      c.fillText('there were six of us.', 512, 500);
      c.font = `italic 34px ${SERIF}`;
      c.fillText('(room left for updates)', 512, 580);
    } else {
      c.font = `italic 42px ${SERIF}`;
      c.fillText('No longer ticking', 512, 172);
      const step = Math.min(176, 610 / graves.length);
      const top = 560 - (step * graves.length) / 2;
      graves.forEach((g, i) => {
        const y = top + i * step + step * 0.3;
        c.font = `${Math.min(88, step * 0.56)}px ${SERIF}`;
        c.fillText(g.title, 512, y, 760);
        c.font = `italic ${Math.min(50, step * 0.34)}px ${SERIF}`;
        c.fillText(g.line, 512, y + step * 0.45, 780);
      });
    }
    this.lidTexture.needsUpdate = true;
  }
}

function canvas(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

/** Polished metal with hairline scratches and a few fingerprints. */
function metal(key: string, color: string, roughness: number): MeshStandardMaterial {
  return patch(new MeshStandardMaterial({ color, metalness: 1, roughness, envMapIntensity: 1.25 }), {
    key: `metal-${key}`,
    vertexHead: 'varying vec3 vM;',
    vertex: 'vM = position;',
    fragmentHead: 'varying vec3 vM;',
    roughness: /* glsl */ `
      { vec2 q = vM.xz + vM.y * vec2(.7, .3);
        float smudge = fbm2(q * .16) - .45; float hair = vnoise(vec2(q.x * .8 + q.y * .3, q.y * 14.)) - .5;
        roughnessFactor = clamp(roughnessFactor + smudge * .22 + hair * .07, .06, 1.); }`,
  });
}

/** Roman numerals, a year track and the four seasons, painted on enamel. */
function dial(): HTMLCanvasElement {
  const S = 4096;
  const k = canvas(S);
  const c = k.getContext('2d')!;
  const u = S / 2 / RING; // pixels per unit
  c.fillStyle = '#f4ead6';
  c.fillRect(0, 0, S, S);
  c.translate(S / 2, S / 2);
  const ink = '#1d1a16';
  const arc = (r: number, w: number, color: string, a0 = 0, a1 = Math.PI * 2): void => {
    c.strokeStyle = color;
    c.lineWidth = w * u;
    c.beginPath();
    c.arc(0, 0, r * u, a0 - Math.PI / 2, a1 - Math.PI / 2);
    c.stroke();
  };
  const seasons: [string, string][] = [['#6f9c3d', 'SPRING'], ['#d8a323', 'SUMMER'], ['#b4532a', 'AUTUMN'], ['#6d9fc4', 'WINTER']];
  seasons.forEach(([color, name], i) => {
    const a = (i * Math.PI) / 2;
    arc(51.3, 0.75, color, a + 0.012, a + Math.PI / 2 - 0.012);
    curved(name, a + Math.PI / 4, 52.75, 1.25, color);
  });
  function curved(text: string, mid: number, r: number, size: number, color: string): void {
    c.fillStyle = color;
    c.font = `600 ${size * u}px ${SERIF}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const flip = Math.cos(mid) < -0.05;
    const gap = (size * 0.98) / r;
    [...text].forEach((ch, i) => {
      const o = (i - (text.length - 1) / 2) * gap;
      const a = flip ? mid - o : mid + o;
      c.save();
      c.rotate(a);
      c.translate(0, -r * u);
      if (flip) c.rotate(Math.PI);
      c.fillText(ch, 0, 0);
      c.restore();
    });
  }
  arc(60.3, 0.16, ink);
  arc(59.1, 0.16, ink);
  for (let i = 0; i < 144; i++) {
    c.save();
    c.rotate((i / 144) * Math.PI * 2);
    c.fillStyle = ink;
    const big = i % 12 === 0;
    c.fillRect(-(big ? 0.28 : 0.07) * u, -60.3 * u, (big ? 0.56 : 0.14) * u, 1.2 * u);
    c.restore();
  }
  ROMAN.forEach((n, i) => {
    c.save();
    c.rotate((i / 12) * Math.PI * 2);
    c.translate(0, -56 * u);
    c.scale(0.82, 1);
    c.fillStyle = ink;
    c.font = `${6.1 * u}px ${SERIF}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(n, 0, 0.35 * u);
    c.restore();
  });
  curved('TICK TOCK EXTINCT', Math.PI * 1.75, 56.4, 1.02, '#8e2f2b');
  curved('NOT WATER RESISTANT', Math.PI * 0.75, 56.4, 1.02, '#8e2f2b');
  curved('TWELVE YEARS', Math.PI * 0.25, 56.4, 1.02, '#8e2f2b');
  curved('ONE LAP', Math.PI * 1.25, 56.4, 1.02, '#8e2f2b');
  // Hairline cracks in old enamel.
  c.strokeStyle = 'rgba(80,60,40,0.16)';
  c.lineWidth = 1.6;
  for (let i = 0; i < 46; i++) {
    const a = i * 2.399;
    let x = Math.sin(a) * 51 * u;
    let y = Math.cos(a) * 51 * u;
    c.beginPath();
    c.moveTo(x, y);
    for (let j = 0; j < 7; j++) {
      x += (Math.sin(a + Math.sin(i * 7 + j * 3)) * 60 * (i % 3)) / 2;
      y += (Math.cos(a + Math.sin(i * 7 + j * 3)) * 60 * (i % 3)) / 2;
      c.lineTo(x, y);
    }
    c.stroke();
  }
  return k;
}

/** A thin openwork hand of blued steel that bends down towards its tip. */
function hand(length: number, w: number, moon: boolean): BufferGeometry {
  const s = new Shape();
  const right: [number, number][] = [];
  const at = (t: number): number => {
    // Slim, a swelling where the ornament sits, and a needle at the end.
    const o = moon ? 0.72 : 0.8;
    const d = Math.abs(t - o) / 0.07;
    const base = w * 0.36 * (1 - t * 0.35);
    const swell = d < 1 ? Math.sqrt(1 - d * d) * (moon ? 2.7 : 1.6) : 0;
    const tip = t > 0.94 ? (1 - t) / 0.06 : 1;
    return Math.max(base, swell) * tip;
  };
  const N = 90;
  for (let i = 0; i <= N; i++) right.push([at(i / N), (i / N) * length]);
  s.moveTo(-w, -6);
  s.lineTo(w, -6);
  for (const [x, y] of right) s.lineTo(x, y);
  for (const [x, y] of [...right].reverse().slice(1)) s.lineTo(-x, y);
  s.closePath();
  const hole = new Path();
  const o = (moon ? 0.72 : 0.8) * length;
  const hr = moon ? 1.95 : 1;
  hole.absellipse(0, o, hr, 0.07 * length * 0.74, 0, Math.PI * 2, true, 0);
  s.holes.push(hole);
  const g = new ExtrudeGeometry(s, { depth: 0.34, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.12, bevelSegments: 2, curveSegments: 24 });
  const p = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const v = p.getY(i);
    const t = Math.max(0, v / 58);
    p.setXYZ(i, x, 26.2 - 16.6 * Math.pow(t, 2.5) + p.getZ(i), -v);
  }
  g.computeVertexNormals();
  return g;
}

function chain(material: MeshStandardMaterial): InstancedMesh {
  const curve = new CatmullRomCurve3([
    new Vector3(CASE + 23, 1, 2), new Vector3(CASE + 33, TABLE + 4, 9), new Vector3(CASE + 48, TABLE + 1.4, 26), new Vector3(CASE + 52, TABLE + 1.4, 56),
    new Vector3(CASE + 26, TABLE + 1.4, 82), new Vector3(CASE - 6, TABLE + 1.4, 96), new Vector3(CASE - 30, TABLE + 1.4, 122), new Vector3(CASE - 10, TABLE + 1.4, 156),
  ]);
  const length = curve.getLength();
  const n = Math.floor(length / 4.1);
  const link = new TorusGeometry(1.9, 0.52, 10, 28);
  link.scale(1.5, 1, 1);
  const mesh = new InstancedMesh(link, material, n);
  const o = new Object3D();
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    o.position.copy(curve.getPointAt(t));
    const d = curve.getTangentAt(t);
    o.rotation.set(i % 2 === 0 ? 0.5 : Math.PI / 2 + 0.15, -Math.atan2(d.z, d.x), Math.asin(d.y) * 0.8, 'YZX');
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function table(): Mesh {
  const wood = patch(new MeshStandardMaterial({ roughness: 0.42, metalness: 0, envMapIntensity: 0.55 }), {
    key: 'table',
    vertexHead: 'varying vec3 vT;',
    vertex: 'vT = position;',
    fragmentHead: 'varying vec3 vT; float gGrain;',
    color: /* glsl */ `
      vec2 q = vT.xy * vec2(.013, .1);
      float plank = floor((vT.y + 400.) / 46.);
      q.x += hash12(vec2(plank, 2.)) * 30.;
      float w = fbm2(q * 2. + fbm2(q * 1.3) * 2.);
      float bow = fbm2(vec2(vT.x * .012 + plank * 5., vT.y * .06)) * 9.;
      float rings = abs(fract((vT.y * .16 + bow) * .5) - .5) * 2.;
      float fibre = fbm2(vec2(vT.x * .3 + plank * 9., (vT.y + bow * 2.) * 5.));
      float pores = smoothstep(.62, .8, vnoise(vec2(vT.x * .42 + plank * 3., vT.y * 7.))) * smoothstep(.35, .7, w);
      gGrain = fibre * .42 + rings * .34 + w * .3;
      vec3 c = mix(vec3(.052,.021,.011), vec3(.185,.083,.038), smoothstep(.2, .86, gGrain));
      c *= 1. - pores * .42;
      c *= .82 + .3 * hash12(vec2(plank, 7.));
      float seam = abs(fract((vT.y + 400.) / 46.) - .5);
      c *= smoothstep(.5, .492, seam) * .85 + .15;
      diffuseColor.rgb = c;`,
    roughness: 'roughnessFactor = .3 + gGrain * .3;',
  });
  const m = new Mesh(new PlaneGeometry(1600, 1200), wood);
  m.rotation.x = -Math.PI / 2;
  m.position.y = TABLE;
  m.receiveShadow = true;
  return m;
}

/** Christmas lights at the far end of the table. The camera turns them into discs. */
export class FairyLights {
  readonly group = new Group();
  private readonly bulbs: InstancedMesh;
  private readonly base: Color[] = [];

  constructor() {
    const warm = ['#ffb14a', '#ffcf7a', '#ff9a3c', '#ff5a3a', '#6ddc7a', '#64a8ff', '#ffb14a', '#ffd9a0'];
    const n = 120;
    this.bulbs = new InstancedMesh(new SphereGeometry(1, 12, 8), new MeshBasicMaterial({ color: '#fff' }), n);
    const o = new Object3D();
    for (let i = 0; i < n; i++) {
      const row = i % 4;
      const f = Math.floor(i / 4) / 29;
      // Two strings lie on the table behind the watch, two hang on the wall.
      const wave = Math.sin(f * 17 + row * 2.1);
      if (row < 2) o.position.set((f - 0.5) * 520 + row * 8, TABLE + 1.6, -150 - row * 62 + wave * 26);
      else o.position.set((f - 0.5) * 860, 40 + (row - 2) * 70 + wave * 20, -400);
      o.scale.setScalar((row < 2 ? 1.25 : 2.4) + ((i * 7) % 5) * 0.16);
      o.updateMatrix();
      this.bulbs.setMatrixAt(i, o.matrix);
      const c = new Color(warm[(i * 5 + row) % warm.length]!);
      this.base.push(c);
      this.bulbs.setColorAt(i, c);
    }
    this.group.add(this.bulbs);
  }

  update(time: number): void {
    const c = new Color();
    this.base.forEach((b, i) => {
      const v = 9 * (0.62 + 0.38 * Math.sin(time * (0.5 + (i % 7) * 0.13) + i * 2.1));
      this.bulbs.setColorAt(i, c.copy(b).multiplyScalar(v));
    });
    this.bulbs.instanceColor!.needsUpdate = true;
  }
}

/** The room that the brass reflects. Never seen directly. */
export function room(): Scene {
  const s = new Scene();
  const box = (w: number, h: number, d: number, at: [number, number, number], color: string, power: number): void => {
    const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) }));
    m.position.set(...at);
    s.add(m);
  };
  const shell = new Mesh(new BoxGeometry(40, 24, 40), new MeshBasicMaterial({ color: new Color('#2a1d14'), side: BackSide }));
  s.add(shell);
  box(40, 0.2, 40, [0, -11, 0], '#2b160c', 1);
  box(40, 0.2, 40, [0, 11.8, 0], '#4a3a2c', 1);
  // A tall cold window in four panes, a warm lamp, a long strip.
  for (const [x, y] of [[-3, 5.4], [0.6, 5.4], [-3, 0.6], [0.6, 0.6]] as const) box(3.2, 4.4, 0.2, [x - 8, y + 1, 19], '#bcd8ff', 9);
  box(5, 5, 0.2, [13, 4, 17], '#ffbe73', 11);
  box(12, 0.2, 5, [4, 11.4, -4], '#ffe7c4', 7);
  box(0.2, 9, 6, [-19.4, 2, -6], '#ff9a4a', 3.4);
  box(0.2, 5, 9, [19.4, 3, 0], '#ffd9a8', 4);
  for (let i = 0; i < 14; i++) box(0.4, 0.4, 0.4, [-16 + i * 2.5, 3 + Math.sin(i) * 1.4, -19], '#ffc46a', 22);
  return s;
}

