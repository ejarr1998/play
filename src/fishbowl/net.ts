/** Fish Bowl's database calls. Everything lives under `fishbowl/`, apart from the trivia game's `rooms/`. */
import { useEffect, useState } from 'react';
import { get, onDisconnect, onValue, ref, remove, runTransaction, set, update, type Unsubscribe } from 'firebase/database';
import { db, ensureUser, serverNow } from '../lib/firebase';
import { roomCode } from '../lib/teams';
import { KOI } from './characters';
import { cleanWord, freeKoi, fromDb, NEW_STATE, playAgain, smallerTeam, wordKey, type Players, type State, type TeamIdx } from './game';

const NAME_KEY = 'fishbowl:name';
const ROOM_KEY = 'fishbowl:room';
const BLOCKED = /^(ANUS|ARSE|CUNT|DAMN|DICK|DYKE|FAGS|FUCK|FUKK|HELL|JIZZ|KUNT|NAZI|PISS|PORN|PUSY|SHAT|SHIT|SLUT|TITS|TWAT|WANK|WHOR)$/;

export const savedName = () => localStorage.getItem(NAME_KEY) ?? localStorage.getItem('play:name') ?? '';
export const savedRoom = () => localStorage.getItem(ROOM_KEY) ?? '';
export const cleanCode = (c: string) => c.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
export const joinLink = (code: string) => `${location.origin}/fishbowl?code=${code}`;

const at = (code: string, path = '') => ref(db, `fishbowl/${code}${path && '/' + path}`);

export interface Room {
  loaded: boolean;
  hostUid: string | null;
  state: State | null;
  players: Players;
}

export function useBowl(code: string | null): Room {
  const [room, setRoom] = useState<Room>({ loaded: false, hostUid: null, state: null, players: {} });
  useEffect(() => {
    if (!code) return;
    const got = new Set<string>();
    const on = (path: string, fn: (v: unknown) => Partial<Room>) =>
      onValue(at(code, path), (s) => {
        got.add(path);
        setRoom((r) => ({ ...r, ...fn(s.val()), loaded: got.size === 3 }));
      });
    const subs = [
      on('state', (v) => ({ state: fromDb(v) })),
      on('players', (v) => ({ players: (v ?? {}) as Players })),
      on('meta/hostUid', (v) => ({ hostUid: v as string | null })),
    ];
    return () => subs.forEach((u) => u());
  }, [code]);
  return room;
}

// ---------- Joining ----------

export async function createRoom(name: string, koi: number | null) {
  const { uid } = await ensureUser();
  for (let i = 0; i < 20; i++) {
    const code = roomCode();
    if (BLOCKED.test(code)) continue;
    try {
      await set(at(code, 'meta'), { hostUid: uid, createdAt: serverNow() });
    } catch {
      continue; // taken by a live game
    }
    await update(at(code), { state: { ...NEW_STATE, phaseAt: serverNow() }, players: null, words: null, taken: null });
    return join(code, name, koi);
  }
  throw new Error('Could not find a free room code. Try again.');
}

/** Joins or rejoins. The sign-in stays with this browser, so a locked phone comes back as itself. */
export async function join(rawCode: string, rawName: string, wantKoi: number | null = null) {
  const code = cleanCode(rawCode);
  const name = rawName.trim().replace(/\s+/g, ' ').slice(0, 20);
  if (code.length !== 4) throw new Error('Room codes are 4 letters.');
  if (!name) throw new Error('Enter your name.');
  const { uid } = await ensureUser();
  const players = ((await get(at(code, 'players'))).val() ?? {}) as Players;
  const me = players[uid];
  // Keeps the koi they picked unless someone in the room already has it.
  const others = Object.fromEntries(Object.entries(players).filter(([u]) => u !== uid));
  const want = wantKoi ?? me?.koi ?? null;
  const koi = want != null && !Object.values(others).some((p) => p.koi === want) ? want : freeKoi(others, KOI.length);
  const mine = me ? { ...me, name, online: true, koi } : { name, joinedAt: serverNow(), online: true, team: smallerTeam(players), n: 0, koi };
  await set(at(code, `players/${uid}`), mine).catch(() => {
    throw new Error(`No game with code ${code}.`);
  });
  localStorage.setItem(NAME_KEY, name);
  localStorage.setItem(ROOM_KEY, code);
  stopPresence();
  stopPresence = trackPresence(code, uid);
  return { code, uid };
}

/** Back into the room this phone was in, if it is still there. */
export async function rejoin(code: string) {
  const { uid } = await ensureUser();
  const me = (await get(at(code, `players/${uid}`))).val();
  return me ? join(code, me.name) : null;
}

export function forgetRoom() {
  stopPresence();
  localStorage.removeItem(ROOM_KEY);
}

export async function leave(code: string, uid: string) {
  forgetRoom();
  await onDisconnect(at(code, `players/${uid}/online`)).cancel();
  await remove(at(code, `players/${uid}`));
}

let stopPresence = () => {};
function trackPresence(code: string, uid: string): Unsubscribe {
  const online = at(code, `players/${uid}/online`);
  let live = true;
  const off = onValue(ref(db, '.info/connected'), (s) => {
    if (s.val() !== true) return;
    void onDisconnect(online).set(false).then(() => (live ? set(online, true) : undefined)).catch(() => {}); // removed by the host
  });
  return () => {
    live = false;
    off();
  };
}

// ---------- Playing ----------

/** Runs one rule from game.ts on the live state. A rule that doesn't apply any more changes nothing. */
export async function act(code: string, rule: (s: State) => State) {
  await runTransaction(at(code, 'state'), (v) => {
    const s = fromDb(v);
    if (!s) return v;
    const next = rule(s);
    return next === s ? undefined : next;
  });
}

export const switchTeam = (code: string, uid: string, team: TeamIdx) => set(at(code, `players/${uid}/team`), team);

export const setKoi = (code: string, uid: string, koi: number) => set(at(code, `players/${uid}/koi`), koi);

export function setTeams(code: string, teams: Record<string, TeamIdx>) {
  return update(at(code, 'players'), Object.fromEntries(Object.entries(teams).map(([u, t]) => [`${u}/team`, t])));
}

export const removePlayer = (code: string, uid: string) => update(at(code), { [`players/${uid}`]: null, [`words/${uid}`]: null });

export const takeOverHosting = async (code: string) => set(at(code, 'meta/hostUid'), (await ensureUser()).uid);

export async function newGame(code: string, s: State, players: Players) {
  const paths: Record<string, unknown> = { state: playAgain(s, serverNow()), words: null, taken: null };
  for (const u of Object.keys(players)) paths[`players/${u}/n`] = 0;
  await update(at(code), paths);
}

// ---------- Words ----------

export interface Word {
  text: string;
  key: string;
}

/** My own words, so they can be fixed until the game starts. */
export function useMyWords(code: string, uid: string): Word[] {
  const [words, setWords] = useState<Word[]>([]);
  useEffect(() => onValue(at(code, `words/${uid}`), (s) => setWords(Object.values(s.val() ?? {}) as Word[])), [code, uid]);
  return words;
}

export class TakenError extends Error {}

/** Puts a word in slot `i`. Someone else having the same word is the only way the rules refuse it. */
export async function putWord(code: string, uid: string, i: number, raw: string, mine: Word[]) {
  const text = cleanWord(raw);
  const key = wordKey(text);
  if (!key) throw new Error('Type a word first.');
  if (mine.some((w, j) => j !== i && w.key === key)) throw new TakenError('You already put that one in.');
  const paths: Record<string, unknown> = { [`words/${uid}/${i}`]: { text, key }, [`taken/${key}`]: uid, [`players/${uid}/n`]: Math.max(mine.length, i + 1) };
  const old = mine[i]?.key;
  if (old && old !== key) paths[`taken/${old}`] = null;
  try {
    await update(at(code), paths);
  } catch {
    const phase = (await get(at(code, 'state/phase'))).val();
    if (phase !== 'write') throw new Error('Too late, the game has started.');
    throw new TakenError('Someone already put that one in. Try another.');
  }
}

/**
 * The clue giver's phone loads the whole bowl before the clock starts, so a slow connection
 * never holds up the next word. The rules only allow this during that player's own turn.
 */
export function useBowlWords(code: string, active: boolean, turnNo: number): Record<string, string> | null {
  const [words, setWords] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (!active) return setWords(null);
    let live = true;
    let retry: ReturnType<typeof setTimeout>;
    const load = () =>
      get(at(code, 'words')).then(
        (s) => {
          const all: Record<string, string> = {};
          for (const [u, slots] of Object.entries((s.val() ?? {}) as Record<string, Word[]>)) Object.entries(slots).forEach(([i, w]) => (all[`${u}:${i}`] = w.text));
          if (live) setWords(all);
        },
        () => {
          if (live) retry = setTimeout(load, 700);
        },
      );
    void load();
    return () => {
      live = false;
      clearTimeout(retry);
    };
  }, [code, active, turnNo]);
  return words;
}
