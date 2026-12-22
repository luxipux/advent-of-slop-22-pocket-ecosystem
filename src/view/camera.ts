// A hand-held camera on a string: drag to walk around the table, wheel or pinch to lean in, or follow one animal.
import { PerspectiveCamera, Vector3 } from 'three';

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const FOV = 27;

export interface Pose {
  az: number;
  el: number;
  dist: number;
}

export class Rig {
  readonly camera = new PerspectiveCamera(FOV, 1, 2, 2400);
  readonly target = new Vector3(0, 0, 0);
  /** Where we are, and where the player wants us to be. */
  now: Pose = { az: 0.75, el: 0.13, dist: 210 };
  want: Pose = { az: 0.24, el: 0.79, dist: 330 };
  zoom = 1;
  following = false;
  /** Step back and look at the engraving on the lid. */
  lid = false;
  shake = 0;
  /** Something stands between us and the animal we follow, so look over it. */
  blocked = false;
  private rise = 0;
  /** Called on a tap that was not a drag. */
  onTap: (x: number, y: number) => void = () => {};
  /** Keeps the camera out of the mountain. */
  floor: (x: number, z: number) => number = () => -10;

  private home = 330;
  private macro: Pose = { az: 0.5, el: 0.36, dist: 26 };
  private readonly wantTarget = new Vector3();
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private moved = 0;
  private flight = 0;
  private flightFrom: Pose = { ...this.now };
  private flightTarget = new Vector3();
  private insetLeft = 0;
  private insetBottom = 0;
  private shownLeft = -1;
  private shownBottom = 0;
  private w = 1;
  private h = 1;

  constructor(private readonly el: HTMLElement, private readonly reduced: boolean) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) this.moved = 0;
      else this.pinch = this.spread();
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (p === undefined) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      this.moved += Math.abs(dx) + Math.abs(dy);
      if (this.pointers.size === 1) {
        if (this.moved > 5) this.turn(-dx * 0.0052, dy * 0.0042);
      } else {
        const s = this.spread();
        if (this.pinch > 0) this.lean(this.pinch / s);
        this.pinch = s;
        this.moved += 99;
      }
    });
    const up = (e: PointerEvent): void => {
      const had = this.pointers.delete(e.pointerId);
      if (had && this.pointers.size === 0 && this.moved <= 5 && e.type === 'pointerup') this.onTap(e.clientX, e.clientY);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.lean(Math.exp(clamp(e.deltaY, -120, 120) * 0.0014));
    }, { passive: false });
  }

  private spread(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) : 0;
  }

  turn(az: number, el: number): void {
    this.flight = 1;
    const p = this.following ? this.macro : this.want;
    p.az = this.following ? p.az + az : clamp(p.az + az, -1.15, 1.15);
    p.el = clamp(p.el + el, this.following ? 0.1 : 0.2, 1.45);
  }

  lean(f: number): void {
    this.flight = 1;
    if (this.following) this.macro.dist = clamp(this.macro.dist * f, 9, 90);
    else this.zoom = clamp(this.zoom * f, 0.28, 1.35);
  }

  /** Space covered by the panels, in CSS pixels. */
  inset(left: number, bottom: number): void {
    this.insetLeft = left;
    this.insetBottom = bottom;
    if (this.shownLeft < 0) {
      this.shownLeft = left;
      this.shownBottom = bottom;
    }
    this.resize(this.w, this.h);
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    const c = this.camera;
    c.aspect = w / h;
    c.setViewOffset(w, h, -Math.max(0, this.shownLeft) / 2, this.shownBottom / 2, w, h);
    c.updateProjectionMatrix();
    // Far enough for the whole case and the crown to fit into what is left of the window.
    const t = Math.tan((FOV * Math.PI) / 360);
    const fw = (w - this.insetLeft) / h;
    const fh = (h - this.insetBottom) / h;
    this.home = Math.max(85 / (t * fw), 74 / (t * fh));
  }

  /** The opening shot. */
  open(quiet = false): void {
    if (this.reduced || quiet) {
      this.flight = 1;
      this.settle();
      return;
    }
    this.now = { az: -1.0, el: 0.085, dist: 200 };
    this.target.set(0, 12, 0);
    this.flight = 0;
    this.flightFrom = { ...this.now };
    this.flightTarget.copy(this.target);
  }

  private settle(): void {
    this.now = { ...this.want, dist: this.home * this.zoom };
    this.target.set(0, 0, 0);
  }

  follow(p: { x: number; y: number; z: number; size: number; tall: number } | null): void {
    if (p === null) {
      this.following = false;
      return;
    }
    if (!this.following) {
      this.following = true;
      this.flight = 1;
      this.macro = { az: this.now.az + 0.35, el: 0.38, dist: 13 * Math.max(1, p.size) + p.tall * p.size * 3.4 };
    }
    this.wantTarget.set(p.x, p.y + p.tall * p.size * 0.72, p.z);
  }

  update(dt: number, time: number): void {
    const n = this.now;
    const s = this.reduced ? 1 : 1 - Math.exp(-dt * 4);
    if (Math.abs(this.insetLeft - this.shownLeft) + Math.abs(this.insetBottom - this.shownBottom) > 0.5) {
      this.shownLeft += (this.insetLeft - this.shownLeft) * s;
      this.shownBottom += (this.insetBottom - this.shownBottom) * s;
      this.resize(this.w, this.h);
    }
    if (!this.following) this.wantTarget.set(0, this.lid ? 39 : 1, this.lid ? -33 : 0);
    this.rise += ((this.following && this.blocked ? 1 : 0) - this.rise) * (1 - Math.exp(-dt * (this.blocked ? 2.5 : 0.8)));
    const w = this.following
      ? { ...this.macro, el: this.macro.el + Math.max(0, 1.2 - this.macro.el) * this.rise }
      : { az: this.want.az, el: this.want.el - (this.lid ? 0.36 : 0), dist: this.home * this.zoom * (this.lid ? 1.6 : 1) };
    if (this.flight < 1) {
      this.flight = Math.min(1, this.flight + dt / 6.5);
      const f = this.flight;
      const e = f * f * f * (f * (f * 6 - 15) + 10);
      const a = this.flightFrom;
      n.az = a.az + (w.az - a.az) * e;
      n.el = a.el + (w.el - a.el) * e * e;
      n.dist = a.dist + (w.dist - a.dist) * e;
      this.target.lerpVectors(this.flightTarget, this.wantTarget, e);
    } else {
      const k = this.reduced ? 1 : 1 - Math.exp(-dt * 4.2);
      n.az += (w.az - n.az) * k;
      n.el += (w.el - n.el) * k;
      n.dist += (w.dist - n.dist) * k;
      this.target.lerp(this.wantTarget, this.reduced ? 1 : 1 - Math.exp(-dt * (this.following ? 5 : 3.4)));
    }
    // A breath of movement, so that the light keeps sliding over the brass.
    const drift = this.reduced ? 0 : Math.sin(time * 0.17) * 0.035;
    const az = n.az + (this.following ? 0 : drift);
    const c = this.camera;
    c.position.set(
      this.target.x + Math.sin(az) * Math.cos(n.el) * n.dist, this.target.y + Math.sin(n.el) * n.dist, this.target.z + Math.cos(az) * Math.cos(n.el) * n.dist,
    );
    const r = Math.hypot(c.position.x, c.position.z);
    const floor = r < 50 ? this.floor(c.position.x, c.position.z) + 1.2 : r < 76 ? 13 : -10;
    c.position.y = Math.max(c.position.y, floor);
    if (this.shake > 0.001 && !this.reduced) {
      c.position.x += Math.sin(time * 71) * this.shake * 2.4;
      c.position.y += Math.sin(time * 83 + 1) * this.shake * 2.4;
      this.shake *= Math.exp(-dt * 4.5);
    }
    c.near = clamp(n.dist * 0.04, 0.4, 12);
    c.lookAt(this.target);
    c.updateProjectionMatrix();
  }
}
