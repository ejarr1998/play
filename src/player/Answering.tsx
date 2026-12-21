import { useEffect, useMemo, useRef, useState } from 'react';
import { haptics } from '../lib/device';
import { MECHANIC_LABEL } from '../lib/bank';
import type { AnswerValue, PublicQuestion, Suggestion, TeamAnswer } from '../lib/types';
import { draftAnswer, suggest, watchTeamQuestion } from './api';
import type { Ctx } from './GameView';

/** Captain or teammate view for Closest Wins, Ranked, Survey Says and the Final question. */
export function Answering({ ctx }: { ctx: Ctx }) {
  const q = ctx.room.state!.question!;
  const [suggestions, setSuggestions] = useState<Record<string, Suggestion>>({});
  const [answer, setAnswer] = useState<TeamAnswer | null>(null);
  useEffect(
    () =>
      watchTeamQuestion(ctx.code, q.key, ctx.teamId, (v) => {
        setSuggestions(v.suggestions);
        setAnswer(v.answer);
      }),
    [ctx.code, q.key, ctx.teamId],
  );

  return (
    <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 16, padding: '16px 20px 24px' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span className="eyebrow">
          {q.mechanic === 'final' ? `Final · ${q.category}` : `${MECHANIC_LABEL[q.mechanic]} · ${q.number} of ${q.of}`}
          {q.mechanic === 'closest' ? " · don't go over" : ''}
          {q.mechanic === 'ranked' ? ` · ${q.orderLabel}` : ''}
        </span>
        <span style={{ fontSize: 20, fontWeight: 600, lineHeight: 1.3 }}>{q.prompt}</span>
      </div>
      {ctx.captain ? (
        <CaptainView ctx={ctx} q={q} answer={answer} suggestions={suggestions} />
      ) : (
        <MateView ctx={ctx} q={q} answer={answer} suggestions={suggestions} />
      )}
    </div>
  );
}

// ---------- helpers ----------

function emptyValue(q: PublicQuestion): AnswerValue {
  if (q.mechanic === 'ranked') return (q.items ?? []).map((i) => i.id);
  if (q.mechanic === 'survey') return ['', '', ''];
  return '';
}

/** A short text version of a value, for suggestion chips. */
function describe(q: PublicQuestion, v: AnswerValue | undefined): string {
  if (v == null || v === '') return '';
  if (q.mechanic === 'ranked' && Array.isArray(v)) return v.map((id) => q.items?.find((i) => i.id === id)?.label ?? '?').join(' → ');
  if (Array.isArray(v)) return v.filter(Boolean).join(', ');
  if (q.mechanic === 'closest' && typeof v === 'number') return q.format === 'year' ? String(v) : v.toLocaleString('en-US');
  return String(v);
}

function parseNumber(s: string): number | null {
  const clean = s.replace(/[,\s$]/g, '');
  if (!clean || clean === '-' || clean === '.') return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

function isComplete(q: PublicQuestion, v: AnswerValue): boolean {
  if (q.mechanic === 'closest') return typeof v === 'number';
  if (q.mechanic === 'survey') return Array.isArray(v) && v.some((x) => x.trim());
  if (q.mechanic === 'ranked') return Array.isArray(v) && v.length === (q.items?.length ?? 4);
  return typeof v === 'string' && v.trim().length > 0;
}

// ---------- Captain ----------

function CaptainView({ ctx, q, answer, suggestions }: { ctx: Ctx; q: PublicQuestion; answer: TeamAnswer | null; suggestions: Record<string, Suggestion> }) {
  const [value, setValue] = useState<AnswerValue>(() => answer?.value ?? emptyValue(q));
  const [text, setText] = useState(() => (q.mechanic === 'closest' && typeof answer?.value === 'number' ? String(answer.value) : ''));
  const [busy, setBusy] = useState(false);
  const locked = !!answer?.locked;
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Take the saved draft if it arrives after mount (reloaded phone).
  const hydrated = useRef(!!answer);
  useEffect(() => {
    if (!hydrated.current && answer) {
      hydrated.current = true;
      setValue(answer.value);
      if (q.mechanic === 'closest' && typeof answer.value === 'number') setText(String(answer.value));
    }
  }, [answer, q.mechanic]);

  // Ranked starts with a valid order, so save it straight away.
  useEffect(() => {
    if (q.mechanic === 'ranked' && !answer) void draftAnswer(ctx.code, q.key, ctx.teamId, emptyValue(q)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (v: AnswerValue) => {
    if (locked) return;
    setValue(v);
    // Save as they go so an unlocked answer still counts when time runs out.
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      if (isComplete(q, v)) void draftAnswer(ctx.code, q.key, ctx.teamId, v).catch(() => {});
    }, 250);
  };

  const lock = async () => {
    if (!isComplete(q, value) || busy) return;
    setBusy(true);
    haptics.lock();
    try {
      const v = q.mechanic === 'survey' && Array.isArray(value) ? value.map((x) => x.trim()).filter(Boolean) : value;
      await draftAnswer(ctx.code, q.key, ctx.teamId, v, true);
    } catch {
      /* time ran out; the TV has moved on */
    }
    setBusy(false);
  };

  const surveyMissing = q.mechanic === 'survey' && Array.isArray(value) ? value.filter((x) => !x.trim()).length : 0;

  const ideas = Object.entries(suggestions)
    .filter(([u]) => u !== ctx.uid)
    .sort((a, b) => b[1].at - a[1].at);

  const applyIdea = (v: AnswerValue) => {
    haptics.tap();
    if (q.mechanic === 'closest' && typeof v === 'number') {
      setText(String(v));
      update(v);
    } else if (q.mechanic === 'survey') {
      const cur = Array.isArray(value) ? value.slice() : ['', '', ''];
      const add = Array.isArray(v) ? v : [String(v)];
      for (const a of add) {
        if (!a || cur.some((c) => c.trim().toLowerCase() === a.trim().toLowerCase())) continue;
        const i = cur.findIndex((c) => !c.trim());
        if (i >= 0) cur[i] = a;
      }
      update(cur);
    } else update(v);
  };

  if (locked) {
    return (
      <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, textAlign: 'center', padding: '0 20px' }}>
        <WaxSeal text={q.mechanic === 'closest' || q.mechanic === 'final' ? describe(q, answer!.value) : null} />
        {q.mechanic !== 'closest' && q.mechanic !== 'final' && (
          <span className="display" style={{ fontSize: 22, lineHeight: 1.25, color: ctx.team.color }}>{describe(q, answer!.value)}</span>
        )}
        <span className="display" style={{ fontSize: 22 }}>Sealed. Eyes on the TV.</span>
      </div>
    );
  }

  return (
    <>
      {ideas.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--muted)' }}>From your team · tap to use</span>
          {ideas.map(([u, sgg]) => (
            <button
              key={u}
              className="pop"
              onClick={() => applyIdea(sgg.value)}
              style={{ minHeight: 50, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 14px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--panel)', textAlign: 'left' }}
            >
              <span style={{ color: 'var(--muted)', fontSize: 14, flexShrink: 0 }}>{sgg.name}</span>
              <span style={{ fontWeight: 700, fontSize: q.mechanic === 'closest' ? 20 : 15, flexGrow: 1, textAlign: 'right' }}>{describe(q, sgg.value)}</span>
            </button>
          ))}
        </div>
      )}

      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ValueInput q={q} value={value} text={text} setText={setText} onChange={update} color={ctx.team.color} label="Team answer" />
        {surveyMissing > 0 ? (
          <>
            {/* Survey: locking ends the team's turn, so don't let one guess lock by accident. */}
            <button className="btn btn-primary" style={{ height: 60, fontSize: 18, background: ctx.team.color, borderColor: ctx.team.color }} disabled>
              {surveyMissing === 3 ? 'Enter 3 guesses' : `Add ${surveyMissing} more guess${surveyMissing > 1 ? 'es' : ''}`}
            </button>
            {surveyMissing < 3 && (
              <button
                onClick={lock}
                disabled={busy}
                style={{ alignSelf: 'center', border: 0, background: 'none', padding: '6px 10px', fontSize: 14, color: 'var(--muted)', textDecoration: 'underline' }}
              >
                Out of ideas? Lock with just {3 - surveyMissing}
              </button>
            )}
          </>
        ) : (
          <button className="btn btn-primary" style={{ height: 60, fontSize: 18, background: ctx.team.color, borderColor: ctx.team.color }} disabled={!isComplete(q, value) || busy} onClick={lock}>
            Lock team answer
          </button>
        )}
        {!isComplete(q, value) ? null : <span style={{ textAlign: 'center', fontSize: 13, color: 'var(--faint)' }}>Not locked when time's up? Your current answer still counts.</span>}
      </div>
    </>
  );
}

// ---------- Teammate ----------

function MateView({ ctx, q, answer, suggestions }: { ctx: Ctx; q: PublicQuestion; answer: TeamAnswer | null; suggestions: Record<string, Suggestion> }) {
  const mine = suggestions[ctx.uid];
  const [value, setValue] = useState<AnswerValue>(() => (q.mechanic === 'survey' ? [''] : emptyValue(q)));
  const [text, setText] = useState('');
  const [sentAt, setSentAt] = useState(0);
  const locked = !!answer?.locked;
  const others = Object.entries(suggestions).filter(([u]) => u !== ctx.uid);

  const send = async () => {
    const v = q.mechanic === 'survey' && Array.isArray(value) ? value.map((x) => x.trim()).filter(Boolean) : value;
    if (!isComplete(q, q.mechanic === 'survey' ? (v as string[]).concat('') : v)) return;
    haptics.tap();
    try {
      await suggest(ctx.code, q.key, ctx.teamId, ctx.myName, v);
      setSentAt(Date.now());
    } catch {
      /* closed */
    }
  };

  return (
    <>
      <div style={{ borderRadius: 18, padding: 16, background: 'var(--panel)', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>{locked ? `${ctx.captainName} locked in` : answer ? `${ctx.captainName} is going with` : `${ctx.captainName} hasn't picked yet`}</span>
        {answer && (
          <span className="display" style={{ fontSize: q.mechanic === 'closest' ? 38 : 20, lineHeight: 1.15, color: locked ? ctx.team.color : 'var(--text)' }}>
            {describe(q, answer.value)}
          </span>
        )}
      </div>
      {others.length > 0 && !locked && (
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>
          Ideas sent: {others.map(([, s]) => `${s.name} (${describe(q, s.value)})`).join(' · ')}
        </span>
      )}
      {locked ? (
        <div style={{ flexGrow: 1, display: 'grid', placeItems: 'center', color: 'var(--muted)' }}>Eyes on the TV</div>
      ) : (
        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <ValueInput q={q} value={value} text={text} setText={setText} onChange={setValue} color={ctx.team.color} label="Your idea" mate />
          <button className="btn" style={{ height: 60, fontSize: 18, borderColor: ctx.team.color, color: ctx.team.color }} onClick={send}>
            {sentAt && Date.now() - sentAt < 1500 ? 'Sent ✓' : mine ? 'Send again' : `Send to ${ctx.captainName}`}
          </button>
          <span style={{ textAlign: 'center', fontSize: 13, color: 'var(--faint)' }}>Only your captain sees it. They lock the answer.</span>
        </div>
      )}
    </>
  );
}

// ---------- Inputs ----------

function ValueInput({
  q, value, text, setText, onChange, color, label, mate,
}: {
  q: PublicQuestion; value: AnswerValue; text: string; setText: (s: string) => void; onChange: (v: AnswerValue) => void; color: string; label: string; mate?: boolean;
}) {
  if (q.mechanic === 'closest') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <label htmlFor="num" style={{ fontSize: 14, fontWeight: 600, color: 'var(--muted)' }}>{label}{q.unit ? ` (${q.unit})` : ''}</label>
        <input
          id="num"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          value={text}
          onChange={(e) => {
            const raw = e.target.value.replace(/[^0-9.,\-\s]/g, '');
            setText(raw);
            const n = parseNumber(raw);
            onChange(n == null ? '' : n);
          }}
          className="field display num"
          placeholder="0"
          style={{ height: 76, textAlign: 'center', fontSize: 40, border: `2px solid ${color}` }}
        />
      </div>
    );
  }
  if (q.mechanic === 'ranked') {
    return <RankList q={q} order={Array.isArray(value) ? value : []} onChange={onChange} color={color} />;
  }
  if (q.mechanic === 'survey') {
    const vals = Array.isArray(value) ? value : [''];
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--muted)' }}>{mate ? 'Your idea' : 'Your 3 guesses'}</span>
        {vals.map((v, i) => (
          <input
            key={i}
            aria-label={mate ? 'Your idea' : `Guess ${i + 1}`}
            className="field"
            value={v}
            maxLength={40}
            autoComplete="off"
            enterKeyHint={i < vals.length - 1 ? 'next' : 'done'}
            placeholder={mate ? 'An answer people would give' : `Guess ${i + 1}`}
            onKeyDown={(e) => {
              // "Next" on the phone keyboard moves to the next guess instead of doing nothing.
              if (e.key !== 'Enter') return;
              e.preventDefault();
              const inputs = Array.from((e.currentTarget.parentElement ?? document).querySelectorAll('input'));
              const nxt = inputs[inputs.indexOf(e.currentTarget) + 1];
              if (nxt) nxt.focus();
              else e.currentTarget.blur();
            }}
            onChange={(e) => {
              const n = vals.slice();
              n[i] = e.target.value;
              onChange(n);
            }}
          />
        ))}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <label htmlFor="txt" style={{ fontSize: 14, fontWeight: 600, color: 'var(--muted)' }}>{label}</label>
      <input id="txt" className="field" value={typeof value === 'string' ? value : ''} maxLength={60} autoComplete="off" onChange={(e) => onChange(e.target.value)} style={{ height: 64, fontSize: 20, border: `2px solid ${color}` }} />
    </div>
  );
}

const ROW = 64;
const GAP = 10;

/** Drag to reorder (or tap the arrows). */
function RankList({ q, order, onChange, color }: { q: PublicQuestion; order: string[]; onChange: (v: string[]) => void; color: string }) {
  const items = useMemo(() => Object.fromEntries((q.items ?? []).map((i) => [i.id, i.label])), [q.items]);
  const [drag, setDrag] = useState<{ id: string; startY: number; dy: number; from: number } | null>(null);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    const n = order.slice();
    const [x] = n.splice(from, 1);
    n.splice(to, 0, x);
    onChange(n);
    haptics.tap();
  };

  const targetIndex = drag ? Math.max(0, Math.min(order.length - 1, drag.from + Math.round(drag.dy / (ROW + GAP)))) : -1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--muted)' }}>Drag into order · {q.orderLabel}</span>
      <div style={{ position: 'relative', height: order.length * (ROW + GAP) - GAP, touchAction: drag ? 'none' : 'auto' }}>
        {order.map((id, i) => {
          const dragging = drag?.id === id;
          // Where this row sits while another is dragged over it.
          let slot = i;
          if (drag && !dragging) {
            if (i > drag.from && i <= targetIndex) slot = i - 1;
            if (i < drag.from && i >= targetIndex) slot = i + 1;
          }
          const y = dragging ? drag.from * (ROW + GAP) + drag.dy : slot * (ROW + GAP);
          return (
            <div
              key={id}
              style={{
                position: 'absolute', left: 0, right: 0, top: 0, height: ROW, transform: `translateY(${y}px) scale(${dragging ? 1.03 : 1})`,
                transition: dragging ? 'none' : 'transform 160ms ease', zIndex: dragging ? 5 : 1,
                display: 'flex', alignItems: 'center', gap: 10, padding: '0 6px 0 4px', borderRadius: 14,
                background: 'var(--panel)', border: `1px solid ${dragging ? color : 'var(--line)'}`, boxShadow: dragging ? '0 12px 30px rgba(0,0,0,.5)' : 'none',
              }}
            >
              <span
                role="button"
                aria-label={`Drag ${items[id]}`}
                tabIndex={-1}
                onPointerDown={(e) => {
                  (e.target as HTMLElement).setPointerCapture(e.pointerId);
                  setDrag({ id, startY: e.clientY, dy: 0, from: i });
                  haptics.tap();
                }}
                onPointerMove={(e) => drag?.id === id && setDrag({ ...drag, dy: e.clientY - drag.startY })}
                onPointerUp={() => {
                  if (drag?.id === id) move(drag.from, targetIndex);
                  setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
                style={{ width: 44, height: ROW, display: 'grid', placeItems: 'center', touchAction: 'none', cursor: 'grab', color: 'var(--muted)' }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M5 9h14M5 15h14" /></svg>
              </span>
              <span className="display" style={{ width: 20, fontSize: 20, color }}>{slot + 1}</span>
              <span style={{ flexGrow: 1, fontSize: 16, fontWeight: 600, lineHeight: 1.2 }}>{items[id]}</span>
              <button aria-label={`Move ${items[id]} up`} disabled={i === 0} onClick={() => move(i, i - 1)} style={arrowBtn}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
              </button>
              <button aria-label={`Move ${items[id]} down`} disabled={i === order.length - 1} onClick={() => move(i, i + 1)} style={arrowBtn}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const arrowBtn = { width: 44, height: 44, borderRadius: 10, border: 0, background: 'var(--panel-2)', display: 'grid', placeItems: 'center', color: 'var(--text)' } as const;

/** The "locked in" stamp: a red wax seal pressed onto the sheet. */
function WaxSeal({ text }: { text: string | null }) {
  const long = (text?.length ?? 0) > 7;
  return (
    <div
      className="seal"
      style={{
        width: 156, height: 156, borderRadius: '50%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
        background: 'radial-gradient(circle at 40% 35%, #E85A62, #9E1622 75%)',
        boxShadow: '0 6px 20px rgba(0,0,0,.5), inset 0 0 0 8px rgba(0,0,0,.12), inset 0 0 0 11px rgba(255,255,255,.06)',
      }}
    >
      <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.2em', color: '#FFD9DC' }}>LOCKED</span>
      {text ? (
        <span className="display num" style={{ fontSize: long ? 22 : 36, lineHeight: 1.05, color: '#FFF4F4', maxWidth: 124, overflowWrap: 'anywhere' }}>{text}</span>
      ) : (
        <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="#FFF4F4" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
      )}
    </div>
  );
}
