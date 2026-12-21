import { TEAM_IDS, type TeamId } from './types';

export function shuffle<T>(xs: readonly T[], rnd: () => number = Math.random): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Deal players into `count` teams as evenly as possible (sizes differ by at most one).
 * The first player dealt to each team becomes its captain.
 */
export function balanceTeams(uids: string[], count: number, rnd: () => number = Math.random) {
  const n = Math.max(1, Math.min(4, count));
  const ids = TEAM_IDS.slice(0, n);
  const out = Object.fromEntries(ids.map((t) => [t, [] as string[]])) as Record<TeamId, string[]>;
  shuffle(uids, rnd).forEach((uid, i) => out[ids[i % n]].push(uid));
  return out;
}

/** Room codes avoid letters that read alike on a TV across the room (I/L/O/0). */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
export function roomCode(rnd: () => number = Math.random) {
  return Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(rnd() * CODE_LETTERS.length)]).join('');
}
