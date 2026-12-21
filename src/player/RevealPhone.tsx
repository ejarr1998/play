import { useEffect, useRef, type ReactNode } from 'react';
import { easeOut, lerp, prefersReducedMotion, seg, useServerNow } from '../lib/anim';
import { haptics } from '../lib/device';
import { serverNow } from '../lib/firebase';
import { activeTeams } from '../lib/room';
import { POINTS } from '../lib/scoring';
import { closestTiming, FINAL_STEP_MS, RANKED_TIMING, SPEED_REVEAL } from '../lib/timing';
import type { TeamId } from '../lib/types';
import type { Ctx } from './GameView';

type Mood = 'win' | 'lose' | 'flat';

/** One moment the phone reacts to, timed to the same instant the TV lands it. */
interface Moment {
  at: number; // server time
  mood: Mood;
  big: string;
  sub?: string;
}

const fmt = (n: number) => n.toLocaleString('en-US');
const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '0');

/**
 * The phone stays dark while the TV builds suspense, then floods with the team's color (or
 * thuds red) and buzzes at exactly the moment the TV reveals this team's result.
 */
export function RevealPhone({ ctx }: { ctx: Ctx }) {
  const s = ctx.room.state!;
  const rv = s.reveal;
  const start = s.phaseAt ?? serverNow();
  const mult = s.plan[s.round - 1]?.multiplier ?? 1;

  const { moments, said, extra } = buildMoments(ctx, start, mult);
  const lastAt = moments.length ? moments[moments.length - 1].at : 0;
  const now = useServerNow(serverNow() < lastAt + 1600);
  let idx = -1;
  for (let i = 0; i < moments.length; i++) if (now >= moments[i].at) idx = i;
  const m = idx >= 0 ? moments[idx] : null;

  // Haptics on each new moment, but not for moments long past (a reloaded phone).
  const fired = useRef<string>('');
  useEffect(() => {
    if (!m) return;
    const id = `${start}-${idx}`;
    if (fired.current === id) return;
    fired.current = id;
    if (serverNow() - m.at > 1500) return;
    if (m.mood === 'win') haptics.win();
    else if (m.mood === 'lose') haptics.lose();
    else haptics.tap();
  }, [m, idx, start]);

  // The flood: full color on impact, settling to a tint.
  const reduced = prefersReducedMotion();
  const f = m ? (reduced ? 1 : easeOut(seg(now, m.at, m.at + 1100))) : 0;
  const color = m?.mood === 'lose' ? 'var(--dead)' : ctx.team.color;
  const strength = !m ? 0 : m.mood === 'flat' ? lerp(30, 8, f) : m.mood === 'lose' ? lerp(70, 14, f) : lerp(100, 26, f);
  const shake = m?.mood === 'lose' && !reduced ? Math.sin(seg(now, m.at, m.at + 450) * Math.PI * 6) * (1 - seg(now, m.at, m.at + 450)) * 10 : 0;
  const pop = m && !reduced ? lerp(1.35, 1, easeOut(seg(now, m.at, m.at + 380))) : 1;
  const ink = m && m.mood === 'win' && f < 0.35 ? 'var(--bg)' : 'var(--text)';

  const answer = rv?.answer;
  return (
    <div
      style={{
        position: 'relative', overflow: 'hidden', flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, textAlign: 'center',
        margin: '6px 12px 14px', borderRadius: 24,
        background: `color-mix(in srgb, ${color} ${strength}%, transparent)`, transform: `translateX(${shake}px)`, color: ink,
      }}
    >
      {m?.mood === 'win' && !reduced && now - m.at < 2200 && <Confetti key={`${start}-${idx}`} />}
      {!m ? (
        <>
          <span className="eyebrow">Eyes on the TV</span>
          <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 7, background: ctx.team.color, animation: 'pulse-ring 1.2s ease-out infinite' }} />
          {said && <Said label="You said">{said}</Said>}
        </>
      ) : (
        <>
          <span className="display num" style={{ fontSize: m.big.length > 8 ? 46 : 84, lineHeight: 1, transform: `scale(${pop})` }}>{m.big}</span>
          {m.sub && <span style={{ fontSize: 18, fontWeight: 600, maxWidth: 340, lineHeight: 1.35 }}>{m.sub}</span>}
          {extra}
          {answer && s.question?.mechanic !== 'closest' && (
            <Said label="Answer">{answer}</Said>
          )}
          {said && <Said label="You said">{said}</Said>}
        </>
      )}
    </div>
  );
}

const CONFETTI = ['#F0B941', '#FFF3C9', '#E5566A', '#8EDDB0', '#7CC4F0'];

/** A one-shot burst of confetti from the middle of the card. */
function Confetti() {
  return (
    <span aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {Array.from({ length: 44 }, (_, i) => {
        const a = ((i * 137.5) % 360) * (Math.PI / 180);
        const d = 90 + ((i * 53) % 150);
        return (
          <span
            key={i}
            className="cf"
            style={{ background: CONFETTI[i % 5], ['--dx' as string]: `${Math.round(Math.cos(a) * d)}px`, ['--dy' as string]: `${Math.round(Math.sin(a) * d * 0.8 + 60)}px`, animationDelay: `${(i % 7) * 0.03}s` }}
          />
        );
      })}
    </span>
  );
}

function Said({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxWidth: 340 }}>
      <span className="eyebrow" style={{ color: 'inherit', opacity: 0.7 }}>{label}</span>
      <span style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.35 }}>{children}</span>
    </div>
  );
}

function buildMoments(ctx: Ctx, start: number, mult: number): { moments: Moment[]; said: string; extra?: ReactNode } {
  const s = ctx.room.state!;
  const rv = s.reveal;
  const me = ctx.teamId;
  if (!rv) return { moments: [], said: '' };
  const pts = rv.points?.[me] ?? 0;
  const note = rv.notes?.[me];
  const given = rv.given?.[me] ?? '';

  // ----- Final -----
  if (s.phase === 'finalReveal') {
    // Same order as the TV: lowest score first, so the leader finds out last.
    const order = activeTeams(ctx.room.teams).sort((a, b) => (ctx.room.teams[a]?.score ?? 0) - (ctx.room.teams[b]?.score ?? 0));
    const k = Math.max(0, order.indexOf(me));
    const at = start + 1400 + 1800 + k * FINAL_STEP_MS + 1300;
    const wagered = Math.abs(pts);
    const right = pts > 0;
    return {
      said: given && given !== '—' ? given : 'No answer',
      moments: [{
        at,
        mood: wagered === 0 ? 'flat' : right ? 'win' : 'lose',
        big: wagered === 0 ? '±0' : signed(pts),
        sub: `${wagered === 0 ? 'Wagered nothing' : right ? 'Right!' : 'Not quite'} · ${fmt((ctx.team.score ?? 0) + pts)} total`,
      }],
    };
  }

  const mech = s.question?.mechanic;
  switch (mech) {
    case 'closest': {
      const T = closestTiming(Object.keys(rv.values ?? {}).length);
      const bust = !!note?.includes('bust');
      return {
        said: given && given !== '—' ? `${given}${s.question?.unit ? ` ${s.question.unit}` : ''}` : 'No answer',
        moments: [
          { at: start + T.answer, mood: 'flat', big: rv.answer ?? '', sub: 'The answer' },
          bust
            ? { at: start + T.bust, mood: 'lose', big: 'BUST', sub: note }
            : { at: start + T.win, mood: pts > 0 ? 'win' : 'flat', big: pts > 0 ? `+${fmt(pts)}` : 'No points', sub: note },
        ],
      };
    }
    case 'ranked':
      return {
        said: given ? given.split('|').map((x, i) => `${i + 1}. ${x}`).join('  ') : 'No answer',
        moments: [{ at: start + RANKED_TIMING.count, mood: pts > 0 ? 'win' : 'lose', big: pts > 0 ? `+${fmt(pts)}` : '0', sub: note }],
      };
    case 'survey': {
      // One flood for each of our answers as it flips on the board.
      const board = rv.board ?? [];
      const hits = board
        .map((b, i) => ({ ...b, i }))
        .filter((b) => b.shown && b.shownAt && b.teams?.includes(me))
        .sort((a, b) => a.shownAt! - b.shownAt!);
      const allShown = board.length > 0 && board.every((b) => b.shown);
      let running = 0;
      const moments: Moment[] = hits.map((h) => {
        running += h.points * POINTS.surveyMultiplier * mult;
        return { at: h.shownAt! + 450, mood: 'win', big: `+${fmt(running)}`, sub: `"${h.text}" is on the board` };
      });
      if (allShown && hits.length === 0) {
        const lastFlip = Math.max(...board.map((b) => b.shownAt ?? 0));
        moments.push({ at: lastFlip + 450, mood: 'lose', big: '0', sub: 'None of yours made the board' });
      }
      const extra = hits.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', maxWidth: 340 }}>
          {hits.map((h) => (
            <span key={h.i} style={{ padding: '6px 12px', borderRadius: 10, background: 'rgba(0,0,0,.28)', fontWeight: 700 }}>
              {h.text} · {h.points * POINTS.surveyMultiplier * mult}
            </span>
          ))}
        </div>
      ) : undefined;
      return { said: given ? given.split('|').join(', ') : 'No answer', moments, extra };
    }
    case 'speed': {
      const at = start + SPEED_REVEAL.slam;
      const out = !!s.lockedOut?.[me];
      return {
        said: '',
        moments: [
          pts > 0
            ? { at, mood: 'win', big: `+${fmt(pts)}`, sub: 'Got it!' }
            : out
              ? { at, mood: 'lose', big: 'Missed', sub: `Picked ${s.wrongPicks?.[me] ?? 'wrong'}` }
              : { at, mood: 'flat', big: winnerName(ctx) ? 'Too slow' : 'Nobody got it', sub: winnerName(ctx) ? `Team ${winnerName(ctx)} got it` : undefined },
        ],
      };
    }
    default:
      return { moments: [], said: '' };
  }
}

function winnerName(ctx: Ctx) {
  const pts = ctx.room.state?.reveal?.points ?? {};
  const t = (Object.keys(pts) as TeamId[]).find((k) => (pts[k] ?? 0) > 0);
  return t ? ctx.room.teams[t]?.name : null;
}

