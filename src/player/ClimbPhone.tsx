import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useCue, useTimeline } from '../lib/anim';
import { bankValue, CHOICES_TIMING, CLIMB_REVEAL, TIE_REVEAL } from '../lib/climb';
import { haptics } from '../lib/device';
import { useRoomValue } from '../lib/room';
import type { ClimbChoice, Suggestion, TeamAnswer } from '../lib/types';
import { draftAnswer, suggest } from './api';
import type { Ctx } from './GameView';

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

/** Push Your Luck on a phone. The captain picks and locks; teammates vote on the same buttons. */
export function ClimbPhone({ ctx }: { ctx: Ctx }) {
  const s = ctx.room.state!;
  if (!s.climb) return null;
  switch (s.phase) {
    case 'climbIntro':
    case 'climbHow':
      return <Intro watching={s.phase === 'climbHow'} ctx={ctx} />;
    case 'climbReady':
      return <Rules ctx={ctx} />;
    case 'climbChoices':
      return <Chosen ctx={ctx} />;
    case 'climbReveal':
      return <Result ctx={ctx} />;
    case 'tieReveal':
      return <TieResult ctx={ctx} />;
    default:
      return s.question?.stage === 'tie' ? <Tie ctx={ctx} /> : <Pick ctx={ctx} />;
  }
}

function Wrap({ children, center }: { children: ReactNode; center?: boolean }) {
  return (
    <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 14, padding: '16px 20px calc(24px + env(safe-area-inset-bottom))', ...(center ? { alignItems: 'center', justifyContent: 'center', textAlign: 'center' } : {}) }}>
      {children}
    </div>
  );
}

function useMine(ctx: Ctx) {
  const c = ctx.room.state!.climb!;
  const safe = c.safe[ctx.teamId] ?? 0;
  const pot = c.pot[ctx.teamId] ?? 0;
  return { c, safe, pot, total: safe + pot, value: c.values[c.step - 1] ?? 0, choice: c.choice?.[ctx.teamId] ?? 'climb' };
}

function Intro({ ctx, watching }: { ctx: Ctx; watching: boolean }) {
  return (
    <Wrap center>
      <span className="eyebrow">{watching ? 'How to play' : 'The final round'}</span>
      <span className="display" style={{ fontSize: 46, lineHeight: 0.95, color: ctx.team.color }}>{watching ? 'Eyes on the TV' : 'Push Your Luck'}</span>
    </Wrap>
  );
}

/** The rules in short, on every phone while the host gets ready to start. */
function Rules({ ctx }: { ctx: Ctx }) {
  return (
    <Wrap center>
      <span className="eyebrow">Before each question</span>
      <span className="display" style={{ fontSize: 46, lineHeight: 0.95, color: ctx.team.color }}>Climb or bank?</span>
      <p style={{ margin: 0, fontSize: 17, lineHeight: 1.5, maxWidth: 320 }}>
        <b style={{ color: 'var(--red)' }}>Climb</b> for full points, but a miss loses everything since your last bank. <b style={{ color: 'var(--mint)' }}>Bank</b> to keep everything so far for good, and play for a quarter.
      </p>
      <p style={{ margin: 0, fontSize: 15, color: 'var(--muted)', maxWidth: 320, textWrap: 'balance' }}>
        {ctx.captain ? 'You are captain. Your team votes, you lock it in.' : `Vote on every choice. ${ctx.captainName} locks it in.`}
      </p>
    </Wrap>
  );
}

// ---------- Choosing and answering ----------

function Pick({ ctx }: { ctx: Ctx }) {
  const q = ctx.room.state!.question!;
  const { safe, pot, total, value, choice } = useMine(ctx);
  const answer = useRoomValue<TeamAnswer>(ctx.code, `answers/${q.key}/${ctx.teamId}`);
  const votes = useRoomValue<Record<string, Suggestion>>(ctx.code, `suggestions/${q.key}/${ctx.teamId}`) ?? {};
  // Taps show at once, before the network answers.
  const [tapped, setTapped] = useState<string | null>(null);
  const [locking, setLocking] = useState(false);
  const locked = !!answer?.locked || locking;
  const picked = tapped ?? (ctx.captain ? (answer ? String(answer.value) : null) : votes[ctx.uid] ? String(votes[ctx.uid]!.value) : null);
  const choosing = q.stage === 'choose';

  const tap = async (v: string) => {
    if (locked) return;
    haptics.tap();
    setTapped(v);
    try {
      if (ctx.captain) await draftAnswer(ctx.code, q.key, ctx.teamId, v);
      else await suggest(ctx.code, q.key, ctx.teamId, ctx.myName, v);
    } catch {
      /* time ran out; the TV has moved on */
    }
  };
  const lock = async () => {
    if (!picked || locked) return;
    haptics.lock();
    setLocking(true);
    try {
      await draftAnswer(ctx.code, q.key, ctx.teamId, picked, true);
    } catch {
      setLocking(false);
    }
  };

  const voters = (v: string) => Object.entries(votes).filter(([u, x]) => String(x.value) === v && u !== ctx.team.captain).map(([, x]) => x.name);
  const captainPick = !ctx.captain && answer ? String(answer.value) : null;
  const final = answer?.locked ? String(answer.value) : null;

  const button = (v: string, body: ReactNode, color: string, big?: boolean) => {
    const on = final ? final === v : picked === v;
    const names = voters(v);
    return (
      <button
        key={v}
        aria-pressed={on}
        onClick={() => void tap(v)}
        disabled={locked}
        style={{
          minHeight: big ? 132 : 64, borderRadius: 20, padding: big ? '14px 18px' : '10px 16px', textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6,
          border: `2px solid ${on ? color : 'var(--line)'}`, background: on ? `color-mix(in srgb, ${color} 26%, var(--panel))` : 'var(--panel)', opacity: locked && !on ? 0.35 : 1,
          touchAction: 'manipulation', transition: 'background 100ms, border-color 100ms',
        }}
      >
        {body}
        {(names.length > 0 || captainPick === v) && (
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>
            {[captainPick === v ? `${ctx.captainName} (captain)` : '', ...names].filter(Boolean).join(', ')}
          </span>
        )}
      </button>
    );
  };

  return (
    <Wrap>
      <span className="eyebrow">
        {choosing ? `Question ${q.number} of ${q.of} · worth ${fmt(value)}` : `${choice === 'climb' ? `Climbing for ${fmt(value)}` : `Banked · playing for ${fmt(bankValue(value))}`}`}
      </span>
      {choosing ? (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 15, color: 'var(--muted)' }}>Next category</span>
            <span className="display" style={{ fontSize: 32, lineHeight: 1.05, color: 'var(--gold)' }}>{q.category}</span>
          </div>
          <div style={{ display: 'grid', gap: 12, marginTop: 'auto' }}>
            {button('climb', <Option choice="climb" lines={[`Right: up to ${fmt(total + value)}`, pot > 0 ? `Miss: down to ${fmt(safe)}, losing ${fmt(pot)}` : `Miss: stay on ${fmt(safe)}. Nothing to lose`]} />, 'var(--red)', true)}
            {button('bank', <Option choice="bank" lines={[pot > 0 ? `${fmt(total)} is yours for good` : `Stay safe on ${fmt(total)}`, `Right: only +${fmt(bankValue(value))}`]} />, 'var(--mint)', true)}
          </div>
        </>
      ) : (
        <>
          <span style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.28 }}>{q.prompt}</span>
          <div style={{ display: 'grid', gap: 10, marginTop: 'auto' }}>
            {(q.choices ?? []).map((o) => button(o, <span style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.2 }}>{o}</span>, ctx.team.color))}
          </div>
        </>
      )}
      {locked ? (
        <span style={{ minHeight: 60, display: 'grid', placeItems: 'center', textAlign: 'center', fontWeight: 700, fontSize: 17 }}>{ctx.captain ? 'Locked.' : `${ctx.captainName} locked it.`} Eyes on the TV.</span>
      ) : ctx.captain ? (
        <button className="btn btn-primary" style={{ height: 60, fontSize: 18, background: ctx.team.color, borderColor: ctx.team.color }} disabled={!picked} onClick={() => void lock()}>
          {picked ? (choosing ? `Lock in ${picked}` : 'Lock team answer') : 'Pick one'}
        </button>
      ) : (
        <span style={{ minHeight: 60, display: 'grid', placeItems: 'center', textAlign: 'center', fontSize: 15, color: 'var(--muted)' }}>
          {picked ? `Vote sent. ${ctx.captainName} decides.` : `Tap to vote. ${ctx.captainName} decides.`}
        </span>
      )}
    </Wrap>
  );
}

function Option({ choice, lines }: { choice: ClimbChoice; lines: string[] }) {
  return (
    <>
      <span className="display" style={{ fontSize: 30, lineHeight: 1, color: choice === 'climb' ? 'var(--red)' : 'var(--mint)' }}>{choice === 'climb' ? 'Climb' : 'Bank'}</span>
      {lines.map((l) => (
        <span key={l} className="num" style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.25 }}>{l}</span>
      ))}
    </>
  );
}

function Chosen({ ctx }: { ctx: Ctx }) {
  const s = ctx.room.state!;
  const { c, pot, choice } = useMine(ctx);
  const t = useTimeline(s.phaseAt, CHOICES_TIMING.done);
  const out = t >= CHOICES_TIMING.flip;
  useCue(t, CHOICES_TIMING.flip, useCallback(() => haptics.lock(), []), s.phaseAt);
  if (!out) {
    return (
      <Wrap center>
        <span className="display" style={{ fontSize: 34 }}>Eyes on the TV</span>
      </Wrap>
    );
  }
  return (
    <Wrap center>
      <span className="eyebrow">{c.late?.[ctx.teamId] ? 'Out of time. Your team' : 'Your team'}</span>
      <span className="display pop" style={{ fontSize: 58, lineHeight: 1, color: choice === 'climb' ? 'var(--red)' : 'var(--mint)' }}>{choice === 'climb' ? 'Climbs' : 'Banks'}</span>
      <span style={{ fontSize: 17, color: 'var(--muted)' }}>{choice === 'climb' ? (pot > 0 ? `${fmt(pot)} on the line` : 'Nothing to lose') : pot > 0 ? `${fmt(pot)} is safe for good` : 'Playing it safe'}</span>
    </Wrap>
  );
}

function Result({ ctx }: { ctx: Ctx }) {
  const s = ctx.room.state!;
  const { c, total, value, choice } = useMine(ctx);
  const r = c.result?.[ctx.teamId];
  const t = useTimeline(s.phaseAt, CLIMB_REVEAL.done);
  const lost = choice === 'climb' ? (r?.from ?? 0) - (r?.fromSafe ?? 0) : 0;
  const right = !!r?.right;
  useCue(t, CLIMB_REVEAL.move, useCallback(() => (right ? haptics.win() : haptics.lose()), [right]), s.phaseAt);
  if (t < CLIMB_REVEAL.move || !r) {
    return (
      <Wrap center>
        <span style={{ fontSize: 17, color: 'var(--muted)' }}>{r?.given ? 'Your team said' : 'Your team'}</span>
        <span className="display" style={{ fontSize: 34, lineHeight: 1.1, color: ctx.team.color }}>{r?.given || "didn't answer"}</span>
      </Wrap>
    );
  }
  const color = right ? 'var(--mint)' : lost > 0 ? 'var(--red)' : 'var(--muted)';
  return (
    <div className="pop" style={{ flexGrow: 1, display: 'flex', background: `radial-gradient(circle at 50% 40%, color-mix(in srgb, ${color} 38%, transparent), transparent 72%)` }}>
      <Wrap center>
        <span className="display" style={{ fontSize: 30 }}>{right ? (choice === 'climb' ? 'Up you go!' : 'Right, and safe') : lost > 0 ? 'You fell' : 'Missed, nothing lost'}</span>
        <span className="display num" style={{ fontSize: 68, lineHeight: 1, color }}>{right ? `+${fmt(choice === 'climb' ? value : bankValue(value))}` : lost > 0 ? `−${fmt(lost)}` : '+0'}</span>
        {!right && <span style={{ fontSize: 17, color: 'var(--muted)' }}>It was {s.reveal?.answer}</span>}
        <span style={{ fontSize: 18, fontWeight: 700 }}>
          {right && choice === 'climb' && c.step < c.values.length ? `${fmt(total)}, with ${fmt(c.pot[ctx.teamId] ?? 0)} at risk` : `${fmt(total)} points`}
        </span>
      </Wrap>
    </div>
  );
}

// ---------- Tiebreak ----------

function Tie({ ctx }: { ctx: Ctx }) {
  const s = ctx.room.state!;
  const q = s.question!;
  const tie = s.climb!.tie!;
  const mine = tie.teams.includes(ctx.teamId);
  const answer = useRoomValue<TeamAnswer>(ctx.code, mine ? `answers/${q.key}/${ctx.teamId}` : null);
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);
  const save = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (save.current) clearTimeout(save.current);
  }, []);
  const parse = (v: string) => {
    const n = Number(v.replace(/[,\s$]/g, ''));
    return v.trim() && Number.isFinite(n) ? n : null;
  };
  const n = parse(text);

  if (!mine) {
    return (
      <Wrap center>
        <span className="display" style={{ fontSize: 34, lineHeight: 1.1 }}>Tied at the top</span>
        <span style={{ fontSize: 17, color: 'var(--muted)' }}>{tie.teams.map((t) => ctx.room.teams[t]?.name).join(' and ')} play one more for the win.</span>
      </Wrap>
    );
  }
  return (
    <Wrap>
      <span className="eyebrow" style={{ color: 'var(--gold)' }}>Tiebreak · nearest number wins</span>
      <span style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.28 }}>{q.prompt}</span>
      {answer?.locked ? (
        <div style={{ flexGrow: 1, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
          <span className="display num pop" style={{ fontSize: 60, color: ctx.team.color }}>{Number(answer.value).toLocaleString('en-US', { useGrouping: q.format !== 'year' })}</span>
          <span style={{ fontWeight: 700 }}>Locked. Eyes on the TV.</span>
        </div>
      ) : ctx.captain ? (
        <div style={{ marginTop: 'auto', display: 'grid', gap: 12 }}>
          <label htmlFor="num" style={{ fontSize: 14, fontWeight: 600, color: 'var(--muted)' }}>Team answer{q.unit ? ` (${q.unit})` : ''}</label>
          <input
            id="num"
            inputMode="decimal"
            autoComplete="off"
            className="field display num"
            placeholder="0"
            value={text}
            onChange={(e) => {
              const v = e.target.value.replace(/[^0-9.,\s]/g, '');
              setText(v);
              const x = parse(v);
              if (save.current) clearTimeout(save.current);
              if (x != null) save.current = setTimeout(() => void draftAnswer(ctx.code, q.key, ctx.teamId, x).catch(() => {}), 250);
            }}
            style={{ height: 76, textAlign: 'center', fontSize: 40, border: `2px solid ${ctx.team.color}` }}
          />
          <button
            className="btn btn-primary"
            style={{ height: 60, fontSize: 18, background: ctx.team.color, borderColor: ctx.team.color }}
            disabled={n == null}
            onClick={() => {
              if (n == null) return;
              if (save.current) clearTimeout(save.current);
              haptics.lock();
              draftAnswer(ctx.code, q.key, ctx.teamId, n, true).then(() => setFailed(false), () => setFailed(true));
            }}
          >
            Lock team answer
          </button>
          <span style={{ textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>{failed ? "That didn't send. Try again." : 'Same distance? First to lock wins.'}</span>
        </div>
      ) : (
        <div style={{ flexGrow: 1, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
          <span className="display" style={{ fontSize: 26 }}>Tell {ctx.captainName} your number</span>
        </div>
      )}
    </Wrap>
  );
}

function TieResult({ ctx }: { ctx: Ctx }) {
  const s = ctx.room.state!;
  const tie = s.climb!.tie!;
  const t = useTimeline(s.phaseAt, TIE_REVEAL.done);
  const won = tie.winner === ctx.teamId;
  useCue(t, TIE_REVEAL.win, useCallback(() => (won ? haptics.win() : haptics.lose()), [won]), s.phaseAt);
  return (
    <Wrap center>
      <span className="display" style={{ fontSize: 40, lineHeight: 1.05, color: won && t >= TIE_REVEAL.win ? ctx.team.color : 'var(--text)' }}>
        {t < TIE_REVEAL.win ? 'Eyes on the TV' : won ? 'You win the tiebreak!' : tie.winner ? `Team ${ctx.room.teams[tie.winner]?.name} wins it` : 'Going again'}
      </span>
    </Wrap>
  );
}
