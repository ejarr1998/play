import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { prefersReducedMotion } from '../lib/anim';
import { bigTree, dots, flakes, PALETTES, pines, pineSnow, rnd, star, village, type SceneKey } from '../lib/scenery';

/**
 * A team's full-screen night scene on the phone: sky and moon, far mountains, the team's own
 * centrepiece (Tinsel's village and tree, Krampus's cabin in the woods, Frost's frozen lake and
 * aurora, Mistletoe's steam train), a snowbank and falling snow. Layers drift with the phone's tilt.
 */
export function TeamScene({ scene }: { scene: SceneKey }) {
  const c = PALETTES[scene];
  const id = useId().replace(/:/g, '');
  const tilt = useTilt();
  const g = useMemo(() => geometry(), []);
  const lay = (k: number) => ({ transform: `translate(${(-tilt[0] * k).toFixed(1)}px, ${(-tilt[1] * k * 0.6).toFixed(1)}px)` });
  const svg = { viewBox: '0 0 400 860', preserveAspectRatio: 'xMidYMid slice' } as const;

  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: c.skyTop, pointerEvents: 'none' }}>
      {/* Sky, stars, moon */}
      <div className="sc-layer" style={lay(4)}>
        <svg {...svg}>
          <defs>
            <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={c.skyTop} />
              <stop offset=".62" stopColor={c.skyMid} />
              <stop offset="1" stopColor={c.skyBot} />
            </linearGradient>
            <filter id={`${id}mg`} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="18" /></filter>
            <mask id={`${id}cr`}>
              <rect width="400" height="860" fill="#fff" />
              <circle cx={c.moonX2} cy="194" r="27" fill="#000" />
            </mask>
          </defs>
          <rect width="400" height="860" fill={`url(#${id}sky)`} />
          <path d={g.stars} fill="#fff" opacity=".75" />
          <path className="sc-twinkle" d={g.stars2} fill="#fff" />
          <circle cx={c.moonX} cy="200" r="50" fill={c.moon} opacity=".28" filter={`url(#${id}mg)`} />
          <circle cx={c.moonX} cy="200" r="30" fill={c.moon} mask={`url(#${id}cr)`} />
        </svg>
      </div>

      {scene === 'frost' && (
        <div className="sc-layer" style={lay(4)}>
          <svg {...svg}>
            <defs><filter id={`${id}ab`} x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="9" /></filter></defs>
            <g transform="translate(0,-40)">
              <path className="sc-aurora" d="M-20 300 C 60 200, 140 330, 220 240 S 360 210, 430 270" stroke="#4BE3A8" strokeWidth="34" fill="none" filter={`url(#${id}ab)`} opacity=".8" />
              <path className="sc-aurora" style={{ animationDelay: '-3s' }} d="M-20 350 C 80 270, 170 380, 260 300 S 380 290, 430 330" stroke="#5AB6FF" strokeWidth="26" fill="none" filter={`url(#${id}ab)`} opacity=".6" />
              <path className="sc-aurora" style={{ animationDelay: '-5s' }} d="M40 250 C 120 180, 200 260, 300 190" stroke="#B48CFF" strokeWidth="16" fill="none" filter={`url(#${id}ab)`} opacity=".45" />
            </g>
          </svg>
        </div>
      )}

      {/* Far mountains */}
      <div className="sc-layer" style={lay(9)}>
        <svg {...svg}>
          <g transform="translate(0,-150)">
            <path d="M0 470 L40 432 L86 458 L140 382 L192 444 L240 402 L298 452 L350 392 L400 432 L400 1000 L0 1000Z" fill={c.far} />
            <path d="M140 382 L122 404 L132 400 L140 408 L149 399 L158 404Z M350 392 L333 412 L343 409 L351 416 L359 408 L368 412Z M240 402 L228 416 L240 413 L252 416Z" fill="#E8EEF5" opacity=".75" />
            <path d="M0 520 Q100 478 200 508 T400 498 L400 1000 L0 1000Z" fill={c.mid} />
            <path d={g.farPines} fill={c.pineFar} />
          </g>
        </svg>
      </div>

      {/* Centrepiece */}
      <div className="sc-layer" style={lay(16)}>
        <svg {...svg}>
          <defs><filter id={`${id}wg`} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5" /></filter></defs>
          <g transform="translate(0,-150)">
            <path d="M-10 600 Q120 576 220 596 T410 590 L410 1010 L-10 1010Z" fill={c.ground} />
            {scene === 'tinsel' && <Village g={g} glow={`url(#${id}wg)`} />}
            {scene === 'krampus' && <Cabin g={g} glow={`url(#${id}wg)`} />}
            {scene === 'mistletoe' && <Train g={g} glow={`url(#${id}wg)`} />}
            {scene === 'frost' && <Lake g={g} />}
          </g>
        </svg>
      </div>

      {/* Foreground snowbank and framing pines */}
      <div className="sc-layer" style={lay(26)}>
        <svg {...svg}>
          <defs>
            <linearGradient id={`${id}bank`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#EEF3F9" />
              <stop offset="1" stopColor={c.bankShade} />
            </linearGradient>
          </defs>
          <g transform="translate(0,-110)">
            <path d="M-20 650 Q110 612 220 642 T420 626 L420 1100 L-20 1100Z" fill={`url(#${id}bank)`} />
            <path d={g.nearPines} fill={c.pineNear} />
            <path d={g.nearSnow} fill="#EEF3F9" />
          </g>
        </svg>
      </div>

      <Snow n={46} />
    </div>
  );
}

type Geo = ReturnType<typeof geometry>;

function geometry() {
  const near: [number, number, number][] = [[-6, 900, 330], [44, 880, 220], [404, 900, 340], [364, 880, 200]];
  const v = village([[18, 48, 50, 26], [74, 40, 62, 24], [282, 44, 56, 26], [334, 54, 46, 24], [128, 34, 38, 18], [244, 30, 34, 16]], 600, 44);
  const string = Array.from({ length: 22 }, (_, i) => {
    const left = i < 11;
    const k = (i % 11) / 10;
    const x = left ? 30 + k * 120 : 250 + k * 122;
    const y = 548 + Math.sin(k * Math.PI) * 13;
    return `M${(x - 1.6).toFixed(1)} ${y.toFixed(1)} a1.6 1.6 0 1 0 3.2 0 a1.6 1.6 0 1 0 -3.2 0Z `;
  }).join('');
  return {
    stars: dots(70, 3, 400, 0, 430, 0.9),
    stars2: dots(14, 9, 400, 0, 360, 1.5),
    farPines: pines(Array.from({ length: 16 }, (_, i) => [i * 27 + rnd(i, 5) * 10, 548 + rnd(i, 6) * 18, 22 + rnd(i, 7) * 20] as [number, number, number])),
    v: { ...v, string },
    tree: bigTree(200, 614, 168, 26, 2.4),
    star: star(200, 452, 16),
    trestle: Array.from({ length: 10 }, (_, i) => {
      const x = -10 + i * 44;
      return `M${x} 558 L${x + 44} 660 M${x + 44} 558 L${x} 660 M${x} 558 V660 `;
    }).join(''),
    hollyPines: pines([[40, 606, 120], [78, 608, 86], [336, 606, 130], [372, 612, 90], [300, 610, 70]]),
    garlandPines: pines([[20, 640, 120], [62, 646, 84], [350, 640, 110], [390, 644, 140]]),
    snowPines: pines([[24, 604, 96], [60, 606, 70], [374, 600, 100]]),
    nearPines: pines(near),
    nearSnow: near.map(([x, b, h]) => pineSnow(x, b, h)).join(''),
  };
}

function Village({ g, glow }: { g: Geo; glow: string }) {
  return (
    <g>
      <path d={g.v.walls} fill="#2B2440" />
      <path d={g.v.roofs} fill="#3B2A3A" />
      <path d={g.v.snow} fill="#EEF2F8" />
      <path d={g.v.win} fill="#FFC44D" opacity=".8" filter={glow} />
      <path className="sc-flicker" d={g.v.win} fill="#FFD875" />
      <path d="M30 548 Q90 572 150 552 M250 552 Q310 574 372 548" stroke="#3A3040" strokeWidth="1.5" fill="none" />
      <path d={g.v.string} fill="#FFE29A" />
      <path d={g.tree.body} fill="#174A33" />
      <path d={g.tree.snow} fill="#EEF2F8" />
      <path d={g.tree.lights} fill="#FFC44D" filter={glow} />
      <path className="sc-twinkle" d={g.tree.lights} fill="#FFF0C2" />
      <polygon points={g.star} fill="#F0B941" />
      <circle cx="200" cy="452" r="22" fill="#F0B941" opacity=".45" filter={glow} />
    </g>
  );
}

export function Cabin({ g, glow }: { g: Pick<Geo, 'hollyPines'>; glow: string }) {
  const eyes = 'M30 548 h5 v3 h-5Z M40 548 h5 v3 h-5Z M342 520 h5 v3 h-5Z M352 520 h5 v3 h-5Z M296 572 h4 v2.5 h-4Z M304 572 h4 v2.5 h-4Z';
  return (
    <g>
      <path d={g.hollyPines} fill="#1A0F14" />
      <path d={eyes} fill="#FF2E3F" filter={glow} />
      <path className="sc-twinkle" d={eyes} fill="#FF7A85" />
      <rect x="246" y="466" width="20" height="50" fill="#3A2420" />
      {[0, -1.3, -2.6].map((d) => (
        <circle key={d} className="sc-puff" style={{ animationDelay: `${d}s` }} cx="256" cy="458" r="9" fill="#C9B9C2" />
      ))}
      <rect x="110" y="526" width="180" height="84" fill="#5A2E22" />
      <path d="M110 540 H290 M110 554 H290 M110 568 H290 M110 582 H290 M110 596 H290" stroke="#3E1E16" strokeWidth="2" />
      <polygon points="92,530 200,462 308,530" fill="#3E1E16" />
      <path d="M86 532 L200 458 L314 532 L306 536 L200 470 L94 536Z" fill="#F2F4F8" />
      {[126, 240].map((x, i) => (
        <g key={x}>
          <rect x={x} y="548" width="34" height="30" fill="#FF9F43" opacity=".9" filter={glow} />
          <rect className="sc-flicker" style={{ animationDelay: `${-1.5 * i}s` }} x={x} y="548" width="34" height="30" fill="#FFB866" />
          <path d={`M${x + 17} 548 V578 M${x} 563 H${x + 34}`} stroke="#3E1E16" strokeWidth="3" />
        </g>
      ))}
      <rect x="184" y="556" width="32" height="54" rx="3" fill="#2E120E" />
      <circle cx="200" cy="572" r="10" fill="none" stroke="#2F7D4E" strokeWidth="5" />
      <path d="M195 582 L200 577 L205 582 M200 577 L193 574 L200 579 L207 574Z" fill="#E0484F" />
      <path d="M110 610 H290" stroke="#EEF2F8" strokeWidth="5" />
      <rect x="306" y="588" width="46" height="8" rx="2" fill="#B8262E" />
      <path d="M300 604 Q304 598 310 598 H354 Q362 598 360 604" stroke="#C9B9C2" strokeWidth="3" fill="none" />
    </g>
  );
}

export function Train({ g, glow, width = 410 }: { g: Pick<Geo, 'trestle' | 'garlandPines'>; glow: string; width?: number }) {
  const windows = 'M6 510 h14 v14 h-14Z M26 510 h14 v14 h-14Z M46 510 h14 v14 h-14Z M66 510 h14 v14 h-14Z M106 510 h14 v14 h-14Z M126 510 h14 v14 h-14Z M146 510 h14 v14 h-14Z M166 510 h14 v14 h-14Z';
  return (
    <g>
      <path d={`M-10 548 H${width} V558 H-10Z`} fill="#2A1B12" />
      <path d={g.trestle} stroke="#2A1B12" strokeWidth="3" fill="none" />
      <path d={`M-10 546 H${width}`} stroke="#EEF2F8" strokeWidth="3" />
      <g className="sc-train">
        <path d="M330 528 L392 538 L392 544 L330 544Z" fill="#FFE29A" opacity=".25" />
        <rect x="0" y="500" width="92" height="40" rx="5" fill="#1F4A35" />
        <rect x="100" y="500" width="92" height="40" rx="5" fill="#1F4A35" />
        <path d={windows} fill="#FFC44D" filter={glow} />
        <path className="sc-flicker" d={windows} fill="#FFD875" />
        <path d="M2 502 q11 9 22 0 q11 9 22 0 q11 9 22 0 q11 9 22 0 M102 502 q11 9 22 0 q11 9 22 0 q11 9 22 0 q11 9 22 0" stroke="#3DBE7A" strokeWidth="4" fill="none" />
        <path d="M13 506 h3 v3 h-3Z M35 506 h3 v3 h-3Z M57 506 h3 v3 h-3Z M79 506 h3 v3 h-3Z M113 506 h3 v3 h-3Z M135 506 h3 v3 h-3Z M157 506 h3 v3 h-3Z M179 506 h3 v3 h-3Z" fill="#E0484F" />
        <rect x="200" y="496" width="44" height="44" rx="4" fill="#B8262E" />
        <rect x="208" y="504" width="16" height="14" fill="#FFD875" />
        <rect x="244" y="512" width="76" height="28" rx="12" fill="#22262E" />
        <rect x="292" y="490" width="12" height="24" fill="#22262E" />
        <polygon points="318,540 338,540 330,526" fill="#B8262E" />
        <circle cx="322" cy="520" r="5" fill="#FFE29A" />
        {[20, 72, 120, 172].map((x) => <circle key={x} cx={x} cy="542" r="7" fill="#111" />)}
        {[222, 262, 296].map((x) => <circle key={x} cx={x} cy="540" r="9" fill="#111" />)}
        {[0, -1.4, -2.8].map((d) => (
          <circle key={d} className="sc-puff" style={{ animationDelay: `${d}s` }} cx="298" cy="484" r="10" fill="#D9DEE6" />
        ))}
      </g>
      <path d={g.garlandPines} fill="#0B1F17" />
    </g>
  );
}

export function Lake({ g }: { g: Pick<Geo, 'snowPines'> }) {
  return (
    <g>
      <ellipse cx="190" cy="616" rx="230" ry="30" fill="#A9D3F2" opacity=".55" />
      <path d="M30 612 Q120 600 200 614 T360 606 M70 624 Q150 616 250 626" stroke="#E8F4FF" strokeWidth="1.5" fill="none" opacity=".7" />
      <path d="M120 620 c20 -12 50 -12 70 0 s50 12 70 -4" stroke="#fff" strokeWidth="1" fill="none" opacity=".6" />
      <path d={g.snowPines} fill="#0E2036" />
      <circle cx="322" cy="590" r="22" fill="#F4F8FC" />
      <circle cx="322" cy="556" r="16" fill="#F4F8FC" />
      <circle cx="322" cy="530" r="12" fill="#F4F8FC" />
      <rect x="310" y="508" width="24" height="12" fill="#14181F" />
      <rect x="306" y="518" width="32" height="4" fill="#14181F" />
      <path d="M310 542 H334 L330 548 L338 566 L330 566 L326 548 H310Z" fill="#5AB6FF" />
      <path d="M307 556 L282 538 M337 556 L362 540 L368 532" stroke="#4A3324" strokeWidth="3" fill="none" />
      <circle cx="318" cy="528" r="1.8" fill="#14181F" />
      <circle cx="326" cy="528" r="1.8" fill="#14181F" />
      <polygon points="322,532 334,535 322,535" fill="#F08A3C" />
    </g>
  );
}

/** Falling snow, drawn with CSS so it costs almost nothing. */
export function Snow({ n, maxSize = 4, minDur = 7, spread = 9, tv = false }: { n: number; maxSize?: number; minDur?: number; spread?: number; tv?: boolean }) {
  const list = useMemo(() => flakes(n, maxSize, minDur, spread), [n, maxSize, minDur, spread]);
  if (prefersReducedMotion()) return null;
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
      {list.map((f, i) => (
        <span key={i} className={tv ? 'sc-flake tv' : 'sc-flake'} style={f} />
      ))}
    </div>
  );
}

/** Phone tilt (or mouse position on a computer), smoothed to one update per frame. In [-1, 1]. */
function useTilt(): [number, number] {
  const [t, setT] = useState<[number, number]>([0, 0]);
  const raf = useRef(0);
  const next = useRef<[number, number]>([0, 0]);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const set = (x: number, y: number) => {
      next.current = [Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y))];
      if (raf.current) return;
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        setT(next.current);
      });
    };
    const onOri = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      set(e.gamma / 25, (e.beta - 45) / 30);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('deviceorientation', onOri);
    window.addEventListener('pointermove', onMove);
    return () => {
      window.removeEventListener('deviceorientation', onOri);
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(raf.current);
    };
  }, []);
  return t;
}
