/**
 * Which questions this TV has already played, kept in the TV laptop's browser so back-to-back
 * games (and new rooms) don't repeat questions. `seen[id]` is the game number it was last shown in.
 */
export interface PlayHistory {
  games: number;
  seen: Record<string, number>;
  /** The game each pack was last played in. Questions seen before there were packs don't count as playing one. */
  packs?: Record<string, number>;
}

/** Practice games keep their own history, so they never use up or reset the real one. */
const key = (practice: boolean) => (practice ? 'play:practiceHistory' : 'play:history');

export function loadHistory(practice = false): PlayHistory {
  try {
    const h = JSON.parse(localStorage.getItem(key(practice)) ?? '') as PlayHistory;
    if (typeof h?.games === 'number' && h.seen && typeof h.seen === 'object') return h;
  } catch {
    /* none yet, or unreadable */
  }
  return { games: 0, seen: {} };
}

export function saveHistory(h: PlayHistory, practice = false) {
  try {
    localStorage.setItem(key(practice), JSON.stringify(h));
  } catch {
    /* private mode or full: repeats become possible, nothing else breaks */
  }
}
