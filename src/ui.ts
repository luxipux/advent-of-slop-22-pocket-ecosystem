// The paper parts: the leaflet on the left, the six passports at the bottom, the running commentary.
import { DIALS, END, LAWS, NOBODY, SPECIES, YEAR, YEARS, type DialId, type LawId, type Rules, type Setup } from './rules.ts';
import type { Fate, Sim } from './sim.ts';
import { seasonOf, times, yearOf, type Note, type Report } from './story.ts';

/** Six inks that stay apart on ivory paper. */
export const INK = ['#b07f3c', '#7a4796', '#d98a06', '#17827c', '#c33c17', '#64798c'];
export type Mode = 'setup' | 'winding' | 'run' | 'report';

export interface Calls {
  dial(id: DialId, value: number, done: boolean): void;
  law(id: LawId, on: boolean): void;
  bet(sp: number): void;
  wind(): void;
  speed(n: number): void;
  drop(): void;
  sound(): void;
  lid(): void;
  view(): void;
  look(sp: number): void;
  unfollow(): void;
  again(sameIsland: boolean): void;
  own(): void;
  link(): void;
  postcard(): void;
}

const $ = <T extends Element = HTMLElement>(q: string, root: ParentNode = document): T => root.querySelector<T>(q)!;
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Head counts over the years. Square roots, so that five foxes can be seen next to a hundred Nibblets. */
export function curve(history: number[][], sp: number, w: number, h: number, top: number, span: number): string {
  let d = '';
  for (let i = 0; i < history.length; i++) {
    const v = history[i]![sp]!;
    d += `${i === 0 ? 'M' : 'L'}${((i / span) * w).toFixed(1)} ${(h - (Math.sqrt(v) / Math.sqrt(top)) * h).toFixed(1)}`;
    if (v === 0) break;
  }
  return d;
}

export class UI {
  readonly canvas: HTMLCanvasElement;
  private readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly feed: HTMLElement;
  private readonly tagBox: HTMLElement;
  private pics: string[] = [];
  private mode: Mode = 'setup';
  private replay = false;
  private spark = -1;

  constructor(root: HTMLElement, private readonly on: Calls) {
    this.root = root;
    root.innerHTML = `
      <canvas id="scene" tabindex="0" role="img" aria-label="An open pocket watch with a living island where the dial should be. Arrow keys turn it, plus and minus zoom."></canvas>
      <div id="tag" hidden><b></b><span></span></div>
      <div id="top" hidden>
        <p id="when"><b></b> <span></span></p>
        <div id="speeds" role="group" aria-label="Speed">
          <button data-speed="0" aria-label="Pause">❙❙</button><button data-speed="1">1×</button><button data-speed="3">3×</button><button data-speed="8">8×</button>
        </div>
        <button id="sound" aria-pressed="true" aria-label="Sound"><span class="wide">Sound on</span><span class="slim">♪</span></button>
        <button id="lid" aria-pressed="false" aria-label="Read the lid"><span class="wide">Read the lid</span><span class="slim">Lid</span></button>
        <button id="mode"><span class="wide"></span><span class="slim"></span></button>
        <button id="sheet" aria-expanded="false" aria-controls="panel">Rules</button>
      </div>
      <div id="feed" role="log" aria-live="polite"></div>
      <section id="panel" aria-label="Leaflet"></section>
      <nav id="roll" aria-label="Who is alive" hidden></nav>`;
    this.canvas = $('#scene');
    this.panel = $('#panel');
    this.feed = $('#feed');
    this.tagBox = $('#tag');
    root.addEventListener('click', (e) => this.click(e));
    root.addEventListener('input', (e) => this.input(e, false));
    root.addEventListener('change', (e) => this.input(e, true));
  }

  private click(e: Event): void {
    const b = (e.target as Element).closest('button');
    if (b === null) return;
    const d = b.dataset;
    if (d.speed !== undefined) this.on.speed(Number(d.speed));
    else if (d.look !== undefined) this.on.look(Number(d.look));
    else if (d.tab !== undefined) this.tab(d.tab);
    else if (b.id === 'sheet') this.sheet(this.root.dataset.sheet !== 'open');
    else if (b.id === 'sound') this.on.sound();
    else if (b.id === 'lid') this.on.lid();
    else if (b.id === 'mode') this.on.view();
    else if (b.id === 'wind') this.on.wind();
    else if (b.id === 'drop') this.on.drop();
    else if (b.id === 'again') this.on.again(true);
    else if (b.id === 'fresh') this.on.again(false);
    else if (b.id === 'own') this.on.own();
    else if (b.id === 'link') this.on.link();
    else if (b.id === 'card') this.on.postcard();
  }

  private input(e: Event, done: boolean): void {
    const i = e.target as HTMLInputElement;
    if (i.dataset.dial !== undefined) {
      this.paintDial(i);
      this.on.dial(i.dataset.dial as DialId, Number(i.value), done);
    } else if (done && i.dataset.law !== undefined) this.on.law(i.dataset.law as LawId, i.checked);
    else if (done && i.name === 'bet') this.on.bet(Number(i.value));
  }

  private paintDial(i: HTMLInputElement): void {
    i.style.setProperty('--at', `${i.value}%`);
    const out = i.closest('.dial')?.querySelector('output');
    if (out) out.textContent = i.value;
  }

  private tab(name: string): void {
    this.panel.dataset.tab = name;
    this.panel.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === name)));
    this.panel.scrollTop = 0;
  }

  sheet(open: boolean): void {
    this.root.dataset.sheet = open ? 'open' : 'shut';
    $('#sheet').setAttribute('aria-expanded', String(open));
    dispatchEvent(new Event('resize'));
  }

  passports(pics: string[]): void {
    this.pics = pics;
    this.root.querySelectorAll<HTMLImageElement>('img[data-sp]').forEach((i) => (i.src = pics[Number(i.dataset.sp)] ?? ''));
  }

  /** The button offers the other picture: the map from the watch, the watch from the map. */
  viewButton(now: '3d' | 'flat', state?: 'loading' | 'broken'): void {
    const b = $<HTMLButtonElement>('#mode');
    const [long, short] = state === 'loading' ? ['Loading 3D', 'Loading'] : state === 'broken' ? ['No 3D here', 'No 3D'] : now === '3d' ? ['Flat map', 'Flat'] : ['3D watch', '3D'];
    $('.wide', b).textContent = long!;
    $('.slim', b).textContent = short!;
    b.disabled = state !== undefined;
    const hint = state !== undefined ? long! : now === '3d' ? 'Switch to the flat map, lighter on slow phones' : 'Switch to the 3D watch';
    b.setAttribute('aria-label', hint);
    b.title = hint;
  }

  private pic(sp: number): string {
    return `<img data-sp="${sp}" src="${this.pics[sp] ?? ''}" alt="" draggable="false">`;
  }

  private rules(r: Rules, locked: boolean): string {
    const off = locked ? ' disabled' : '';
    const dials = DIALS.map((d) => `
      <label class="dial"><small>${d.low}</small><b>${d.name} <output>${r[d.id]}</output></b><small>${d.high}</small>
        <input type="range" min="0" max="100" value="${r[d.id]}" style="--at:${r[d.id]}%" data-dial="${d.id}" aria-label="${d.name}, from ${d.low} to ${d.high}"${off}></label>`).join('');
    const laws = LAWS.map((l) => `
      <label class="law"><input type="checkbox" role="switch" data-law="${l.id}"${r.laws[l.id] ? ' checked' : ''}${off}><i></i><span><b>${l.name}</b> <small>${l.note}</small></span></label>`).join('');
    return `<div class="dials">${dials}</div><div class="laws">${laws}</div>`;
  }

  private show(mode: Mode, html: string): void {
    this.mode = mode;
    this.root.dataset.mode = mode;
    this.panel.innerHTML = html;
    this.panel.scrollTop = 0;
    $('#top').hidden = false; // outside a run the stylesheet leaves only the view button
    $('#roll').hidden = mode !== 'run' && mode !== 'winding';
    this.sheet(mode !== 'run');
  }

  setup(s: Setup, replay: boolean): void {
    this.replay = replay;
    this.feed.replaceChildren();
    const lead = replay
      ? 'Somebody sent you this island. The rules are theirs, and so is whatever happens next.'
      : 'Somebody took the dial out of this watch and put an island in. You make the rules. The hour hand goes round once, that is twelve years, and then we count who is left.';
    const bets = [...SPECIES.map((x, i) => [i, x.plural, x.diet] as const), [NOBODY, 'Nobody', 'optimist'] as const].map(([i, n, d]) => `
      <label class="bet"><input type="radio" name="bet" value="${i}"${s.bet === i ? ' checked' : ''}${replay ? ' disabled' : ''}>
        <span class="pass">${i === NOBODY ? '<em>?</em>' : this.pic(i)}</span><b>${n}</b><small>${d}</small></label>`).join('');
    const n = s.journal.length;
    this.show('setup', `
      <h1>Tick Tock Extinct</h1><p class="lead">${lead}</p>
      <div class="tabs"><button data-tab="bet">The bet</button><button data-tab="rules">The rules</button></div>
      <fieldset class="bets"><legend>${replay ? 'Their bet on who goes first' : 'Who goes first?'}</legend><div>${bets}</div></fieldset>
      <fieldset class="rules"><legend>${replay ? 'Their rules' : 'Your rules'}</legend>${this.rules(s.rules, replay)}
        ${replay && n > 0 ? `<p>They also meddled ${times(n)} along the way. You will see it happen.</p>` : ''}</fieldset>
      <footer><button id="wind" class="main">${replay ? 'Wind it up and watch' : 'Wind it up'}</button>${replay ? '<button id="own">Play this island yourself</button>' : ''}</footer>`);
    this.tab('bet');
  }

  run(s: Setup, rules: Rules): void {
    this.spark = -1;
    this.show('run', `
      <h2>${this.replay ? 'Their rules' : 'Your rules'}</h2>
      <p class="lead">${this.replay ? 'This is a replay, so the knobs are glued on.' : 'Change them whenever you like. It all goes on the record.'}</p>
      ${this.rules(rules, this.replay)}
      <footer>${this.replay ? '<button id="own">Play this island yourself</button>' : '<button id="drop">Drop the watch</button><small>Works once.</small>'}</footer>`);
    $('#roll').innerHTML = SPECIES.map((x, i) => `
      <button data-look="${i}" title="Look at one of the ${x.plural}"><span class="pass">${this.pic(i)}</span><b>${x.plural}</b>${s.bet === i ? '<em>your bet</em>' : ''}
        <strong>0</strong><svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><path stroke="${INK[i]}"/></svg></button>`).join('');
    if (this.replay) $('#roll').querySelectorAll('em').forEach((e) => (e.textContent = 'their bet'));
  }

  /** Reflects a change that did not come from the player's hand. */
  sync(r: Rules): void {
    this.panel.querySelectorAll<HTMLInputElement>('[data-dial]').forEach((i) => {
      i.value = String(r[i.dataset.dial as DialId]);
      this.paintDial(i);
    });
    this.panel.querySelectorAll<HTMLInputElement>('[data-law]').forEach((i) => (i.checked = r.laws[i.dataset.law as LawId]));
  }

  dropped(): void {
    const b = document.querySelector<HTMLButtonElement>('#drop');
    if (b === null) return;
    b.disabled = true;
    b.textContent = 'Dropped';
  }

  /** The leaflet can only take so many corrections. */
  glue(): void {
    this.panel.querySelectorAll('input').forEach((i) => (i.disabled = true));
  }

  speed(n: number): void {
    this.root.querySelectorAll<HTMLElement>('[data-speed]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === n)));
  }

  toggle(id: 'sound' | 'lid', on: boolean): void {
    const b = $(`#${id}`);
    b.setAttribute('aria-pressed', String(on));
    $('.wide', b).textContent = id === 'sound' ? `Sound ${on ? 'on' : 'off'}` : on ? 'Back to the island' : 'Read the lid';
  }

  tick(sim: Sim, followed: number | null): void {
    const t = Math.min(sim.t, END - 1);
    const text = (e: Element, s: string): void => {
      if (e.textContent !== s) e.textContent = s;
    };
    text($('#when b'), `Year ${yearOf(t)} of ${YEARS}`);
    text($('#when span'), `${seasonOf(sim.phase)}, ${Math.round(sim.air)} °C`.replace('-', '\u2212'));
    const draw = this.spark !== sim.history.length;
    this.spark = sim.history.length;
    const sp = followed === null ? -1 : (sim.animals.find((a) => a.id === followed)?.sp ?? -1);
    [...$('#roll').children].forEach((el, i) => {
      const b = el as HTMLButtonElement;
      const f = sim.fates[i]!;
      const gone = f.extinctAt !== null;
      text($('strong', b), gone ? `gone, year ${yearOf(f.extinctAt!)}` : String(sim.count[i]));
      b.classList.toggle('gone', gone);
      b.classList.toggle('few', !gone && sim.count[i]! <= 4);
      b.classList.toggle('seen', sp === i);
      b.disabled = gone;
      if (draw) $('path', b).setAttribute('d', curve(sim.history, i, 100, 23, Math.max(20, f.peak), END / 12));
    });
  }

  say(n: { title?: string; line: string; sp?: number; look?: boolean; kind?: string }): void {
    const p = document.createElement('div');
    p.className = `note ${n.kind ?? ''}`;
    p.innerHTML = `${n.sp === undefined ? '' : `<span class="pass">${this.pic(n.sp)}</span>`}<p>${n.title ? `<b>${esc(n.title)}</b> ` : ''}${esc(n.line)}</p>${n.look ? `<button data-look="${n.sp}">Look</button>` : ''}`;
    this.feed.append(p);
    while (this.feed.children.length > 4) this.feed.firstChild!.remove();
    setTimeout(() => {
      p.classList.add('old');
      setTimeout(() => p.remove(), 500);
    }, n.kind === 'extinct' ? 9000 : 6500);
  }

  extinct(n: Note): void {
    this.say({ ...n, kind: 'extinct' });
  }

  tag(at: { x: number; y: number } | null, name = '', line = ''): void {
    const t = this.tagBox;
    t.hidden = at === null;
    if (at === null) return;
    t.style.transform = `translate(${Math.max(90, Math.min(innerWidth - 90, at.x)).toFixed(1)}px, ${Math.max($('#top').getBoundingClientRect().bottom + 56, at.y).toFixed(1)}px) translate(-50%, -100%)`;
    const [b, s] = [t.children[0]!, t.children[1]!];
    if (b.textContent !== name) b.textContent = name;
    if (s.textContent !== line) s.textContent = line;
  }

  report(r: Report, sim: Sim, own: boolean): void {
    const rows = r.rows.map((x) => `
      <li class="${x.alive > 0 ? '' : 'gone'}" ><span class="pass" style="--ink:${INK[x.sp]}">${this.pic(x.sp)}</span><p><b>${SPECIES[x.sp]!.plural}</b> ${esc(x.text)}</p></li>`).join('');
    this.show('report', `
      <h2>${r.headline}.</h2>
      <p class="verdict ${r.won === null ? '' : r.won ? 'won' : 'lost'}">${esc(r.bet)}</p>
      <ul class="rows">${rows}</ul>
      ${chart(sim.history, sim.fates)}
      <p id="twin">Asking the same island how it would have gone without you.</p>
      ${r.facts.map((f) => `<p>${esc(f)}</p>`).join('')}
      <footer><button id="fresh" class="main">New island</button><button id="again">${own ? 'Same island' : 'Play it yourself'}</button>
        <button id="link">Copy link</button><button id="card">Postcard</button></footer>`);
  }

  twin(line: string): void {
    const p = document.querySelector('#twin');
    if (p !== null) p.textContent = line;
  }

  flash(id: string, text: string): void {
    const b = document.querySelector<HTMLButtonElement>(`#${id}`);
    if (b === null) return;
    const old = b.dataset.old ?? b.textContent!;
    b.dataset.old = old;
    b.textContent = text;
    setTimeout(() => (b.textContent = old), 2200);
  }

  /** When the clipboard says no. */
  manual(url: string): void {
    const old = document.querySelector('#url');
    if (old !== null) return;
    const i = document.createElement('input');
    i.id = 'url';
    i.readOnly = true;
    i.value = url;
    i.setAttribute('aria-label', 'Link to this run');
    $('#panel footer').append(i);
    i.select();
  }

  /** What the panels leave of the window. */
  room(): { left: number; bottom: number; top: number } {
    const p = this.panel.getBoundingClientRect();
    const roll = $('#roll').hidden ? 0 : $('#roll').offsetHeight;
    // The buttons lie across the top, where the flat map must not go.
    const top = $('#top').getBoundingClientRect().bottom;
    if (innerWidth >= 820 || (innerHeight <= 500 && innerWidth >= 560)) return { left: p.width === 0 ? 0 : p.right, bottom: roll, top };
    const open = this.root.dataset.sheet === 'open';
    return { left: 0, bottom: open ? innerHeight - Math.min(p.top, innerHeight) : roll, top };
  }

  get state(): Mode {
    return this.mode;
  }
}

function chart(history: number[][], fates: Fate[]): string {
  const W = 320;
  const H = 110;
  const top = Math.max(20, ...fates.map((f) => f.peak));
  const span = END / 12;
  const y = (v: number): number => H - (Math.sqrt(v) / Math.sqrt(top)) * H;
  const marks = [10, 50, 100, 200, 400].filter((v) => v < top);
  const lines = fates.map((f) => `<path d="${curve(history, f.sp, W, H, top, span)}" stroke="${INK[f.sp]}"><title>${SPECIES[f.sp]!.plural}</title></path>`).join('');
  const ends = fates.filter((f) => f.extinctAt !== null).map((f) => {
    const x = Math.ceil(f.extinctAt! / 12) / span * W;
    return `<path d="M${x - 3} ${H - 3}l6 6m0 -6l-6 6" stroke="${INK[f.sp]}" stroke-width="2"/>`;
  }).join('');
  const years = [1, 3, 6, 9, 12].map((n) => `<text x="${((n * YEAR) / END) * W}" y="${H + 15}" text-anchor="${n === 12 ? 'end' : 'middle'}">${n === 1 ? 'year 1' : n}</text>`).join('');
  return `<figure><svg viewBox="-26 -8 ${W + 34} ${H + 28}" role="img" aria-label="How many of each species were alive, year by year. A cross marks an extinction.">
    ${marks.map((v) => `<path class="grid" d="M0 ${y(v)}H${W}"/><text x="-5" y="${y(v) + 3}" text-anchor="end">${v}</text>`).join('')}
    <path class="grid base" d="M0 ${H}H${W}"/>${years}${lines}${ends}</svg><figcaption>Heads counted, in the colours above. A cross is the last one.</figcaption></figure>`;
}
