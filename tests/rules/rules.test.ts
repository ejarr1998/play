// Runs against the Firebase emulators: npm run test:rules
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectDatabaseEmulator, get, getDatabase, push, ref, serverTimestamp, set, update, type Database } from 'firebase/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const NS = 'play-f6b40-default-rtdb';
const apps: FirebaseApp[] = [];

async function client(name: string): Promise<{ db: Database; uid: string }> {
  const app = initializeApp({ apiKey: 'fake', projectId: 'play-f6b40', databaseURL: `http://127.0.0.1:9000?ns=${NS}` }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getDatabase(app);
  connectDatabaseEmulator(db, '127.0.0.1', 9000);
  const { user } = await signInAnonymously(auth);
  return { db, uid: user.uid };
}

const ok = (p: Promise<unknown>) => expect(p).resolves.not.toThrow();
const denied = (p: Promise<unknown>) => expect(p).rejects.toThrow(/permission/i);

let host: Awaited<ReturnType<typeof client>>;
let cap: Awaited<ReturnType<typeof client>>; // captain of t0
let mate: Awaited<ReturnType<typeof client>>; // t0 teammate
let rival: Awaited<ReturnType<typeof client>>; // captain of t1
// A fresh room code each run, so re-running against a long-lived emulator still works.
const R = Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');

beforeAll(async () => {
  [host, cap, mate, rival] = await Promise.all([client('host'), client('cap'), client('mate'), client('rival')]);
  await set(ref(host.db, `rooms/${R}/meta`), { hostUid: host.uid, createdAt: Date.now() });
  await update(ref(host.db, `rooms/${R}`), {
    teams: {
      t0: { name: 'A', color: '#fff', captain: cap.uid, score: 100, members: { [cap.uid]: true, [mate.uid]: true } },
      t1: { name: 'B', color: '#000', captain: rival.uid, score: 0, members: { [rival.uid]: true } },
    },
    state: { phase: 'question', round: 1, rounds: 8, deadline: Date.now() + 60_000, question: { key: 'q1', mechanic: 'speed' } },
  });
});

afterAll(async () => {
  await Promise.all(apps.map((a) => deleteApp(a)));
});

describe('rooms', () => {
  it('cannot be taken over while live', () => denied(set(ref(cap.db, `rooms/${R}/meta`), { hostUid: cap.uid, createdAt: Date.now() })));
  it('rejects bad codes', () => denied(set(ref(cap.db, `rooms/abc1/meta`), { hostUid: cap.uid, createdAt: Date.now() })));
  it('only the host writes state and teams', async () => {
    await denied(set(ref(cap.db, `rooms/${R}/state/phase`), 'over'));
    await denied(set(ref(cap.db, `rooms/${R}/teams/t0/score`), 99999));
  });
  it('host can reset the whole room in one write; players cannot', async () => {
    const other = R.split('').reverse().join('') === R ? 'ZZZZ' : R.split('').reverse().join('');
    await ok(set(ref(host.db, `rooms/${other}/meta`), { hostUid: host.uid, createdAt: Date.now() }));
    await ok(update(ref(host.db, `rooms/${other}`), { state: { phase: 'lobby' }, teams: null, players: null, suggestions: null, answers: null, buzzes: null, wagers: null, choices: null }));
    await denied(update(ref(cap.db, `rooms/${other}`), { answers: null }));
  });
  it('keeps host notes private', async () => {
    await ok(set(ref(host.db, `rooms/${R}/host/secret`), 'answer'));
    await denied(get(ref(cap.db, `rooms/${R}/host`)));
  });
});

describe('players', () => {
  it('join only themselves, only rooms that exist', async () => {
    await ok(set(ref(mate.db, `rooms/${R}/players/${mate.uid}`), { name: 'Mate', joinedAt: 1, online: true }));
    await denied(set(ref(mate.db, `rooms/${R}/players/${cap.uid}`), { name: 'Hijack', joinedAt: 1 }));
    await denied(set(ref(mate.db, `rooms/ZZZZ/players/${mate.uid}`), { name: 'Mate', joinedAt: 1 }));
    await denied(set(ref(mate.db, `rooms/${R}/players/${mate.uid}`), { name: 'x'.repeat(40), joinedAt: 1 }));
  });
});

describe('team channels', () => {
  it('teammates suggest; rivals cannot read or write them', async () => {
    await ok(set(ref(mate.db, `rooms/${R}/suggestions/q1/t0/${mate.uid}`), { value: 'Norway', name: 'Mate', at: serverTimestamp() }));
    await ok(get(ref(cap.db, `rooms/${R}/suggestions/q1/t0`)));
    await denied(get(ref(rival.db, `rooms/${R}/suggestions/q1/t0`)));
    await denied(set(ref(rival.db, `rooms/${R}/suggestions/q1/t0/${rival.uid}`), { value: 'x', name: 'R', at: serverTimestamp() }));
  });
  it('suggestions only for the live question', () =>
    denied(set(ref(mate.db, `rooms/${R}/suggestions/q0/t0/${mate.uid}`), { value: 'x', name: 'M', at: serverTimestamp() })));
  it('speed: only the team being judged may answer', async () => {
    await denied(set(ref(cap.db, `rooms/${R}/answers/q1/t0`), { value: 'Norway', by: cap.uid, locked: true, at: 1 }));
    await ok(set(ref(host.db, `rooms/${R}/state/judging`), 't0'));
  });
  it('only the captain answers, and a locked answer stays locked', async () => {
    await ok(set(ref(host.db, `rooms/${R}/state/question/mechanic`), 'closest'));
    await denied(set(ref(mate.db, `rooms/${R}/answers/q1/t0`), { value: 1, by: mate.uid, locked: false, at: 1 }));
    await ok(set(ref(cap.db, `rooms/${R}/answers/q1/t0`), { value: 1850, by: cap.uid, locked: false, at: 1 }));
    await ok(set(ref(cap.db, `rooms/${R}/answers/q1/t0`), { value: 1851, by: cap.uid, locked: true, at: 2 }));
    await denied(set(ref(cap.db, `rooms/${R}/answers/q1/t0`), { value: 1900, by: cap.uid, locked: true, at: 3 }));
    await denied(get(ref(rival.db, `rooms/${R}/answers/q1/t0`)));
    await ok(get(ref(host.db, `rooms/${R}/answers/q1`)));
    await ok(set(ref(host.db, `rooms/${R}/state/question/mechanic`), 'speed'));
  });
  it('speed: any teammate may pick, and the first pick stands', async () => {
    await ok(set(ref(host.db, `rooms/${R}/answers/q1/t0`), null));
    await denied(set(ref(rival.db, `rooms/${R}/answers/q1/t0`), { value: 'Sweden', by: rival.uid, locked: true, at: 1 }));
    await ok(set(ref(mate.db, `rooms/${R}/answers/q1/t0`), { value: 'Norway', by: mate.uid, locked: true, at: 1 }));
    await denied(set(ref(cap.db, `rooms/${R}/answers/q1/t0`), { value: 'Sweden', by: cap.uid, locked: true, at: 2 }));
    await denied(set(ref(mate.db, `rooms/${R}/answers/q1/t0`), { value: 'Norway', by: cap.uid, locked: true, at: 2 }));
  });
});

describe('buzzer', () => {
  it('one buzz per team, stamped by the server', async () => {
    await denied(set(ref(mate.db, `rooms/${R}/buzzes/q1/t0`), { uid: mate.uid, name: 'M', at: 1, pressedAt: 1 }));
    await denied(set(ref(mate.db, `rooms/${R}/buzzes/q1/t1`), { uid: mate.uid, name: 'M', at: serverTimestamp(), pressedAt: 1 }));
    await ok(set(ref(mate.db, `rooms/${R}/buzzes/q1/t0`), { uid: mate.uid, name: 'M', at: serverTimestamp(), pressedAt: Date.now() }));
    await denied(set(ref(cap.db, `rooms/${R}/buzzes/q1/t0`), { uid: cap.uid, name: 'C', at: serverTimestamp(), pressedAt: Date.now() }));
  });
  it('locked-out teams cannot buzz', async () => {
    await ok(set(ref(host.db, `rooms/${R}/state/lockedOut`), { t1: true }));
    await denied(set(ref(rival.db, `rooms/${R}/buzzes/q1/t1`), { uid: rival.uid, name: 'R', at: serverTimestamp(), pressedAt: Date.now() }));
  });
  it('closes after the deadline', async () => {
    await ok(set(ref(host.db, `rooms/${R}/state/deadline`), Date.now() - 10_000));
    await ok(set(ref(host.db, `rooms/${R}/state/lockedOut`), null));
    await denied(set(ref(rival.db, `rooms/${R}/buzzes/q1/t1`), { uid: rival.uid, name: 'R', at: serverTimestamp(), pressedAt: Date.now() }));
  });
});

describe('wagers and picks', () => {
  it('captain wagers within limits during the wager phase', async () => {
    await ok(update(ref(host.db, `rooms/${R}/state`), { phase: 'wager', deadline: Date.now() + 60_000 }));
    await ok(set(ref(cap.db, `rooms/${R}/wagers/t0`), 500));
    await denied(set(ref(cap.db, `rooms/${R}/wagers/t0`), 501));
    await denied(set(ref(mate.db, `rooms/${R}/wagers/t0`), 10));
    await denied(get(ref(rival.db, `rooms/${R}/wagers/t0`)));
  });
  it('speed choices are only visible to the judged team', async () => {
    await ok(set(ref(host.db, `rooms/${R}/choices/q1/t0`), ['Norway', 'Sweden', 'Denmark', 'Finland']));
    await ok(get(ref(mate.db, `rooms/${R}/choices/q1/t0`)));
    await denied(get(ref(rival.db, `rooms/${R}/choices/q1/t0`)));
    await denied(set(ref(cap.db, `rooms/${R}/choices/q1/t0`), ['x']));
  });
});

describe('push your luck uses the same rules as every other round', () => {
  it('captain chooses in secret, teammates vote, and a locked choice stays', async () => {
    await ok(update(ref(host.db, `rooms/${R}/state`), { phase: 'question', deadline: Date.now() + 60_000, judging: null, question: { key: 'climb2pick', mechanic: 'climb', stage: 'choose' } }));
    const a = (d: typeof cap, t = 't0') => ref(d.db, `rooms/${R}/answers/climb2pick/${t}`);
    await denied(set(a(mate), { value: 'climb', by: mate.uid, locked: true, at: 1 }));
    await ok(set(ref(mate.db, `rooms/${R}/suggestions/climb2pick/t0/${mate.uid}`), { value: 'climb', name: 'Mate', at: serverTimestamp() }));
    await ok(set(a(cap), { value: 'bank', by: cap.uid, locked: true, at: 1 }));
    await denied(set(a(cap), { value: 'climb', by: cap.uid, locked: true, at: 2 }));
    await denied(get(a(rival)));
    await denied(get(ref(rival.db, `rooms/${R}/suggestions/climb2pick/t0`)));
  });
  it('the TV can answer for a robot team', () => ok(set(ref(host.db, `rooms/${R}/answers/climb2pick/t1`), { value: 'climb', by: 'bot-t1', locked: true, at: 1 })));
});

describe('phone remote', () => {
  const cmd = (by: string, c = 'next') => ({ cmd: c, by, at: serverTimestamp() });
  it('pairs only with the key the TV holds, which nobody else can read', async () => {
    await ok(set(ref(host.db, `rooms/${R}/remoteKey`), 'K1'));
    await denied(get(ref(mate.db, `rooms/${R}/remoteKey`)));
    await denied(set(ref(mate.db, `rooms/${R}/remotes/${mate.uid}`), 'guess'));
    await denied(set(ref(mate.db, `rooms/${R}/remotes/${rival.uid}`), 'K1'));
    await ok(set(ref(mate.db, `rooms/${R}/remotes/${mate.uid}`), 'K1'));
    await ok(get(ref(mate.db, `rooms/${R}/remotes/${mate.uid}`)));
    await denied(get(ref(mate.db, `rooms/${R}/remotes`)));
  });
  it('only a paired phone sends commands, stamped by the server', async () => {
    await ok(push(ref(mate.db, `rooms/${R}/remoteCmds`), cmd(mate.uid)));
    await denied(push(ref(rival.db, `rooms/${R}/remoteCmds`), cmd(rival.uid)));
    await denied(push(ref(mate.db, `rooms/${R}/remoteCmds`), { cmd: 'next', by: mate.uid, at: 1 }));
    await denied(push(ref(mate.db, `rooms/${R}/remoteCmds`), cmd(mate.uid, 'hack')));
    await denied(get(ref(mate.db, `rooms/${R}/remoteCmds`)));
  });
  it('a used key is retired: a second phone is refused, the first keeps working', async () => {
    await ok(update(ref(host.db, `rooms/${R}`), { remoteKey: 'K2', [`remotes/${mate.uid}`]: 'K2' }));
    await denied(set(ref(rival.db, `rooms/${R}/remotes/${rival.uid}`), 'K1'));
    await ok(push(ref(mate.db, `rooms/${R}/remoteCmds`), cmd(mate.uid)));
  });
  it('disconnecting revokes the phone', async () => {
    await ok(update(ref(host.db, `rooms/${R}`), { remoteKey: 'K3', remotes: null }));
    await denied(push(ref(mate.db, `rooms/${R}/remoteCmds`), cmd(mate.uid)));
  });
});
