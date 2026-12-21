import { useId, useMemo } from 'react';
import { bigTree, dots, PALETTES, pines, pineSnow, rnd, star, village, type SceneKey } from '../lib/scenery';
import { Snow } from '../player/TeamScene';

/**
 * The TV's night panorama on the 1280x720 stage: sky, moon, mountains, a snowy village, the big
 * lit tree, a snowbank with framing pines, and falling snow. `treeX` moves the tree (and the
 * moon above it) so a screen can keep its own columns clear. `palette` picks the sky; `moon`
 * off keeps the top of the screen clear for question text.
 */
export function TvScene({ palette = 'tinsel', treeX = 640, moon = true }: { palette?: SceneKey; treeX?: number; moon?: boolean }) {
  const c = PALETTES[palette];
  const id = useId().replace(/:/g, '');
  const g = useMemo(() => geometry(treeX), [treeX]);

  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: c.skyTop, pointerEvents: 'none' }}>
      <svg viewBox="0 0 1280 720" width="1280" height="720" style={{ position: 'absolute', inset: 0, display: 'block' }}>
        <defs>
          <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={c.skyTop} />
            <stop offset=".6" stopColor={c.skyMid} />
            <stop offset="1" stopColor={c.skyBot} />
          </linearGradient>
          <linearGradient id={`${id}bank`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#EEF3F9" />
            <stop offset="1" stopColor={c.bankShade} />
          </linearGradient>
          <filter id={`${id}g`} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="6" /></filter>
          <filter id={`${id}m`} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="26" /></filter>
        </defs>
        <rect width="1280" height="720" fill={`url(#${id}sky)`} />
        <path d={g.stars} fill="#fff" opacity=".7" />
        <path className="sc-twinkle" d={g.stars2} fill="#fff" />
        {moon && <circle cx={g.moonX} cy="92" r="78" fill={c.moon} opacity=".3" filter={`url(#${id}m)`} />}
        {moon && <circle cx={g.moonX} cy="92" r="40" fill={c.moon} />}
        <path d="M0 420 L90 360 L180 400 L300 300 L420 390 L520 330 L640 400 L760 320 L880 380 L1000 290 L1120 370 L1200 330 L1280 370 L1280 720 L0 720Z" fill={c.far} />
        <path d="M300 300 L274 330 L290 325 L300 336 L312 324 L326 330Z M760 320 L738 346 L752 342 L762 350 L772 341 L784 346Z M1000 290 L974 322 L990 316 L1001 328 L1013 316 L1028 322Z" fill="#E8EEF5" opacity=".7" />
        <path d="M0 470 Q200 420 420 455 T860 445 T1280 440 L1280 720 L0 720Z" fill={c.mid} />
        <path d={g.farPines} fill={c.pineFar} />
        <path d="M0 560 Q320 530 640 552 T1280 545 L1280 720 L0 720Z" fill={c.ground} />
        <path d={g.v.walls} fill={c.wall} />
        <path d={g.v.roofs} fill={c.roof} />
        <path d={g.v.snow} fill="#EEF2F8" />
        <path d={g.v.win} fill="#FFC44D" opacity=".8" filter={`url(#${id}g)`} />
        <path className="sc-flicker" d={g.v.win} fill="#FFD875" />
        <path d={g.tree.body} fill="#174A33" />
        <path d={g.tree.snow} fill="#EEF2F8" />
        <path d={g.tree.lights} fill="#FFC44D" filter={`url(#${id}g)`} />
        <path className="sc-twinkle" d={g.tree.lights} fill="#FFF0C2" />
        <circle cx={treeX} cy="302" r="30" fill="#F0B941" opacity=".45" filter={`url(#${id}g)`} />
        <polygon points={g.star} fill="#F0B941" />
        <path d="M-20 640 Q300 595 620 628 T1300 612 L1300 740 L-20 740Z" fill={`url(#${id}bank)`} />
        <path d={g.nearPines} fill={c.pineNear} />
        <path d={g.nearSnow} fill="#EEF3F9" />
      </svg>
      <Snow n={64} maxSize={5} minDur={8} spread={10} tv />
    </div>
  );
}

function geometry(treeX: number) {
  // Houses either side of the tree, clear of its branches (the tree is ~210 wide at the base).
  const all: [number, number, number, number][] = [
    [20, 70, 72, 36], [110, 56, 90, 32], [190, 62, 64, 30], [290, 76, 80, 38], [390, 50, 58, 26], [470, 58, 66, 28], [560, 66, 84, 34],
    [660, 54, 60, 28], [740, 74, 84, 36], [840, 60, 66, 30], [930, 72, 92, 34], [1030, 62, 70, 30], [1120, 70, 80, 34], [1210, 56, 62, 28],
  ];
  const houses = all.filter(([x, w]) => x + w + 10 < treeX - 112 || x - 10 > treeX + 112);
  const near: [number, number, number][] = [[-10, 760, 420], [70, 740, 260], [1290, 760, 430], [1210, 740, 250]];
  return {
    moonX: treeX,
    stars: dots(140, 3, 1280, 0, 380, 1.1),
    stars2: dots(26, 9, 1280, 0, 320, 1.8),
    farPines: pines(Array.from({ length: 40 }, (_, i) => [i * 33 + rnd(i, 5) * 12, 500 + rnd(i, 6) * 26, 30 + rnd(i, 7) * 30] as [number, number, number]), 3),
    v: village(houses, 566, 70),
    tree: bigTree(treeX, 590, 300, 44, 3.5, 3),
    star: star(treeX, 300, 20),
    nearPines: pines(near, 3),
    nearSnow: near.map(([x, b, h]) => pineSnow(x, b, h)).join(''),
  };
}
