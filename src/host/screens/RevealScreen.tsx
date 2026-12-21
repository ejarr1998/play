import { useCallback, useEffect, useRef, useState } from 'react';
import { backOut, easeInOut, easeOut, lerp, seg, useCue, useServerNow, useTimeline } from '../../lib/anim';
import { closestTiming, RANKED_TIMING, SPEED_REVEAL } from '../../lib/timing';
import { sfx } from '../../lib/sfx';
import type { Team, TeamId } from '../../lib/types';
import { formatNumber, type HostEngine } from '../engine';
import { CheckIcon, clampLines, Confetti, fitSize, Flash, MechanicTag, TvHeader } from '../ui';

export function RevealScreen({ engine }: { engine: HostEngine }) {
  const q = engine.state.question!;
  const r = engine.state.plan[engine.state.round - 1];
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <TvHeader
        left={<MechanicTag mechanic={q.mechanic} extra={r?.multiplier > 1 ? `×${r.multiplier} points` : undefined} />}
        right={`${q.category} · Question ${q.number} of ${q.of}`}
      />
      {q.mechanic === 'closest' && <ClosestReveal engine={engine} />}
      {q.mechanic === 'ranked' && <RankedReveal engine={engine} />}
      {q.mechanic === 'survey' && <SurveyReveal engine={engine} />}
      {q.mechanic === 'speed' && <SpeedReveal engine={engine} />}
    </div>
  );
}

/** Points cards along the bottom: count up from 0 once `start` passes. */
function PointCards({ engine, t, start, notesAt, highlight }: { engine: HostEngine; t: number; start: number; notesAt: number; highlight?: TeamId[] }) {
  const rv = engine.state.reveal!;
  const ids = engine.activeTeamIds();
  const cnt = easeOut(seg(t, start, start + 1100));
  return (
    <div style={{ position: 'absolute', left: 56, right: 56, top: 590, display: 'grid', gridTemplateColumns: `repeat(${ids.length}, minmax(0, 1fr))`, gap: 14 }}>
      {ids.map((tid) => {
        const team = engine.teams[tid]!;
        const pts = rv.points?.[tid] ?? 0;
        const hi = highlight?.includes(tid) && t > start;
        return (
          <div
            key={tid}
            style={{
              height: 92, borderRadius: 18, background: 'var(--panel)', padding: '0 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              outline: `2px solid ${hi ? team.color : 'transparent'}`, transform: `scale(${hi ? 1 + 0.04 * Math.sin(Math.PI * seg(t, start, start + 600)) : 1})`,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
              <span style={{ fontWeight: 700, fontSize: 19, color: team.color }}>Team {team.name}</span>
              <span style={{ fontSize: 14, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {t >= notesAt ? rv.notes?.[tid] || '\u00a0' : 'Locked in'}
              </span>
            </div>
            <span className="display num" style={{ fontSize: 38, color: pts > 0 ? 'var(--mint)' : 'var(--dead)' }}>
              {t >= start ? (pts > 0 ? `+${Math.round(pts * cnt)}` : '0') : ''}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ---------------- Closest Wins ----------------

function niceStep(span: number) {
  const raw = span / 7;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

function ClosestReveal({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const rv = s.reveal!;
  const q = s.question!;
  const ans = rv.answerValue ?? 0;
  const ids = engine.activeTeamIds();
  const guesses = ids.filter((t) => rv.values?.[t] != null).map((t) => ({ t, v: rv.values![t]!, team: engine.teams[t]! }));
  const T = closestTiming(guesses.length);
  const t = useTimeline(s.phaseAt, T.done);
  const key = s.phaseAt;

  // Wide view: everything visible. Close view: the answer and the nearest guesses either side.
  const all = [ans, ...guesses.map((g) => g.v)];
  let lo0 = Math.min(...all);
  let hi0 = Math.max(...all);
  const pad0 = Math.max((hi0 - lo0) * 0.12, Math.abs(ans) * 0.05, 1);
  lo0 -= pad0;
  hi0 += pad0;
  const under = guesses.filter((g) => g.v <= ans).map((g) => ans - g.v);
  const over = guesses.filter((g) => g.v > ans).map((g) => g.v - ans);
  const near = Math.max(under.length ? Math.min(...under) : 0, over.length ? Math.min(...over) : 0, Math.abs(ans) * 0.01, 1);
  const lo1 = Math.max(lo0, ans - near * 1.9);
  const hi1 = Math.min(hi0, ans + near * 1.9);
  const z = easeInOut(seg(t, T.flyEnd, T.zoomEnd));
  const lo = lerp(lo0, lo1, z);
  const hi = lerp(hi0, hi1, z);
  const L = 56;
  const W = 1168;
  const LINE = 420;
  const X = (v: number) => L + ((v - lo) / (hi - lo)) * W;
  const inX = (v: number) => Math.min(L + W, Math.max(L, X(v)));
  const step = niceStep(hi - lo);
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi && ticks.length < 20; v += step) ticks.push(v);
  const fmt = (v: number) => formatNumber(Math.round(v * 100) / 100, q.format);

  const winners = ids.filter((tid) => (rv.points?.[tid] ?? 0) > 0 && rv.points![tid] === Math.max(...ids.map((x) => rv.points?.[x] ?? 0)));
  const bustP = seg(t, T.bust, T.bust + 500);
  const winP = seg(t, T.win, T.win + 600);
  const ax = X(ans);

  useCue(t, 0, useCallback(() => sfx.music(false), []), key);
  useEffect(() => {
    const timers = guesses.map((_, i) => setTimeout(() => { sfx.whoosh(); setTimeout(() => sfx.tick(0, 900), 550); }, Math.max(0, 600 + i * 450 - t)));
    return () => timers.forEach(clearTimeout);
    // Only schedule once per reveal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useCue(t, T.flyEnd, useCallback(() => sfx.roll(0, 1.9), []), key);
  useCue(t, T.answer, useCallback(() => sfx.boom(), []), key);
  useCue(t, T.bust, useCallback(() => over.length && sfx.bust(), [over.length]), key);
  useCue(t, T.win, useCallback(() => { if (winners.length) { sfx.chord(0, 392, 1.6); sfx.ding(0.4); } }, [winners.length]), key);

  // Stack labels that would overlap.
  const placed = guesses
    .map((g, i) => ({ ...g, i, x: inX(g.v) }))
    .sort((a, b) => a.x - b.x)
    .map((g, k, arr) => ({ ...g, level: k > 0 && g.x - arr[k - 1].x < 90 ? 1 : 0 }));

  const winG = guesses.find((g) => winners.includes(g.t));

  return (
    <>
      <h1 className="display" style={{ position: 'absolute', left: 56, top: 92, width: 1040, margin: 0, fontSize: fitSize(q.prompt, 1040, 2, 42), lineHeight: 1.12, ...clampLines(2) }}>
        {q.prompt}
      </h1>
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: `radial-gradient(900px 420px at ${ax}px ${LINE}px, rgba(240,185,65,${0.16 * seg(t, T.flyEnd, T.answer)}), transparent 70%)` }} />
      <div style={{ position: 'absolute', left: L, top: LINE - 2, width: W, height: 4, background: 'var(--line)', borderRadius: 2 }} />
      <div style={{ position: 'absolute', left: ax, top: 270, width: Math.max(0, L + W - ax), height: 220, background: `rgba(229,86,106,${0.1 * bustP})` }} />
      {ticks.map((v) => (
        <span key={v} className="num" style={{ position: 'absolute', left: X(v), top: LINE + 12, transform: 'translateX(-50%)', fontSize: 13, color: 'var(--faint)' }}>
          {fmt(v)}
        </span>
      ))}

      {t >= T.answer && (
        <>
          <div style={{ position: 'absolute', left: ax - 2, top: 250, width: 4, height: 190, background: 'var(--gold)', transformOrigin: 'top', transform: `scaleY(${easeOut(seg(t, T.answer, T.answer + 250))})`, boxShadow: '0 0 24px rgba(240,185,65,.8)' }} />
          <div className="display num" style={{ position: 'absolute', left: ax, top: 196, transform: `translateX(-50%) scale(${lerp(1.9, 1, backOut(seg(t, T.answer, T.answer + 400)))})`, fontSize: 56, lineHeight: 1, color: 'var(--gold)', whiteSpace: 'nowrap' }}>
            {rv.answer}
          </div>
        </>
      )}

      {winG && winP > 0 && ans !== winG.v && (
        <>
          <div style={{ position: 'absolute', left: Math.min(inX(winG.v), ax), top: LINE + 34, width: Math.abs(ax - inX(winG.v)) * winP, height: 10, border: '2px solid var(--gold)', borderTop: 0, opacity: winP }} />
          <span style={{ position: 'absolute', left: (inX(winG.v) + ax) / 2, top: LINE + 50, transform: 'translateX(-50%)', fontWeight: 700, fontSize: 16, color: 'var(--gold)', opacity: winP, whiteSpace: 'nowrap' }}>
            {formatNumber(Math.abs(ans - winG.v), q.format === 'year' ? 'number' : q.format)} under
          </span>
        </>
      )}

      {placed.map((g) => {
        const f = seg(t, 600 + g.i * 450, 1300 + g.i * 450);
        const sx = L + 120 + ids.indexOf(g.t) * (W / ids.length);
        const bust = g.v > ans && bustP > 0;
        const win = winners.includes(g.t) && winP > 0;
        const off = g.v < lo || g.v > hi;
        const shake = bust && bustP < 1 ? Math.sin(t * 0.09) * 8 * (1 - bustP) : 0;
        const ty = LINE - 84 - g.level * 54;
        return (
          <div
            key={g.t}
            style={{
              position: 'absolute', left: lerp(sx, g.x, easeOut(f)) + shake, top: lerp(610, ty, backOut(f)), transform: 'translateX(-50%)',
              opacity: f > 0 ? Math.min(1, f * 3) : 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: bust ? 'var(--red)' : win ? 'var(--gold)' : 'var(--muted)' }}>
              {bust ? 'Bust' : win ? (g.v === ans ? 'Exact!' : 'Closest') : g.team.name}
            </span>
            <span className="num" style={{ fontWeight: 800, fontSize: 24, color: bust ? 'var(--dead)' : g.team.color, textDecoration: bust ? 'line-through' : 'none', whiteSpace: 'nowrap' }}>
              {off ? (g.v < lo ? '◂ ' : '') + fmt(g.v) + (g.v > hi ? ' ▸' : '') : fmt(g.v)}
            </span>
            <span style={{ width: 20, height: 20, borderRadius: '50%', background: bust ? 'var(--dead)' : g.team.color, boxShadow: win ? `0 0 ${18 + 14 * Math.sin(t * 0.01)}px rgba(240,185,65,.9)` : 'none' }} />
          </div>
        );
      })}

      {winG && <Confetti x={inX(winG.v)} y={LINE - 60} t={t - T.win} colors={['#F0B941', '#F4EFE4', '#8EDDB0', '#FFD37A']} />}
      {guesses.length === 0 && t > T.answer && (
        <span style={{ position: 'absolute', left: 0, right: 0, top: 480, textAlign: 'center', fontSize: 22, color: 'var(--muted)' }}>Nobody locked an answer</span>
      )}
      {rv.fact && t > T.count && (
        <span className="enter" style={{ position: 'absolute', left: 56, right: 56, top: 520, textAlign: 'center', fontSize: 18, color: 'var(--muted)' }}>{rv.fact}</span>
      )}
      <PointCards engine={engine} t={t} start={T.count} notesAt={T.bust} highlight={winners} />
      <Flash t={t} at={T.answer} />
    </>
  );
}

// ---------------- Ranked ----------------

function RankedReveal({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const rv = s.reveal!;
  const q = s.question!;
  const R = RANKED_TIMING;
  const t = useTimeline(s.phaseAt, R.done);
  const key = s.phaseAt;
  const ids = engine.activeTeamIds();
  const truth = rv.order ?? [];
  const idx = (label: string) => truth.findIndex((x) => x.label === label);
  const rowY = (r: number) => 196 + r * 84;
  const colW = Math.floor((748 - (ids.length - 1) * 16) / Math.max(ids.length, 1));

  useCue(t, R.slot[3], useCallback(() => { sfx.chord(0, 262, 0.6); sfx.tick(0, 1500); }, []), key);
  useCue(t, R.slot[2], useCallback(() => { sfx.chord(0, 294, 0.6); sfx.tick(0, 1600); }, []), key);
  useCue(t, R.slot[1], useCallback(() => { sfx.chord(0, 330, 0.6); sfx.tick(0, 1700); sfx.roll(0.4, 1.2); }, []), key);
  useCue(t, R.slot[0], useCallback(() => { sfx.boom(); sfx.chord(0, 392, 1.2); }, []), key);
  useCue(t, R.shuffle, useCallback(() => { sfx.whoosh(); sfx.whoosh(0.15); sfx.whoosh(0.3); }, []), key);
  useCue(t, R.count, useCallback(() => { for (let i = 0; i < 10; i++) sfx.tick(i * 0.09, 700 + i * 60); }, []), key);
  const perfect = ids.filter((tid) => (rv.notes?.[tid] ?? '').startsWith('4 of 4'));
  useCue(t, R.stamp, useCallback(() => { if (perfect.length) { sfx.boom(); sfx.chord(0, 523, 1.4); sfx.ding(0.2); } }, [perfect.length]), key);

  return (
    <>
      <h1 className="display" style={{ position: 'absolute', left: 56, top: 86, width: 1100, margin: 0, fontSize: fitSize(`${q.prompt} · ${q.orderLabel}`, 1100, 2, 32), lineHeight: 1.1, ...clampLines(2) }}>
        {q.prompt} <span style={{ color: 'var(--ice)' }}>· {q.orderLabel}</span>
      </h1>
      <span className="eyebrow" style={{ position: 'absolute', left: 56, top: 168 }}>Correct order</span>
      {truth.map((it, r) => {
        const p = seg(t, R.slot[r], R.slot[r] + 350);
        return (
          <div key={r} style={{ position: 'absolute', left: 56, top: rowY(r), width: 390, height: 72, borderRadius: 16, border: '2px dashed var(--line-soft)', display: 'flex', alignItems: 'center', padding: '0 18px' }}>
            <span className="display" style={{ fontSize: 30, color: 'var(--gold)', width: 22 }}>{r + 1}</span>
            <div style={{ position: 'absolute', left: 54, right: -2, top: -2, bottom: -2, background: '#1A2F3A', border: '2px solid var(--ice)', borderRadius: 16, transform: `scaleY(${easeOut(p)}) scale(${1 + 0.06 * Math.sin(Math.PI * p)})`, opacity: p > 0 ? 1 : 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 16px', gap: 2 }}>
              <span style={{ fontSize: it.label.length > 24 ? 16 : 19, fontWeight: 700, lineHeight: 1.15 }}>{it.label}</span>
              {it.detail && <span style={{ fontSize: 13, color: 'var(--muted)' }}>{it.detail}</span>}
            </div>
          </div>
        );
      })}

      {ids.map((tid, ci) => {
        const team = engine.teams[tid]!;
        const x = 476 + ci * (colW + 16);
        const order = (rv.given?.[tid] ?? '').split('|').filter(Boolean);
        const hits = order.filter((l, i) => idx(l) === i).length;
        const pts = rv.points?.[tid] ?? 0;
        const cnt = easeOut(seg(t, R.count, R.count + 1100));
        const isPerfect = perfect.includes(tid) && t > R.stamp;
        const appear = easeOut(seg(t, 200 + ci * 150, 700 + ci * 150));
        return (
          <div key={tid}>
            <div style={{ position: 'absolute', left: x, top: 164, width: colW, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', opacity: appear }}>
              <span style={{ fontWeight: 700, fontSize: 17, color: team.color, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{team.name}</span>
              <span style={{ fontSize: 13, color: 'var(--muted)' }}>{t > R.slot[0] ? `${hits} of 4` : ''}</span>
            </div>
            <div style={{ position: 'absolute', left: x, top: 196, width: colW, height: 324, borderRadius: 18, boxShadow: isPerfect ? `0 0 ${24 + 10 * Math.sin(t * 0.008)}px rgba(240,185,65,.55)` : 'none' }} />
            {order.length === 0 && (
              <span style={{ position: 'absolute', left: x, top: 300, width: colW, textAlign: 'center', color: 'var(--faint)', fontSize: 15 }}>No answer</span>
            )}
            {order.map((label, i) => {
              const c = idx(label);
              const ok = c === i;
              const shown = c >= 0 && t >= R.slot[c];
              const mp = easeInOut(seg(t, R.shuffle + ci * 120 + i * 60, R.shuffle + 1000 + ci * 120 + i * 60));
              const y = lerp(rowY(i), rowY(c < 0 ? i : c), ok ? 0 : mp);
              const arc = ok ? 0 : Math.sin(Math.PI * mp) * (c > i ? 22 : -22);
              const js = shown ? seg(t, R.slot[c], R.slot[c] + 350) : 0;
              const moving = mp > 0 && mp < 1 && !ok;
              return (
                <div
                  key={label}
                  style={{
                    position: 'absolute', left: x + arc, top: y + (1 - appear) * 30, width: colW, height: 72, borderRadius: 14,
                    background: ok && shown ? '#1C3A2E' : 'var(--panel)', border: `2px solid ${!shown ? 'var(--line)' : ok ? 'var(--mint)' : 'rgba(229,86,106,.7)'}`,
                    display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', opacity: appear, zIndex: moving ? 10 : 1,
                    transform: `scale(${1 + 0.08 * Math.sin(Math.PI * js) + (moving ? 0.04 : 0)})`,
                  }}
                >
                  <span style={{ flexGrow: 1, fontSize: ids.length > 3 ? 13 : 15, fontWeight: 600, lineHeight: 1.15 }}>{label}</span>
                  {ok && shown && <CheckIcon />}
                  {!ok && shown && c >= 0 && <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--red)' }}>{c > i ? `▼${c - i}` : `▲${i - c}`}</span>}
                </div>
              );
            })}
            <div style={{ position: 'absolute', left: x, top: 548, width: colW, display: 'flex', flexDirection: 'column', gap: 8, opacity: seg(t, R.count - 200, R.count + 100) }}>
              <div style={{ height: 8, background: 'var(--panel)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${(pts / (600 * (s.plan[s.round - 1]?.multiplier ?? 1))) * 100 * cnt}%`, background: team.color }} />
              </div>
              <span className="display num" style={{ fontSize: 40, color: pts ? 'var(--mint)' : 'var(--dead)' }}>{pts ? `+${Math.round(pts * cnt)}` : '0'}</span>
            </div>
            {isPerfect && (
              <div style={{ position: 'absolute', left: x, top: 300, width: colW, display: 'flex', justifyContent: 'center', zIndex: 50, transform: `rotate(-8deg) scale(${lerp(2.6, 1, backOut(seg(t, R.stamp, R.stamp + 350)))})` }}>
                <span className="display" style={{ fontSize: colW < 200 ? 28 : 38, letterSpacing: 2, color: 'var(--bg)', background: 'var(--gold)', borderRadius: 12, padding: '6px 14px', boxShadow: '0 10px 40px rgba(0,0,0,.5)' }}>PERFECT</span>
              </div>
            )}
          </div>
        );
      })}
      <Flash t={t} at={R.slot[0]} strength={0.25} />
      {perfect.length > 0 && <Flash t={t} at={R.stamp} strength={0.2} />}
    </>
  );
}

// ---------------- Survey Says ----------------

function SurveyReveal({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const rv = s.reveal!;
  const q = s.question!;
  const now = useServerNow();
  const board = rv.board ?? [];
  const ids = engine.activeTeamIds();
  const mult = s.plan[s.round - 1]?.multiplier ?? 1;
  const rows = Math.ceil(board.length / 2);

  // Sound each flip; a fanfare when the top answer lands.
  const shownCount = board.filter((b) => b.shown).length;
  const prev = useRef(shownCount);
  useEffect(() => {
    if (shownCount > prev.current) {
      const i = board.reduce((best, b, k) => (b.shown && (b.shownAt ?? 0) > (board[best]?.shownAt ?? 0) ? k : best), 0);
      const hit = (board[i]?.teams ?? []).length > 0;
      sfx.flip(0, i);
      if (i === 0) sfx.fanfare(0.15);
      else if (hit) sfx.ding(0.15);
    }
    prev.current = shownCount;
  }, [shownCount, board]);

  const allShown = shownCount === board.length;
  const [pick, setPick] = useState<{ t: TeamId; gi: number } | null>(null);
  useEffect(() => {
    if (!pick) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPick(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pick]);
  const running = (tid: TeamId) => board.reduce((n, b) => n + (b.shown && (b.teams ?? []).includes(tid) ? b.points * 10 * mult : 0), 0);

  return (
    <>
      <div style={{ position: 'absolute', left: 56, right: 56, top: 90, height: 476, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h1 className="display" style={{ width: 1100, margin: 0, flexShrink: 0, fontSize: fitSize(q.prompt, 1100, 2, 40), lineHeight: 1.1, ...clampLines(2) }}>{q.prompt}</h1>
      <div style={{ flexGrow: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`, gridAutoFlow: 'column', gap: 12 }}>
        {board.map((b, i) => {
          const p = b.shown ? seg(now, b.shownAt ?? 0, (b.shownAt ?? 0) + 450) : 0;
          const flipped = p >= 0.5;
          const scaleY = b.shown ? Math.abs(Math.cos(Math.PI * p)) : 1;
          const teams = b.teams ?? [];
          return (
            <div
              key={i}
              style={{
                borderRadius: 16, display: 'flex', alignItems: 'center', gap: 16, padding: '0 22px',
                background: flipped ? (teams.length ? '#1C3A2E' : 'var(--panel)') : '#101E19',
                border: `2px solid ${flipped ? (teams.length ? 'var(--mint)' : 'var(--line)') : 'var(--panel-2)'}`,
                transform: `scaleY(${Math.max(0.04, scaleY)})`,
              }}
            >
              <span className="display" style={{ fontSize: 28, color: 'var(--muted)', width: 26 }}>{i + 1}</span>
              {flipped && (
                <>
                  <span style={{ flexGrow: 1, fontSize: 25, fontWeight: 700 }}>{b.text}</span>
                  <span style={{ display: 'flex', gap: 6 }}>
                    {teams.map((tid) => (
                      <span key={tid} title={engine.teams[tid]?.name} style={{ width: 16, height: 16, borderRadius: '50%', background: engine.teams[tid]?.color }} />
                    ))}
                  </span>
                  <span className="display num" style={{ fontSize: 32, color: 'var(--gold)', minWidth: 48, textAlign: 'right' }}>{b.points}</span>
                </>
              )}
            </div>
          );
        })}
      </div>
      </div>
      <div style={{ position: 'absolute', left: 56, right: 56, top: 582, display: 'grid', gridTemplateColumns: `repeat(${ids.length}, minmax(0, 1fr))`, gap: 14 }}>
        {ids.map((tid) => {
          const team = engine.teams[tid]!;
          const pts = running(tid);
          const list = rv.guesses?.[tid] ?? (rv.given?.[tid] ?? '').split('|').filter(Boolean).map((text) => ({ text, slot: -2, host: false }));
          return (
            <div key={tid} style={{ height: 96, borderRadius: 18, background: 'var(--panel)', padding: '0 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                <span style={{ fontWeight: 700, fontSize: 18, color: team.color }}>Team {team.name}</span>
                {!allShown ? (
                  <span style={{ fontSize: 13, color: 'var(--muted)' }}>{list.length} guesses in</span>
                ) : list.length === 0 ? (
                  <span style={{ fontSize: 13, color: 'var(--muted)' }}>No answer</span>
                ) : (
                  <span style={{ display: 'flex', gap: 6, minWidth: 0 }}>
                    {list.map((g, gi) => {
                      const hit = g.slot >= 0;
                      const canFix = g.slot !== -2;
                      return (
                        <button
                          key={gi}
                          disabled={!canFix}
                          onClick={() => setPick({ t: tid, gi })}
                          title={hit ? (g.host ? 'Counted by the host. Click to change' : 'On the board') : 'Missed. Click to count it as a board answer'}
                          style={{
                            maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13, fontWeight: 600, padding: '3px 8px', borderRadius: 8,
                            border: hit ? '1px solid var(--mint)' : '1px dashed var(--line)', background: hit ? 'rgba(142,221,176,.12)' : 'transparent',
                            color: hit ? 'var(--mint)' : 'var(--muted)', opacity: 1,
                          }}
                        >
                          {g.text}
                          {g.host ? ' ✓' : ''}
                        </button>
                      );
                    })}
                  </span>
                )}
              </div>
              <span className="display num" style={{ fontSize: 36, color: pts ? 'var(--mint)' : 'var(--dead)' }}>{pts ? `+${pts}` : '0'}</span>
            </div>
          );
        })}
      </div>
      {pick && (() => {
        const g = rv.guesses?.[pick.t]?.[pick.gi];
        if (!g) return null;
        return (
          <div onClick={() => setPick(null)} style={{ position: 'absolute', inset: 0, zIndex: 150, display: 'grid', placeItems: 'center', background: 'rgba(4,8,12,.6)' }}>
            <div className="frost pop" onClick={(e) => e.stopPropagation()} style={{ width: 720, borderRadius: 24, padding: 26, display: 'flex', flexDirection: 'column', gap: 14, background: 'rgba(8,16,20,.95)' }}>
              <span className="display" style={{ fontSize: 26 }}>
                Count Team {engine.teams[pick.t]?.name}'s “{g.text}” as:
              </span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {board.map((b, i) => {
                  const on = g.slot === i;
                  return (
                    <button
                      key={i}
                      className="btn btn-ghost"
                      onClick={() => {
                        void engine.creditSurvey(pick.t, pick.gi, i);
                        setPick(null);
                      }}
                      style={{ justifyContent: 'space-between', borderColor: on ? 'var(--mint)' : undefined, fontSize: 17 }}
                    >
                      <span>{i + 1}. {b.text}</span>
                      <span className="num" style={{ color: 'var(--gold)' }}>{on && g.host ? 'Undo' : b.points}</span>
                    </button>
                  );
                })}
              </div>
              <span style={{ fontSize: 14, color: 'var(--muted)' }}>Scores update right away. Pick the same answer again to undo. Esc or click outside to cancel.</span>
            </div>
          </div>
        );
      })()}
    </>
  );
}

// ---------------- Speed Round ----------------

function SpeedReveal({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const rv = s.reveal!;
  const q = s.question!;
  const t = useTimeline(s.phaseAt, SPEED_REVEAL.done);
  const key = s.phaseAt;
  const ids = engine.activeTeamIds();
  const winner = ids.find((tid) => (rv.points?.[tid] ?? 0) > 0);
  const team: Team | undefined = winner ? engine.teams[winner] : undefined;
  useCue(t, SPEED_REVEAL.slam, useCallback(() => {
    if (winner) { sfx.chord(0, 392, 1.4); sfx.ding(0.1); } else sfx.wrong();
  }, [winner]), key);
  const p = seg(t, SPEED_REVEAL.slam, SPEED_REVEAL.slam + 450);
  return (
    <>
      <p className="display" style={{ position: 'absolute', left: 56, top: 96, width: 1100, margin: 0, fontSize: fitSize(q.prompt, 1100, 3, 34), lineHeight: 1.15, color: 'var(--muted)', ...clampLines(3) }}>{q.prompt}</p>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 270, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, opacity: p > 0 ? 1 : 0, transform: `translateY(${lerp(-40, 0, backOut(p))}px)` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, background: 'var(--panel)', border: `2px solid ${winner ? 'var(--mint)' : 'var(--line)'}`, borderRadius: 24, padding: '20px 34px' }}>
          {winner && <CheckIcon size={44} />}
          <span className="display" style={{ fontSize: 72, lineHeight: 1 }}>{rv.answer}</span>
          {winner && <span className="display num" style={{ fontSize: 48, color: 'var(--mint)' }}>+{rv.points![winner]}</span>}
        </div>
        <span style={{ fontSize: 22, color: team?.color ?? 'var(--muted)', fontWeight: 600 }}>
          {winner ? `Team ${team?.name} · ${rv.notes?.[winner] ?? ''}` : 'Nobody got it'}
        </span>
        {rv.fact && <span style={{ fontSize: 18, color: 'var(--muted)', maxWidth: 900, textAlign: 'center' }}>{rv.fact}</span>}
      </div>
      {winner && <Confetti x={640} y={320} t={t - SPEED_REVEAL.slam} colors={[team?.color ?? '#F0B941', '#F4EFE4', '#F0B941']} />}
      <PointCards engine={engine} t={t} start={SPEED_REVEAL.slam + 200} notesAt={SPEED_REVEAL.slam} highlight={winner ? [winner] : []} />
    </>
  );
}
