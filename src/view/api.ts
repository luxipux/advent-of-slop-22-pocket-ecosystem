// What the page needs from a picture of the island. There are two: the watch, and a flat map for browsers without WebGL.
import type { Sim } from '../sim.ts';
import type { Grave } from './watch.ts';

export interface View {
  readonly kind: '3d' | 'flat';
  readonly followed: number | null;
  /** Whether the dead leave ghosts. */
  haunted: boolean;
  /** The followed animal is gone. */
  onLost: () => void;
  onPick: (id: number | null) => void;
  portraits(): string[];
  load(sim: Sim): void;
  /** The opening shot. `quiet` skips it, for a picture swapped in half way through. */
  open(quiet?: boolean): void;
  resize(): void;
  /** Space covered by panels, in CSS pixels. */
  inset(left: number, bottom: number, top?: number): void;
  /** `clock` overrides what the hands show, in steps. */
  frame(sim: Sim, dt: number, steps: number, share: number, clock?: number): void;
  follow(id: number | null): void;
  tag(): { x: number; y: number } | null;
  wind(turn: number): void;
  drop(onHit: () => void): void;
  crack(x: number, z: number): void;
  engrave(graves: Grave[]): void;
  /** Step back to read the lid. */
  lid(on: boolean): void;
  turn(az: number, el: number): void;
  lean(f: number): void;
  shot(w: number, h: number): HTMLCanvasElement;
  dispose(): void;
}
