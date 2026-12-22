import { useId, useMemo } from 'react';
import { bigTree, dots, NIGHT, PALETTES, pines, pineSnow, rnd, star, village, type SceneKey } from '../lib/scenery';
import { Cabin, Lake, Snow, Train } from '../player/TeamScene';

/** What stands in the middle of the TV scene. */
export type TvCentre = 'village' | 'cabin' | 'train' | 'lake';

/**
 * The TV's night panorama on the 1280x720 stage: sky, moon, mountains, a snowy village, the big
 * lit tree, a snowbank with framing pines, and falling snow. `treeX` moves the tree (and the
 * moon above it) so a screen can keep its own columns clear. `palette` picks the sky; `moon`
 * off keeps the top of the screen clear for question text.
 */
export function TvScene({
  palette = 'tinsel', treeX = 640, moon = true, centre = 'village',
}: { palette?: SceneKey | 'night'; treeX?: number; moon?: boolean; centre?: TvCentre }) {
  const c = palette === 'night' ? NIGHT : PALETTES[palette];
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
          <filter id={`${id}a`} x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="22" /></filter>
          <filter id={`${id}m`} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="26" /></filter>
        </defs>
        <rect width="1280" height="720" fill={`url(#${id}sky)`} />
        <path d={g.stars} fill="#fff" opacity=".7" />
        <path className="sc-twinkle" d={g.stars2} fill="#fff" />
        {moon && <circle cx={g.moonX} cy="92" r="78" fill={c.moon} opacity=".3" filter={`url(#${id}m)`} />}
        {moon && <circle cx={g.moonX} cy="92" r="40" fill={c.moon} />}
        {centre === 'lake' && (
          <g opacity=".85">
            <path className="sc-aurora" d="M-40 250 C 200 120, 420 300, 660 190 S 1060 140, 1320 230" stroke="#4BE3A8" strokeWidth="70" fill="none" filter={`url(#${id}a)`} />
            <path className="sc-aurora" style={{ animationDelay: '-3s' }} d="M-40 320 C 240 220, 520 360, 800 260 S 1160 250, 1320 300" stroke="#5AB6FF" strokeWidth="50" fill="none" filter={`url(#${id}a)`} opacity=".7" />
            <path className="sc-aurora" style={{ animationDelay: '-5s' }} d="M100 200 C 340 110, 600 210, 900 130" stroke="#B48CFF" strokeWidth="30" fill="none" filter={`url(#${id}a)`} opacity=".5" />
          </g>
        )}
        <path d="M0 420 L90 360 L180 400 L300 300 L420 390 L520 330 L640 400 L760 320 L880 380 L1000 290 L1120 370 L1200 330 L1280 370 L1280 720 L0 720Z" fill={c.far} />
        <path d="M300 300 L274 330 L290 325 L300 336 L312 324 L326 330Z M760 320 L738 346 L752 342 L762 350 L772 341 L784 346Z M1000 290 L974 322 L990 316 L1001 328 L1013 316 L1028 322Z" fill="#E8EEF5" opacity=".7" />
        <path d="M0 470 Q200 420 420 455 T860 445 T1280 440 L1280 720 L0 720Z" fill={c.mid} />
        <path d={g.farPines} fill={c.pineFar} />
        <path d="M0 560 Q320 530 640 552 T1280 545 L1280 720 L0 720Z" fill={c.ground} />
        {centre === 'village' && (
          <g>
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
          </g>
        )}
        {centre === 'cabin' && (
          <g transform="translate(380,-218) scale(1.3)">
            <Cabin g={g.cabin} glow={`url(#${id}g)`} />
          </g>
        )}
        {centre === 'lake' && (
          <g transform="translate(380,-218) scale(1.3)">
            <Lake g={g.lake} />
          </g>
        )}
        {centre === 'train' && (
          <g transform="translate(0,-357) scale(1.6)">
            <Train g={g.train} glow={`url(#${id}g)`} width={820} />
          </g>
        )}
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
    // The phone centrepieces, laid out for the wide screen (their own 400-wide units).
    cabin: { hollyPines: pines([[-60, 606, 140], [-10, 608, 100], [40, 606, 120], [78, 608, 86], [336, 606, 130], [372, 612, 90], [420, 606, 140], [470, 610, 100]]) },
    lake: { snowPines: pines([[-80, 604, 110], [-30, 606, 80], [24, 604, 96], [60, 606, 70], [374, 600, 100], [430, 604, 120], [480, 606, 84]]) },
    train: {
      trestle: Array.from({ length: 20 }, (_, i) => {
        const x = -10 + i * 44;
        return `M${x} 558 L${x + 44} 660 M${x + 44} 558 L${x} 660 M${x} 558 V660 `;
      }).join(''),
      garlandPines: pines([[20, 640, 120], [62, 646, 84], [350, 640, 110], [420, 644, 140], [560, 640, 110], [610, 646, 84], [760, 640, 130], [800, 646, 96]]),
    },
  };
}
