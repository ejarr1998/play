import { useEffect, useState } from 'react';
import { get, ref } from 'firebase/database';
import { db, ensureUser, serverNow } from '../lib/firebase';
import { keepAwake } from '../lib/device';
import { teamOf, useRoom, useRoomValue } from '../lib/room';
import { RemotePanel } from '../remote/RemotePanel';
import { cleanCode, join, leave, savedName, savedRoom } from './api';
import { JoinForm } from './JoinForm';
import { GameView } from './GameView';

/** Phones left on the final screen follow the host to a new room, unless it opened long ago. */
const FOLLOW_MS = 30 * 60_000;

type Status = { kind: 'checking' } | { kind: 'join'; error?: string } | { kind: 'in'; code: string; uid: string };

export default function PlayerApp() {
  const urlCode = cleanCode(new URLSearchParams(location.search).get('code') ?? '');
  const [status, setStatus] = useState<Status>({ kind: 'checking' });
  /** The room this phone just left, so changing your mind doesn't mean typing it again. */
  const [left, setLeft] = useState('');

  // Rejoin automatically if this phone was already in this room (locked screen, reload, lost tab).
  useEffect(() => {
    const code = urlCode || savedRoom();
    if (!code) {
      setStatus({ kind: 'join' });
      return;
    }
    let live = true;
    (async () => {
      try {
        const user = await ensureUser();
        const me = await get(ref(db, `rooms/${code}/players/${user.uid}`));
        if (!live) return;
        if (me.exists()) {
          await join(code, me.val().name ?? savedName());
          setStatus({ kind: 'in', code, uid: user.uid });
        } else setStatus({ kind: 'join' });
      } catch {
        if (live) setStatus({ kind: 'join' });
      }
    })();
    return () => {
      live = false;
    };
  }, [urlCode]);

  useEffect(() => {
    document.title = 'Operation Play';
  }, []);

  if (status.kind === 'checking') return <Splash />;
  if (status.kind === 'join') {
    return (
      <JoinForm
        initialCode={urlCode || savedRoom() || left}
        initialName={savedName()}
        error={status.error}
        onJoin={async (code, name) => {
          try {
            const r = await join(code, name);
            history.replaceState(null, '', `/?code=${r.code}`);
            setStatus({ kind: 'in', code: r.code, uid: r.uid });
          } catch (e) {
            setStatus({ kind: 'join', error: e instanceof Error ? e.message : 'Could not join.' });
          }
        }}
      />
    );
  }
  return (
    <InGame
      key={status.code}
      code={status.code}
      uid={status.uid}
      onRemoved={() => setStatus({ kind: 'join' })}
      onLeave={() => {
        void leave(status.code).catch(() => {});
        history.replaceState(null, '', '/');
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        setLeft(status.code);
        setStatus({ kind: 'join' });
      }}
      onFollow={async (next) => {
        const r = await join(next, savedName());
        history.replaceState(null, '', `/?code=${r.code}`);
        setStatus({ kind: 'in', code: r.code, uid: r.uid });
      }}
    />
  );
}

function InGame({ code, uid, onRemoved, onLeave, onFollow }: { code: string; uid: string; onRemoved: () => void; onLeave: () => void; onFollow: (code: string) => Promise<void> }) {
  const room = useRoom(code);
  useEffect(() => keepAwake(), []);
  const me = room.players[uid];
  const team = teamOf(room.teams, uid);

  // Removed by the host (or the room was reset): back to the join screen.
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (me) setSeen(true);
    else if (seen && room.loaded) onRemoved();
  }, [me, seen, room.loaded, onRemoved]);

  // The host opened a new room: go there too.
  const next = room.state?.next;
  useEffect(() => {
    if (next && next.code !== code && serverNow() - next.at < FOLLOW_MS) onFollow(next.code).catch(() => {}); // that room is gone: stay here
  }, [next?.code, next?.at, code]); // eslint-disable-line react-hooks/exhaustive-deps

  // The host can run the TV from this phone too (paired from the TV's Phone remote QR).
  const isRemote = useRoomValue<string>(code, `remotes/${uid}`) != null;
  const [sheet, setSheet] = useState(false);

  if (!room.loaded || !room.state) return <Splash />;
  const hostButton = isRemote ? (
    <button
      onClick={() => setSheet(true)}
      style={{ height: 32, padding: '0 12px', borderRadius: 999, border: 0, background: 'var(--gold)', color: 'var(--bg)', fontSize: 13, fontWeight: 800, letterSpacing: 1 }}
    >
      HOST
    </button>
  ) : undefined;
  return (
    <>
      <GameView code={code} uid={uid} room={room} team={team} hostButton={hostButton} onLeave={onLeave} />
      {sheet && isRemote && (
        <div role="dialog" aria-label="Host remote" onClick={() => setSheet(false)} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'flex-end' }}>
          <div
            className="enter"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 520, margin: '0 auto', maxHeight: '92dvh', overflowY: 'auto', background: 'var(--bg)', borderRadius: '24px 24px 0 0', borderTop: '3px solid var(--gold)', padding: '16px 20px calc(20px + env(safe-area-inset-bottom))' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.24em', color: 'var(--gold)' }}>HOST REMOTE</span>
              <button onClick={() => setSheet(false)} style={{ minHeight: 44, padding: '0 4px', border: 0, background: 'none', fontWeight: 700 }}>
                Back to my game
              </button>
            </div>
            <RemotePanel code={code} uid={uid} room={room} />
          </div>
        </div>
      )}
    </>
  );
}

function Splash() {
  return (
    <div style={{ minHeight: '100%', display: 'grid', placeItems: 'center' }}>
      <span className="display" style={{ fontSize: 28, color: 'var(--gold)', opacity: 0.8 }}>Operation Play</span>
    </div>
  );
}
