/**
 * All game audio is synthesized with WebAudio: no files to load, nothing to license, and it
 * starts instantly. The TV plays sound; phones stay quiet (and buzz) so the room hears one show.
 */

type Ctx = AudioContext;

class Sfx {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;
  private beatTimer: ReturnType<typeof setTimeout> | null = null;
  muted = localStorage.getItem('play:muted') === '1';
  private listeners = new Set<() => void>();
  private autoUnlocking = false;

  /** Re-renders the TV's sound controls when audio starts, stops, or is muted. */
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  /**
   * Browsers keep audio off after every page load until the person clicks or presses a key, and
   * can suspend it again later (laptop sleep, speaker switch). Listen on the whole page so any
   * click or key brings it back, not just one button.
   */
  autoUnlock() {
    if (this.autoUnlocking) return;
    this.autoUnlocking = true;
    const wake = () => this.unlock();
    for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(ev, wake, { capture: true });
    document.addEventListener('visibilitychange', () => {
      // Coming back to the tab: try to resume (works if the page already had a gesture).
      if (document.visibilityState === 'visible' && this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
    });
  }

  /** Must be called from a user gesture (browsers block audio until then). Safe to call often. */
  unlock() {
    if (!this.ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!C) return;
      this.ctx = new C();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      // A gentle limiter so stacked stings never clip on TV speakers.
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.ratio.value = 6;
      this.master.connect(comp).connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.master);
      this.ctx.onstatechange = () => this.notify();
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().then(() => this.notify(), () => {});
    this.notify();
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem('play:muted', m ? '1' : '0');
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
    this.notify();
  }

  private at(delay: number) {
    return (this.ctx?.currentTime ?? 0) + delay;
  }

  tone(delay: number, freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.2, freqEnd?: number, dest?: AudioNode) {
    const c = this.ctx;
    if (!c || !this.master) return;
    const t = this.at(delay);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest ?? this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(delay: number, dur: number, vol: number, from: number, to: number) {
    const c = this.ctx;
    if (!c || !this.master) return;
    const t = this.at(delay);
    const n = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    s.buffer = buf;
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t);
  }

  // ----- Named effects -----
  tick(delay = 0, f = 1200) { this.tone(delay, f, 0.06, 'square', 0.05); }
  whoosh(delay = 0) { this.noise(delay, 0.35, 0.12, 300, 4000); }
  roll(delay: number, dur: number) {
    for (let x = 0; x < dur; x += 0.06) this.noise(delay + x, 0.05, 0.04 + 0.12 * (x / dur), 150, 400);
  }
  boom(delay = 0) { this.tone(delay, 140, 0.7, 'sine', 0.5, 38); this.noise(delay, 0.25, 0.22, 2000, 200); }
  bust(delay = 0) { this.tone(delay, 110, 0.35, 'sawtooth', 0.11, 70); this.tone(delay + 0.02, 116, 0.35, 'sawtooth', 0.09, 72); }
  chord(delay = 0, root = 392, dur = 1.2) {
    [1, 1.26, 1.5, 2].forEach((m, i) => this.tone(delay + i * 0.03, root * m, dur, 'triangle', 0.1));
  }
  ding(delay = 0) { this.tone(delay, 1318, 0.9, 'sine', 0.16); this.tone(delay, 1976, 0.6, 'sine', 0.07); }
  buzz(delay = 0) { this.tone(delay, 220, 0.45, 'square', 0.13); this.tone(delay, 277, 0.45, 'square', 0.09); }
  beat(delay = 0) { this.tone(delay, 70, 0.18, 'sine', 0.45, 40); this.tone(delay + 0.16, 62, 0.15, 'sine', 0.3, 38); }
  pop(delay = 0) { this.tone(delay, 660, 0.12, 'triangle', 0.12, 990); }
  join() { this.tone(0, 880, 0.18, 'sine', 0.12); this.tone(0.08, 1320, 0.3, 'sine', 0.1); }
  lock(delay = 0) { this.tone(delay, 520, 0.08, 'square', 0.06); this.tone(delay + 0.06, 780, 0.12, 'square', 0.05); }
  fanfare(delay = 0) {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(delay + i * 0.12, f, 0.5, 'triangle', 0.12));
    this.chord(delay + 0.5, 523, 2.2);
  }
  /** The opening tree: bells climb with the lights for about 1.3 seconds, then the star lands. */
  lightUp() {
    [262, 330, 392, 523, 659, 784, 1047, 1319, 1568].forEach((f, i) => {
      this.tone(0.08 + i * 0.13, f, 0.7, 'sine', 0.1);
      this.tone(0.08 + i * 0.13, f * 2, 0.35, 'sine', 0.03);
    });
    this.whoosh(1.0);
    this.boom(1.3);
    this.chord(1.3, 523, 2.4);
  }
  /** Survey board flip. Higher pitch for bigger answers. */
  flip(delay = 0, rank = 0) { this.tone(delay, 880 - rank * 60, 0.25, 'triangle', 0.13); this.noise(delay, 0.12, 0.06, 2000, 6000); }
  wrong(delay = 0) { this.tone(delay, 196, 0.5, 'sawtooth', 0.1, 98); }

  // ----- Heartbeat under timers -----
  /** Starts a heartbeat that quickens as `deadline` (ms, performance clock) approaches. */
  heartbeat(msLeft: () => number) {
    this.stopHeartbeat();
    const step = () => {
      const left = msLeft();
      if (left <= 0) return;
      if (left < 10_000) this.beat(0);
      const gap = left < 5000 ? 420 : left < 10_000 ? 650 : 1000;
      this.beatTimer = setTimeout(step, gap);
    };
    step();
  }

  stopHeartbeat() {
    if (this.beatTimer) clearTimeout(this.beatTimer);
    this.beatTimer = null;
  }

  // ----- Music bed -----
  // A soft, slow celesta-style progression. Quiet enough to talk over.
  private static readonly PROG = [
    [261.63, 329.63, 392.0], // C
    [220.0, 261.63, 329.63], // Am
    [174.61, 220.0, 261.63], // F
    [196.0, 246.94, 293.66], // G
  ];

  music(on: boolean) {
    if (!this.ctx || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.6);
    if (on && !this.musicTimer) {
      const beatMs = 500;
      this.musicTimer = setInterval(() => {
        const bar = Math.floor(this.musicStep / 8) % Sfx.PROG.length;
        const chord = Sfx.PROG[bar];
        const i = this.musicStep % 8;
        const pattern = [0, 1, 2, 1, 0, 2, 1, 2];
        const f = chord[pattern[i]] * 2;
        this.tone(0, f, 0.9, 'sine', 0.05, undefined, this.musicGain!);
        this.tone(0, f * 2, 0.4, 'sine', 0.012, undefined, this.musicGain!);
        if (i === 0) this.tone(0, chord[0] / 2, 3.6, 'triangle', 0.04, undefined, this.musicGain!);
        this.musicStep++;
      }, beatMs);
    }
    if (!on && this.musicTimer) {
      const t = this.musicTimer;
      this.musicTimer = null;
      setTimeout(() => clearInterval(t), 1500);
    }
  }
}

export const sfx = new Sfx();
