import { useState } from 'react';
import { haptics } from '../lib/device';
import { useRoomValue } from '../lib/room';
import { maxWager } from '../lib/scoring';
import { wager } from './api';
import type { Ctx } from './GameView';

const fmt = (n: number) => n.toLocaleString('en-US');

/** Final Wager: the captain bets up to their score (or 500 if they have less) before seeing the question. */
export function WagerPhone({ ctx }: { ctx: Ctx }) {
  const s = ctx.room.state!;
  const score = ctx.team.score ?? 0;
  const max = maxWager(score);
  const placed = useRoomValue<number>(ctx.code, `wagers/${ctx.teamId}`);
  const [amount, setAmount] = useState(() => Math.round(max / 2 / 50) * 50);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const lock = async () => {
    setBusy(true);
    setErr('');
    haptics.lock();
    try {
      await wager(ctx.code, ctx.teamId, Math.min(max, Math.max(0, amount)));
    } catch {
      setErr('Too late, the wagers are in.');
    }
    setBusy(false);
  };

  const head = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'center' }}>
      <span className="eyebrow">Final Wager · category</span>
      <span className="display" style={{ fontSize: 38, lineHeight: 1.05, color: 'var(--gold)' }}>{s.finalCategory}</span>
      <span style={{ color: 'var(--muted)', fontSize: 15 }}>Right: win your wager. Wrong: lose it.</span>
    </div>
  );

  if (placed != null) {
    return (
      <Wrap>
        {head}
        <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <span className="eyebrow">{ctx.captain ? 'You wagered' : `${ctx.captainName} wagered`}</span>
          <span className="display num pop" style={{ fontSize: 72, lineHeight: 1, color: ctx.team.color }}>{fmt(placed)}</span>
          <span style={{ color: 'var(--muted)' }}>Waiting for the other teams…</span>
        </div>
      </Wrap>
    );
  }

  if (!ctx.captain) {
    return (
      <Wrap>
        {head}
        <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, textAlign: 'center' }}>
          <span className="display" style={{ fontSize: 26 }}>{ctx.captainName} is deciding</span>
          <span style={{ color: 'var(--muted)', maxWidth: 300 }}>Your team can bet up to {fmt(max)}. Tell them how confident you are.</span>
        </div>
      </Wrap>
    );
  }

  const chips = Array.from(new Set([0, Math.round(max / 4), Math.round(max / 2), max])).filter((n) => n <= max);
  return (
    <Wrap>
      {head}
      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ textAlign: 'center' }}>
          <span className="display num" style={{ fontSize: 72, lineHeight: 1, color: ctx.team.color }}>{fmt(amount)}</span>
          <div style={{ fontSize: 14, color: 'var(--muted)', marginTop: 4 }}>
            of {fmt(max)} max{score < 500 ? ' (everyone can bet 500)' : ''}
          </div>
        </div>
        <label htmlFor="wager" className="sr-only">Wager amount</label>
        <input
          id="wager"
          type="range"
          min={0}
          max={max}
          step={max >= 1000 ? 50 : 10}
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
          style={{ width: '100%', accentColor: ctx.team.color, height: 36 }}
        />
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${chips.length}, 1fr)`, gap: 8 }}>
          {chips.map((c) => (
            <button
              key={c}
              className="btn"
              onClick={() => {
                haptics.tap();
                setAmount(c);
              }}
              style={{ padding: 0, minHeight: 48, fontSize: 15, borderColor: amount === c ? ctx.team.color : 'var(--line)', color: amount === c ? ctx.team.color : 'var(--text)' }}
            >
              {c === max ? 'All in' : c === 0 ? 'None' : fmt(c)}
            </button>
          ))}
        </div>
        <button className="btn btn-primary" style={{ height: 60, fontSize: 18, background: ctx.team.color, borderColor: ctx.team.color }} disabled={busy} onClick={lock}>
          Lock wager
        </button>
        {err ? (
          <span style={{ textAlign: 'center', color: 'var(--red)', fontSize: 14 }}>{err}</span>
        ) : (
          <span style={{ textAlign: 'center', color: 'var(--faint)', fontSize: 13 }}>No wager by the buzzer counts as 0.</span>
        )}
      </div>
    </Wrap>
  );
}

function Wrap({ children }: { children: React.ReactNode }) {
  return <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 16, padding: '16px 20px 24px' }}>{children}</div>;
}
