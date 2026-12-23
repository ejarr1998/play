/** Fish Bowl's sounds, made with WebAudio. Separate from the trivia game's so neither can change the other. */
const KEY = 'fishbowl:muted';
let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let muted = localStorage.getItem(KEY) === '1';

/** Browsers only allow sound after a tap, so this runs on every one. */
export function unlock() {
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return;
    ctx = new C();
    out = ctx.createGain();
    out.gain.value = 0.7;
    out.connect(ctx.destination);
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
}
export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem(KEY, m ? '1' : '0');
}

/** A plucked string: bright at first, then round, like a koto. */
function pluck(freq: number, at = 0, len = 0.7, vol = 0.35) {
  if (!ctx || !out || muted || ctx.state !== 'running') return;
  const t = ctx.currentTime + at;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(freq * 8, t);
  lp.frequency.exponentialRampToValueAtTime(freq * 1.5, t + len * 0.6);
  lp.connect(g).connect(out);
  for (const [type, mult] of [['triangle', 1], ['sawtooth', 1.003]] as const) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq * mult;
    o.connect(lp);
    o.start(t);
    o.stop(t + len);
  }
}

/** A drop landing in water: a sine that jumps up. */
function plop(at = 0, freq = 420) {
  if (!ctx || !out || muted || ctx.state !== 'running') return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * 2.6, t + 0.09);
  g.gain.setValueAtTime(0.4, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.18);
}

/** A low temple gong for time's up. */
function gong() {
  if (!ctx || !out || muted || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  for (const [f, v, l] of [[98, 0.5, 2.6], [147, 0.25, 2], [233, 0.18, 1.4], [311, 0.1, 0.9]]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(f * 1.02, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.3);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + l);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + l);
  }
}

// In-sen, a Japanese scale: D Eb G A C.
const [D, Eb, G, A, C, D2] = [293.7, 311.1, 392, 440, 523.3, 587.3];
export const sounds = {
  drop: () => plop(),
  count: () => pluck(G, 0, 0.35),
  go: () => pluck(D2, 0, 0.8),
  got: () => {
    plop(0, 520);
    pluck(A, 0.05, 0.4);
    pluck(D2, 0.13, 0.6);
  },
  skip: () => pluck(D / 2, 0, 0.3, 0.25),
  tick: () => pluck(D2 * 2, 0, 0.09, 0.14),
  time: gong,
  round: () => [D, Eb, G, A, C, D2].forEach((n, i) => pluck(n, i * 0.09, 0.9)),
  win: () => [D, G, A, D2, C, D2, G * 2].forEach((n, i) => pluck(n, i * 0.14, 1.1, 0.4)),
};
