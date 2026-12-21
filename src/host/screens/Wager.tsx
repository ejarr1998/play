import { useCallback, useEffect } from 'react';
import { backOut, easeOut, lerp, seg, useCue, useServerNow, useTimeline } from '../../lib/anim';
import { serverNow } from '../../lib/firebase';
import { sfx } from '../../lib/sfx';
import type { HostEngine } from '../engine';
import { LockIcon, TimerRing } from '../ui';

export function Wager({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const t = useTimeline(s.phaseAt, 2400);
  const now = useServerNow();
  const key = s.phaseAt;
  const ids = engine.activeTeamIds().slice().sort((a, b) => (engine.teams[b]?.score ?? 0) - (engine.teams[a]?.score ?? 0));
  const left = Math.max(0, (s.deadline ?? now) - now);

  useCue(t, 0, useCallback(() => { sfx.music(false); sfx.roll(0, 1.2); }, []), key);
  useCue(t, 1200, useCallback(() => { sfx.boom(); sfx.fanfare(0.1); }, []), key);
  useEffect(() => {
    sfx.heartbeat(() => (engine.state.deadline ?? 0) - serverNow());
    return () => sfx.stopHeartbeat();
  }, [engine, s.deadline]);

  const p = seg(t, 1200, 1700);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', left: 56, top: 40, right: 56, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="tag" style={{ background: 'var(--gold)' }}>Final Wager</span>
        <TimerRing left={left} total={40_000} size={72} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <span className="eyebrow" style={{ fontSize: 18, opacity: easeOut(seg(t, 0, 500)) }}>The final category is</span>
        <h1
          className="display"
          style={{ margin: 0, fontSize: 96, lineHeight: 1, color: 'var(--gold)', textAlign: 'center', maxWidth: 1100, opacity: p > 0 ? 1 : 0, transform: `scale(${lerp(1.8, 1, backOut(p))})` }}
        >
          {s.finalCategory}
        </h1>
        <p style={{ margin: 0, fontSize: 22, color: 'var(--muted)', opacity: seg(t, 1800, 2300) }}>
          Captains: bet any of your points. Right adds your bet, wrong takes it away.
        </p>
      </div>
      <div style={{ position: 'absolute', left: 56, right: 56, bottom: 96, display: 'grid', gridTemplateColumns: `repeat(${ids.length}, minmax(0, 1fr))`, gap: 14 }}>
        {ids.map((tid) => {
          const team = engine.teams[tid]!;
          const locked = engine.wagers[tid] != null;
          return (
            <div key={tid} style={{ height: 120, borderRadius: 20, background: 'var(--panel)', outline: `2px solid ${locked ? team.color : 'transparent'}`, padding: '0 22px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6 }}>
              <span style={{ fontWeight: 700, fontSize: 20, color: team.color }}>Team {team.name}</span>
              <span className="display num" style={{ fontSize: 36 }}>{(team.score ?? 0).toLocaleString('en-US')}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, color: locked ? 'var(--text)' : 'var(--muted)' }}>
                {locked && <LockIcon />}
                {locked ? 'Wager locked' : 'Deciding…'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
