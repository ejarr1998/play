// Fish Bowl's security rules, against the Firebase emulators: npm run test:rules
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectDatabaseEmulator, get, getDatabase, ref, set, update, type Database } from 'firebase/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const apps: FirebaseApp[] = [];
async function client(name: string): Promise<{ db: Database; uid: string }> {
  const app = initializeApp({ apiKey: 'fake', projectId: 'play-f6b40', databaseURL: 'http://127.0.0.1:9000?ns=play-f6b40-default-rtdb' }, `fb-${name}`);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getDatabase(app);
  connectDatabaseEmulator(db, '127.0.0.1', 9000);
  return { db, uid: (await signInAnonymously(auth)).user.uid };
}
const ok = (p: Promise<unknown>) => expect(p).resolves.not.toThrow();
const denied = (p: Promise<unknown>) => expect(p).rejects.toThrow(/permission/i);

type C = Awaited<ReturnType<typeof client>>;
let host: C, ana: C, ben: C, stranger: C;
const R = Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
const at = (c: C, p: string) => ref(c.db, `fishbowl/${R}/${p}`);
const seat = (name: string, team: number) => ({ name, joinedAt: 1, team, online: true, n: 0, koi: 3 });
const word = (c: C, i: number, text: string, key = text) => update(ref(c.db, `fishbowl/${R}`), { [`words/${c.uid}/${i}`]: { text, key }, [`taken/${key}`]: c.uid, [`players/${c.uid}/n`]: i + 1 });
const phase = (p: string, extra = {}) => set(at(host, 'state'), { phase: p, scores: [0, 0], ...extra });

beforeAll(async () => {
  [host, ana, ben, stranger] = await Promise.all(['host', 'ana', 'ben', 'stranger'].map(client));
  await set(at(host, 'meta'), { hostUid: host.uid, createdAt: Date.now() });
  await phase('lobby');
  await set(at(host, `players/${host.uid}`), seat('Host', 0));
});
afterAll(async () => {
  await Promise.all(apps.map((a) => deleteApp(a)));
});

describe('fish bowl rooms', () => {
  it('players seat themselves, and only themselves', async () => {
    await ok(set(at(ana, `players/${ana.uid}`), seat('Ana', 1)));
    await ok(set(at(ben, `players/${ben.uid}`), seat('Ben', 0)));
    await denied(set(at(ana, `players/${ben.uid}`), seat('Hacked', 1)));
    await denied(set(at(ana, `players/${ana.uid}/team`), 2));
    await denied(set(at(ana, `players/${ana.uid}/koi`), 20));
  });
  it('only the host runs the lobby', async () => {
    await denied(set(at(ana, 'state'), { phase: 'write', scores: [0, 0] }));
    await ok(update(at(host, 'players'), { [`${ana.uid}/team`]: 0 }));
  });
  it('nobody can take a room while the host is connected', async () => {
    await denied(set(at(ana, 'meta/hostUid'), ana.uid));
    await denied(set(at(stranger, 'meta'), { hostUid: stranger.uid, createdAt: Date.now() }));
  });
});

describe('fish bowl words', () => {
  it('can only be written while everyone is writing', async () => {
    await denied(word(ana, 0, 'moonwalk'));
    await phase('write');
    await ok(word(ana, 0, 'moonwalk'));
    await denied(word(stranger, 0, 'sneaky'));
  });
  it('refuses a word someone else already used', async () => {
    await denied(word(ben, 0, 'moonwalk'));
    await ok(word(ben, 0, 'hottub'));
  });
  it('refuses a word filed under a key that is not its own claim', () => denied(set(at(ben, `words/${ben.uid}/1`), { text: 'x', key: 'moonwalk' })));
  it('stay secret from everyone but their writer, even the host', async () => {
    await ok(get(at(ana, `words/${ana.uid}`)));
    await denied(get(at(ben, `words/${ana.uid}`)));
    await denied(get(at(host, 'words')));
    await denied(get(at(ben, 'taken')));
  });
  it('open to the clue giver, only during their turn', async () => {
    await phase('ready', { turn: { giver: ana.uid } });
    await ok(get(at(ana, 'words')));
    await denied(get(at(ben, 'words')));
    await phase('ready', { turn: { giver: ben.uid } });
    await denied(get(at(ana, 'words')));
  });
  it('cannot be changed once the game starts', () => denied(word(ana, 1, 'late')));
});

describe('fish bowl turns', () => {
  const turn = (giver: string, deadline: number) => ({ phase: 'turn', scores: [1, 0], turn: { giver, deadline } });
  it('only the clue giver and host keep score', async () => {
    await set(at(host, 'state'), turn(ana.uid, Date.now() + 30_000));
    await ok(set(at(ana, 'state'), turn(ana.uid, Date.now() + 30_000)));
    await denied(set(at(ben, 'state'), turn(ana.uid, Date.now() + 30_000)));
  });
  it('any player can close a turn whose clue giver vanished, but not early, and not a stranger', async () => {
    await set(at(host, 'state'), turn(ana.uid, Date.now() - 5_000));
    await denied(set(at(ben, 'state'), { phase: 'ready', scores: [1, 0] }));
    await set(at(host, 'state'), turn(ana.uid, Date.now() - 20_000));
    await denied(set(at(stranger, 'state'), { phase: 'ready', scores: [1, 0] }));
    await ok(set(at(ben, 'state'), { phase: 'ready', scores: [1, 0] }));
  });
});

describe('fish bowl host handover', () => {
  it('a player can take over once the host drops off; a stranger cannot', async () => {
    await set(at(host, `players/${host.uid}/online`), false);
    await denied(set(at(stranger, 'meta/hostUid'), stranger.uid));
    await ok(set(at(ben, 'meta/hostUid'), ben.uid));
    await ok(set(at(ben, 'state/phase'), 'lobby'));
    await denied(set(at(host, 'state/phase'), 'write'));
  });
});
