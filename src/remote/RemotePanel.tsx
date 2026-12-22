import { useEffect, useRef, useState } from 'react';
import { push, ref, serverTimestamp, set } from 'firebase/database';
import { MECHANIC_LABEL } from '../lib/bank';
import { db } from '../lib/firebase';
import { standings, useCountdown, useRoomValue, type RoomData } from '../lib/room';
import { TEAM_IDS, type TeamId } from '../lib/types';
import type { RemoteCmd, RemoteView } from '../host/remoteHost';

/** Pairs this phone with the TV using the key from the TV's QR link. */
export async function pairRemote(code: string, uid: string, key: string) {
  await set(ref(db, `rooms/${code}/remotes/${uid}`), key);
}

export function sendRemote(code: string, uid: string, cmd: RemoteCmd, arg?: string) {
  return push(ref(db, `rooms/${code}/remoteCmds`), { cmd, by: uid, at: serverTimestamp(), ...(arg ? { arg } : {}) });
}

/**
 * The host's phone remote: what the TV is on, a big Next button, and the controls that fit the
 * moment (speed-round override, final-answer marks, lobby teams). It never shows anything the
 * players can't already see on the TV, so the host can play on the same phone.
 */
export function RemotePanel({ code, uid, room }: { code: string; uid: string; room: RoomData }) {
  const view = useRoomValue<RemoteView>(code, 'remoteView');
  const s = room.state;
  const [cool, setCool] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [error, setError] = useState(false);
  const [pick, setPick] = useState<{ t: TeamId; gi: number } | null>(null);
  const coolTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (coolTimer.current) clearTimeout(coolTimer.current);
  }, []);
  const left = useCountdown(s && (s.phase === 'question' || s.phase === 'final' || s.phase === 'wager') && !(s.question?.mechanic === 'speed') ? s.deadline : null);

  const send = (cmd: RemoteCmd, arg?: string) => {
    navigator.vibrate?.(15);
    sendRemote(code, uid, cmd, arg).then(
      () => setError(false),
      () => setError(true),
    );
  };
  const next = () => {
    if (cool) return;
    setCool(true);
    coolTimer.current = setTimeout(() => setCool(false), 900);
    send('next');
  };

  if (!s) return null;
  const team = (t: TeamId) => room.teams[t];
  const phaseLine = (() => {
    if (s.climb && s.phase !== 'over' && s.phase !== 'lobby') return `Push Your Luck · ${s.climb.tie ? 'tiebreak' : `${s.climb.step} of ${s.climb.values.length}`}`;
    const r = s.plan[s.round - 1];
    const mech = s.question ? MECHANIC_LABEL[s.question.mechanic] : r ? MECHANIC_LABEL[r.mechanic] : '';
    switch (s.phase) {
      case 'lobby':
        return `Lobby · ${Object.keys(room.players).length} players`;
      case 'intro':
        return `Round ${s.round}: ${mech}`;
      case 'question':
        return `Round ${s.round} · ${mech} · ${s.question?.number} of ${s.question?.of}`;
      case 'reveal':
        return `Answer · ${mech}`;
      case 'standings':
        return `Standings after round ${s.round}`;
      case 'wager':
        return `Final Wager · ${s.finalCategory ?? ''}`;
      case 'final':
        return 'Final question';
      case 'finalReveal':
        return 'Final answers';
      default:
        return 'Game over';
    }
  })();
  const ids = standings(room.teams);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <span className="display" style={{ fontSize: 22, lineHeight: 1.15 }}>{phaseLine}</span>
        {left > 0 && <span className="display num" style={{ fontSize: 22, color: 'var(--gold)' }}>{Math.ceil(left / 1000)}</span>}
      </div>

      {(s.phase === 'question' || s.phase === 'final') && !s.judging && s.question?.mechanic !== 'speed' && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {ids.map(({ team: t }) => {
            const locked = view?.locked?.includes(t);
            return (
              <span key={t} style={{ fontSize: 14, fontWeight: 700, padding: '6px 10px', borderRadius: 999, border: `2px solid ${locked ? team(t)?.color : 'var(--line)'}`, color: locked ? team(t)?.color : 'var(--muted)' }}>
                {team(t)?.name} {locked ? '✓ locked' : '· thinking'}
              </span>
            );
          })}
        </div>
      )}

      {s.phase === 'question' && s.judging && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 15, color: 'var(--muted)' }}>
            Team {team(s.judging)?.name} is picking. If the app judged it wrong, override:
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => send('right')}>Mark right</button>
            <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => send('wrong')}>Mark wrong</button>
          </div>
        </div>
      )}

      {s.phase === 'finalReveal' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 15, color: 'var(--muted)' }}>Tap a team to flip its mark (for a fair answer the app missed).</span>
          {ids.map(({ team: t }) => {
            const ok = view?.marks?.[t];
            return (
              <button
                key={t}
                className="btn btn-ghost"
                onClick={() => send('mark', t)}
                style={{ justifyContent: 'space-between', borderColor: ok ? 'var(--mint)' : 'var(--red)' }}
              >
                <span style={{ color: team(t)?.color }}>{team(t)?.name}</span>
                <span style={{ color: ok ? 'var(--mint)' : 'var(--red)' }}>{ok ? '✓ Right' : '✗ Wrong'}</span>
              </button>
            );
          })}
        </div>
      )}

      {s.phase === 'reveal' && s.question?.mechanic === 'survey' && s.reveal?.board?.every((b) => b.shown) && s.reveal.guesses && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 15, color: 'var(--muted)' }}>A fair answer the board missed? Tap it to count it.</span>
          {ids.map(({ team: t }) =>
            (s.reveal!.guesses![t] ?? []).length ? (
              <div key={t} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: team(t)?.color, minWidth: 70 }}>{team(t)?.name}</span>
                {s.reveal!.guesses![t]!.map((g, gi) => {
                  const hit = g.slot >= 0;
                  const on = pick?.t === t && pick.gi === gi;
                  return (
                    <button
                      key={gi}
                      onClick={() => setPick(on ? null : { t, gi })}
                      style={{
                        fontSize: 14, fontWeight: 600, padding: '8px 10px', borderRadius: 10, minHeight: 40,
                        border: on ? '2px solid var(--gold)' : hit ? '1px solid var(--mint)' : '1px dashed var(--line)',
                        background: hit ? 'rgba(142,221,176,.12)' : 'transparent', color: hit ? 'var(--mint)' : 'var(--text)',
                      }}
                    >
                      {g.text}
                      {g.host ? ' ✓' : ''}
                    </button>
                  );
                })}
              </div>
            ) : null,
          )}
          {pick && s.reveal.guesses[pick.t]?.[pick.gi] && (
            <div style={{ display: 'grid', gap: 6, padding: 10, borderRadius: 14, background: 'var(--panel)' }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>Count “{s.reveal.guesses[pick.t]![pick.gi]!.text}” as:</span>
              {s.reveal.board!.map((b, i) => {
                const g = s.reveal!.guesses![pick.t]![pick.gi]!;
                return (
                  <button
                    key={i}
                    className="btn btn-ghost"
                    style={{ justifyContent: 'space-between', minHeight: 44, borderColor: g.slot === i ? 'var(--mint)' : undefined }}
                    onClick={() => {
                      send('credit', `${TEAM_IDS.indexOf(pick.t)}${pick.gi}${i}`);
                      setPick(null);
                    }}
                  >
                    <span>{i + 1}. {b.text}</span>
                    <span style={{ color: 'var(--gold)' }}>{g.slot === i && g.host ? 'Undo' : b.points}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {s.phase === 'lobby' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="eyebrow" style={{ marginRight: 2 }}>Teams</span>
          {['2', '3', '4'].map((n) => {
            const on = ids.length === Number(n);
            return (
              <button
                key={n}
                aria-pressed={on}
                onClick={() => send('teams', n)}
                style={{ width: 48, height: 48, borderRadius: 12, border: '1px solid var(--line)', fontWeight: 800, background: on ? 'var(--gold)' : 'transparent', color: on ? 'var(--bg)' : 'var(--text)' }}
              >
                {n}
              </button>
            );
          })}
          <button className="btn btn-ghost" style={{ flex: 1, minHeight: 48 }} onClick={() => send('shuffle')}>
            Shuffle
          </button>
        </div>
      )}

      <button
        className="btn btn-primary"
        onClick={next}
        disabled={!view?.next || cool}
        style={{ minHeight: 84, fontSize: 24, borderRadius: 20 }}
      >
        {view?.next ? `${view.next} →` : s.phase === 'lobby' ? 'Need players on 2 teams' : s.judging ? 'Waiting for their pick…' : 'Nothing to do yet'}
      </button>
      {view?.undo && (
        <button className="btn btn-ghost" style={{ borderColor: 'var(--gold)', color: 'var(--gold)' }} onClick={() => send('undo')}>
          Undo: reopen the question
        </button>
      )}
      {error && <span style={{ fontSize: 14, color: 'var(--red)', textAlign: 'center' }}>That didn't reach the TV. Check your connection, or reconnect the remote from the TV.</span>}

      {view && !view.audioOn && (
        <span style={{ fontSize: 14, color: 'var(--gold)' }}>The TV's sound is off. Click anywhere on the TV once to turn it on.</span>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-ghost" style={{ flex: 1 }} aria-pressed={!!view?.muted} onClick={() => send(view?.muted ? 'unmute' : 'mute')}>
          {view?.muted ? 'Unmute TV' : 'Mute TV'}
        </button>
        {s.phase !== 'lobby' &&
          (confirmEnd ? (
            <button
              className="btn"
              style={{ flex: 1, background: 'var(--red)', borderColor: 'var(--red)', color: 'var(--bg)' }}
              onClick={() => {
                setConfirmEnd(false);
                send('end');
              }}
            >
              Yes, end it
            </button>
          ) : (
            <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setConfirmEnd(true)}>
              End game
            </button>
          ))}
      </div>
      {confirmEnd && (
        <button onClick={() => setConfirmEnd(false)} style={{ border: 0, background: 'none', color: 'var(--muted)', fontSize: 14, padding: 8 }}>
          Keep playing
        </button>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, borderTop: '1px solid var(--line-soft)', paddingTop: 10 }}>
        {ids.map(({ team: t, score, rank }) => (
          <div key={t} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15 }}>
            <span style={{ color: team(t)?.color, fontWeight: 700 }}>{rank}. {team(t)?.name}</span>
            <span className="num" style={{ fontWeight: 700 }}>{score.toLocaleString('en-US')}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
