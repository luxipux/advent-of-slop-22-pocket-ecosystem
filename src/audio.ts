// A small workshop of noises. Everything is made on the spot, nothing is loaded.
export class Sound {
  on = true;
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private hiss: AudioBuffer | null = null;
  private tock = false;

  /** Browsers only allow this after a click. */
  wake(): void {
    if (this.ctx === null) {
      if (typeof AudioContext === 'undefined') return;
      this.ctx = new AudioContext();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.on ? 0.5 : 0;
      this.out.connect(this.ctx.destination);
      const b = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.hiss = b;
    }
    void this.ctx.resume().catch(() => undefined);
  }

  toggle(): boolean {
    this.on = !this.on;
    this.wake();
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(this.on ? 0.5 : 0, this.ctx.currentTime, 0.02);
    return this.on;
  }

  private noise(at: number, freq: number, q: number, length: number, gain: number): void {
    const { ctx, out, hiss } = this;
    if (!ctx || !out || !hiss) return;
    const s = ctx.createBufferSource();
    s.buffer = hiss;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    s.connect(f).connect(g).connect(out);
    s.start(at, Math.random() * 0.8);
    s.stop(at + length);
  }

  private tone(at: number, freq: number, length: number, gain: number): void {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    const o = ctx.createOscillator();
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + length);
  }

  private get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  tick(): void {
    if (!this.on) return;
    this.tock = !this.tock;
    this.noise(this.now, this.tock ? 3900 : 2700, 9, 0.035, 0.4);
    this.tone(this.now, this.tock ? 1900 : 1420, 0.03, 0.035);
  }

  wind(): void {
    for (let i = 0; i < 13; i++) this.noise(this.now + i * 0.075 + (i % 4 === 3 ? 0.03 : 0), 1700 + (i % 3) * 260, 6, 0.045, 0.42);
  }

  /** One species fewer. */
  bell(): void {
    const t = this.now;
    [[392, 2.6, 0.16], [784, 1.8, 0.07], [1068, 1.4, 0.06], [1571, 0.9, 0.035]].forEach(([f, l, g]) => this.tone(t, f!, l!, g!));
  }

  last(): void {
    this.tone(this.now, 880, 0.5, 0.06);
    this.tone(this.now + 0.16, 660, 0.7, 0.06);
  }

  crash(): void {
    const t = this.now;
    this.tone(t, 74, 0.5, 0.6);
    this.noise(t, 300, 0.8, 0.25, 0.9);
    this.noise(t + 0.01, 5200, 0.8, 0.5, 0.5);
    for (let i = 0; i < 16; i++) this.tone(t + 0.03 + Math.random() * 0.7, 2300 + Math.random() * 4200, 0.12 + Math.random() * 0.2, 0.035);
  }

  chime(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(this.now + i * 0.17, f, 1.6, 0.08));
  }
}
