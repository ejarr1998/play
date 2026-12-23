import { onDisconnect, onValue, ref, remove, serverTimestamp, set, update, type Unsubscribe } from 'firebase/database';
import { db, ensureUser, serverNow } from '../lib/firebase';
import type { AnswerValue, Buzz, GameState, Player, Suggestion, Team, TeamAnswer, TeamId } from '../lib/types';

const NAME_KEY = 'play:name';
const ROOM_KEY = 'play:room';

export function savedName() {
  return localStorage.getItem(NAME_KEY) ?? '';
}
export function savedRoom() {
  return localStorage.getItem(ROOM_KEY) ?? '';
}

export function cleanCode(code: string) {
  return code.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

/**
 * Joins (or rejoins) a room. The anonymous uid persists in this browser, so a phone that
 * locks or reloads comes back as the same player on the same team with the same score.
 */
export async function join(rawCode: string, rawName: string) {
  const code = cleanCode(rawCode);
  const name = rawName.trim().replace(/\s+/g, ' ').slice(0, 24);
  if (code.length !== 4) throw new Error('Room codes are 4 letters.');
  if (!name) throw new Error('Enter your name.');
  const user = await ensureUser();
  const me = ref(db, `rooms/${code}/players/${user.uid}`);
  await set(me, { name, joinedAt: serverNow(), online: true }).catch(() => {
    throw new Error(`No game with code ${code}.`);
  });
  localStorage.setItem(NAME_KEY, name);
  localStorage.setItem(ROOM_KEY, code);
  stopPresence();
  stopPresence = trackPresence(code, user.uid);
  return { code, uid: user.uid };
}

/** Takes this phone out of the room for good. The TV then drops it from its team. */
export async function leave(code: string) {
  stopPresence();
  localStorage.removeItem(ROOM_KEY);
  const { uid } = await ensureUser();
  const me = ref(db, `rooms/${code}/players/${uid}`);
  await onDisconnect(me).cancel();
  await remove(me);
}

let stopPresence = () => {};

function trackPresence(code: string, uid: string): Unsubscribe {
  const online = ref(db, `rooms/${code}/players/${uid}/online`);
  let live = true;
  const off = onValue(ref(db, '.info/connected'), (s) => {
    if (s.val() !== true) return;
    void onDisconnect(online).set(false).then(() => (live ? set(online, true) : undefined));
  });
  return () => {
    live = false;
    off();
  };
}

export interface RoomView {
  state: GameState | null;
  teams: Partial<Record<TeamId, Team>>;
  players: Record<string, Player>;
}

/** Everything a phone or the TV needs that isn't per-team. */
export function watchRoom(code: string, cb: (v: RoomView) => void): Unsubscribe {
  const v: RoomView = { state: null, teams: {}, players: {} };
  const r = (p: string) => ref(db, `rooms/${code}/${p}`);
  const subs = [
    onValue(r('state'), (s) => {
      v.state = s.val();
      cb({ ...v });
    }),
    onValue(r('teams'), (s) => {
      v.teams = s.val() ?? {};
      cb({ ...v });
    }),
    onValue(r('players'), (s) => {
      v.players = s.val() ?? {};
      cb({ ...v });
    }),
  ];
  return () => subs.forEach((u) => u());
}

export function teamOf(teams: Partial<Record<TeamId, Team>>, uid: string): TeamId | null {
  return (Object.keys(teams) as TeamId[]).find((t) => teams[t]?.members?.[uid]) ?? null;
}

/** My team's live channel for one question: teammates' suggestions and the captain's draft. */
export function watchTeamQuestion(
  code: string,
  qKey: string,
  team: TeamId,
  cb: (v: { suggestions: Record<string, Suggestion>; answer: TeamAnswer | null }) => void,
): Unsubscribe {
  const v = { suggestions: {} as Record<string, Suggestion>, answer: null as TeamAnswer | null };
  const subs = [
    onValue(ref(db, `rooms/${code}/suggestions/${qKey}/${team}`), (s) => {
      v.suggestions = s.val() ?? {};
      cb({ ...v });
    }),
    onValue(ref(db, `rooms/${code}/answers/${qKey}/${team}`), (s) => {
      v.answer = s.val();
      cb({ ...v });
    }),
  ];
  return () => subs.forEach((u) => u());
}

export function watchBuzzes(code: string, qKey: string, cb: (b: Partial<Record<TeamId, Buzz>>) => void) {
  return onValue(ref(db, `rooms/${code}/buzzes/${qKey}`), (s) => cb(s.val() ?? {}));
}

export async function suggest(code: string, qKey: string, team: TeamId, name: string, value: AnswerValue) {
  const { uid } = await ensureUser();
  await set(ref(db, `rooms/${code}/suggestions/${qKey}/${team}/${uid}`), { value, name, at: serverTimestamp() });
}

/** Captain's working answer. Saved as they go so the timer never eats an unlocked answer. */
export async function draftAnswer(code: string, qKey: string, team: TeamId, value: AnswerValue, locked = false) {
  const { uid } = await ensureUser();
  const a: TeamAnswer = { value, by: uid, locked, at: serverNow() };
  await set(ref(db, `rooms/${code}/answers/${qKey}/${team}`), a);
}

/**
 * Buzz in. The press time is taken before any network work, in server time, so the host
 * can order buzzes fairly even when phones have different latency.
 */
export async function buzz(code: string, qKey: string, team: TeamId, name: string) {
  const pressedAt = serverNow();
  const { uid } = await ensureUser();
  await set(ref(db, `rooms/${code}/buzzes/${qKey}/${team}`), { uid, name, at: serverTimestamp(), pressedAt });
}

export async function wager(code: string, team: TeamId, amount: number) {
  await set(ref(db, `rooms/${code}/wagers/${team}`), Math.max(0, Math.round(amount)));
}

export async function rename(code: string, name: string) {
  const { uid } = await ensureUser();
  const clean = name.trim().slice(0, 24);
  if (clean) await update(ref(db, `rooms/${code}/players/${uid}`), { name: clean });
  localStorage.setItem(NAME_KEY, clean);
}
