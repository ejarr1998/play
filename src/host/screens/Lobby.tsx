import { useEffect, useRef, useState } from 'react';
import { MECHANIC_LABEL } from '../../lib/bank';
import { members } from '../../lib/room';
import { sfx } from '../../lib/sfx';
import type { TeamId } from '../../lib/types';
import type { HostEngine } from '../engine';
import { MECHANIC_COLOR, Qr } from '../ui';

export function Lobby({ engine }: { engine: HostEngine }) {
  const joinUrl = `${location.origin}/?code=${engine.code}`;
  const host = location.host.replace(/^www\./, '');
  const ids = engine.activeTeamIds();
  const playerCount = Object.keys(engine.players).length;
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<TeamId | null>(null);

  // Music in the lobby, a chime for each new arrival.
  const prevCount = useRef(playerCount);
  useEffect(() => {
    sfx.music(true);
    return () => sfx.music(false);
  }, []);
  useEffect(() => {
    if (playerCount > prevCount.current) sfx.join();
    prevCount.current = playerCount;
  }, [playerCount]);

  const plan = engine.state.plan;
  const totalQs = plan.reduce((n, r) => n + r.count, 0) + 1;
  const repeats = plan.some((r) => r.count > engine.available(r.mechanic)) || engine.available('final') === 0;
  const minutes = Math.round(plan.reduce((n, r) => n + r.count * (r.mechanic === 'survey' ? 1.6 : r.mechanic === 'speed' ? 0.6 : 1.1), 0) + 4);

  return (
    <div style={{ position: 'absolute', inset: 0, padding: '36px 56px 84px', display: 'flex', flexDirection: 'column', gap: 22 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
          <span className="display" style={{ fontSize: 30 }}>Operation Play</span>
          <span style={{ fontSize: 15, color: 'var(--muted)' }}>Christmas Trivia · 2026</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, color: 'var(--muted)' }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: playerCount ? 'var(--mint)' : 'var(--dead)' }} />
          {playerCount === 1 ? '1 player joined' : `${playerCount} players joined`}
        </div>
      </header>

      <main style={{ flexGrow: 1, display: 'flex', gap: 40, minHeight: 0 }}>
        <section style={{ width: 320, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ background: '#F4EFE4', borderRadius: 20, padding: 18, alignSelf: 'flex-start' }}>
            <Qr text={joinUrl} size={210} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="eyebrow">Scan, or go to {host}</span>
            <span className="display num" style={{ fontSize: 92, lineHeight: 1, letterSpacing: 8, color: 'var(--gold)' }}>
              {engine.code}
            </span>
          </div>
        </section>

        <section style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h1 className="display" style={{ margin: 0, fontSize: 32 }}>Teams</h1>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 14, color: 'var(--muted)', marginRight: 4 }}>Teams</span>
              {[2, 3, 4].map((n) => (
                <button
                  key={n}
                  onClick={() => void engine.setTeamCount(n)}
                  aria-pressed={ids.length === n}
                  style={{
                    width: 44, height: 44, borderRadius: 12, border: '1px solid var(--line)', fontWeight: 700,
                    background: ids.length === n ? 'var(--gold)' : 'transparent', color: ids.length === n ? 'var(--bg)' : 'var(--text)',
                  }}
                >
                  {n}
                </button>
              ))}
              <button className="btn" style={{ minHeight: 44, height: 44, fontSize: 15, padding: '0 16px' }} onClick={() => void engine.shuffleTeams()}>
                Shuffle
              </button>
            </div>
          </div>

          <div style={{ flexGrow: 1, display: 'grid', gridTemplateColumns: `repeat(${Math.max(ids.length, 1)}, minmax(0, 1fr))`, gap: 14, minHeight: 0 }}>
            {ids.map((t) => {
              const team = engine.teams[t]!;
              const list = members(team, engine.players);
              return (
                <div
                  key={t}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOver(t);
                  }}
                  onDragLeave={() => setOver((o) => (o === t ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (drag) void engine.movePlayer(drag, t);
                    setDrag(null);
                    setOver(null);
                  }}
                  style={{
                    background: over === t ? 'var(--panel-2)' : 'var(--panel)', borderRadius: 18, padding: 16,
                    display: 'flex', flexDirection: 'column', gap: 8, borderTop: `4px solid ${team.color}`, minHeight: 0, overflow: 'hidden',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <TeamTitle engine={engine} t={t} />
                    <span style={{ fontSize: 13, color: 'var(--muted)' }}>{list.length}</span>
                  </div>
                  {list.length === 0 && <span style={{ fontSize: 14, color: 'var(--faint)', padding: '8px 0' }}>Waiting for players…</span>}
                  {list.map((p) => (
                    <div
                      key={p.uid}
                      draggable
                      onDragStart={() => setDrag(p.uid)}
                      onDragEnd={() => setDrag(null)}
                      className="pop"
                      style={{
                        display: 'flex', alignItems: 'center', gap: 8, padding: '8px 8px 8px 12px', background: 'var(--panel-2)', borderRadius: 12,
                        fontSize: 16, fontWeight: 500, cursor: 'grab', opacity: p.online === false ? 0.45 : drag === p.uid ? 0.5 : 1,
                      }}
                    >
                      <span style={{ flexGrow: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                      {p.captain ? (
                        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, color: 'var(--bg)', background: team.color, borderRadius: 6, padding: '3px 7px' }}>CAPTAIN</span>
                      ) : (
                        <button
                          onClick={() => void engine.setCaptain(p.uid)}
                          title="Make captain"
                          style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, color: 'var(--muted)', background: 'transparent', border: '1px solid var(--line)', borderRadius: 6, padding: '3px 7px' }}
                        >
                          MAKE CAPTAIN
                        </button>
                      )}
                      <button
                        onClick={() => void engine.kick(p.uid)}
                        aria-label={`Remove ${p.name}`}
                        style={{ width: 26, height: 26, borderRadius: 8, border: 0, background: 'transparent', color: 'var(--faint)', fontSize: 16, lineHeight: 1 }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--faint)' }}>
            Drag a name to move a player. New players join the smallest team. Dimmed names have lost connection.
          </p>
        </section>
      </main>

      <footer style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {plan.map((r, i) => {
          const have = engine.available(r.mechanic);
          const short = r.count > have;
          return (
            <div key={r.mechanic} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--panel)', borderRadius: 14, padding: '6px 8px 6px 14px', borderLeft: `4px solid ${MECHANIC_COLOR[r.mechanic]}` }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>
                {MECHANIC_LABEL[r.mechanic]}
                {r.multiplier > 1 ? ` ×${r.multiplier}` : ''}
              </span>
              <button aria-label={`Fewer ${MECHANIC_LABEL[r.mechanic]} questions`} onClick={() => void engine.setRoundCount(i, r.count - 1)} style={stepBtn}>−</button>
              <span className="num" style={{ width: 22, textAlign: 'center', fontWeight: 800, color: short ? 'var(--red)' : 'var(--text)' }} title={short ? `Only ${have} new; the rest repeat from the oldest games` : undefined}>
                {r.count}
              </span>
              <button aria-label={`More ${MECHANIC_LABEL[r.mechanic]} questions`} onClick={() => void engine.setRoundCount(i, r.count + 1)} style={stepBtn}>+</button>
            </div>
          );
        })}
        <span style={{ fontSize: 14, color: 'var(--muted)', marginLeft: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span>+ Final Wager · {totalQs} questions · about {minutes} min</span>
          {repeats && (
            <span style={{ color: 'var(--gold)' }}>
              Some questions will repeat from earlier games.{' '}
              <button onClick={() => engine.resetHistory()} style={{ border: 0, background: 'none', padding: 0, color: 'var(--gold)', textDecoration: 'underline', fontSize: 14 }}>
                Forget played questions
              </button>
            </span>
          )}
        </span>
        <span style={{ flexGrow: 1 }} />
        <button className="btn btn-primary" style={{ height: 56, fontSize: 18, padding: '0 30px' }} disabled={!engine.canStart()} onClick={() => void engine.start()}>
          {engine.canStart() ? 'Start game' : 'Need 2 teams with players'}
        </button>
      </footer>
    </div>
  );
}

const stepBtn = {
  width: 30, height: 30, borderRadius: 8, border: '1px solid var(--line)', background: 'transparent', fontSize: 16, fontWeight: 700, lineHeight: 1,
} as const;

function TeamTitle({ engine, t }: { engine: HostEngine; t: TeamId }) {
  const team = engine.teams[t]!;
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(team.name);
  if (editing) {
    return (
      <input
        autoFocus
        value={val}
        maxLength={20}
        aria-label="Team name"
        onChange={(e) => setVal(e.target.value)}
        onBlur={() => {
          setEditing(false);
          void engine.renameTeam(t, val);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setVal(team.name);
            setEditing(false);
          }
        }}
        style={{ background: 'var(--panel-2)', border: '1px solid var(--line)', borderRadius: 8, padding: '2px 8px', fontWeight: 800, fontSize: 20, color: team.color, width: '100%' }}
      />
    );
  }
  return (
    <button
      onClick={() => {
        setVal(team.name);
        setEditing(true);
      }}
      title="Rename team"
      className="display"
      style={{ background: 'none', border: 0, padding: 0, fontSize: 22, color: team.color, textAlign: 'left' }}
    >
      Team {team.name}
    </button>
  );
}

