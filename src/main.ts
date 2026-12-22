// Winds everything up: the simulation runs on its own clock, the view and the leaflet only watch.
import './style.css';
import { Sound } from './audio.ts';
import { postcard } from './postcard.ts';
import {
  END, SPECIES, STEPS_PER_SECOND, YEAR, cloneRules, decodeSetup, defaultRules, encodeSetup, nameOf, type Change, type Setup,
} from './rules.ts';
import { Sim, type Animal } from './sim.ts';
import {
  betWon, changeLine, digest, dropLine, extinctNote, forecast, grave, lastNote, report, tally, twinLine, yearOf, type Tally,
} from './story.ts';
import { UI } from './ui.ts';
import type { View } from './view/api.ts';
import { FlatView } from './view/flat.ts';

const MEDDLING = 380; // the link has room for 400
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sound = new Sound();
const newSeed = (): number => Math.floor(Math.random() * 0xffffffff) + 1;

let setup: Setup = decodeSetup(location.hash) ?? { seed: newSeed(), rules: defaultRules(), bet: -1, journal: [] };
let replay = decodeSetup(location.hash) !== null;
let sim = preview();
let speed = 1;
let before = 1;
let acc = 0;
let beat = 0;
let winding = 0;
let lid = false;
let falling = false;
let played = 0; // journal entries already applied in a replay
let heard = 0; // events already reported
let count: Tally = tally(sim);
let twin: Sim | null = null;
let who: { name: string; sp: number } | null = null;
let view: View;
let pics: string[] = [];
let photos: string[] | null = null; // portraits taken by the 3D watch, kept for the map too
let switching = false;

const CHOICE = 'tick-tock-view';
const WATCH_LABEL = 'An open pocket watch with a living island where the dial should be. Arrow keys turn it, plus and minus zoom.';
const MAP_LABEL = 'A map of the island inside the watch.';

/** The same island, but one animal stands half a step to the left. That is enough to not give the ending away. */
function preview(): Sim {
  const s = new Sim(setup.seed, setup.rules);
  const a = s.animals[Math.floor(Math.random() * s.animals.length)];
  if (a) a.x += 0.3 + Math.random() * 0.4;
  return s;
}

const ui = new UI(document.querySelector<HTMLElement>('#app')!, {
  dial(id, value, done) {
    if (ui.state === 'setup') {
      setup.rules[id] = value;
      sim.apply({ t: sim.t, kind: id, value });
    } else if (ui.state === 'run' && done && sim.rules[id] !== value) meddle({ t: sim.t, kind: id, value });
  },
  law(id, on) {
    if (ui.state === 'setup') {
      setup.rules.laws[id] = on;
      sim.apply({ t: sim.t, kind: 'law', law: id, on });
    } else if (ui.state === 'run') meddle({ t: sim.t, kind: 'law', law: id, on });
  },
  bet: (sp) => (setup.bet = sp),
  wind,
  speed: setSpeed,
  drop: letGo,
  sound: () => ui.toggle('sound', sound.toggle()),
  lid: () => showLid(!lid),
  view: () => void switchView(),
  look(sp) {
    const all = sim.animals.filter((a) => a.sp === sp);
    const next = all.find((a) => a.id > (view.followed ?? 0)) ?? all[0];
    follow(next?.id ?? null);
  },
  unfollow: () => follow(null),
  again(same) {
    begin({ seed: same ? setup.seed : newSeed(), rules: cloneRules(setup.rules), bet: -1, journal: [] });
  },
  own: () => begin({ seed: setup.seed, rules: cloneRules(setup.rules), bet: -1, journal: [] }),
  link: () => void copy(),
  postcard: () => void save(),
});

function begin(s: Setup): void {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  replay = false;
  setup = s;
  twin = null;
  showLid(false);
  load(preview());
  ui.setup(setup, false);
  layout();
}

function load(s: Sim): void {
  sim = s;
  acc = 0;
  played = heard = 0;
  count = tally(sim);
  falling = false;
  who = null;
  ui.tag(null);
  view.load(sim);
}

function wind(): void {
  sound.wake();
  sound.wind();
  load(new Sim(setup.seed, setup.rules));
  ui.run(setup, setup.rules);
  setSpeed(1);
  ui.tick(sim, null);
  winding = reduced ? 0.2 : 1.25;
  layout();
  document.querySelector<HTMLElement>('#scene')!.focus({ preventScroll: true });
}

function setSpeed(n: number): void {
  if (n > 0) before = n;
  speed = n;
  view.haunted = n < 8;
  ui.speed(n);
}

function showLid(on: boolean): void {
  lid = on;
  if (on) follow(null);
  view.lid(on);
  ui.toggle('lid', on);
}

function meddle(c: Change): void {
  if (replay) return;
  setup.journal.push(c);
  sim.apply(c);
  if (c.kind !== 'drop') ui.say({ line: changeLine(c) });
  if (setup.journal.length >= MEDDLING) {
    ui.glue();
    ui.say({ line: 'The knobs came off. You will have to live with these rules.' });
  }
}

function letGo(): void {
  if (ui.state !== 'run' || replay || falling || sim.dropped) return;
  falling = true;
  ui.dropped();
  follow(null);
  const mine = sim;
  view.drop(() => {
    if (sim !== mine || ui.state !== 'run') return;
    meddle({ t: sim.t, kind: 'drop' });
    listen();
  });
}

function follow(id: number | null): void {
  const a = id === null ? undefined : sim.animals.find((o) => o.id === id);
  if (a !== undefined && lid) showLid(false);
  view.follow(a?.id ?? null);
  who = a === undefined ? null : { name: nameOf(a.id), sp: a.sp };
  if (a === undefined) ui.tag(null);
}

function describe(a: Animal): string {
  const s = SPECIES[a.sp]!;
  const years = Math.floor(a.age / YEAR);
  const looks: string[] = [];
  if (a.size > 1.13) looks.push('big');
  else if (a.size < 0.87) looks.push('small');
  if (a.fur > 1.15) looks.push('fluffy');
  else if (a.fur < 0.85) looks.push('a bit bald');
  if (a.legs > 1.15) looks.push('long legs');
  else if (a.legs < 0.85) looks.push('short legs');
  const full = a.energy / (100 * a.size * (sim.rules.laws.huge ? 2 : 1));
  const mood = full < 0.3 ? 'starving' : full < 0.5 ? 'hungry' : a.eating ? 'eating' : null;
  if (mood) looks.push(mood);
  return `${s.name}, ${years === 0 ? 'under a year old' : years === 1 ? '1 year old' : `${years} years old`}${looks.length ? `, ${looks.join(', ')}` : ''}`;
}

/** Tells the player what the simulation has done since we last asked. */
function listen(): void {
  while (heard < sim.events.length) {
    const e = sim.events[heard++]!;
    if (e.kind === 'extinct') {
      ui.extinct(extinctNote(e));
      sound.bell();
      view.engrave(graves());
    } else if (e.kind === 'last') {
      ui.say({ ...lastNote(e), look: true });
      sound.last();
    } else {
      view.crack(e.x, e.z);
      sound.crash();
      ui.say({ line: dropLine(e.deaths) });
    }
  }
}

const graves = (): ReturnType<typeof grave>[] =>
  sim.fates.filter((f) => f.extinctAt !== null).sort((a, b) => a.extinctAt! - b.extinctAt!).map(grave);

function step(): void {
  if (replay) {
    while (played < setup.journal.length && setup.journal[played]!.t <= sim.t) {
      const c = setup.journal[played++]!;
      sim.apply(c);
      ui.sync(sim.rules);
      if (c.kind !== 'drop') ui.say({ line: changeLine(c) });
    }
    // Start the fall early enough to land on time.
    const soon = setup.journal.find((c) => c.kind === 'drop');
    if (soon && !falling && soon.t - sim.t <= 1.05 * STEPS_PER_SECOND * speed) {
      falling = true;
      view.drop(() => {});
    }
  }
  sim.step();
  listen();
  if (sim.t % YEAR === 0 && sim.t < END) {
    const y = yearOf(sim.t);
    const now = tally(sim);
    const d = digest(count, now);
    count = now;
    if (d !== null) ui.say({ title: `Year ${y - 1}:`, line: d });
    const f = forecast(y, sim.moods[y - 1] ?? 0);
    if (f !== null) ui.say({ line: f });
  }
}

function finish(): void {
  if (falling && !sim.dropped) falling = false;
  follow(null);
  ui.report(report(sim, setup, !replay), sim, !replay);
  const won = betWon(setup.bet, sim.fates);
  if (won !== false) sound.chime();
  showLid(true);
  twin = new Sim(setup.seed, defaultRules());
  layout();
}

function advance(dt: number): void {
  const mode = ui.state;
  let steps = 0;
  if (mode === 'setup') {
    steps = Math.min(dt, 0.1) * STEPS_PER_SECOND;
    acc += steps;
    while (acc >= 1) {
      acc -= 1;
      sim.step();
    }
    if (sim.t >= END - 2 || sim.animals.length < 4) load(preview());
  } else if (mode === 'run' && winding > 0) {
    winding -= dt;
    view.wind(dt * 9);
  } else if (mode === 'run') {
    steps = Math.min(dt, 0.1) * STEPS_PER_SECOND * speed;
    acc += steps;
    beat += steps;
    const gap = speed === 1 ? 5 : speed === 3 ? 10 : 20;
    if (beat >= gap) {
      beat %= gap;
      sound.tick();
    }
    while (acc >= 1 && sim.t < END && sim.animals.length > 0) {
      acc -= 1;
      step();
    }
    if (sim.t >= END || sim.animals.length === 0) {
      acc = 0;
      finish();
    } else ui.tick(sim, view.followed);
  } else if (twin !== null) {
    for (let i = 0; i < 50 && twin.t < END; i++) twin.step();
    if (twin.t >= END) {
      ui.twin(twinLine(setup, sim.fates, twin.fates, !replay));
      twin = null;
    }
  }
  view.frame(sim, dt, steps, acc, ui.state === 'setup' ? 0 : undefined);
  const a = view.followed === null ? undefined : sim.animals.find((o) => o.id === view.followed);
  if (a !== undefined && who !== null) ui.tag(view.tag(), who.name, describe(a));
  else if (view.followed !== null && who !== null) ui.tag(view.tag(), who.name, 'no longer with us');
  else ui.tag(null);
}

const link = (): string => `${location.origin}${location.pathname}#${encodeSetup(setup)}`;

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(link());
    ui.flash('link', 'Copied');
  } catch {
    ui.manual(link());
  }
}

async function save(): Promise<void> {
  try {
    const blob = await postcard(view.shot(1200, 800), report(sim, setup).headline, sim.fates, pics);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'tick-tock-extinct.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    ui.flash('card', 'Saved');
  } catch {
    ui.flash('card', 'The camera jammed');
  }
}

function layout(): void {
  const r = ui.room();
  view.inset(r.left, r.bottom, r.top);
}

function connect(v: View): void {
  view = v;
  view.onPick = (id) => {
    if (ui.state === 'report') return;
    follow(id);
  };
  view.onLost = () => {
    if (who !== null && ui.state === 'run') ui.say({ line: `${who.name} the ${SPECIES[who.sp]!.name} is no longer with us.` });
    who = null;
    ui.tag(null);
  };
  view.resize();
  document.documentElement.dataset.view = v.kind;
  ui.viewButton(v.kind);
}

/** A canvas can only ever be one kind of picture, so every swap starts with a new one. */
function freshCanvas(label: string): HTMLCanvasElement {
  const old = document.querySelector<HTMLCanvasElement>('#scene')!;
  const c = old.cloneNode(false) as HTMLCanvasElement;
  c.removeAttribute('style');
  c.setAttribute('aria-label', label);
  old.replaceWith(c);
  return c;
}

const flatten = (): void => connect(new FlatView(freshCanvas(MAP_LABEL)));

/** False when this machine cannot draw the watch. The 3D code is only downloaded when somebody wants it. */
async function raise(): Promise<boolean> {
  try {
    const { World3D } = await import('./view/index.ts');
    const canvas = freshCanvas(WATCH_LABEL);
    const world = new World3D(canvas, reduced);
    canvas.addEventListener('webglcontextlost', () => {
      if (view !== world) return; // we let go of it ourselves
      follow(null);
      flatten();
      settle();
      ui.say({ line: 'Your graphics card let go of the watch. Here is a map instead.' });
    });
    photos ??= world.portraits();
    connect(world);
    return true;
  } catch {
    return false;
  }
}

/** Shows a newly connected picture everything that has happened so far. */
function settle(): void {
  pics = photos ?? view.portraits();
  ui.passports(pics);
  view.load(sim);
  view.haunted = speed < 8;
  view.engrave(graves());
  const fall = sim.events.find((e) => e.kind === 'drop');
  if (fall?.kind === 'drop') view.crack(fall.x, fall.z);
  view.lid(lid);
  layout();
  view.open(true);
  // A watch that was in the air during the swap lands now.
  if (falling && !sim.dropped && !replay && ui.state === 'run') {
    meddle({ t: sim.t, kind: 'drop' });
    listen();
  }
}

async function switchView(): Promise<void> {
  if (switching) return;
  switching = true;
  const old = view;
  let broken = false;
  follow(null);
  if (old.kind === '3d') {
    flatten();
    old.dispose();
    remember('flat');
  } else {
    ui.viewButton('flat', 'loading');
    const up = await raise();
    follow(null);
    if (up) {
      remember('3d');
      const url = new URL(location.href);
      url.searchParams.delete('flat');
      history.replaceState(null, '', url);
    } else {
      flatten();
      broken = true;
    }
  }
  settle();
  if (broken) ui.viewButton('flat', 'broken');
  switching = false;
}

function remember(kind: View['kind']): void {
  try {
    localStorage.setItem(CHOICE, kind);
  } catch {
    // Private windows may refuse. The choice then lasts until the page is closed.
  }
}

function wantsMap(): boolean {
  if (new URLSearchParams(location.search).has('flat')) return true;
  try {
    return localStorage.getItem(CHOICE) === 'flat';
  } catch {
    return false;
  }
}

async function boot(): Promise<void> {
  if (wantsMap() || !(await raise())) flatten();
  pics = photos ?? view.portraits();
  ui.passports(pics);
  ui.setup(setup, replay);
  view.load(sim);
  layout();
  view.open();
  let last = performance.now();
  const loop = (now: number): void => {
    advance(Math.max(0, now - last) / 1000);
    last = now;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  if (import.meta.env.DEV) {
    // For checking by hand in a tab that is not visible, where the browser stops the animation clock.
    Object.assign(window, {
      o: {
        postcard: () => postcard(view.shot(1200, 800), report(sim, setup).headline, sim.fates, pics),
        tick: (n: number, dt = 1 / 60): void => {
          for (let i = 0; i < n; i++) advance(dt);
          last = performance.now();
        },
        get view() { return view; },
        get sim() { return sim; },
        get setup() { return setup; },
        link,
      },
    });
  }
}

addEventListener('resize', () => {
  if (view === undefined) return;
  view.resize();
  layout();
});
addEventListener('hashchange', () => location.reload());
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || view === undefined) return;
  const on = e.target as Element;
  if (e.key === 'Escape') {
    if (lid && ui.state === 'run') showLid(false);
    follow(null);
    return;
  }
  if (on.closest('input, button, a, advent-badge')) return;
  const turn: Record<string, [number, number]> = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] };
  const t = turn[e.key];
  if (t) view.turn(t[0], t[1]);
  else if (e.key === '+' || e.key === '=') view.lean(0.88);
  else if (e.key === '-') view.lean(1.14);
  else if (ui.state !== 'run') return;
  else if (e.key === ' ') setSpeed(speed === 0 ? before : 0);
  else if (e.key === '1') setSpeed(1);
  else if (e.key === '2') setSpeed(3);
  else if (e.key === '3') setSpeed(8);
  else return;
  e.preventDefault();
});

void boot();
