/**
 * Fish Bowl's rules, with no database or screen code. There is no central engine: whichever phone
 * acts (the host's or the clue giver's) runs one of these on the shared state inside a transaction,
 * so the game keeps going when any one phone locks.
 */
import { shuffle } from '../lib/teams';

export type TeamIdx = 0 | 1;
export type Phase = 'lobby' | 'write' | 'ready' | 'turn' | 'roundEnd' | 'over';

export const TEAMS = ['Red Koi', 'Black Koi'] as const;
export const ROUNDS = [
  { name: 'Describe it', rule: 'Say anything except the words on the card.', verb: 'describes', now: 'is describing' },
  { name: 'Charades', rule: 'Act it out. No talking, no sounds.', verb: 'acts', now: 'is acting' },
  { name: 'One word', rule: 'Say one word. Nothing else.', verb: 'gives one word', now: 'gives one word' },
] as const;

export const WORDS = { min: 1, max: 8, start: 4 };
export const SECONDS = [30, 45, 60, 90];
/** 3, 2, 1 before the first word shows. */
export const LEAD_MS = 3000;
/** Less than this left when the bowl empties is not worth carrying into the next round. */
export const MIN_CARRY_MS = 5000;
/** After time runs out, how long the clue giver has to say whether the last word counted. */
export const VERDICT_MS = 15_000;
export const MIN_TEAM = 2;

export interface Player {
  name: string;
  joinedAt: number;
  team: TeamIdx;
  online?: boolean;
  /** How many words this player has put in the bowl. */
  n?: number;
  /** Which of the 20 koi they play as. */
  koi?: number;
}
export type Players = Record<string, Player>;

export interface Got {
  id: string;
  text: string;
}

export interface Turn {
  /** Counts up through the game, so a late tap can't act on the wrong turn. */
  no: number;
  giver: string;
  team: TeamIdx;
  /** Time this turn gets (less than a full turn when carried over from the last round). */
  ms: number;
  startsAt: number | null;
  deadline: number | null;
  word: string | null;
  got: Got[];
}

export interface Recap {
  name: string;
  team: TeamIdx;
  got: string[];
}

export interface State {
  phase: Phase;
  phaseAt: number;
  words: number;
  seconds: number;
  round: number;
  scores: [number, number];
  /** Points by round, for the final screen. */
  byRound: [number, number][];
  /** Every word in play, as `uid:slot`. The text stays out of here. */
  all: string[];
  /** Still to be guessed this round, not counting the one on the clue giver's phone. */
  bowl: string[];
  turn: Turn | null;
  /** Time left on the clock when the bowl emptied. */
  carry: number;
  last: Recap | null;
  lastGiver: [string, string];
}

export const NEW_STATE: State = {
  phase: 'lobby', phaseAt: 0, words: WORDS.start, seconds: 60, round: 1, scores: [0, 0], byRound: [],
  all: [], bowl: [], turn: null, carry: 0, last: null, lastGiver: ['', ''],
};

/** The database drops empty lists and nulls, so put them back. */
export function fromDb(v: unknown): State | null {
  if (!v) return null;
  const s = { ...NEW_STATE, ...(v as Partial<State>) };
  return { ...s, turn: s.turn ? { ...s.turn, startsAt: s.turn.startsAt ?? null, deadline: s.turn.deadline ?? null, word: s.turn.word ?? null, got: s.turn.got ?? [] } : null, last: s.last ? { ...s.last, got: s.last.got ?? [] } : null };
}

type Rnd = () => number;

export function teamPlayers(players: Players, team: TeamIdx) {
  return Object.entries(players)
    .filter(([, p]) => p.team === team)
    .sort(([a, p], [b, q]) => p.joinedAt - q.joinedAt || (a < b ? -1 : 1))
    .map(([uid]) => uid);
}

/** A koi nobody else has, or any at all once they run out. */
export function freeKoi(players: Players, count: number, rnd: Rnd = Math.random): number {
  const used = new Set(Object.values(players).map((p) => p.koi));
  const free = Array.from({ length: count }, (_, i) => i).filter((i) => !used.has(i));
  return free.length ? free[Math.floor(rnd() * free.length)] : Math.floor(rnd() * count);
}

export function smallerTeam(players: Players): TeamIdx {
  return teamPlayers(players, 1).length < teamPlayers(players, 0).length ? 1 : 0;
}

/** Whoever comes after `last` in the team, passing over phones that have dropped off. */
export function nextGiver(players: Players, team: TeamIdx, last: string): string | null {
  const ids = teamPlayers(players, team);
  const from = ids.indexOf(last);
  const order = [...ids.slice(from + 1), ...ids.slice(0, from + 1)];
  return order.find((u) => players[u].online !== false) ?? order[0] ?? null;
}

const other = (t: TeamIdx): TeamIdx => (t === 0 ? 1 : 0);

function turnFor(s: State, players: Players, team: TeamIdx): Turn | null {
  for (const t of [team, other(team)]) {
    const giver = nextGiver(players, t, s.lastGiver[t]);
    if (giver) return { no: (s.turn?.no ?? 0) + 1, giver, team: t, ms: s.seconds * 1000, startsAt: null, deadline: null, word: null, got: [] };
  }
  return null;
}

const enter = (s: State, phase: Phase, now: number, patch: Partial<State> = {}): State => ({ ...s, ...patch, phase, phaseAt: now });

/** Why the game can't start yet, or null when it can. */
export function startProblem(players: Players): string | null {
  const [a, b] = [teamPlayers(players, 0).length, teamPlayers(players, 1).length];
  if (a < MIN_TEAM || b < MIN_TEAM) return `Each team needs at least ${MIN_TEAM} people.`;
  return null;
}

export function wordIds(players: Players): string[] {
  return Object.entries(players).flatMap(([uid, p]) => Array.from({ length: p.n ?? 0 }, (_, i) => `${uid}:${i}`));
}

export function startGame(s: State, players: Players, now: number, rnd: Rnd = Math.random): State {
  const all = wordIds(players);
  if (s.phase !== 'write' || !all.length || startProblem(players)) return s;
  const fresh: State = { ...s, round: 1, scores: [0, 0], byRound: [[0, 0]], all, bowl: shuffle(all, rnd), carry: 0, last: null, lastGiver: ['', ''], turn: null };
  return enter(fresh, 'ready', now, { turn: turnFor(fresh, players, rnd() < 0.5 ? 0 : 1) });
}

/** The clue giver is ready: count down, then show the first word. */
export function startTurn(s: State, now: number): State {
  if (s.phase !== 'ready' || !s.turn || !s.bowl.length) return s;
  const startsAt = now + LEAD_MS;
  const [word, ...bowl] = s.bowl;
  return enter(s, 'turn', now, { bowl, turn: { ...s.turn, startsAt, deadline: startsAt + s.turn.ms, word, got: [] } });
}

const addPoint = (s: State, team: TeamIdx, by: 1 | -1): Pick<State, 'scores' | 'byRound'> => {
  const bump = (p: [number, number]): [number, number] => (team === 0 ? [Math.max(0, p[0] + by), p[1]] : [p[0], Math.max(0, p[1] + by)]);
  return { scores: bump(s.scores), byRound: s.byRound.map((r, i) => (i === s.round - 1 ? bump(r) : r)) };
};

/** They guessed it. Emptying the bowl ends the round. */
export function gotIt(s: State, text: string, now: number): State {
  const t = s.turn;
  if (s.phase !== 'turn' || !t?.word || now < (t.startsAt ?? 0)) return s;
  const got = [...t.got, { id: t.word, text }];
  const [word = null, ...bowl] = s.bowl;
  const next: State = { ...s, ...addPoint(s, t.team, 1), bowl, turn: { ...t, word, got } };
  if (word) return next;
  return enter(next, 'roundEnd', now, { carry: Math.max(0, (t.deadline ?? now) - now) });
}

/** Back in the bowl, behind the others. With nothing else left, there is nothing to skip to. */
export function skip(s: State, now: number): State {
  const t = s.turn;
  if (s.phase !== 'turn' || !t?.word || !s.bowl.length || now < (t.startsAt ?? 0) || now > (t.deadline ?? 0)) return s;
  const [word, ...rest] = s.bowl;
  return { ...s, bowl: [...rest, t.word], turn: { ...t, word } };
}

/** Takes back the last "Got it", even if it ended the round. */
export function undo(s: State, now: number): State {
  const t = s.turn;
  if (!t?.got.length || (s.phase !== 'turn' && s.phase !== 'roundEnd')) return s;
  const last = t.got[t.got.length - 1];
  const back: State = { ...s, ...addPoint(s, t.team, -1), bowl: t.word ? [t.word, ...s.bowl] : s.bowl, turn: { ...t, word: last.id, got: t.got.slice(0, -1) } };
  if (s.phase === 'turn') return back;
  return { ...back, phase: 'turn', phaseAt: now, carry: 0, turn: { ...back.turn!, deadline: now + s.carry } };
}

const recap = (t: Turn, players: Players): Recap => ({ name: players[t.giver]?.name ?? 'Someone', team: t.team, got: t.got.map((g) => g.text) });

/** Time is up. `counted` is the clue giver's call on a word guessed right on the buzzer. */
export function endTurn(s: State, players: Players, counted: string | null, now: number, rnd: Rnd = Math.random): State {
  if (s.phase !== 'turn' || !s.turn || now < (s.turn.deadline ?? Infinity)) return s;
  const done = counted != null ? gotIt(s, counted, now) : s;
  if (done.phase === 'roundEnd') return { ...done, carry: 0 };
  return passOn(done, players, now, rnd);
}

/** Puts the unguessed word back and hands over to the other team. */
function passOn(s: State, players: Players, now: number, rnd: Rnd): State {
  const t = s.turn!;
  const lastGiver: [string, string] = t.team === 0 ? [t.giver, s.lastGiver[1]] : [s.lastGiver[0], t.giver];
  // startTurn's countdown word wasn't played, so it goes back too.
  const next = { ...s, lastGiver, last: recap(t, players), carry: 0, bowl: shuffle(t.word ? [t.word, ...s.bowl] : s.bowl, rnd) };
  return enter(next, 'ready', now, { turn: turnFor(next, players, other(t.team)) });
}

/** After a round: same words again. The clue giver keeps going if there was enough time left. */
export function nextRound(s: State, players: Players, now: number, rnd: Rnd = Math.random): State {
  if (s.phase !== 'roundEnd' || !s.turn) return s;
  if (s.round >= ROUNDS.length) return enter(s, 'over', now);
  const t = s.turn;
  const bowl = shuffle(s.all, rnd);
  const base: State = { ...s, round: s.round + 1, byRound: [...s.byRound, [0, 0]], bowl };
  if (s.carry >= MIN_CARRY_MS && players[t.giver]) {
    return enter(base, 'ready', now, { last: recap(t, players), carry: 0, turn: { no: t.no + 1, giver: t.giver, team: t.team, ms: s.carry, startsAt: null, deadline: null, word: null, got: [] } });
  }
  return passOn({ ...base, turn: { ...t, word: null } }, players, now, rnd);
}

/** Host: someone else on the team takes this turn (they left, or stepped out). Points stand. */
export function skipGiver(s: State, players: Players, now: number): State {
  const t = s.turn;
  if (!t || (s.phase !== 'ready' && s.phase !== 'turn')) return s;
  const lastGiver: [string, string] = t.team === 0 ? [t.giver, s.lastGiver[1]] : [s.lastGiver[0], t.giver];
  const base: State = { ...s, lastGiver, bowl: t.word ? [t.word, ...s.bowl] : s.bowl };
  return enter(base, 'ready', now, { turn: turnFor(base, players, t.team) });
}

/** Host: settle an argument. */
export function adjust(s: State, team: TeamIdx, by: 1 | -1): State {
  if (s.phase === 'lobby' || s.phase === 'write' || s.phase === 'over') return s;
  return { ...s, ...addPoint(s, team, by) };
}

/** Back to the lobby with everyone still on their team. The caller clears the words. */
export function playAgain(s: State, now: number): State {
  return { ...NEW_STATE, words: s.words, seconds: s.seconds, phaseAt: now };
}

export function wordsLeft(s: State) {
  return s.bowl.length + (s.turn?.word ? 1 : 0);
}

export function winner(s: State): TeamIdx | null {
  return s.scores[0] === s.scores[1] ? null : s.scores[0] > s.scores[1] ? 0 : 1;
}

/** What makes two words the same: case, spaces, punctuation, accents and a leading "the" don't count. */
export function wordKey(text: string) {
  return text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/^\s*(the|an?)\s+(?=\S)/, '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 40);
}

export function cleanWord(text: string) {
  return text.trim().replace(/\s+/g, ' ').slice(0, 40);
}

/**
 * Deal everyone into two even teams. With three or more players the split is never the one they
 * already had, not even with the sides swapped, so a tap always gives somebody new teammates.
 */
export function mixTeams(players: Players, rnd: () => number = Math.random): Record<string, TeamIdx> {
  const ids = Object.keys(players);
  if (ids.length === 2) return { [ids[0]]: players[ids[0]].team ? 0 : 1, [ids[1]]: players[ids[0]].team };
  for (;;) {
    const extra = rnd() < 0.5 ? 0 : 1; // which side gets the odd player
    const next = Object.fromEntries(shuffle(ids, rnd).map((u, i) => [u, ((i + extra) % 2) as TeamIdx]));
    const moved = ids.filter((u) => next[u] !== players[u].team).length;
    if (ids.length < 2 || (moved > 0 && moved < ids.length)) return next;
  }
}
