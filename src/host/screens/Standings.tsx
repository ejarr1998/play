import { useCallback } from 'react';
import { easeInOut, seg, useCue, useTimeline } from '../../lib/anim';
import { finaleLabel, MECHANIC_LABEL } from '../../lib/bank';
import { members } from '../../lib/room';
import { sfx } from '../../lib/sfx';
import type { TeamId } from '../../lib/types';
import type { HostEngine } from '../engine';

const DUR = 5200;

/**
 * Animated leaderboard: scores count up from where they stood before the round, and rows
 * slide past each other as teams overtake.
 */
export function StandingsRace({
  engine,
  from,
  to,
  start = 900,
  end = 3400,
  t,
  top = 176,
  space = 460,
}: {
  engine: HostEngine;
  from: Partial<Record<TeamId, number>>;
  to: Partial<Record<TeamId, number>>;
  start?: number;
  end?: number;
  t: number;
  /** Where the first row sits, and the height all rows share (the TV stage is 720 tall). */
  top?: number;
  space?: number;
}) {
  const ids = engine.activeTeamIds();
  const e = easeInOut(seg(t, start, end));
  const cur = Object.fromEntries(ids.map((tid) => [tid, (from[tid] ?? 0) + ((to[tid] ?? 0) - (from[tid] ?? 0)) * e])) as Record<TeamId, number>;
  const max = Math.max(1, ...ids.map((tid) => Math.max(to[tid] ?? 0, from[tid] ?? 0)));
  const rowH = Math.min(132, Math.floor(space / Math.max(ids.length, 1)) - 12);
  const finalLeader = ids.slice().sort((a, b) => (to[b] ?? 0) - (to[a] ?? 0))[0];
  const fin = t > end + 200;

  return (
    <>
      {ids.map((tid, k) => {
        const team = engine.teams[tid]!;
        // Smooth position: each rival ahead pushes this row down one place, blended as scores cross.
        const pos = ids.reduce((acc, o) => (o === tid ? acc : acc + 1 / (1 + Math.exp(-(cur[o] - cur[tid] + (o < tid ? 5 : -5)) / 2))), 0);
        const rank = 1 + ids.filter((o) => o !== tid && cur[o] > cur[tid]).length;
        const leader = fin && tid === finalLeader;
        const delta = (to[tid] ?? 0) - (from[tid] ?? 0);
        const appear = seg(t, k * 120, 500 + k * 120);
        const names = members(team, engine.players).map((m) => m.name).join(', ');
        return (
          <div
            key={tid}
            style={{
              position: 'absolute', left: 56, width: 1168, top: top + pos * (rowH + 12) + (1 - appear) * 40, height: rowH, opacity: appear,
              background: leader ? '#18303A' : 'var(--panel)', borderRadius: 22, display: 'flex', alignItems: 'center', gap: 24, padding: '0 30px',
              boxShadow: leader ? `0 0 ${30 + 12 * Math.sin(t * 0.008)}px color-mix(in srgb, ${team.color} 55%, transparent)` : 'none',
              zIndex: Math.round(10 - pos),
            }}
          >
            <span className="display" style={{ fontSize: rowH > 100 ? 48 : 36, width: 44, color: leader ? 'var(--gold)' : 'var(--muted)' }}>{rank}</span>
            <div style={{ width: 280, display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
              <span className="display" style={{ fontSize: rowH > 100 ? 34 : 26, lineHeight: 1, color: team.color }}>Team {team.name}</span>
              <span style={{ fontSize: 14, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{names}</span>
            </div>
            <div style={{ flexGrow: 1, height: 20, background: 'var(--bg)', borderRadius: 10, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${Math.max(0, cur[tid] / max) * 100}%`, background: team.color, borderRadius: 10 }} />
            </div>
            <span style={{ width: 96, textAlign: 'right', fontSize: 20, fontWeight: 700, color: delta >= 0 ? 'var(--mint)' : 'var(--red)', opacity: seg(t, start - 200, start + 100) }}>
              {delta === 0 ? '' : delta > 0 ? `+${delta.toLocaleString('en-US')}` : delta.toLocaleString('en-US')}
            </span>
            <span className="display num" style={{ width: 180, textAlign: 'right', fontSize: rowH > 100 ? 54 : 42 }}>{Math.round(cur[tid]).toLocaleString('en-US')}</span>
          </div>
        );
      })}
    </>
  );
}

export function Standings({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const t = useTimeline(s.phaseAt, DUR);
  const key = s.phaseAt;
  const ids = engine.activeTeamIds();
  const to = engine.scores();
  const from = s.prevScores ?? to;
  const last = s.round >= s.plan.length;
  const next = s.plan[s.round];

  useCue(t, 0, useCallback(() => sfx.music(true), []), key);
  useCue(t, 900, useCallback(() => { for (let i = 0; i < 24; i++) sfx.tick(i * 0.1 * (1 - i / 60), 500 + i * 35); }, []), key);
  useCue(t, 3600, useCallback(() => { sfx.boom(); sfx.chord(0, 440, 1.6); sfx.ding(0.2); }, []), key);

  // Who climbed the most places this round, for the caption.
  const rankOf = (sc: Partial<Record<TeamId, number>>, tid: TeamId) => 1 + ids.filter((o) => (sc[o] ?? 0) > (sc[tid] ?? 0)).length;
  const climber = ids
    .map((tid) => ({ tid, gain: rankOf(from, tid) - rankOf(to, tid) }))
    .sort((a, b) => b.gain - a.gain)[0];
  const caption = climber && climber.gain > 0
    ? `Team ${engine.teams[climber.tid]?.name} climbs ${climber.gain === 1 ? 'a place' : `${climber.gain} places`}`
    : '';

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', left: 56, top: 40, right: 56, display: 'flex', justifyContent: 'space-between' }}>
        <span className="eyebrow" style={{ fontSize: 15 }}>After round {s.round} of {s.plan.length}</span>
        <span style={{ fontSize: 15, color: 'var(--muted)' }}>Next: {last ? finaleLabel(s.finale) : next ? MECHANIC_LABEL[next.mechanic] : ''}</span>
      </div>
      <h1 className="display" style={{ position: 'absolute', left: 56, top: 82, margin: 0, fontSize: 56, lineHeight: 1 }}>Standings</h1>
      <StandingsRace engine={engine} from={from} to={to} t={t} />
      {caption && (
        <span style={{ position: 'absolute', left: 0, right: 0, top: 640, textAlign: 'center', fontSize: 20, fontWeight: 600, color: engine.teams[climber.tid]?.color, opacity: seg(t, 3800, 4200) }}>
          {caption}
        </span>
      )}
    </div>
  );
}
