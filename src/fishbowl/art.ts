/**
 * The pond, as SVG strings: woodblock-print koi seen from above, carved water, lily pads and the
 * bits that change with the seasons. Everything is seeded, so every screen draws the same pond.
 */
import { rnd } from '../lib/scenery';

export const INK = '#0d1b3a';
export const RED = '#e63a24';
export const BLACK = '#17213d';
export const PAPER = '#fbf3df';

/** Each round has its season: spring, autumn, winter. */
export const SEASONS = [
  { water: '#2b6cb0', deep: '#1d4f91', line: '#6fa8dc', pads: [['#4f9d6b', '#2f7552'], ['#6bb37c', '#2f7552']] },
  { water: '#2b6a9e', deep: '#1c4a7d', line: '#74a9cf', pads: [['#c98a2c', '#8f5a1c'], ['#a9a03a', '#6f6a22']] },
  { water: '#2a4a86', deep: '#1a3264', line: '#7d9fd6', pads: [['#e9f1fb', '#a9bfde'], ['#d3e0f2', '#9db4d6']] },
] as const;
export type Season = (typeof SEASONS)[number];

const f = (n: number) => Math.round(n * 10) / 10;
const range = (n: number, g: (i: number) => string) => Array.from({ length: Math.floor(n) }, (_, i) => g(i)).join('');
type Pt = [number, number];
export type KoiKind = 'red' | 'black' | 'gold';
const COLORS: Record<KoiKind, [string, string, string]> = {
  red: ['#fffaf0', RED, '#b9d4ec'],
  black: ['#fffaf0', BLACK, '#b9d4ec'],
  gold: ['#f7b733', '#e0861a', '#fbe0a0'],
};

/**
 * A koi from above, `width` px wide, bent along an arc: head at angle `a0`, body trailing back
 * `span` radians. It is drawn straight in (t along the body, s across it) and then bent.
 */
export function koi(id: string, cx: number, cy: number, R: number, a0: number, span: number, width: number, kind: KoiKind) {
  const W = width;
  const P = (t: number, s: number): Pt => {
    const a = a0 - span * t;
    const q = R + s + Math.sin(t * 7) * 0.05 * W * t;
    return [cx + q * Math.cos(a), cy + q * Math.sin(a)];
  };
  const poly = (pts: Pt[]) => 'M' + pts.map((p) => P(...p).map(f).join(' ')).join('L') + 'Z';
  /** A smooth closed curve through the points. */
  const curve = (pts: Pt[], n = 6) => {
    const o: Pt[] = [];
    const m = pts.length;
    for (let i = 0; i < m; i++) {
      const [a, b, c, d] = [pts[(i - 1 + m) % m], pts[i], pts[(i + 1) % m], pts[(i + 2) % m]];
      for (let j = 0; j < n; j++) {
        const t = j / n;
        const at = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
        o.push([at(0), at(1)]);
      }
    }
    return poly(o);
  };
  const line = (p: Pt, q: Pt, bend = 0) =>
    'M' + range(7, (j) => {
      const t = j / 6;
      return (j ? 'L' : '') + P(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + Math.sin(t * Math.PI) * bend).map(f).join(' ');
    });
  /** Half-width of the body at t. */
  const w = (t: number) => W * 0.5 * (t < 0.3 ? Math.sqrt(1 - Math.pow(1 - t / 0.3, 2.4)) : Math.pow(1 - (t - 0.3) / 0.72, 0.8));
  const ts = Array.from({ length: 33 }, (_, i) => (i / 32) * 0.94);
  const back = ts.slice().reverse();
  const body = poly([...ts.map((t): Pt => [t, w(t)]), ...back.map((t): Pt => [t, -w(t)])]);
  const shade = poly([...ts.map((t): Pt => [t, -w(t) * 1.1]), ...back.map((t): Pt => [t, -w(t) * 0.62])]);
  const [base, mark, fin] = COLORS[kind];
  const pect = (s: number) => curve([[0.24, s * w(0.24) * 0.8], [0.27, s * W * 0.78], [0.34, s * W * 1.12], [0.42, s * W * 1.18], [0.44, s * W * 0.9], [0.4, s * W * 0.62], [0.33, s * w(0.33) * 0.85]]);
  const pel = (s: number) => curve([[0.6, s * w(0.6) * 0.8], [0.63, s * W * 0.52], [0.69, s * W * 0.68], [0.72, s * W * 0.55], [0.68, s * w(0.68) * 0.8]]);
  const tail = curve([[0.88, W * 0.1], [0.97, W * 0.24], [1.08, W * 0.5], [1.2, W * 0.62], [1.15, W * 0.34], [1.09, W * 0.08], [1.17, -W * 0.2], [1.24, -W * 0.5], [1.1, -W * 0.44], [0.97, -W * 0.2], [0.88, -W * 0.1]]);
  const rays =
    range(5, (i) => line([0.27 + i * 0.012, W * 0.45], [0.33 + i * 0.022, W * (1.06 - i * 0.05)]) + line([0.27 + i * 0.012, -W * 0.45], [0.33 + i * 0.022, -W * (1.06 - i * 0.05)])) +
    range(4, (i) => line([0.95, W * (0.12 - i * 0.02)], [1.16 - i * 0.02, W * (0.52 - i * 0.12)]) + line([0.95, -W * (0.12 - i * 0.02)], [1.19 - i * 0.02, -W * (0.42 - i * 0.1)]));
  const blob = (t: number, s: number, dt: number, ds: number, k: number) =>
    curve(Array.from({ length: 9 }, (_, i): Pt => {
      const a = (i / 9) * Math.PI * 2;
      const q = 0.75 + rnd(i, k) * 0.5;
      return [t + Math.cos(a) * dt * q, s * W + Math.sin(a) * ds * W * q];
    }));
  const scales = range(17, (i) => {
    const t = 0.27 + i * 0.036;
    return range(7, (j) => {
      const s = (j - 3 + (i % 2) * 0.5) * W * 0.13;
      if (Math.abs(s) > w(t) * 0.86) return '';
      return 'M' + [-1, 0, 1].map((q) => P(t + (1 - q * q) * 0.024, s + q * W * 0.07).map(f).join(' ')).join('L');
    });
  });
  const st = Math.max(1.6, W * 0.028);
  const eyes = [1, -1].map((s) => {
    const [x, y] = P(0.075, s * w(0.075) * 0.72);
    return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(W * 0.045)}" fill="${INK}"/><circle cx="${f(x - W * 0.012)}" cy="${f(y - W * 0.012)}" r="${f(W * 0.014)}" fill="#fff"/>`;
  }).join('');
  return `<clipPath id="${id}"><path d="${body}"/></clipPath><g stroke-linejoin="round" stroke-linecap="round">
<path d="${pect(1)}${pect(-1)}${pel(1)}${pel(-1)}${tail}" fill="${fin}" stroke="${INK}" stroke-width="${f(st)}"/><path d="${rays}" stroke="${INK}" stroke-width="${f(st * 0.5)}" fill="none" opacity=".7"/>
<path d="${body}" fill="${base}"/><g clip-path="url(#${id})"><path d="${blob(0.1, 0.02, 0.07, 0.26, 3)}${blob(0.34, 0.1, 0.1, 0.42, 5)}${blob(0.56, -0.14, 0.09, 0.3, 8)}${blob(0.78, 0.03, 0.08, 0.3, 2)}" fill="${mark}"/>
<path d="${scales}" stroke="${INK}" stroke-width="${f(st * 0.45)}" fill="none" opacity=".5"/><path d="${shade}" fill="${INK}" opacity=".18"/></g>
<path d="${body}" fill="none" stroke="${INK}" stroke-width="${f(st)}"/>
<path d="${curve([[0.3, 0], [0.4, W * 0.05], [0.56, W * 0.03], [0.62, 0], [0.56, -W * 0.03], [0.4, -W * 0.05]])}" fill="${fin}" stroke="${INK}" stroke-width="${f(st * 0.7)}"/>
<path d="${line([0.2, w(0.2) * 0.95], [0.23, 0])}${line([0.2, -w(0.2) * 0.95], [0.23, 0])}${line([0.012, W * 0.12], [-0.05, W * 0.3], W * 0.03)}${line([0.012, -W * 0.12], [-0.05, -W * 0.3], -W * 0.03)}" stroke="${INK}" stroke-width="${f(st * 0.7)}" fill="none"/>
${eyes}</g>`;
}

/** Koi circling nose to tail in a `size` px square. */
export function koiRing(id: string, size: number, kinds: KoiKind[]) {
  const n = kinds.length;
  const R = size * 0.325;
  const span = n === 2 ? 2.05 : n === 1 ? 2.2 : 1.8;
  const width = size * (n === 2 ? 0.187 : n === 1 ? 0.2 : 0.16);
  return kinds.map((k, i) => koi(`${id}${i}`, size / 2, size / 2, R, -0.5 + (i * Math.PI * 2) / n, span, width, k)).join('');
}

/** Rings that break like cut lines in a woodblock. */
function rings(cx: number, cy: number, r0: number, r1: number, step: number, c: string) {
  let d = '';
  for (let r = r0, k = 0; r < r1; r += step, k++) {
    const n = 5 + Math.floor(r / 90);
    for (let i = 0; i < n; i++) {
      const a = ((i + rnd(k, 1)) / n) * Math.PI * 2;
      const l = ((0.35 + rnd(i, k) * 0.45) * Math.PI * 2) / n;
      const q = (b: number) => `${f(cx + r * Math.cos(b))} ${f(cy + r * Math.sin(b))}`;
      const r2 = f(r + (1.5 + rnd(i, k + 3) * 3) * 8);
      d += `M${q(a)}A${r} ${r} 0 0 1 ${q(a + l)}A${r2} ${r2} 0 0 0 ${q(a)}Z`;
    }
  }
  return `<path d="${d}" fill="${c}"/>`;
}

function pad(x: number, y: number, r: number, a: number, [c, d]: readonly [string, string] | readonly string[]) {
  const leaf = (ox: number, oy: number) => {
    const q = (b: number) => `${f(x + ox + r * Math.cos(b))} ${f(y + oy + r * Math.sin(b))}`;
    return `M${x + ox} ${y + oy}L${q(a + 0.2)}A${r} ${r} 0 1 1 ${q(a - 0.2)}Z`;
  };
  const veins = range(9, (i) => {
    const b = a + 0.55 + i * 0.65;
    return `M${x} ${y}L${f(x + r * 0.86 * Math.cos(b))} ${f(y + r * 0.86 * Math.sin(b))}`;
  });
  return `<path d="${leaf(8, 10)}" fill="${INK}" opacity=".35"/><path d="${leaf(0, 0)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="${veins}" stroke="${d}" stroke-width="3" stroke-linecap="round"/>`;
}

const lotus = (x: number, y: number, s: number) =>
  `<g transform="translate(${x} ${y}) scale(${s})" stroke="${INK}" stroke-width="3" stroke-linejoin="round">${range(10, (i) => `<path transform="rotate(${i * 36})" d="M0 -8C-22 -26 -18 -56 0 -72C18 -56 22 -26 0 -8Z" fill="#f7a8b8"/>`)}${range(8, (i) => `<path transform="rotate(${i * 45 + 18})" d="M0 -4C-15 -18 -13 -38 0 -48C13 -38 15 -18 0 -4Z" fill="#fde4e6"/>`)}<circle r="11" fill="#f7b733"/></g>`;

const LEAF = 'M0 40L-3 16L-24 22L-20 12L-40 2L-30 -4L-36 -20L-20 -14L-14 -20L-20 -40L-8 -32L0 -52L8 -32L20 -40L14 -20L20 -14L36 -20L30 -4L40 2L20 12L24 22L3 16Z';
const maple = (x: number, y: number, s: number, r: number, c: string) =>
  `<path transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="${LEAF}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;

/** What drifts on the water: petals, then maple leaves, then snowflakes. */
export function drifter(round: number, i: number) {
  const stroke = `stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"`;
  if (round === 2) return `<path transform="scale(.42)" d="${LEAF}" fill="${i % 2 ? RED : '#f2952b'}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`;
  if (round === 3) return `<path d="M0 -13V13M-11 -6.500L11 6.500M-11 6.500L11 -6.500" stroke="#fff" stroke-width="3.500" stroke-linecap="round"/>`;
  return `<path d="M0 14C-14 4 -12 -12 -4 -16L0 -10L4 -16C12 -12 14 4 0 14Z" fill="#fbc7d0" ${stroke}/>`;
}

/** The still water behind a screen, `w` x `h`, rippling out from (cx, cy). */
export function pond(w: number, h: number, cx: number, cy: number, round: number) {
  const s = SEASONS[round - 1] ?? SEASONS[0];
  const far = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
  const k = Math.min(w, h) / 720 + 0.25;
  const [a, b] = s.pads;
  const grain = range((w * h) / 3200, (i) => `<rect x="${f(rnd(i, 1) * w)}" y="${f(rnd(i, 2) * h)}" width="${f(2 + rnd(i, 3) * 16)}" height="1.4"/>`);
  const corner = [pad(w - 40 * k, h - 40 * k, f(84 * k), 3.7, a), pad(44 * k, h - 30 * k, f(70 * k), -0.8, a), pad(124 * k, h + 12 * k, f(44 * k), -1.8, b)].join('');
  const on = round === 2
    ? maple(w - 52 * k, h - 50 * k, 1.1 * k, 20, RED) + maple(50 * k, h - 40 * k, 0.95 * k, -30, '#f2952b')
    : round === 3 ? '' : lotus(w - 44 * k, h - 44 * k, 0.72 * k);
  return `<rect width="${w}" height="${h}" fill="${s.water}"/>${rings(cx, cy, 40, far, 34, s.line)}<g fill="${PAPER}" opacity=".13">${grain}</g>${corner}${on}`;
}
