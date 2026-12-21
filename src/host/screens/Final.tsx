import { useCallback, useEffect, useRef } from 'react';
import { backOut, lerp, seg, useCue, useServerNow, useTimeline } from '../../lib/anim';
import { TIMERS } from '../../lib/bank';
import { serverNow } from '../../lib/firebase';
import { sfx } from '../../lib/sfx';
import { FINAL_STEP_MS } from '../../lib/timing';
import type { TeamId } from '../../lib/types';
import type { HostEngine } from '../engine';
import { CheckIcon, LockIcon, TimerRing } from '../ui';

export function FinalQuestion({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const q = s.question!;
  const now = useServerNow();
  const left = Math.max(0, (s.deadline ?? now) - now);
  const ids = engine.activeTeamIds();
  const locked = ids.filter((t) => engine.answers[t]?.locked).length;
  const prev = useRef(locked);
  useEffect(() => {
    if (locked > prev.current) sfx.lock();
    prev.current = locked;
  }, [locked]);
  useEffect(() => {
    sfx.heartbeat(() => (engine.state.deadline ?? 0) - serverNow());
    return () => sfx.stopHeartbeat();
  }, [engine, s.deadline]);

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', left: 56, top: 40, right: 56, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="tag" style={{ background: 'var(--gold)' }}>Final Wager · {q.category}</span>
        <TimerRing left={left} total={TIMERS.final * 1000} size={84} />
      </div>
      <h1 className="display enter" style={{ position: 'absolute', left: 56, top: 150, width: 1120, margin: 0, fontSize: q.prompt.length > 100 ? 48 : 58, lineHeight: 1.12 }}>
        {q.prompt}
      </h1>
      <div style={{ position: 'absolute', left: 56, right: 56, bottom: 96, display: 'grid', gridTemplateColumns: `repeat(${ids.length}, minmax(0, 1fr))`, gap: 14 }}>
        {ids.map((tid) => {
          const team = engine.teams[tid]!;
          const l = !!engine.answers[tid]?.locked;
          return (
            <div key={tid} style={{ height: 68, borderRadius: 16, background: 'var(--panel)', outline: `2px solid ${l ? team.color : 'transparent'}`, padding: '0 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: 19, color: team.color }}>Team {team.name}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, color: l ? 'var(--text)' : 'var(--muted)' }}>
                {l && <LockIcon />}
                {l ? 'Locked in' : 'Writing…'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The answer lands, then each team's answer and wager is revealed, last place first, so the
 * lead can change hands right up to the end. Host can flip a call with keys 1 to 4.
 */
export function FinalReveal({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const rv = s.reveal!;
  const ids = engine.activeTeamIds().slice().sort((a, b) => (engine.teams[a]?.score ?? 0) - (engine.teams[b]?.score ?? 0));
  const ANS = 1400;
  const first = ANS + 1800;
  const dur = first + ids.length * FINAL_STEP_MS + 600;
  const t = useTimeline(s.phaseAt, dur);
  const key = s.phaseAt;

  useCue(t, 0, useCallback(() => sfx.roll(0, 1.4), []), key);
  useCue(t, ANS, useCallback(() => { sfx.boom(); sfx.chord(0, 392, 1.6); }, []), key);

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', left: 56, top: 40 }}>
        <span className="tag" style={{ background: 'var(--gold)' }}>Final Wager · the answer</span>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 104, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
        <span className="display" style={{ fontSize: 80, lineHeight: 1, color: 'var(--gold)', opacity: t >= ANS ? 1 : 0, transform: `scale(${t >= ANS ? lerp(1.8, 1, backOut(seg(t, ANS, ANS + 400))) : 1})`, textAlign: 'center', maxWidth: 1160 }}>
          {rv.answer}
        </span>
        {rv.fact && <span style={{ fontSize: 18, color: 'var(--muted)', opacity: seg(t, ANS + 600, ANS + 1100), maxWidth: 1000, textAlign: 'center' }}>{rv.fact}</span>}
      </div>
      <div style={{ position: 'absolute', left: 56, right: 56, top: 290, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {ids.map((tid, k) => (
          <FinalRow key={tid} engine={engine} tid={tid} t={t} at={first + k * FINAL_STEP_MS} index={k} rows={ids.length} />
        ))}
      </div>
    </div>
  );
}

function FinalRow({ engine, tid, t, at, index, rows }: { engine: HostEngine; tid: TeamId; t: number; at: number; index: number; rows: number }) {
  const rv = engine.state.reveal!;
  const team = engine.teams[tid]!;
  const right = engine.finalMark(tid);
  const pts = rv.points?.[tid] ?? 0;
  const before = team.score ?? 0;
  const verdictAt = at + 1300;
  const shown = t >= at;
  const verdict = t >= verdictAt;
  const cnt = seg(t, verdictAt + 200, verdictAt + 1200);
  const key = engine.state.phaseAt;
  useCue(t, at, useCallback(() => sfx.whoosh(), []), `${key}-${tid}-a`);
  useCue(t, verdictAt, useCallback(() => (right ? (sfx.chord(0, 523, 1.2), sfx.ding(0.1)) : sfx.wrong()), [right]), `${key}-${tid}-v`);
  const h = Math.min(86, Math.floor(300 / rows) - 12);
  return (
    <div
      style={{
        height: h, borderRadius: 18, background: verdict ? (right ? '#1C3A2E' : '#2A1519') : 'var(--panel)', padding: '0 24px',
        display: 'flex', alignItems: 'center', gap: 20, opacity: shown ? 1 : 0.35, transition: 'background 300ms',
        outline: `2px solid ${verdict ? (right ? 'var(--mint)' : 'var(--red)') : 'transparent'}`,
      }}
    >
      <span className="display" style={{ width: 28, fontSize: 24, color: 'var(--muted)' }}>{index + 1}</span>
      <span style={{ width: 220, fontWeight: 700, fontSize: 20, color: team.color }}>Team {team.name}</span>
      <span style={{ flexGrow: 1, fontSize: 26, fontWeight: 700, opacity: shown ? 1 : 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {shown ? `“${rv.given?.[tid] ?? '—'}”` : ''}
      </span>
      {verdict && (right ? <CheckIcon size={30} /> : <span style={{ fontSize: 28, fontWeight: 800, color: 'var(--red)' }}>✗</span>)}
      <span style={{ width: 170, textAlign: 'right', fontSize: 18, color: 'var(--muted)', opacity: verdict ? 1 : 0 }}>{rv.notes?.[tid]}</span>
      <span className="display num" style={{ width: 150, textAlign: 'right', fontSize: 34, color: verdict ? (pts >= 0 ? 'var(--mint)' : 'var(--red)') : 'var(--text)' }}>
        {Math.round(before + (verdict ? pts * cnt : 0)).toLocaleString('en-US')}
      </span>
    </div>
  );
}
