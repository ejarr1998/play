import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useServerNow } from '../lib/anim';
import { haptics } from '../lib/device';
import { totalTypingMs, typedMs, useBuzzes, useRoomValue } from '../lib/room';
import { speedPoints } from '../lib/scoring';
import type { TeamAnswer } from '../lib/types';
import { buzz, draftAnswer } from './api';
import type { Ctx } from './GameView';

/** Seconds the team gets to pick (the engine adds a little grace on top). */
const CHOICE_MS = 5000;
const CHOICE_GRACE_MS = 600;

/**
 * Speed Round phone. Everyone on the team has a buzzer. The first team in gets 4 choices on
 * every phone on that team and 5 seconds. Anyone on the team can tap, and the first tap counts.
 */
export function SpeedPhone({ ctx }: { ctx: Ctx }) {
  const s = ctx.room.state!;
  const q = s.question!;
  const now = useServerNow();
  const buzzes = useBuzzes(ctx.code, q.key);
  const mine = buzzes[ctx.teamId];
  const lockedOut = !!s.lockedOut?.[ctx.teamId];
  const judging = s.judging;
  const myTurn = judging === ctx.teamId;
  const choices = useRoomValue<string[]>(ctx.code, myTurn ? `choices/${q.key}/${ctx.teamId}` : null);
  const answer = useRoomValue<TeamAnswer>(ctx.code, myTurn ? `answers/${q.key}/${ctx.teamId}` : null);
  const mult = s.plan[s.round - 1]?.multiplier ?? 1;

  const typing = s.typing;
  const startsIn = typing?.since != null ? typing.since - now : 0;
  const pts = (judging ? s.judgePts ?? 0 : speedPoints(typedMs(s, now), totalTypingMs(q))) * mult;

  // Buzz feels instant: the button reacts before the network does.
  const [pressed, setPressed] = useState(false);
  const [failed, setFailed] = useState(false);
  const press = async () => {
    if (pressed || mine || lockedOut) return;
    setPressed(true);
    haptics.buzzIn();
    try {
      await buzz(ctx.code, q.key, ctx.teamId, ctx.myName);
    } catch {
      // A teammate got there first (their buzz counts for the team) or the question closed.
      setFailed(true);
      setPressed(false);
    }
  };

  // Our turn to answer: alert the whole team.
  const wasMyTurn = useRef(false);
  useEffect(() => {
    if (myTurn && !wasMyTurn.current) haptics.alert();
    wasMyTurn.current = myTurn;
  }, [myTurn]);
  // Wrong: thud.
  const wasOut = useRef(lockedOut);
  useEffect(() => {
    if (lockedOut && !wasOut.current) haptics.lose();
    wasOut.current = lockedOut;
  }, [lockedOut]);

  const header = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <span className="eyebrow">Speed Round · {q.number} of {q.of}</span>
      {!lockedOut && (
        <span className="display num" style={{ fontSize: 22, color: judging && !myTurn ? 'var(--muted)' : 'var(--gold)' }}>
          {pts.toLocaleString('en-US')}
        </span>
      )}
    </div>
  );

  // ----- Our team is answering -----
  if (myTurn) {
    const left = Math.max(0, (s.deadline ?? now) - now - CHOICE_GRACE_MS);
    const picked = answer?.locked ? String(answer.value) : null;
    const pickedBy = answer?.locked ? (answer.by === ctx.uid ? 'You' : ctx.room.players[answer.by]?.name ?? 'A teammate') : null;
    return (
      <Wrap>
        {header}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Ring frac={left / CHOICE_MS} color={ctx.team.color} label={Math.ceil(left / 1000)} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="display" style={{ fontSize: 26, lineHeight: 1.05, color: ctx.team.color }}>
              Pick one!
            </span>
            <span style={{ fontSize: 14, color: 'var(--muted)' }}>
              Right: +{pts.toLocaleString('en-US')} · Wrong: you're out
              <br />
              Anyone on the team can tap. First tap counts.
            </span>
          </div>
        </div>
        <span style={{ fontSize: 16, lineHeight: 1.35, color: 'var(--muted)' }}>{q.prompt.split(/\s+/).slice(0, typedWordsFrozen(s)).join(' ')}…</span>
        <div style={{ display: 'grid', gap: 10, marginTop: 'auto' }}>
          {(choices ?? []).map((c) => {
            const isPick = picked === c;
            return (
              <button
                key={c}
                disabled={!!picked || left <= 0}
                onClick={async () => {
                  haptics.lock();
                  try {
                    await draftAnswer(ctx.code, q.key, ctx.teamId, c, true);
                  } catch {
                    /* a teammate tapped first, or time ran out */
                  }
                }}
                className="pop"
                style={{
                  minHeight: 68, borderRadius: 18, padding: '10px 18px', textAlign: 'left', fontSize: 19, fontWeight: 700, lineHeight: 1.2,
                  border: `2px solid ${isPick ? ctx.team.color : 'var(--line)'}`,
                  background: isPick ? `color-mix(in srgb, ${ctx.team.color} 30%, var(--panel))` : 'var(--panel)',
                  opacity: picked && !isPick ? 0.4 : 1,
                }}
              >
                {c}
              </button>
            );
          })}
          {!choices && <span style={{ textAlign: 'center', color: 'var(--muted)' }}>Loading choices…</span>}
        </div>
        {picked && <span style={{ textAlign: 'center', fontWeight: 600 }}>{pickedBy} locked it in. Eyes on the TV!</span>}
      </Wrap>
    );
  }

  // ----- Locked out -----
  if (lockedOut) {
    return (
      <Wrap>
        {header}
        <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, textAlign: 'center' }}>
          <span className="display" style={{ fontSize: 44, color: 'var(--red)' }}>Locked out</span>
          <span style={{ color: 'var(--muted)', fontSize: 17 }}>
            {s.wrongPicks?.[ctx.teamId] === 'Out of time' ? 'Time ran out on the pick.' : `"${s.wrongPicks?.[ctx.teamId] ?? ''}" wasn't it.`}
          </span>
          <span style={{ color: 'var(--faint)', fontSize: 15 }}>Back next question.</span>
        </div>
      </Wrap>
    );
  }

  // ----- Buzzer -----
  const queued = !!mine;
  const otherTeam = judging ? ctx.room.teams[judging] : null;
  const ready = startsIn <= 0;
  const disabled = queued || pressed;
  return (
    <Wrap>
      {header}
      <span style={{ fontSize: 15, color: 'var(--muted)', minHeight: 22 }}>
        {!ready
          ? 'Get ready… watch the TV.'
          : otherTeam
            ? `Team ${otherTeam.name} buzzed and is picking. Buzz now to be next if they miss.`
            : queued
              ? `${mine.uid === ctx.uid ? 'You' : mine.name} buzzed for the team.`
              : 'Buzz the moment you know it. Points drop with every word.'}
      </span>
      <div style={{ flexGrow: 1, display: 'grid', placeItems: 'center', padding: '12px 0' }}>
        <button
          aria-label="Buzz"
          onPointerDown={(e) => {
            // Pointer down, not click: every millisecond counts.
            e.preventDefault();
            void press();
          }}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && void press()}
          disabled={disabled}
          style={{
            position: 'relative', width: 'min(76vw, 300px)', aspectRatio: '1', borderRadius: '50%',
            border: 0, touchAction: 'manipulation', userSelect: 'none',
            background: disabled
              ? `color-mix(in srgb, ${ctx.team.color} 30%, var(--panel))`
              : `radial-gradient(circle at 34% 28%, color-mix(in srgb, ${ctx.team.color} 35%, white) 0%, ${ctx.team.color} 32%, color-mix(in srgb, ${ctx.team.color} 55%, black) 85%)`,
            boxShadow: disabled ? 'none' : `0 14px 0 color-mix(in srgb, ${ctx.team.color} 45%, black), 0 0 60px color-mix(in srgb, ${ctx.team.color} 50%, transparent)`,
            transform: disabled ? 'translateY(10px)' : 'none',
            transition: 'transform 60ms ease, box-shadow 60ms ease',
            color: disabled ? ctx.team.color : 'var(--bg)', opacity: 1,
          }}
        >
          <span aria-hidden="true" style={{ position: 'absolute', top: -18, left: '50%', transform: 'translateX(-50%)', width: 54, height: 26, borderRadius: 7, background: 'linear-gradient(#E9C46A, #B68A2E)', boxShadow: 'inset 0 -3px 0 rgba(0,0,0,.2)' }} />
          <span aria-hidden="true" style={{ position: 'absolute', top: -30, left: '50%', transform: 'translateX(-50%)', width: 20, height: 16, borderRadius: '50%', border: '3px solid #C9A24A', borderBottomColor: 'transparent' }} />
          {!disabled && ready && (
            <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `3px solid ${ctx.team.color}`, animation: 'pulse-ring 1.4s ease-out infinite' }} />
          )}
          <span className="display" style={{ fontSize: disabled ? 30 : 54, letterSpacing: 1 }}>
            {queued ? (otherTeam ? 'IN LINE' : 'BUZZED') : pressed ? '…' : 'BUZZ'}
          </span>
        </button>
      </div>
      {failed && !queued && <span style={{ textAlign: 'center', fontSize: 14, color: 'var(--muted)' }}>That buzz didn't go through. Try again.</span>}
      <span style={{ textAlign: 'center', fontSize: 13, color: 'var(--faint)' }}>
        Anyone can buzz, and anyone on the team can pick from the 4 choices.
      </span>
    </Wrap>
  );
}

function typedWordsFrozen(s: NonNullable<Ctx['room']['state']>) {
  const q = s.question;
  const elapsed = s.typing?.elapsed ?? 0;
  return Math.min(q?.words ?? 0, Math.floor(elapsed / (q?.msPerWord ?? 320)) + (elapsed > 0 ? 1 : 0));
}

function Wrap({ children }: { children: ReactNode }) {
  return <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 14, padding: '16px 20px 24px' }}>{children}</div>;
}

function Ring({ frac, color, label }: { frac: number; color: string; label: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, frac));
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" aria-label={`${label} seconds left`} style={{ flexShrink: 0 }}>
      <circle cx="32" cy="32" r={r} fill="none" stroke="var(--panel-2)" strokeWidth="6" />
      <circle cx="32" cy="32" r={r} fill="none" stroke={f < 0.4 ? 'var(--red)' : color} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - f)} transform="rotate(-90 32 32)" />
      <text x="32" y="39" textAnchor="middle" fontSize="20" fontWeight="800" fill="var(--text)" fontFamily="var(--display)">{label}</text>
    </svg>
  );
}
