import { memo, useId } from 'react';
import { bigTree, star } from '../../lib/scenery';
import type { TeamId } from '../../lib/types';
import type { HostEngine } from '../engine';

const CX = 985;
const BASE = 612;
const TREE_H = 520;
/** Lowest and highest an ornament hangs. */
const LOW = 556;
const HIGH = 118;

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

const art = { tree: bigTree(CX, BASE, TREE_H, 90, 4, 12), star: star(CX, BASE - TREE_H - 6, 30) };

/** The tree itself never changes, so it is drawn once while the ornaments move every frame. */
const TreeArt = memo(function TreeArt() {
  const uid = useId().replace(/:/g, '');
  return (
    <svg aria-hidden="true" viewBox="0 0 1280 720" width="1280" height="720" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <defs>
        <linearGradient id={`${uid}t`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1F6A48" />
          <stop offset="1" stopColor="#0C3222" />
        </linearGradient>
        <radialGradient id={`${uid}h`}>
          <stop offset="0" stopColor="#F0B941" stopOpacity=".55" />
          <stop offset="1" stopColor="#F0B941" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={CX} cy={BASE - TREE_H - 6} r="110" fill={`url(#${uid}h)`} />
      <path d={art.tree.body} fill={`url(#${uid}t)`} />
      <path d={art.tree.snow} fill="#EEF2F8" opacity=".9" />
      <path className="sc-twinkle" d={art.tree.lights} fill="#FFE3A0" opacity=".8" />
      <polygon className="sc-twinkle" points={art.star} fill="#FFD25E" />
    </svg>
  );
});

export interface TreeTeam {
  total: number;
  safe: number;
  /** Extra sideways shake while falling, in px. */
  shake?: number;
  dim?: boolean;
  glow?: number;
}

/** One ornament and the branch it would fall to. */
export interface Climber extends TreeTeam {
  id: string;
  name: string;
  color: string;
  /** What the ornament says; the team's initial unless set. */
  mark?: string;
}

/**
 * The tree every team climbs, on the right of the TV. An ornament's height is its team's total.
 * The snowy branch below it is the last banked spot, and the lit strand between them is what
 * the team stands to lose.
 */
export function ClimbTree({ engine, teams, intro = 1 }: { engine: HostEngine; teams: Partial<Record<TeamId, TreeTeam>>; intro?: number }) {
  const c = engine.state.climb!;
  const ids = engine.activeTeamIds();

  // One fixed scale for the whole round, so heights always mean the same thing.
  const starts = ids.map((t) => c.start[t] ?? 0);
  const lo = Math.min(...starts);
  const hi = Math.max(Math.max(...starts) + c.values.reduce((a, b) => a + b, 0) * 0.5, ...ids.map((t) => (c.safe[t] ?? 0) + (c.pot[t] ?? 0)));
  const climbers = ids.map((t) => {
    const team = engine.teams[t]!;
    return { ...(teams[t] ?? { total: c.start[t] ?? 0, safe: c.start[t] ?? 0 }), id: t, name: team.name, color: team.color };
  });
  return <TreeWith climbers={climbers} lo={lo} hi={hi} intro={intro} />;
}

/** The tree with any set of climbers; `lo` and `hi` are the scores at its foot and its top. */
export function TreeWith({ climbers, lo, hi, intro = 1 }: { climbers: Climber[]; lo: number; hi: number; intro?: number }) {
  const h = (v: number) => Math.max(0, Math.min(1, (v - lo) / Math.max(1, hi - lo)));
  const yOf = (v: number) => LOW - h(v) * (LOW - HIGH);
  const spread = climbers.length === 2 ? 190 : 132;
  const xOf = (i: number, v: number) => CX + (i - (climbers.length - 1) / 2) * spread * (1 - 0.14 * h(v));

  return (
    <>
      <TreeArt />
      {climbers.map((p, i) => {
        const y = yOf(p.total);
        const ys = yOf(p.safe);
        const x = xOf(i, p.total) + (p.shake ?? 0);
        const xs = xOf(i, p.safe);
        const risk = Math.max(0, ys - y);
        return (
          <div key={p.id} style={{ opacity: (p.dim ? 0.35 : 1) * intro, transition: 'opacity 300ms' }}>
            {risk > 4 && (
              <svg aria-hidden="true" viewBox="0 0 1280 720" width="1280" height="720" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                <line x1={x} y1={y + 20} x2={xs} y2={ys + 26} stroke={p.color} strokeWidth="5" strokeDasharray="2 11" strokeLinecap="round" />
              </svg>
            )}
            {/* Last banked branch */}
            <div aria-hidden="true" style={{ position: 'absolute', left: xs - 46, top: ys + 24, width: 92, height: 12, borderRadius: 6, background: `linear-gradient(#F7FAFF 0 45%, ${p.color} 45%)`, boxShadow: '0 4px 10px rgba(0,0,0,.45)' }} />
            <div style={{ position: 'absolute', left: x - 60, top: y - 34, width: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', zIndex: 3 }}>
              <div aria-hidden="true" style={{ width: 14, height: 9, background: '#C9A24A', borderRadius: 3 }} />
              <div
                style={{
                  width: 50, height: 50, borderRadius: '50%', display: 'grid', placeItems: 'center',
                  background: `radial-gradient(circle at 35% 30%, #fff 0%, ${p.color} 24%, ${p.color} 60%, rgba(0,0,0,.4) 100%)`,
                  boxShadow: `0 0 ${16 + 40 * (p.glow ?? 0)}px ${p.color}`,
                }}
              >
                <span className="display" style={{ fontSize: 24, color: '#0A0F14' }}>{p.mark ?? p.name.slice(0, 1).toUpperCase()}</span>
              </div>
              <span className="display num" style={{ marginTop: 14, padding: '2px 10px', borderRadius: 9, background: 'rgba(5,10,18,.9)', border: `1.5px solid ${p.color}`, fontSize: 20, lineHeight: 1.2 }}>
                {fmt(p.total)}
              </span>
            </div>
          </div>
        );
      })}
    </>
  );
}
