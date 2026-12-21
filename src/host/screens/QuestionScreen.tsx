import { useEffect, useRef, useState } from 'react';
import { backOut, lerp, seg, useServerNow } from '../../lib/anim';
import { TIMERS } from '../../lib/bank';
import { serverNow } from '../../lib/firebase';
import { totalTypingMs, typedMs, typedWords } from '../../lib/room';
import { speedPoints } from '../../lib/scoring';
import { sfx } from '../../lib/sfx';
import type { TeamId } from '../../lib/types';
import type { HostEngine } from '../engine';
import { SPEED } from '../engine';
import { LockIcon, MechanicTag, promptSize, TimerRing, TvHeader } from '../ui';

export function QuestionScreen({ engine }: { engine: HostEngine }) {
  const q = engine.state.question!;
  const r = engine.state.plan[engine.state.round - 1];
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <TvHeader
        left={<MechanicTag mechanic={q.mechanic} extra={r?.multiplier > 1 ? `×${r.multiplier} points` : undefined} />}
        right={`${q.category} · Question ${q.number} of ${q.of}`}
      />
      {q.mechanic === 'speed' ? <SpeedBody engine={engine} /> : <TimedBody engine={engine} />}
    </div>
  );
}

/** Lock sounds as captains lock in. */
function useLockSounds(engine: HostEngine) {
  const locked = engine.activeTeamIds().filter((t) => engine.answers[t]?.locked).length;
  const prev = useRef(locked);
  useEffect(() => {
    if (locked > prev.current) sfx.lock();
    prev.current = locked;
  }, [locked]);
}

function TimedBody({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const q = s.question!;
  const now = useServerNow();
  const left = Math.max(0, (s.deadline ?? now) - now);
  const total = TIMERS[q.mechanic] * 1000;
  useLockSounds(engine);

  useEffect(() => {
    sfx.heartbeat(() => (engine.state.deadline ?? 0) - serverNow());
    return () => sfx.stopHeartbeat();
  }, [engine, s.deadline]);

  return (
    <>
      <div style={{ position: 'absolute', right: 56, top: 92 }}>
        <TimerRing left={left} total={total} size={84} />
      </div>
      {/* Question and answer area share the space above the team cards: a long question pushes
          the content down instead of running into it. */}
      <div style={{ position: 'absolute', left: 56, right: 56, top: 96, bottom: 180, display: 'flex', flexDirection: 'column', gap: 24 }}>
        <h1 className="display enter" style={{ width: 1000, margin: 0, flexShrink: 0, fontSize: promptSize(q.prompt, 50), lineHeight: 1.12 }}>
          {q.prompt}
        </h1>

        {q.mechanic === 'closest' && (
          <div style={{ flexGrow: 1, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
            <span className="display" style={{ fontSize: 120, lineHeight: 1, color: 'var(--panel-2)' }}>?{q.unit ? ` ${q.unit}` : ''}</span>
            <span style={{ fontSize: 20, color: 'var(--muted)' }}>Closest without going over wins</span>
          </div>
        )}

        {q.mechanic === 'ranked' && (
          <div style={{ flexGrow: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 14 }}>
            <span className="eyebrow" style={{ color: 'var(--ice)', fontSize: 15 }}>Order: {q.orderLabel}</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14 }}>
              {q.items?.map((it, i) => (
                <div key={it.id} className="enter" style={{ animationDelay: `${200 + i * 120}ms`, height: 120, background: 'var(--panel)', border: '2px solid var(--line)', borderRadius: 18, display: 'grid', placeItems: 'center', padding: 16, textAlign: 'center', fontSize: it.label.length > 28 ? 18 : 22, fontWeight: 700 }}>
                  {it.label}
                </div>
              ))}
            </div>
          </div>
        )}

        {q.mechanic === 'survey' && (
          <div style={{ flexGrow: 1, minHeight: 0, maxHeight: 320, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridTemplateRows: `repeat(${Math.ceil((q.slots ?? 6) / 2)}, minmax(0, 1fr))`, gridAutoFlow: 'column', gap: 12 }}>
            {Array.from({ length: q.slots ?? 6 }, (_, i) => (
              <div key={i} className="enter" style={{ animationDelay: `${i * 80}ms`, borderRadius: 16, background: '#101E19', border: '2px solid var(--panel-2)', display: 'flex', alignItems: 'center', padding: '0 22px' }}>
                <span className="display" style={{ fontSize: 28, color: 'var(--faint)' }}>{i + 1}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <TeamStatus engine={engine} />
    </>
  );
}

function TeamStatus({ engine, speed }: { engine: HostEngine; speed?: boolean }) {
  const s = engine.state;
  const ids = engine.activeTeamIds();
  return (
    <div style={{ position: 'absolute', left: 56, right: 56, bottom: 88, display: 'grid', gridTemplateColumns: `repeat(${ids.length}, minmax(0, 1fr))`, gap: 14 }}>
      {ids.map((t) => {
        const team = engine.teams[t]!;
        const locked = !!engine.answers[t]?.locked;
        const out = speed && s.lockedOut?.[t];
        const judging = speed && s.judging === t;
        const label = speed ? (out ? 'Locked out' : judging ? 'Choosing…' : engine.buzzes[t] ? 'Buzzed' : 'Ready') : locked ? 'Locked in' : 'Thinking…';
        return (
          <div
            key={t}
            style={{
              height: 68, borderRadius: 16, background: judging ? 'color-mix(in srgb, ' + team.color + ' 18%, var(--panel))' : 'var(--panel)',
              outline: `2px solid ${locked || judging ? team.color : 'transparent'}`, padding: '0 20px',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', opacity: out ? 0.45 : 1, transition: 'all 250ms',
            }}
          >
            <span style={{ fontWeight: 700, fontSize: 19, color: team.color }}>Team {team.name}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 600, color: locked || judging ? 'var(--text)' : 'var(--muted)' }}>
              {(locked || out) && <LockIcon />}
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ---------------- Speed Round ----------------

function SpeedBody({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const q = s.question!;
  const now = useServerNow();
  const words = q.prompt.split(/\s+/);
  const shown = typedWords(s, now);
  const typed = typedMs(s, now);
  const total = totalTypingMs(q);
  const pts = s.judging ? s.judgePts ?? 0 : speedPoints(typed, total);
  const frac = (pts - 100) / 900;
  const judging = s.judging;
  const jt = judging ? engine.teams[judging] : null;
  const choiceLeft = judging ? Math.max(0, (s.deadline ?? now) - now - SPEED.choiceGraceMs) : 0;
  const typingDone = shown >= words.length;
  const graceLeft = !judging && typingDone ? Math.max(0, (s.deadline ?? now) - now) : 0;

  // Buzz: slam + sound. Wrong: red X + sound.
  const [slamAt, setSlamAt] = useState<number | null>(null);
  const [wrong, setWrong] = useState<{ team: TeamId; pick: string; at: number } | null>(null);
  const prevJudging = useRef<TeamId | null>(null);
  const prevWrong = useRef<string[]>(Object.keys(s.wrongPicks ?? {}));
  useEffect(() => {
    if (judging && judging !== prevJudging.current) {
      setSlamAt(serverNow());
      sfx.stopHeartbeat();
      sfx.buzz();
      sfx.boom();
    }
    prevJudging.current = judging;
  }, [judging]);
  useEffect(() => {
    const wp = s.wrongPicks ?? {};
    const keys = Object.keys(wp) as TeamId[];
    const fresh = keys.find((k) => !prevWrong.current.includes(k));
    if (fresh) {
      setWrong({ team: fresh, pick: wp[fresh] ?? '', at: serverNow() });
      sfx.wrong();
    }
    prevWrong.current = keys;
  }, [s.wrongPicks]);

  // Heartbeat + ticking while the question types.
  const lastWord = useRef(0);
  useEffect(() => {
    if (shown > lastWord.current && !judging) sfx.tick(0, 1800 + shown * 15);
    lastWord.current = shown;
  }, [shown, judging]);
  const typing = !!s.typing?.since && !judging;
  useEffect(() => {
    if (!typing) return;
    let alive = true;
    const loop = () => {
      if (!alive) return;
      sfx.beat();
      const f = engine.state.typing ? typedMs(engine.state) / Math.max(1, totalTypingMs(engine.state.question)) : 0;
      setTimeout(loop, Math.max(380, 900 - f * 520));
    };
    const id = setTimeout(loop, 300);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [typing, engine]);

  const sp = slamAt ? seg(now, slamAt, slamAt + 500) : 0;
  const wrongP = wrong ? seg(now, wrong.at, wrong.at + 1800) : 1;

  return (
    <>
      <p
        className="display"
        style={{ position: 'absolute', left: 56, top: 100, width: 1100, margin: 0, fontSize: words.length > 20 ? 48 : 54, lineHeight: 1.14, filter: judging ? 'blur(7px)' : 'none', transition: 'filter 200ms' }}
      >
        {words.map((w, i) => (
          <span key={i} style={{ opacity: i < shown ? 1 : 0, transition: 'opacity 120ms' }}>
            {w}{' '}
          </span>
        ))}
      </p>

      <div style={{ position: 'absolute', left: 56, right: 56, top: 430, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 15, fontWeight: 600, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--muted)' }}>
          {judging ? `Frozen · Team ${jt?.name} is choosing` : typingDone ? `Last chance to buzz · ${Math.ceil(graceLeft / 1000)}` : 'Points on the line'}
        </span>
        <span className="display num" style={{ fontSize: 72, lineHeight: 1, color: judging ? jt?.color : 'var(--text)' }}>{pts}</span>
      </div>
      <div style={{ position: 'absolute', left: 56, right: 56, top: 518, height: 14, background: 'var(--panel)', borderRadius: 7, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${Math.max(0, frac) * 100}%`, background: judging ? jt?.color : 'var(--gold)', borderRadius: 7 }} />
      </div>

      <TeamStatus engine={engine} speed />

      {slamAt && judging && (
        <>
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: jt?.color, opacity: 0.7 * (1 - seg(now, slamAt, slamAt + 450)), pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', left: 0, right: 0, top: 200, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, transform: `scale(${lerp(2.4, 1, backOut(sp))})` }}>
            <span className="display" style={{ fontSize: 120, lineHeight: 0.95, color: 'var(--bg)', background: jt?.color, padding: '8px 36px', borderRadius: 24, boxShadow: `0 20px 80px color-mix(in srgb, ${jt?.color} 60%, transparent)` }}>
              {jt?.name.toUpperCase()}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 22, fontWeight: 600, background: 'rgba(12,23,20,0.88)', padding: '8px 16px', borderRadius: 12 }}>
              {engine.buzzes[judging]?.name ?? 'Someone'} buzzed · the team picks from 4
              <TimerRing left={choiceLeft} total={SPEED.choiceMs} size={44} color={jt?.color} />
            </span>
          </div>
        </>
      )}

      {wrong && wrongP < 1 && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: judging ? 100 : 230, zIndex: 5, display: 'flex', justifyContent: 'center', opacity: 1 - seg(wrongP, 0.75, 1) }}>
          <span className="display" style={{ fontSize: 48, color: 'var(--text)', background: 'var(--red)', padding: '10px 28px', borderRadius: 18, transform: `rotate(-3deg) scale(${lerp(1.8, 1, backOut(seg(wrongP, 0, 0.15)))})` }}>
            ✗ Team {engine.teams[wrong.team]?.name}: {wrong.pick}
          </span>
        </div>
      )}
    </>
  );
}

