import { useEffect, useRef, useState } from 'react';
import { finaleLabel, MECHANIC_LABEL } from '../../lib/bank';
import { CLIMB_STEPS } from '../../lib/climb';
import { members } from '../../lib/room';
import { sfx } from '../../lib/sfx';
import type { TeamId } from '../../lib/types';
import type { HostEngine } from '../engine';
import { TvScene } from '../TvScene';
import { PlaytestPanel } from './PlaytestPanel';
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
  const packs = engine.packs();
  const many = packs.length > 4;
  const climbs = engine.state.finale === 'climb';
  const totalQs = plan.reduce((n, r) => n + r.count, 0) + (climbs ? CLIMB_STEPS : 1);
  const repeats = plan.some((r) => r.count > engine.available(r.mechanic)) || (!climbs && engine.available('final') === 0);
  const minutes = Math.round(plan.reduce((n, r) => n + r.count * (r.mechanic === 'survey' ? 1.6 : r.mechanic === 'speed' ? 0.6 : 1.1), 0) + (climbs ? 9 : 4));

  const short: Record<string, string> = { closest: 'Closest', ranked: 'Ranked', speed: 'Speed', survey: 'Survey' };
  const colW = Math.floor((RIGHT_W - GAP * (Math.max(ids.length, 1) - 1)) / Math.max(ids.length, 1));

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <TvScene treeX={TREE_X} />
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(4,8,12,.6) 0%, rgba(4,8,12,0) 42%, rgba(4,8,12,0) 55%, rgba(4,8,12,.35) 100%)' }} />

      {/* Title */}
      <div className="enter" style={{ position: 'absolute', left: 56, top: 44, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: '.28em', color: engine.practice ? 'var(--mint)' : 'rgba(247,243,234,.85)' }}>{engine.practice ? 'PRACTICE GAME' : 'CHRISTMAS TRIVIA · 2026'}</span>
        <h1 className="display" style={{ margin: 0, fontSize: 92, lineHeight: 0.9, color: 'var(--gold)', textShadow: '0 0 40px rgba(240,185,65,.5), 0 3px 0 rgba(0,0,0,.35)' }}>
          Operation
          <br />
          Play
        </h1>
      </div>

      {/* Which pack of questions to play. More than four go on two rows. */}
      {packs.length > 0 && (
        <div className="frost enter" role="group" aria-label="Question pack" style={{ position: 'absolute', left: 48, bottom: 298, width: 462, display: 'grid', gridTemplateColumns: `repeat(${packs.length > 4 ? Math.ceil(packs.length / 2) : packs.length}, 1fr)`, gap: many ? 8 : 10, padding: 12, borderRadius: 20, animationDelay: '60ms' }}>
          {packs.map(({ n, played }) => {
            const on = engine.priv.pack === n;
            return (
              <button
                key={n}
                onClick={() => void engine.setPack(n)}
                aria-pressed={on}
                style={{
                  height: many ? 54 : 64, borderRadius: 12, border: '1px solid rgba(255,255,255,.2)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
                  background: on ? (engine.practice ? 'var(--mint)' : 'var(--gold)') : 'rgba(255,255,255,.06)', color: on ? 'var(--bg)' : 'var(--text)',
                }}
              >
                <span className="display" style={{ fontSize: many ? 21 : 24, lineHeight: 1 }}>Pack {n}</span>
                <span style={{ fontSize: 14, fontWeight: 600, opacity: 0.8 }}>{played ? 'Played' : 'New'}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Join card */}
      <div className="frost enter" style={{ position: 'absolute', left: 48, bottom: 84, display: 'flex', alignItems: 'center', gap: 20, padding: '14px 24px 14px 14px', borderRadius: 22, animationDelay: '120ms' }}>
        <div style={{ background: '#F4EFE4', borderRadius: 12, padding: 10, lineHeight: 0 }}>
          <Qr text={joinUrl} size={148} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="display" style={{ fontSize: 32, lineHeight: 1 }}>Scan to join</span>
          <span style={{ fontSize: 15, color: 'rgba(247,243,234,.8)' }}>or go to {host} with code</span>
          <span className="display num" style={{ fontSize: 54, lineHeight: 1, letterSpacing: 6, color: 'var(--gold)', textShadow: '0 0 24px rgba(240,185,65,.35)' }}>{engine.code}</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 600, color: playerCount ? 'var(--mint)' : 'rgba(247,243,234,.7)' }}>
            <span className={playerCount ? undefined : 'sc-pulse'} style={{ width: 8, height: 8, borderRadius: '50%', background: 'currentColor' }} />
            {playerCount === 0 ? 'Waiting for players' : playerCount === 1 ? '1 player in' : `${playerCount} players in`}
          </span>
        </div>
      </div>

      {/* Teams: an ornament hanging from the top of the screen above each roster */}
      <div style={{ position: 'absolute', right: RIGHT, top: 0, width: RIGHT_W, display: 'flex', gap: GAP }}>
        {ids.map((t, i) => {
          const team = engine.teams[t]!;
          const list = members(team, engine.players);
          const n = list.length;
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
              style={{ width: colW, display: 'flex', flexDirection: 'column', alignItems: 'center' }}
            >
              <Ornament color={team.color} n={n} string={STRINGS[i % STRINGS.length]!} delay={i * 0.9} />
              <div
                className="frost"
                style={{
                  marginTop: 10, width: '100%', height: CARD_H, borderRadius: 18, padding: '12px 10px 10px', display: 'flex', flexDirection: 'column', gap: 4,
                  borderTop: `3px solid ${team.color}`, background: over === t ? 'rgba(30,44,40,.85)' : undefined, overflow: 'hidden',
                }}
              >
                <TeamTitle engine={engine} t={t} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, overflowY: 'auto', minHeight: 0 }}>
                  {n === 0 && <span style={{ fontSize: 14, color: 'rgba(247,243,234,.55)', padding: '6px 4px' }}>{engine.playtest || (engine.practice && playerCount > 0) ? 'A robot will play' : 'Waiting for players…'}</span>}
                  {list.map((p) => (
                    <div
                      key={p.uid}
                      draggable
                      onDragStart={() => setDrag(p.uid)}
                      onDragEnd={() => setDrag(null)}
                      className="pop roster-row"
                      title={p.online === false ? `${p.name} has lost connection` : 'Drag to move to another team'}
                      style={{
                        position: 'relative', display: 'flex', alignItems: 'center', gap: 4, minHeight: 32, padding: '0 4px 0 6px', borderRadius: 10, fontSize: 16, fontWeight: 600,
                        cursor: 'grab', opacity: p.online === false ? 0.45 : drag === p.uid ? 0.5 : 1, background: p.captain ? `${team.color}22` : 'transparent',
                      }}
                    >
                      <span style={{ flexGrow: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                      {p.captain && (
                        <span title="Captain" aria-label="Captain" style={{ display: 'grid', placeItems: 'center', width: 22, height: 26, color: team.color, flexShrink: 0 }}>
                          <Crown />
                        </span>
                      )}
                      <span className="roster-act" style={{ position: 'absolute', right: 0, top: 0, bottom: 0, display: 'flex', alignItems: 'center', gap: 2, padding: '0 2px 0 18px', borderRadius: 10, background: 'linear-gradient(90deg, rgba(12,20,24,0), rgba(12,20,24,.96) 16px)' }}>
                        {!p.captain && (
                          <button onClick={() => void engine.setCaptain(p.uid)} title="Make captain" aria-label={`Make ${p.name} captain`} style={iconBtn}>
                            <Crown />
                          </button>
                        )}
                        <button onClick={() => void engine.kick(p.uid)} title="Remove player" aria-label={`Remove ${p.name}`} style={{ ...iconBtn, fontSize: 18 }}>
                          ×
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Host settings */}
      {engine.playtest ? <PlaytestPanel engine={engine} right={RIGHT} width={RIGHT_W} /> : (
      <div className="frost enter" style={{ position: 'absolute', right: RIGHT, bottom: 84, width: RIGHT_W, borderRadius: 20, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10, animationDelay: '200ms' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: 1.5, color: 'rgba(247,243,234,.7)', marginRight: 4 }}>TEAMS</span>
          {[2, 3, 4].map((k) => (
            <button
              key={k}
              onClick={() => void engine.setTeamCount(k)}
              aria-pressed={ids.length === k}
              aria-label={`${k} teams`}
              style={{
                width: 38, height: 38, borderRadius: 10, border: '1px solid rgba(255,255,255,.2)', fontWeight: 800, fontSize: 16,
                background: ids.length === k ? 'var(--gold)' : 'transparent', color: ids.length === k ? 'var(--bg)' : 'var(--text)',
              }}
            >
              {k}
            </button>
          ))}
          <button className="btn btn-ghost" style={{ minHeight: 38, height: 38, fontSize: 14, padding: '0 14px', marginLeft: 4 }} onClick={() => void engine.shuffleTeams()}>
            Shuffle
          </button>
          <span style={{ flexGrow: 1 }} />
          <button className="btn btn-primary" style={{ height: 50, minHeight: 50, fontSize: engine.canStart() ? 18 : 15, padding: '0 22px', whiteSpace: 'nowrap' }} disabled={!engine.canStart()} onClick={() => void engine.start()}>
            {engine.canStart() ? 'Start game' : engine.practice ? 'Join on your phone first' : 'Need players on 2 teams'}
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {plan.map((r, i) => {
            const have = engine.available(r.mechanic);
            const few = r.count > have;
            const label = MECHANIC_LABEL[r.mechanic];
            return (
              <div key={r.mechanic} style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '4px 6px 4px 10px', borderRadius: 12, background: 'rgba(255,255,255,.06)', borderLeft: `3px solid ${MECHANIC_COLOR[r.mechanic]}` }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'rgba(247,243,234,.8)', whiteSpace: 'nowrap' }}>
                  {short[r.mechanic] ?? label}
                  {r.multiplier > 1 ? ` ×${r.multiplier}` : ''}
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <button aria-label={`Fewer ${label} questions`} onClick={() => void engine.setRoundCount(i, r.count - 1)} style={stepBtn}>−</button>
                  <span className="num" style={{ width: 24, textAlign: 'center', fontWeight: 800, fontSize: 16, color: few ? 'var(--red)' : 'var(--text)' }} title={few ? `Only ${have} new; the rest repeat from the oldest games` : undefined}>
                    {r.count}
                  </span>
                  <button aria-label={`More ${label} questions`} onClick={() => void engine.setRoundCount(i, r.count + 1)} style={stepBtn}>+</button>
                </span>
              </div>
            );
          })}
          <span style={{ fontSize: 13, color: 'rgba(247,243,234,.75)', marginLeft: 6, lineHeight: 1.35, whiteSpace: 'nowrap' }}>
            + {finaleLabel(engine.state.finale)}
            <br />
            {totalQs} questions · {minutes} min
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, color: 'rgba(247,243,234,.6)', whiteSpace: 'nowrap' }}>
          <span>{engine.practice ? 'Robots play any team without a person on it' : 'Point at a name to crown or remove · drag to move'}</span>
          {repeats && (
            <span style={{ color: 'var(--gold)' }}>
              Some will repeat.{' '}
              <button onClick={() => engine.resetHistory()} style={{ border: 0, background: 'none', padding: 0, color: 'var(--gold)', textDecoration: 'underline', fontSize: 13 }}>
                Forget played questions
              </button>
            </span>
          )}
        </div>
      </div>
      )}
    </div>
  );
}

const TREE_X = 556;
const RIGHT = 32;
const RIGHT_W = 588;
const GAP = 12;
const STRINGS = [26, 52, 38, 60];
const CARD_H = 300;

const stepBtn = {
  width: 26, height: 26, borderRadius: 8, border: '1px solid rgba(255,255,255,.2)', background: 'transparent', fontSize: 15, fontWeight: 700, lineHeight: 1, padding: 0,
} as const;

const iconBtn = {
  display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: 8, border: 0, background: 'transparent', color: 'rgba(247,243,234,.85)', padding: 0, lineHeight: 1,
} as const;

function Crown() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z" fill="currentColor" />
    </svg>
  );
}

/** A glass bauble on a string, swaying, with the team's player count on it. */
function Ornament({ color, n, string, delay }: { color: string; n: number; string: number; delay: number }) {
  return (
    <div className="sc-sway" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', animationDelay: `-${delay}s`, height: Math.max(...STRINGS) + 10 + 74 }}>
      <div style={{ width: 2, height: string, background: 'rgba(247,243,234,.55)' }} />
      <div style={{ width: 18, height: 10, background: '#C9A24A', borderRadius: 3 }} />
      <div
        key={n}
        className="pop"
        style={{
          width: 74, height: 74, borderRadius: '50%', display: 'grid', placeItems: 'center',
          background: `radial-gradient(circle at 35% 30%, #FFFFFF 0%, ${color} 22%, ${color} 60%, rgba(0,0,0,.35) 100%)`,
          boxShadow: `0 0 36px ${color}88`,
        }}
      >
        <span className="display num" style={{ fontSize: 30, color: '#0A0F14' }}>{n}</span>
      </div>
    </div>
  );
}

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
        style={{ background: 'rgba(0,0,0,.4)', border: '1px solid rgba(255,255,255,.25)', borderRadius: 8, padding: '2px 6px', fontWeight: 800, fontSize: 20, color: team.color, width: '100%', flexShrink: 0 }}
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
      style={{
        background: 'none', border: 0, padding: '0 4px 4px', fontSize: 22, color: team.color, textAlign: 'left', flexShrink: 0,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textShadow: '0 2px 8px rgba(0,0,0,.6)',
      }}
    >
      {team.name}
    </button>
  );
}

