import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { dots, PALETTES, pines, pineSnow, rnd, star, village } from '../../lib/scenery';
import { TEAM_STYLE } from '../../lib/types';
import { Snow } from '../../player/TeamScene';

/** How long the tree takes to light up before the lobby opens. */
export const LIGHT_UP_MS = 2300;

/**
 * The opening screen: a dark tree in front of the moon. Starting the game lights it from the
 * bottom branch to the star, and the title then glides into its place in the lobby.
 */
export function Splash({ eyebrow, accent = 'rgba(247,243,234,.85)', title, button, ready, lighting, error, onStart, children }: {
  eyebrow: string;
  /** Eyebrow color. */
  accent?: string;
  title: [string, string];
  button: string;
  ready: boolean;
  /** The start button was pressed: play the light-up. */
  lighting: boolean;
  error: string;
  onStart: () => void;
  /** Extra links under the button. */
  children?: ReactNode;
}) {
  // Focus the button once it can be pressed, so Enter on a keyboard or TV remote starts the game.
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (ready) btn.current?.focus({ focusVisible: false } as FocusOptions);
  }, [ready]);
  const failedToLoad = !!error && !ready;

  return (
    <div className={lighting ? 'splash lit' : 'splash'} style={{ position: 'absolute', inset: 0 }}>
      <SplashScene />
      <div style={{ position: 'absolute', left: 72, top: 0, bottom: 0, width: 720, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', paddingBottom: 112 }}>
        <span className="enter" style={{ fontSize: 19, fontWeight: 700, letterSpacing: '.28em', textTransform: 'uppercase', color: accent }}>{eyebrow}</span>
        <h1 className="display tv-title enter" style={{ margin: '18px 0 0 -6px', fontSize: 152, lineHeight: 0.88, color: 'var(--gold)', textShadow: '0 0 60px rgba(240,185,65,.35), 0 4px 0 rgba(0,0,0,.35)', animationDelay: '90ms' }}>
          {title[0]}
          <br />
          {title[1]}
        </h1>
        <div className="splash-actions" style={{ marginTop: 40 }}>
          {error && <p role="alert" style={{ color: '#FF9AA8', fontSize: 20, lineHeight: 1.4, maxWidth: 600, margin: '0 0 20px' }}>{error}</p>}
          <div className="enter" style={{ display: 'flex', alignItems: 'center', gap: 28, animationDelay: '180ms' }}>
            <button
              ref={btn}
              className="btn btn-primary splash-btn"
              disabled={(!ready && !failedToLoad) || lighting}
              onClick={failedToLoad ? () => location.reload() : onStart}
            >
              {failedToLoad ? 'Try again' : ready ? button : 'Loading…'}
            </button>
            {children}
          </div>
          <p style={{ color: 'rgba(247,243,234,.72)', fontSize: 18, margin: '18px 0 0' }}>Show this on the TV. Sound plays from this screen.</p>
        </div>
      </div>
    </div>
  );
}

// ----- The scene -----
// Drawn 1920x1080 around the 1280x720 stage, so it fills screens that are not exactly 16:9.
const BLEED_X = 320;
const BLEED_Y = 180;
const W = 1280 + BLEED_X * 2;
const H = 720 + BLEED_Y * 2;
const TX = 976;
const TOP = 92;
const BASE = 640;
const C = PALETTES.tinsel;
const WARM = '#FFD98A';
const TEAM_COLORS = Object.values(TEAM_STYLE).map((t) => t.color);

/** Seconds until something at height `y` lights up: the lights climb from the bottom to the star. */
const lightAt = (y: number) => Number((0.08 + ((BASE - y) / (BASE - TOP)) * 1.15).toFixed(2));
const delay = (s: number) => ({ '--d': `${s}s` }) as CSSProperties;

const SCENE = buildScene();

function SplashScene() {
  const s = SCENE;
  return (
    <div aria-hidden="true" style={{ position: 'absolute', left: -BLEED_X, top: -BLEED_Y, width: W, height: H, overflow: 'hidden', pointerEvents: 'none', background: C.skyTop }}>
      <svg viewBox={`${-BLEED_X} ${-BLEED_Y} ${W} ${H}`} width={W} height={H} style={{ position: 'absolute', inset: 0, display: 'block' }}>
        <defs>
          <linearGradient id="spSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset=".1" stopColor={C.skyTop} />
            <stop offset=".45" stopColor={C.skyMid} />
            <stop offset=".72" stopColor={C.skyBot} />
          </linearGradient>
          <linearGradient id="spBank" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#DDE5F2" />
            <stop offset=".5" stopColor={C.bankShade} />
            <stop offset="1" stopColor="#56618A" />
          </linearGradient>
          <linearGradient id="spTier" x1="0" y1="0" x2="0" y2="1">
            <stop offset=".1" stopColor="#06211A" />
            <stop offset="1" stopColor="#1C5A40" />
          </linearGradient>
          <radialGradient id="spHalo">
            <stop offset=".42" stopColor={C.moon} stopOpacity=".5" />
            <stop offset="1" stopColor={C.moon} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="spMoon" cx=".4" cy=".35" r=".75">
            <stop offset="0" stopColor="#FFF3CF" />
            <stop offset="1" stopColor="#F3CE8A" />
          </radialGradient>
          <radialGradient id="spWarm">
            <stop offset="0" stopColor="#FFC44D" stopOpacity=".9" />
            <stop offset="1" stopColor="#FFC44D" stopOpacity="0" />
          </radialGradient>
          {[WARM, ...TEAM_COLORS].map((c, i) => (
            <radialGradient key={c} id={`spGlow${i}`}>
              <stop offset="0" stopColor={c} stopOpacity=".85" />
              <stop offset="1" stopColor={c} stopOpacity="0" />
            </radialGradient>
          ))}
          <linearGradient id="spRead" x1="0" y1="0" x2="1" y2="0">
            <stop offset=".1" stopColor="#040810" stopOpacity=".62" />
            <stop offset=".6" stopColor="#040810" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect x={-BLEED_X} y={-BLEED_Y} width={W} height={H} fill="url(#spSky)" />
        <g transform={`translate(${-BLEED_X},${-BLEED_Y})`} fill="#fff">
          <path d={s.stars} opacity=".7" />
          <path className="sc-twinkle" d={s.stars2} />
        </g>
        <circle cx={TX} cy="318" r="430" fill="url(#spHalo)" />
        <circle cx={TX} cy="318" r="196" fill="url(#spMoon)" />
        <path d={s.craters} fill="#D9AE6A" opacity=".28" />

        <path d="M-320 440 L-210 370 L-90 420 L40 340 L170 410 L300 312 L430 400 L540 340 L660 412 L800 350 L900 398 L1040 350 L1160 392 L1290 316 L1420 398 L1500 350 L1600 400 V900 H-320Z" fill={C.far} />
        <path d="M1290 316 L1262 348 L1279 343 L1291 354 L1303 342 L1318 347Z M40 340 L16 366 L31 361 L41 371 L52 361 L66 367Z" fill="#E8EEF5" opacity=".6" />
        <path d="M-320 480 Q-60 430 200 462 T720 456 T1240 446 T1600 462 V900 H-320Z" fill={C.mid} />
        <rect x={-BLEED_X} y={-BLEED_Y} width={W} height={H} fill="url(#spRead)" />
        <path d={s.farPines} fill={C.pineFar} />
        <path d="M-320 640 Q0 622 320 630 T960 590 T1600 580 V900 H-320Z" fill={C.ground} />
        <path d={s.v.walls} fill={C.wall} />
        <path d={s.v.roofs} fill={C.roof} />
        <path d={s.v.snow} fill="#EEF2F8" />
        {s.windows.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="26" fill="url(#spWarm)" opacity=".45" />)}
        <path className="sc-flicker" d={s.v.win} fill="#FFD875" />

        <path d="M-340 700 Q20 668 380 676 C620 680 740 622 976 618 S1400 640 1620 622 V920 H-340Z" fill="url(#spBank)" />
        <ellipse className="sp-pool" cx={TX} cy="662" rx="430" ry="74" fill="url(#spWarm)" />
        <ellipse cx={TX} cy="654" rx="200" ry="17" fill="#2B3358" opacity=".5" />

        <circle className="sp-flare" style={delay(lightAt(TOP) + 0.05)} cx={TX} cy={TOP - 8} r="330" fill="url(#spWarm)" />
        <rect x={TX - 15} y={BASE - 30} width="30" height="46" fill="#33211C" />
        {s.tiers.map((t, i) => (
          <g key={i}>
            <path d={t.body} fill="url(#spTier)" />
            <path d={t.snow} fill="#E9F0F8" />
          </g>
        ))}
        {s.wires.map((d, i) => <path key={i} d={d} fill="none" stroke="#04140F" strokeWidth="1.6" opacity=".7" />)}
        {s.bulbs.map((b, i) => (
          <g key={i} style={delay(lightAt(b.y))}>
            <circle className="sp-glow" cx={b.x} cy={b.y} r={b.r * 4.2} fill={`url(#spGlow${b.c})`} />
            <circle className="sp-core" cx={b.x} cy={b.y} r={b.r} fill={b.c ? TEAM_COLORS[b.c - 1] : WARM} />
            {b.r > 6 && <circle cx={b.x - b.r * 0.32} cy={b.y - b.r * 0.35} r={b.r * 0.24} fill="#fff" opacity=".55" />}
          </g>
        ))}

        <g style={delay(lightAt(TOP) + 0.05)}>
          <path className="sp-rays" d={s.rays} fill="#FFE7AE" />
          <polygon className="sp-star" points={star(TX, TOP - 8, 34)} />
        </g>

        {/* One present per team. */}
        {s.gifts.map((g, i) => (
          <g key={i}>
            <rect x={g.x} y={g.y} width={g.w} height={g.h} rx="2" fill={TEAM_COLORS[i]} />
            <rect x={g.x + g.w * 0.62} y={g.y} width={g.w * 0.38} height={g.h} fill="#0A1230" opacity=".22" />
            <rect x={g.x + g.w / 2 - 4} y={g.y} width="8" height={g.h} fill="#F7F3EA" />
            <rect x={g.x - 3} y={g.y - 3} width={g.w + 6} height="11" rx="2" fill={TEAM_COLORS[i]} />
            <rect x={g.x + g.w / 2 - 4} y={g.y - 3} width="8" height="11" fill="#F7F3EA" />
            <path d={`M${g.x + g.w / 2} ${g.y - 3} c-6 -16 -24 -14 -20 -4 c2 5 12 5 20 4 c8 1 18 1 20 -4 c4 -10 -14 -12 -20 4Z`} fill="#F7F3EA" />
          </g>
        ))}

        <path d={s.nearPines} fill={C.pineNear} />
        <path d={s.nearSnow} fill="#DDE6F2" />
      </svg>
      {/* Snow falls a fixed 760px, so it gets its own box that covers the bleed. */}
      <div style={{ position: 'absolute', inset: 0, transform: 'scale(1.5)', transformOrigin: '0 0', width: 1280, height: 720 }}>
        <Snow n={70} maxSize={4} minDur={9} spread={11} tv />
      </div>
    </div>
  );
}

function buildScene() {
  const n1 = (v: number) => Math.round(v * 10) / 10;
  const houses: [number, number, number, number][] = [
    [-300, 64, 64, 30], [-218, 52, 74, 26], [-142, 72, 58, 32], [-50, 50, 68, 24], [22, 66, 54, 30], [106, 52, 72, 26], [178, 72, 58, 32], [270, 50, 72, 24],
    [340, 62, 56, 30], [422, 52, 68, 26], [494, 70, 58, 32], [584, 50, 66, 24],
  ];
  const housesRight: [number, number, number, number][] = [[1192, 60, 66, 28], [1272, 74, 60, 32], [1366, 52, 76, 26], [1438, 68, 62, 30], [1526, 54, 72, 26]];
  const left = village(houses, 656, 66);
  const right = village(housesRight, 606, 66);
  // Seven overlapping tiers of branches with ragged, drooping edges, painted bottom first.
  const N = 7;
  const span = BASE - TOP;
  const tiers: { body: string; snow: string }[] = [];
  const wires: string[] = [];
  const bulbs: { x: number; y: number; r: number; c: number }[] = [];
  for (let i = N - 1; i >= 0; i--) {
    const yb = TOP + span * (0.2 + (0.8 * i) / (N - 1));
    const yt = Math.max(TOP, yb - span * 0.27);
    const w = 52 + (i / (N - 1)) * 172;
    const tips = 5 + i;
    let body = `M${TX} ${n1(yt)} Q${n1(TX - w * 0.32)} ${n1(yb - 46)} ${n1(TX - w)} ${n1(yb)} `;
    let snow = '';
    const px = (k: number) => TX - w + (2 * w * k) / tips;
    // Branch tips hang lower in the middle of the tree, which makes it look round.
    const py = (k: number) => yb + Math.sin((Math.PI * k) / tips) * 20 + (k === 0 || k === tips ? 0 : (rnd(k, i + 60) - 0.5) * 8);
    for (let k = 1; k <= tips; k++) {
      const mx = (px(k - 1) + px(k)) / 2;
      const my = (py(k - 1) + py(k)) / 2 - 13;
      body += `Q${n1(mx - 3)} ${n1(my + 4)} ${n1(mx)} ${n1(my)} Q${n1(mx + 5)} ${n1(my + 7)} ${n1(px(k))} ${n1(py(k))} `;
    }
    body += `Q${n1(TX + w * 0.32)} ${n1(yb - 46)} ${TX} ${n1(yt)}Z`;
    // Snow lying along the outer slope on both sides.
    for (const d of [-1, 1]) {
      const at = (f: number, lift: number) => `${n1(TX + d * w * f)} ${n1(yb - lift)}`;
      snow += `M${at(1, 0)} Q${at(0.72, 18)} ${at(0.5, 38)} Q${at(0.56, 17)} ${at(0.68, 15)} Q${at(0.72, 5)} ${at(0.82, 7)} Q${at(0.9, -1)} ${at(1, 0)}Z `;
    }
    tiers.push({ body, snow });

    // A string of lights sags across each tier.
    const gw = w * 0.6;
    const gy = yb - 26;
    const tilt = i % 2 ? 8 : -8;
    const sag = 14 + i * 5;
    const curve = (t: number) => ({ x: n1(TX - gw + 2 * gw * t), y: n1(gy - tilt + 2 * tilt * t + 4 * sag * t * (1 - t) - 4) });
    const pts = Array.from({ length: 21 }, (_, k) => curve(k / 20));
    wires.push(`M${pts.map((p) => `${p.x} ${p.y}`).join(' L')}`);
    const count = 5 + i * 2;
    for (let k = 0; k <= count; k++) bulbs.push({ ...curve(k / count), r: 4.2, c: 0 });
    // Ornaments in the four team colors between the strings.
    const orn = i === 0 ? 0 : 1 + Math.ceil(i / 1.6);
    for (let k = 0; k < orn; k++) {
      const f = orn === 1 ? 0.1 : -0.62 + (1.24 * k) / (orn - 1);
      bulbs.push({ x: n1(TX + f * w * 0.82), y: n1(yb - 40 + (1 - f * f) * 20 + (rnd(k, i + 90) - 0.5) * 10), r: 9, c: 1 + ((k + i * 3) % 4) });
    }
  }
  const rays = Array.from({ length: 8 }, (_, k) => {
    const a = (k * Math.PI) / 4;
    const len = k % 2 ? 74 : 150;
    const cx = TX;
    const cy = TOP - 8;
    const p = (ang: number, d: number) => `${n1(cx + Math.cos(ang) * d)} ${n1(cy + Math.sin(ang) * d)}`;
    return `M${p(a, len)} L${p(a + Math.PI / 2, 5)} L${p(a - Math.PI / 2, 5)}Z `;
  }).join('');
  const near: [number, number, number][] = [[-250, 860, 520], [-120, 880, 330], [1530, 870, 560], [1400, 890, 340]];
  return {
    stars: dots(210, 3, W, 0, 600, 1.1),
    stars2: dots(36, 9, W, 0, 520, 1.9),
    craters: `M${TX - 120} 300 a26 22 0 1 0 52 0 a26 22 0 1 0 -52 0Z M${TX + 96} 236 a18 15 0 1 0 36 0 a18 15 0 1 0 -36 0Z M${TX + 118} 330 a24 20 0 1 0 48 0 a24 20 0 1 0 -48 0Z M${TX - 96} 218 a12 10 0 1 0 24 0 a12 10 0 1 0 -24 0Z`,
    farPines: pines(Array.from({ length: 58 }, (_, i) => [-320 + i * 34 + rnd(i, 5) * 12, 548 + rnd(i, 6) * 30, 30 + rnd(i, 7) * 32] as [number, number, number]), 3),
    v: { walls: left.walls + right.walls, roofs: left.roofs + right.roofs, snow: left.snow + right.snow, win: left.win + right.win },
    windows: [...houses.map((h) => [h, 656] as const), ...housesRight.map((h) => [h, 606] as const)].map(([[x, w, h], base]) => [x + w / 2, base - h * 0.6] as const),
    tiers,
    wires,
    bulbs,
    rays,
    gifts: [
      { x: TX - 178, y: 618, w: 62, h: 44 },
      { x: TX - 104, y: 632, w: 46, h: 36 },
      { x: TX + 46, y: 626, w: 70, h: 40 },
      { x: TX + 130, y: 606, w: 48, h: 56 },
    ],
    nearPines: pines(near, 4),
    nearSnow: near.map(([x, b, h]) => pineSnow(x, b, h)).join(''),
  };
}
