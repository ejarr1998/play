import { useEffect, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { db, ensureUser } from '../lib/firebase';
import { keepAwake } from '../lib/device';
import { useRoom } from '../lib/room';
import { cleanCode } from '../player/api';
import { pairRemote, RemotePanel } from './RemotePanel';

type Status =
  | { kind: 'checking' }
  | { kind: 'paired'; code: string; uid: string }
  | { kind: 'problem'; title: string; detail: string };

/** /remote?code=ABCD#k=KEY : the host's phone remote, opened from the QR on the TV. */
export default function RemoteApp() {
  const code = cleanCode(new URLSearchParams(location.search).get('code') ?? '');
  // Read once: the key is wiped from the address bar as soon as it is used.
  const [key] = useState(() => new URLSearchParams(location.hash.slice(1)).get('k'));
  const [status, setStatus] = useState<Status>({ kind: 'checking' });

  useEffect(() => {
    document.title = 'Remote · Operation Play';
    if (!code) {
      setStatus({ kind: 'problem', title: 'No game here', detail: 'On the TV, press Phone remote and scan the code with your phone.' });
      return;
    }
    let live = true;
    let stop = () => {};
    (async () => {
      const { uid } = await ensureUser();
      if (key) {
        try {
          await pairRemote(code, uid, key);
        } catch {
          // Used already (each code works once) or replaced by a newer one. If this phone is
          // already paired, carry on.
        }
        // Keep the key out of the address bar, history and any screenshot.
        history.replaceState(null, '', `/remote?code=${code}`);
      }
      if (!live) return;
      stop = onValue(
        ref(db, `rooms/${code}/remotes/${uid}`),
        (s) => {
          if (s.exists()) setStatus({ kind: 'paired', code, uid });
          else
            setStatus({
              kind: 'problem',
              title: key ? 'That code was already used' : 'Not connected',
              detail: 'Each code works once. On the TV, press Phone remote (or R) for a fresh one, and scan it with this phone.',
            });
        },
        () => setStatus({ kind: 'problem', title: 'Not connected', detail: 'On the TV, press Phone remote (or R) and scan the code with this phone.' }),
      );
    })().catch(() => setStatus({ kind: 'problem', title: 'No connection', detail: 'Check your internet and reload.' }));
    return () => {
      live = false;
      stop();
    };
  }, [code, key]);

  if (status.kind === 'checking') return <Page><span style={{ color: 'var(--muted)' }}>Connecting to the TV…</span></Page>;
  if (status.kind === 'problem') {
    return (
      <Page>
        <span className="display" style={{ fontSize: 30 }}>{status.title}</span>
        <span style={{ color: 'var(--muted)', fontSize: 17, lineHeight: 1.45 }}>{status.detail}</span>
      </Page>
    );
  }
  return <Paired code={status.code} uid={status.uid} />;
}

function Paired({ code, uid }: { code: string; uid: string }) {
  const room = useRoom(code);
  useEffect(() => keepAwake(), []);
  const playing = !!room.players[uid];
  // The TV opened a new room and kept this phone paired: move the remote there.
  const next = room.state?.next?.code;
  useEffect(() => {
    if (next && next !== code) location.replace(`/remote?code=${next}`);
  }, [next, code]);
  return (
    <Page>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.24em', color: 'var(--gold)' }}>HOST REMOTE · {code}</span>
        <a href={`/?code=${code}`} style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>
          {playing ? 'Back to my game' : 'Play on this phone too'}
        </a>
      </div>
      {room.loaded ? <RemotePanel code={code} uid={uid} room={room} /> : <span style={{ color: 'var(--muted)' }}>Loading…</span>}
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: '100%', maxWidth: 520, margin: '0 auto', padding: '20px 20px 32px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      {children}
    </div>
  );
}
