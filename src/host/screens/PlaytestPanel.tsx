import { useState } from 'react';
import { PLAYTEST_STARTS, type PlaytestStart } from '../climb';
import type { HostEngine } from '../engine';

/** Lobby settings for the Push Your Luck playtest, in place of the round list. */
export function PlaytestPanel({ engine, right, width }: { engine: HostEngine; right: number; width: number }) {
  const [start, setStart] = useState<PlaytestStart>(engine.climb.start);
  const teams = engine.activeTeamIds().length;
  const pill = (on: boolean) => ({
    minWidth: 40, height: 40, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,.2)', fontWeight: 800, fontSize: 15, whiteSpace: 'nowrap',
    background: on ? 'var(--gold)' : 'transparent', color: on ? 'var(--bg)' : 'var(--text)',
  }) as const;
  const label = { fontSize: 13, fontWeight: 700, letterSpacing: 1.5, color: 'rgba(247,243,234,.7)', width: 92 } as const;
  return (
    <div className="frost enter" style={{ position: 'absolute', right, bottom: 84, width, borderRadius: 20, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={label}>TEAMS</span>
        {[2, 3, 4].map((k) => (
          <button key={k} aria-pressed={teams === k} aria-label={`${k} teams`} onClick={() => void engine.setTeamCount(k)} style={pill(teams === k)}>{k}</button>
        ))}
        <span style={{ flexGrow: 1 }} />
        <button className="btn btn-primary" style={{ height: 50, minHeight: 50, fontSize: 18, padding: '0 22px' }} disabled={!engine.canStart()} onClick={() => void engine.start()}>
          Start the round
        </button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={label}>COMING IN</span>
        {(Object.keys(PLAYTEST_STARTS) as PlaytestStart[]).map((k) => (
          <button
            key={k}
            aria-pressed={start === k}
            onClick={() => {
              engine.climb.start = k;
              setStart(k);
            }}
            style={pill(start === k)}
          >
            {PLAYTEST_STARTS[k].label}
          </button>
        ))}
      </div>
      <span style={{ fontSize: 14, color: 'rgba(247,243,234,.7)' }}>Robots play any team without a person on it. Drag names to put people together.</span>
    </div>
  );
}
