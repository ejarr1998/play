import { useEffect, useState } from 'react';
import { get, ref } from 'firebase/database';
import { db, ensureUser } from '../lib/firebase';
import { keepAwake } from '../lib/device';
import { teamOf, useRoom } from '../lib/room';
import { cleanCode, join, savedName, savedRoom } from './api';
import { JoinForm } from './JoinForm';
import { GameView } from './GameView';

type Status = { kind: 'checking' } | { kind: 'join'; error?: string } | { kind: 'in'; code: string; uid: string };

export default function PlayerApp() {
  const urlCode = cleanCode(new URLSearchParams(location.search).get('code') ?? '');
  const [status, setStatus] = useState<Status>({ kind: 'checking' });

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
        initialCode={urlCode || savedRoom()}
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
  return <InGame code={status.code} uid={status.uid} onLeave={() => setStatus({ kind: 'join' })} />;
}

function InGame({ code, uid, onLeave }: { code: string; uid: string; onLeave: () => void }) {
  const room = useRoom(code);
  useEffect(() => keepAwake(), []);
  const me = room.players[uid];
  const team = teamOf(room.teams, uid);

  // Removed by the host (or the room was reset): back to the join screen.
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (me) setSeen(true);
    else if (seen && room.loaded) onLeave();
  }, [me, seen, room.loaded, onLeave]);

  if (!room.loaded || !room.state) return <Splash />;
  return <GameView code={code} uid={uid} room={room} team={team} />;
}

function Splash() {
  return (
    <div style={{ minHeight: '100%', display: 'grid', placeItems: 'center' }}>
      <span className="display" style={{ fontSize: 28, color: 'var(--gold)', opacity: 0.8 }}>Operation Play</span>
    </div>
  );
}
