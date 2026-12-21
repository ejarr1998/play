import { useCallback } from 'react';
import { backOut, easeOut, lerp, seg, useCue, useTimeline } from '../../lib/anim';
import { MECHANIC_LABEL } from '../../lib/bank';
import { sfx } from '../../lib/sfx';
import type { HostEngine } from '../engine';
import { MECHANIC_COLOR, MECHANIC_RULE } from '../ui';

/** Round title card. */
export function Intro({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const r = s.plan[s.round - 1];
  const t = useTimeline(s.phaseAt, 2600);
  const key = s.phaseAt;
  useCue(t, 0, useCallback(() => sfx.whoosh(), []), key);
  useCue(t, 350, useCallback(() => (r?.multiplier > 1 ? sfx.fanfare() : sfx.chord(0, 392, 1.4)), [r?.multiplier]), key);
  useCue(t, 1300, useCallback(() => r?.multiplier > 1 && sfx.boom(), [r?.multiplier]), key);
  if (!r) return null;

  const color = MECHANIC_COLOR[r.mechanic];
  const p1 = easeOut(seg(t, 0, 500));
  const p2 = easeOut(seg(t, 300, 900));
  const p3 = seg(t, 900, 1300);
  const stamp = seg(t, 1300, 1600);
  const count = engine.state.plan[s.round - 1].count;

  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${p1 * 100}%`, background: color, opacity: 0.08 }} />
      <div style={{ position: 'absolute', left: 96, top: 170, right: 96, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <span className="eyebrow" style={{ fontSize: 18, opacity: p1, transform: `translateX(${lerp(-40, 0, p1)}px)` }}>
          Round {s.round} of {s.plan.length}
        </span>
        <h1
          className="display"
          style={{ margin: 0, fontSize: 150, lineHeight: 0.95, color, opacity: p2, transform: `translateX(${lerp(-120, 0, p2)}px)` }}
        >
          {MECHANIC_LABEL[r.mechanic]}
        </h1>
        <p style={{ margin: 0, fontSize: 30, lineHeight: 1.35, maxWidth: 980, opacity: p3, transform: `translateY(${lerp(16, 0, p3)}px)` }}>
          {MECHANIC_RULE[r.mechanic]}
        </p>
        <span style={{ fontSize: 20, color: 'var(--muted)', opacity: p3 }}>
          {count} {count === 1 ? 'question' : 'questions'}
        </span>
      </div>
      {r.multiplier > 1 && (
        <div
          style={{
            position: 'absolute', right: 110, top: 120, opacity: stamp > 0 ? 1 : 0,
            transform: `rotate(-8deg) scale(${stamp > 0 ? lerp(2.6, 1, backOut(stamp)) : 1})`,
          }}
        >
          <span className="display" style={{ fontSize: 44, letterSpacing: 2, color: 'var(--bg)', background: 'var(--gold)', borderRadius: 14, padding: '8px 20px', boxShadow: '0 12px 50px rgba(0,0,0,.5)' }}>
            DOUBLE POINTS
          </span>
        </div>
      )}
      <span style={{ position: 'absolute', left: 96, bottom: 96, fontSize: 16, color: 'var(--faint)', opacity: seg(t, 1800, 2400) }}>
        Press Space when everyone's ready
      </span>
    </div>
  );
}
