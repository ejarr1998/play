import { useCallback, type ReactNode } from 'react';
import { backOut, easeInOut, lerp, seg, useCue, useTimeline } from '../../lib/anim';
import { HOW_TIMING as H, resolveClimb } from '../../lib/climb';
import { sfx } from '../../lib/sfx';
import type { ClimbChoice } from '../../lib/types';
import type { HostEngine } from '../engine';
import { ChoiceTag, Frame } from './ClimbParts';
import { fmt, TreeWith } from './ClimbTree';

/** The example team's score when it walks in. */
const START = 5000;

const rise = () => {
  sfx.ding();
  for (let i = 0; i < 8; i++) sfx.tone(0.15 + i * 0.08, 440 * Math.pow(2, i / 12), 0.16, 'triangle', 0.09);
};

/**
 * The how-to-play before the first question. One example team gets two right, climbs and misses;
 * then the same moment again, banking instead. Sums come from the real rules and tonight's values.
 */
export function HowTo({ engine }: { engine: HostEngine }) {
  const s = engine.state;
  const [v1, v2, v3] = s.climb!.values as [number, number, number];
  const t = useTimeline(s.phaseAt, H.done);
  const key = s.phaseAt;

  const one = resolveClimb({ safe: START, pot: 0 }, 'climb', true, v1);
  const two = resolveClimb(one, 'climb', true, v2);
  const fell = resolveClimb(two, 'climb', false, v3);
  const banked = resolveClimb(two, 'bank', true, v3);
  const peak = two.safe + two.pot;
  const extra = banked.safe - peak;

  useCue(t, 0, useCallback(() => sfx.whoosh(), []), key);
  useCue(t, H.right1, useCallback(rise, []), key);
  useCue(t, H.right2, useCallback(rise, []), key);
  useCue(t, H.risk, useCallback(() => sfx.pop(), []), key);
  useCue(t, H.third, useCallback(() => sfx.roll(0, 1.6), []), key);
  useCue(t, H.fall, useCallback(() => { sfx.wrong(); sfx.tone(0.1, 760, 0.8, 'triangle', 0.16, 90); sfx.boom(0.85); }, []), key);
  useCue(t, H.rewind, useCallback(() => sfx.tone(0, 160, 0.9, 'triangle', 0.14, 900), []), key);
  useCue(t, H.bank, useCallback(() => { sfx.lock(); sfx.chord(0.1, 392, 1.2); }, []), key);
  useCue(t, H.quarter, useCallback(rise, []), key);
  useCue(t, H.choose, useCallback(() => { sfx.pop(); sfx.pop(0.2); }, []), key);

  const move = (at: number, ms: number) => easeInOut(seg(t, at, at + ms));
  let total = lerp(START, one.safe + one.pot, move(H.right1, 900));
  if (t >= H.right2) total = lerp(one.safe + one.pot, peak, move(H.right2, 900));
  // Falls speed up like a real drop.
  if (t >= H.fall) total = lerp(peak, fell.safe, seg(t, H.fall, H.fall + 850) ** 2);
  if (t >= H.rewind) total = lerp(fell.safe, peak, move(H.rewind, 1000));
  if (t >= H.quarter) total = lerp(peak, banked.safe, move(H.quarter, 900));
  let safe = lerp(START, peak, move(H.bank, 700));
  if (t >= H.quarter) safe = total;

  const beats: { at: number; title: ReactNode; sub: string }[] = [
    { at: 0, title: 'Climb for full points', sub: `Say you walk in with ${fmt(START)}. Every right answer takes you higher.` },
    { at: H.risk, title: <><Num>{fmt(two.pot)}</Num> at risk</>, sub: "The lit string is what you could lose. You haven't banked it yet." },
    { at: H.third, title: 'Climb again and miss?', sub: t < H.fall ? 'Question 3. All of it is on the line…' : `You lose the whole ${fmt(two.pot)} and fall to your last safe branch.` },
    { at: H.rewind, title: 'Now bank instead', sub: t < H.bank ? 'Back to just before question 3…' : `Your branch moves up. ${fmt(two.pot)} is yours for good.` },
    { at: H.answer, title: 'You still answer', sub: t < H.quarter ? 'Banking never sits you out.' : `Right pays a quarter: +${fmt(extra)}, already safe. A miss costs nothing.` },
    { at: H.choose, title: 'Choose every time', sub: "Pick in secret on your phones. The TV shows everyone's choice at once." },
  ];
  const n = beats.findLastIndex((b) => t >= b.at);
  const beat = beats[n]!;
  const end = beats[n + 1]?.at ?? H.done;
  const p = seg(t, beat.at, beat.at + 380);

  const replay = t >= H.rewind;
  const cards: { choice: ClimbChoice | null; result: number | null; at: number; on: boolean }[] = [
    { choice: 'climb', result: t >= H.right1 ? v1 : null, at: H.right1, on: t < H.right2 - 600 },
    { choice: 'climb', result: t >= H.right2 ? v2 : null, at: H.right2, on: t >= H.right2 - 600 && t < H.risk },
    replay
      ? { choice: t >= H.bank ? 'bank' : null, result: t >= H.quarter ? extra : null, at: H.quarter, on: t < H.choose }
      : { choice: t >= H.third ? 'climb' : null, result: t >= H.fall ? -two.pot : null, at: H.fall, on: t >= H.third },
  ];

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <TreeWith
        lo={START}
        hi={peak + v3}
        climbers={[{
          id: 'example', name: 'Example', mark: '★', color: '#F0B941', total, safe,
          shake: t > H.third + 600 && t < H.fall ? Math.sin(t * 0.05) * 4 : 0,
          glow: Math.max(...[H.right1, H.right2, H.bank, H.quarter].map((at) => (t >= at ? 1 - seg(t, at, at + 1600) : 0))),
        }]}
      />
      <Frame>
        <span className="eyebrow" style={{ fontSize: 18, color: 'var(--gold)' }}>How to play</span>
        <div aria-hidden="true" style={{ marginTop: 14, display: 'flex', gap: 8 }}>
          {beats.map((b, i) => (
            <span key={b.at} style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--line)', overflow: 'hidden' }}>
              <span style={{ display: 'block', height: '100%', borderRadius: 3, background: 'var(--gold)', width: `${i < n ? 100 : i > n ? 0 : seg(t, beat.at, end) * 100}%` }} />
            </span>
          ))}
        </div>
        <div style={{ marginTop: 56, height: 230 }}>
          <h1 className="display" style={{ margin: 0, fontSize: 64, lineHeight: 1.02, opacity: seg(t, beat.at, beat.at + 150), transform: `scale(${lerp(1.18, 1, backOut(p))})`, transformOrigin: '0 50%' }}>{beat.title}</h1>
          <p style={{ margin: '18px 0 0', fontSize: 29, lineHeight: 1.32, maxWidth: 600 }}>{beat.sub}</p>
        </div>
        <div style={{ marginTop: 'auto', marginBottom: 36, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
          {cards.map((c, i) => (
            <div key={i} style={{ height: 156, borderRadius: 20, padding: 18, background: 'var(--panel)', outline: `2px solid ${c.on ? 'var(--gold)' : 'transparent'}`, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'flex-start', opacity: c.choice || c.on ? 1 : 0.45, transition: 'opacity 250ms, outline-color 200ms' }}>
              <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--muted)' }}>Question {i + 1}</span>
              {c.choice ? <ChoiceTag choice={c.choice} size={22} /> : <span className="display" style={{ fontSize: 26, color: 'var(--muted)' }}>?</span>}
              <span className="display num" style={{ height: 38, fontSize: 36, lineHeight: 1, color: (c.result ?? 0) < 0 ? 'var(--red)' : 'var(--mint)', transform: `scale(${lerp(1.6, 1, backOut(seg(t, c.at, c.at + 350)))})`, transformOrigin: '0 50%' }}>
                {c.result == null ? '' : c.result < 0 ? `−${fmt(-c.result)}` : `+${fmt(c.result)}`}
              </span>
            </div>
          ))}
        </div>
      </Frame>
    </div>
  );
}

function Num({ children }: { children: ReactNode }) {
  return <span className="num" style={{ color: 'var(--gold)' }}>{children}</span>;
}
