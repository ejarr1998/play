/**
 * Which questions this TV has already played, kept in the TV laptop's browser so back-to-back
 * games (and new rooms) don't repeat questions. `seen[id]` is the game number it was last shown in.
 */
export interface PlayHistory {
  games: number;
  seen: Record<string, number>;
}

const KEY = 'play:history';

export function loadHistory(): PlayHistory {
  try {
    const h = JSON.parse(localStorage.getItem(KEY) ?? '') as PlayHistory;
    if (typeof h?.games === 'number' && h.seen && typeof h.seen === 'object') return h;
  } catch {
    /* none yet, or unreadable */
  }
  return { games: 0, seen: {} };
}

export function saveHistory(h: PlayHistory) {
  try {
    localStorage.setItem(KEY, JSON.stringify(h));
  } catch {
    /* private mode or full: repeats become possible, nothing else breaks */
  }
}
