import { useCallback } from 'react';
import { backOut, lerp, seg, useCue, useServerNow, useTimeline } from '../../lib/anim';
import { sfx } from '../../lib/sfx';
import type { TeamId } from '../../lib/types';
import type { HostEngine } from '../engine';
import { Confetti } from '../ui';
import { StandingsRace } from './Standings';

export function GameOver({ engine, onNewGame }: { engine: HostEngine; onNewGame: () => void }) {
  const s = engine.state;
  const t = useTimeline(s.phaseAt, 4200);
  const now = useServerNow();
  const key = s.phaseAt;
  const ids = engine.activeTeamIds();
  const to = engine.scores();
  const from = Object.fromEntries(ids.map((tid) => [tid, (to[tid] ?? 0) - (s.reveal?.points?.[tid] ?? 0)])) as Partial<Record<TeamId, number>>;
  const top = Math.max(...ids.map((tid) => to[tid] ?? 0));
  const winners = ids.filter((tid) => (to[tid] ?? 0) === top);
  const w = engine.teams[winners[0]];
  const WIN = 2600;

  useCue(t, 600, useCallback(() => { for (let i = 0; i < 16; i++) sfx.tick(i * 0.1, 500 + i * 40); }, []), key);
  useCue(t, WIN, useCallback(() => { sfx.boom(); sfx.fanfare(0.1); sfx.music(true); }, []), key);

  const p = seg(t, WIN, WIN + 500);
  // Confetti keeps bursting every few seconds while the winner screen is up.
  const loop = t >= WIN ? (now - s.phaseAt - WIN) % 3000 : -1;
  const title = winners.length > 1 ? "It's a tie!" : `Team ${w?.name} wins!`;

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: `radial-gradient(800px 380px at 50% 120px, color-mix(in srgb, ${w?.color} ${Math.round(28 * p)}%, transparent), transparent 70%)` }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 40, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
        <span className="eyebrow" style={{ fontSize: 16 }}>Final results</span>
        <h1
          className="display"
          style={{ margin: 0, fontSize: 84, lineHeight: 1.05, color: winners.length > 1 ? 'var(--gold)' : w?.color, opacity: p > 0 ? 1 : 0, transform: `scale(${lerp(2, 1, backOut(p))})`, textAlign: 'center' }}
        >
          {title}
        </h1>
      </div>
      <StandingsRace engine={engine} from={from} to={to} t={t} start={600} end={2200} space={420} />
      {t >= WIN && <Confetti x={640} y={110} t={loop} count={48} colors={[w?.color ?? '#F0B941', '#F4EFE4', '#F0B941', '#8EDDB0']} />}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 34, display: 'flex', justifyContent: 'center', gap: 12, opacity: seg(t, 3400, 4000) }}>
        <button className="btn btn-primary" onClick={() => void engine.playAgain()}>Play again, same teams</button>
        <button className="btn btn-ghost" onClick={onNewGame}>New room</button>
      </div>
    </div>
  );
}
