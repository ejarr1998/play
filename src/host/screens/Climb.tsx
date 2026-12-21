import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { backOut, easeInOut, easeOut, lerp, seg, useCue, useServerNow, useTimeline } from '../../lib/anim';
import { ANSWER_SECONDS, bankValue, CHOICES_TIMING, CHOOSE_SECONDS, CLIMB_REVEAL, TIE_REVEAL, TIE_SECONDS } from '../../lib/climb';
import { serverNow } from '../../lib/firebase';
import { sfx } from '../../lib/sfx';
import type { ClimbChoice, TeamId } from '../../lib/types';
import type { HostEngine } from '../engine';
import { Confetti, fitSize, Flash, LockIcon, TimerRing } from '../ui';
import { ClimbTree, fmt, type TreeTeam } from './ClimbTree';

const COL = 640;

/** Push Your Luck on the TV: the words on the left, the tree on the right, all round long. */
export function ClimbScreen({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  if (!s.climb) return null;
  switch (s.phase) {
    case 'climbIntro':
      return <Intro engine={engine} />;
    case 'climbChoices':
      return <Choices engine={engine} />;
    case 'climbReveal':
      return <Reveal engine={engine} />;
    case 'tieReveal':
      return <TieReveal engine={engine} />;
    default:
      return s.question?.stage === 'choose' ? <Choose engine={engine} /> : s.question?.stage === 'tie' ? <Tie engine={engine} /> : <Answer engine={engine} />;
  }
}

// ---------- Pieces ----------

function resting(engine: HostEngine): Partial<Record<TeamId, TreeTeam>> {
  const c = engine.state.climb!;
  return Object.fromEntries(engine.activeTeamIds().map((t) => [t, { safe: c.safe[t] ?? 0, total: (c.safe[t] ?? 0) + (c.pot[t] ?? 0) }]));
}

function Frame({ children }: { children: ReactNode }) {
  return <div style={{ position: 'absolute', left: 56, top: 36, width: COL, bottom: 84, display: 'flex', flexDirection: 'column' }}>{children}</div>;
}

function Top({ engine, timer }: { engine: HostEngine; timer?: ReactNode }) {
  const c = engine.state.climb!;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 72, flexShrink: 0 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span className="eyebrow" style={{ fontSize: 15, color: 'var(--gold)' }}>
          Push Your Luck · {c.tie ? 'Tiebreak' : `Question ${c.step} of ${c.values.length}`}
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          {c.values.map((v, i) => (
            <span
              key={i}
              className="num"
              style={{
                fontSize: 14, fontWeight: 800, padding: '3px 9px', borderRadius: 7,
                background: !c.tie && i === c.step - 1 ? 'var(--gold)' : 'var(--panel)',
                color: !c.tie && i === c.step - 1 ? 'var(--bg)' : i < c.step ? 'var(--faint)' : 'var(--text)',
              }}
            >
              {fmt(v)}
            </span>
          ))}
        </div>
      </div>
      {timer}
    </div>
  );
}

function Clock({ engine, seconds }: { engine: HostEngine; seconds: number }) {
  const now = useServerNow();
  const deadline = engine.state.deadline;
  useEffect(() => {
    sfx.heartbeat(() => (engine.state.deadline ?? 0) - serverNow());
    return () => sfx.stopHeartbeat();
  }, [engine, deadline]);
  return <TimerRing left={Math.max(0, (deadline ?? now) - now)} total={seconds * 1000} size={72} />;
}

const CHOICE_LOOK: Record<ClimbChoice, { label: string; bg: string }> = {
  climb: { label: 'CLIMB', bg: 'var(--red)' },
  bank: { label: 'BANK', bg: 'var(--mint)' },
};

function ChoiceTag({ choice, size = 14 }: { choice: ClimbChoice; size?: number }) {
  return (
    <span className="display" style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.35, fontSize: size, lineHeight: 1, padding: `${size * 0.35}px ${size * 0.6}px`, borderRadius: size * 0.45, background: CHOICE_LOOK[choice].bg, color: 'var(--bg)' }}>
      <ChoiceIcon choice={choice} size={size} />
      {CHOICE_LOOK[choice].label}
    </span>
  );
}

function ChoiceIcon({ choice, size }: { choice: ClimbChoice; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {choice === 'climb' ? <path d="M12 21V4M5 11l7-7 7 7" /> : <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />}
    </svg>
  );
}

/** One card per team along the bottom of the left column. */
function Cards({ engine, height = 92, card }: { engine: HostEngine; height?: number; card: (t: TeamId) => { body: ReactNode; on?: boolean; dim?: boolean } }) {
  const ids = engine.activeTeamIds();
  return (
    <div style={{ marginTop: 'auto', display: 'grid', gridTemplateColumns: `repeat(${ids.length}, minmax(0, 1fr))`, gap: 10 }}>
      {ids.map((t) => {
        const team = engine.teams[t]!;
        const { body, on, dim } = card(t);
        return (
          <div key={t} style={{ height, borderRadius: 16, background: 'var(--panel)', outline: `2px solid ${on ? team.color : 'transparent'}`, padding: '10px 12px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'flex-start', opacity: dim ? 0.4 : 1, transition: 'outline-color 200ms' }}>
            <span style={{ fontWeight: 700, fontSize: 18, color: team.color, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{team.name}</span>
            {body}
          </div>
        );
      })}
    </div>
  );
}

function Status({ locked, wait }: { locked: boolean; wait: string }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, fontWeight: 600, color: locked ? 'var(--text)' : 'var(--muted)' }}>
      {locked && <LockIcon size={15} />}
      {locked ? 'Locked in' : wait}
    </span>
  );
}

function useLocks(engine: HostEngine) {
  const n = engine.activeTeamIds().filter((t) => engine.answers[t]?.locked).length;
  const prev = useRef(n);
  useEffect(() => {
    if (n > prev.current) sfx.lock();
    prev.current = n;
  }, [n]);
}

// ---------- Rules card ----------

function Intro({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const c = s.climb!;
  const t = useTimeline(s.phaseAt, 5200);
  const key = s.phaseAt;
  useCue(t, 0, useCallback(() => { sfx.music(false); sfx.roll(0, 0.9); }, []), key);
  useCue(t, 900, useCallback(() => { sfx.boom(); sfx.fanfare(0.1); }, []), key);
  useCue(t, 2200, useCallback(() => sfx.pop(), []), key);
  useCue(t, 3000, useCallback(() => sfx.pop(), []), key);
  useCue(t, 3800, useCallback(() => sfx.pop(), []), key);
  const p = seg(t, 900, 1350);
  const row = (at: number) => ({ opacity: seg(t, at, at + 300), transform: `translateX(${lerp(-30, 0, easeOut(seg(t, at, at + 300)))}px)` });
  const line = { display: 'flex', alignItems: 'center', gap: 18, padding: '14px 18px', borderRadius: 18, background: 'var(--panel)' } as const;
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ClimbTree engine={engine} teams={resting(engine)} intro={seg(t, 1200, 1900)} />
      <Frame>
        <span className="eyebrow" style={{ fontSize: 18, opacity: seg(t, 0, 400) }}>The final round</span>
        <h1 className="display" style={{ margin: '8px 0 24px', fontSize: 104, lineHeight: 0.9, color: 'var(--gold)', opacity: p > 0 ? 1 : 0, transform: `scale(${lerp(1.7, 1, backOut(p))})`, transformOrigin: '0 50%' }}>
          Push Your
          <br />
          Luck
        </h1>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ ...line, ...row(2200) }}>
            <span style={{ width: 128, flexShrink: 0 }}><ChoiceTag choice="climb" size={22} /></span>
            <span style={{ fontSize: 21, lineHeight: 1.3 }}>Right: full points. Miss: fall to your last banked branch.</span>
          </div>
          <div style={{ ...line, ...row(3000) }}>
            <span style={{ width: 128, flexShrink: 0 }}><ChoiceTag choice="bank" size={22} /></span>
            <span style={{ fontSize: 21, lineHeight: 1.3 }}>Keep what you have for good. This question pays a quarter.</span>
          </div>
          <div style={{ ...line, ...row(3800) }}>
            <span style={{ fontSize: 19, color: 'var(--muted)', lineHeight: 1.4 }}>
              Six questions, from {fmt(c.values[0]!)} up to {fmt(c.values[c.values.length - 1]!)}. Points you walked in with are always safe.
            </span>
          </div>
        </div>
      </Frame>
    </div>
  );
}

// ---------- Climb or bank ----------

function Choose({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const q = s.question!;
  const c = s.climb!;
  const t = useTimeline(s.phaseAt, 1200);
  useLocks(engine);
  useCue(t, 0, useCallback(() => { sfx.whoosh(); sfx.chord(0.1, 330, 1); }, []), s.phaseAt);
  const last = c.step === c.values.length;
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ClimbTree engine={engine} teams={resting(engine)} />
      <Frame>
        <Top engine={engine} timer={<Clock engine={engine} seconds={CHOOSE_SECONDS} />} />
        <div style={{ marginTop: 34, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="eyebrow" style={{ fontSize: 17 }}>{last ? 'Last question. The category is' : 'The next category is'}</span>
          <h1 className="display" style={{ margin: 0, fontSize: fitSize(q.category, COL, 1, 84, 44), lineHeight: 1, color: 'var(--gold)', transform: `scale(${lerp(1.4, 1, backOut(seg(t, 0, 420)))})`, transformOrigin: '0 50%', opacity: seg(t, 0, 150) }}>
            {q.category}
          </h1>
        </div>
        <div style={{ marginTop: 34, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          {(['climb', 'bank'] as const).map((k) => (
            <div key={k} style={{ borderRadius: 20, padding: 20, background: 'var(--panel)', borderTop: `5px solid ${CHOICE_LOOK[k].bg}`, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
              <ChoiceTag choice={k} size={24} />
              <span className="display num" style={{ fontSize: 50, lineHeight: 1 }}>+{fmt(k === 'climb' ? q.value ?? 0 : bankValue(q.value ?? 0))}</span>
              <span style={{ fontSize: 18, lineHeight: 1.3, color: 'var(--muted)' }}>{k === 'climb' ? 'Miss and you fall to your last banked branch' : 'Miss and you lose nothing'}</span>
            </div>
          ))}
        </div>
        <Cards
          engine={engine}
          card={(tid) => {
            const locked = !!engine.answers[tid]?.locked;
            const pot = c.pot[tid] ?? 0;
            return {
              on: locked,
              body: (
                <>
                  <span style={{ fontSize: 14, color: 'var(--muted)' }}>{pot > 0 ? <><b className="num" style={{ color: 'var(--text)' }}>{fmt(pot)}</b> at risk</> : 'Nothing at risk'}</span>
                  <Status locked={locked} wait="Deciding…" />
                </>
              ),
            };
          }}
        />
      </Frame>
    </div>
  );
}

function Choices({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const c = s.climb!;
  const t = useTimeline(s.phaseAt, CHOICES_TIMING.done);
  const key = s.phaseAt;
  const F = CHOICES_TIMING.flip;
  const ids = engine.activeTeamIds();
  const climbers = ids.filter((x) => c.choice?.[x] === 'climb').length;
  useCue(t, 0, useCallback(() => sfx.roll(0, 1.5), []), key);
  useCue(t, F, useCallback(() => { sfx.boom(); sfx.chord(0.05, climbers ? 440 : 330, 1.4); }, [climbers]), key);
  const p = seg(t, F, F + 380);
  const line = climbers === ids.length ? 'Everyone climbs!' : climbers === 0 ? 'Everyone banks' : `${climbers} ${climbers === 1 ? 'climbs' : 'climb'}, ${ids.length - climbers} ${ids.length - climbers === 1 ? 'banks' : 'bank'}`;
  const rowH = Math.min(100, Math.floor(420 / ids.length) - 12);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ClimbTree engine={engine} teams={resting(engine)} />
      <Flash t={t} at={F} />
      <Frame>
        <Top engine={engine} />
        <h1 className="display" style={{ margin: '20px 0 18px', fontSize: 56, lineHeight: 1.05 }}>{t < F ? 'Climb or bank?' : line}</h1>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {ids.map((tid) => {
            const team = engine.teams[tid]!;
            const ch = c.choice?.[tid] ?? 'bank';
            const pot = c.pot[tid] ?? 0;
            const shaking = t < F ? Math.sin(t * 0.06 + ids.indexOf(tid) * 2) * 3 * seg(t, 300, F) : 0;
            return (
              <div key={tid} style={{ height: rowH, borderRadius: 20, background: 'var(--panel)', borderLeft: `6px solid ${team.color}`, padding: '0 20px', display: 'flex', alignItems: 'center', gap: 16, transform: `translateX(${shaking}px)` }}>
                <div style={{ flexGrow: 1, minWidth: 0 }}>
                  <div className="display" style={{ fontSize: 28, lineHeight: 1.1, color: team.color }}>{team.name}</div>
                  <div style={{ fontSize: 17, color: 'var(--muted)', opacity: p }}>
                    {c.late?.[tid] ? 'Ran out of time. ' : ''}
                    {ch === 'climb' ? (pot > 0 ? `${fmt(pot)} on the line` : 'Nothing to lose') : pot > 0 ? `${fmt(pot)} is safe for good` : 'Playing it safe'}
                  </div>
                </div>
                <span style={{ transform: `scale(${p > 0 ? lerp(1.9, 1, backOut(p)) : 1})`, opacity: p > 0 ? 1 : 0.5 }}>
                  {p > 0 ? <ChoiceTag choice={ch} size={32} /> : <span className="display" style={{ fontSize: 40, color: 'var(--muted)', padding: '0 40px' }}>?</span>}
                </span>
              </div>
            );
          })}
        </div>
      </Frame>
    </div>
  );
}

// ---------- The question ----------

const LETTERS = ['A', 'B', 'C', 'D'];

function Options({ engine, t, revealAt }: { engine: HostEngine; t?: number; revealAt?: number }) {
  const s = engine.state;
  const q = s.question!;
  const shown = t != null && revealAt != null && t >= revealAt;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      {(q.choices ?? []).map((o, i) => {
        const right = shown && o === s.reveal?.answer;
        const picked = t == null ? [] : engine.activeTeamIds().filter((x) => s.climb?.result?.[x]?.given === o);
        return (
          <div
            key={o}
            className={t == null ? 'enter' : undefined}
            style={{
              animationDelay: `${250 + i * 90}ms`, position: 'relative', height: 76, borderRadius: 18, padding: '0 16px', display: 'flex', alignItems: 'center', gap: 14,
              background: right ? 'var(--mint)' : 'var(--panel)', color: right ? 'var(--bg)' : 'var(--text)', border: `2px solid ${right ? 'var(--mint)' : 'var(--line)'}`,
              opacity: shown && !right ? 0.4 : 1, transform: right ? `scale(${lerp(1.12, 1.02, seg(t!, revealAt!, revealAt! + 400))})` : 'none', zIndex: right ? 2 : 1,
            }}
          >
            <span className="display" style={{ fontSize: 24, color: right ? 'var(--bg)' : 'var(--gold)' }}>{LETTERS[i]}</span>
            <span style={{ fontSize: o.length > 20 ? 19 : 23, fontWeight: 700, lineHeight: 1.15 }}>{o}</span>
            <span style={{ position: 'absolute', right: 10, top: -13, display: 'flex', gap: 4 }}>
              {picked.map((x) => (
                <span key={x} className="pop" style={{ background: engine.teams[x]!.color, color: '#0A0F14', fontSize: 14, fontWeight: 800, borderRadius: 8, padding: '3px 8px', boxShadow: '0 3px 8px rgba(0,0,0,.4)' }}>
                  {engine.teams[x]!.name}
                </span>
              ))}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Prompt({ text }: { text: string }) {
  return (
    <div style={{ height: 160, marginTop: 14, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
      <h1 className="display" style={{ margin: 0, fontSize: fitSize(text, COL, 2.4, 44, 30), lineHeight: 1.14 }}>{text}</h1>
    </div>
  );
}

function Answer({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const c = s.climb!;
  const t = useTimeline(s.phaseAt, 600);
  useLocks(engine);
  useCue(t, 0, useCallback(() => sfx.whoosh(), []), s.phaseAt);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ClimbTree engine={engine} teams={resting(engine)} />
      <Frame>
        <Top engine={engine} timer={<Clock engine={engine} seconds={ANSWER_SECONDS} />} />
        <Prompt text={s.question!.prompt} />
        <Options engine={engine} />
        <Cards
          engine={engine}
          card={(tid) => {
            const locked = !!engine.answers[tid]?.locked;
            return { on: locked, body: <><ChoiceTag choice={c.choice?.[tid] ?? 'climb'} /><Status locked={locked} wait="Thinking…" /></> };
          }}
        />
      </Frame>
    </div>
  );
}

function Reveal({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const c = s.climb!;
  const { answer: A, move: M, done } = CLIMB_REVEAL;
  const t = useTimeline(s.phaseAt, done + 1200);
  const key = s.phaseAt;
  const ids = engine.activeTeamIds();
  const value = c.values[c.step - 1]!;
  const fell = ids.some((x) => !c.result?.[x]?.right && c.choice?.[x] === 'climb' && (c.result?.[x]?.from ?? 0) > (c.result?.[x]?.fromSafe ?? 0));
  const rose = ids.some((x) => c.result?.[x]?.right);

  useCue(t, 0, useCallback(() => sfx.roll(0, 1.6), []), key);
  useCue(t, A, useCallback(() => { sfx.boom(); sfx.ding(0.05); }, []), key);
  useCue(t, M, useCallback(() => {
    if (rose) for (let i = 0; i < 12; i++) sfx.tone(i * 0.08, 440 * Math.pow(2, i / 12), 0.16, 'triangle', 0.09);
    if (fell) sfx.tone(0.1, 760, 0.8, 'triangle', 0.16, 90);
  }, [rose, fell]), key);
  useCue(t, M + 850, useCallback(() => { if (fell) { sfx.boom(); sfx.wrong(0.05); } else if (rose) sfx.chord(0.1, 523, 1.4); }, [rose, fell]), key);

  const at: Partial<Record<TeamId, TreeTeam>> = {};
  for (const x of ids) {
    const r = c.result?.[x];
    const safe = c.safe[x] ?? 0;
    const to = safe + (c.pot[x] ?? 0);
    const from = r?.from ?? to;
    const falling = to < from;
    const p = seg(t, M, M + (falling ? 850 : 1300));
    // Falls speed up like a real drop; climbs ease in and out.
    const e = falling ? p * p : easeInOut(p);
    const banked = c.choice?.[x] === 'bank';
    at[x] = {
      total: lerp(from, to, e),
      safe: banked ? lerp(t >= A ? from : r?.fromSafe ?? safe, safe, e) : safe,
      shake: falling && t > M - 700 && t < M ? Math.sin(t * 0.05) * 4 : 0,
      glow: r?.right ? seg(t, M, M + 600) : 0,
    };
  }

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ClimbTree engine={engine} teams={at} />
      <Frame>
        <Top engine={engine} />
        <Prompt text={s.question!.prompt} />
        <Options engine={engine} t={t} revealAt={A} />
        <p style={{ margin: '14px 0 0', fontSize: 17, lineHeight: 1.35, color: 'var(--muted)', opacity: seg(t, done, done + 500) }}>{s.reveal?.fact}</p>
        <Cards
          engine={engine}
          height={104}
          card={(tid) => {
            const r = c.result?.[tid];
            const ch = c.choice?.[tid] ?? 'climb';
            const out = t >= M;
            const lost = (r?.from ?? 0) - (r?.fromSafe ?? 0);
            const gain = ch === 'climb' ? value : bankValue(value);
            const text = r?.right ? `+${fmt(gain)}` : ch === 'climb' && lost > 0 ? `−${fmt(lost)}` : '+0';
            return {
              on: out && !!r?.right,
              body: (
                <>
                  <ChoiceTag choice={ch} />
                  <span className="display num" style={{ fontSize: 28, lineHeight: 1, opacity: out ? 1 : 0, transform: `scale(${lerp(1.6, 1, backOut(seg(t, M, M + 350)))})`, transformOrigin: '0 50%', color: r?.right ? 'var(--mint)' : lost > 0 && ch === 'climb' ? 'var(--red)' : 'var(--muted)' }}>{text}</span>
                </>
              ),
            };
          }}
        />
      </Frame>
    </div>
  );
}

// ---------- Tiebreak ----------

const inTie = (engine: HostEngine, t: TeamId) => !!engine.state.climb?.tie?.teams.includes(t);

function tieTree(engine: HostEngine) {
  const all = resting(engine);
  for (const t of engine.activeTeamIds()) if (!inTie(engine, t)) all[t] = { ...all[t]!, dim: true };
  return all;
}

function Tie({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const t = useTimeline(s.phaseAt, 1200);
  useLocks(engine);
  useCue(t, 0, useCallback(() => { sfx.boom(); sfx.fanfare(0.1); }, []), s.phaseAt);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ClimbTree engine={engine} teams={tieTree(engine)} />
      <Frame>
        <Top engine={engine} timer={<Clock engine={engine} seconds={TIE_SECONDS} />} />
        <h1 className="display" style={{ margin: '22px 0 0', fontSize: 60, lineHeight: 1, color: 'var(--gold)', transform: `scale(${lerp(1.6, 1, backOut(seg(t, 0, 400)))})`, transformOrigin: '0 50%' }}>Tied at the top!</h1>
        <p style={{ margin: '8px 0 0', fontSize: 20, color: 'var(--muted)' }}>One number. Nearest wins, over or under. Same distance: first to lock.</p>
        <Prompt text={s.question!.prompt} />
        <Cards engine={engine} card={(tid) => ({ on: !!engine.answers[tid]?.locked, dim: !inTie(engine, tid), body: inTie(engine, tid) ? <Status locked={!!engine.answers[tid]?.locked} wait="Thinking…" /> : <span style={{ fontSize: 15, color: 'var(--muted)' }}>Watching</span> })} />
      </Frame>
    </div>
  );
}

function TieReveal({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const tie = s.climb!.tie!;
  const { answer: A, win: W, done } = TIE_REVEAL;
  const t = useTimeline(s.phaseAt, done + 1500);
  const key = s.phaseAt;
  const w = tie.winner ? engine.teams[tie.winner] : null;
  useCue(t, 0, useCallback(() => sfx.roll(0, 1.6), []), key);
  useCue(t, A, useCallback(() => { sfx.boom(); sfx.ding(); }, []), key);
  useCue(t, W, useCallback(() => sfx.fanfare(), []), key);
  const year = s.question?.format === 'year';
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ClimbTree engine={engine} teams={tieTree(engine)} />
      <Frame>
        <Top engine={engine} />
        <Prompt text={s.question!.prompt} />
        <span className="display num" style={{ fontSize: 76, lineHeight: 1, color: 'var(--gold)', opacity: t >= A ? 1 : 0, transform: `scale(${lerp(1.7, 1, backOut(seg(t, A, A + 400)))})`, transformOrigin: '0 50%' }}>{s.reveal?.answer}</span>
        <span className="display" style={{ marginTop: 22, fontSize: 36, color: w?.color, opacity: t >= W ? 1 : 0 }}>{w ? `Team ${w.name} takes it` : 'No answers. Going again.'}</span>
        <Cards
          engine={engine}
          card={(tid) => {
            const v = tie.values?.[tid];
            return {
              on: t >= W && tie.winner === tid,
              dim: !inTie(engine, tid) || (t >= W && tie.winner !== tid),
              body: <span className="display num" style={{ fontSize: 28 }}>{!inTie(engine, tid) ? '' : v == null ? 'No answer' : v.toLocaleString('en-US', { useGrouping: !year })}</span>,
            };
          }}
        />
      </Frame>
      {w && <Confetti x={985} y={150} t={t - W} colors={[w.color, '#F4EFE4', '#F0B941']} />}
    </div>
  );
}
