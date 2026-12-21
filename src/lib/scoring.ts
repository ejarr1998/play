import type { Buzz, SurveyQuestion, TeamId } from './types';

export const POINTS = {
  closest: [500, 250, 100],
  closestExactBonus: 250,
  rankedPerItem: 100,
  rankedPerfectBonus: 200,
  surveyMultiplier: 10,
  speedCorrect: 400,
} as const;

// ---------- Closest Wins ----------

export interface ClosestResult {
  points: Partial<Record<TeamId, number>>;
  notes: Partial<Record<TeamId, string>>;
}

/**
 * Closest without going over wins. Guesses over the answer bust.
 * Ties share a place. Exact answers get a bonus.
 */
export function scoreClosest(answer: number, guesses: Partial<Record<TeamId, number>>): ClosestResult {
  const points: ClosestResult['points'] = {};
  const notes: ClosestResult['notes'] = {};
  const valid: { team: TeamId; diff: number }[] = [];

  for (const [team, g] of Object.entries(guesses) as [TeamId, number][]) {
    if (typeof g !== 'number' || !Number.isFinite(g)) {
      points[team] = 0;
      notes[team] = 'No answer';
    } else if (g > answer) {
      points[team] = 0;
      notes[team] = `Over by ${fmt(g - answer)} · bust`;
    } else {
      valid.push({ team, diff: answer - g });
    }
  }

  valid.sort((a, b) => a.diff - b.diff);
  let place = 0;
  for (let i = 0; i < valid.length; i++) {
    if (i > 0 && valid[i].diff !== valid[i - 1].diff) place = i;
    const { team, diff } = valid[i];
    const base = POINTS.closest[place] ?? 0;
    points[team] = base + (diff === 0 ? POINTS.closestExactBonus : 0);
    notes[team] = diff === 0 ? 'Exact!' : `${fmt(diff)} under${place === 0 ? ' · closest' : ''}`;
  }
  return { points, notes };
}

function fmt(n: number) {
  return Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

// ---------- Ranked ----------

/** `chosen` and `correct` are arrays of item ids. */
export function scoreRanked(correct: string[], chosen: string[] | undefined) {
  if (!chosen || chosen.length !== correct.length) return { points: 0, hits: 0 };
  let hits = 0;
  for (let i = 0; i < correct.length; i++) if (chosen[i] === correct[i]) hits++;
  const points = hits * POINTS.rankedPerItem + (hits === correct.length ? POINTS.rankedPerfectBonus : 0);
  return { points, hits };
}

// ---------- Survey Says ----------

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(the|a|an|some|of)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .join(' ');
}

/** Edit distance where swapping two neighbouring letters counts as one typo. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** True when a typed guess should count as `target` (typos and plurals forgiven). */
export function textMatches(guess: string, target: string): boolean {
  const g = normalize(guess);
  const t = normalize(target);
  if (!g || !t) return false;
  if (g === t) return true;
  const allowed = t.length >= 9 ? 2 : t.length >= 5 ? 1 : 0;
  return levenshtein(g, t) <= allowed;
}

/** Words that carry no meaning in a survey guess ("kiss SOMEBODY", "THEIR age"). */
const FILLER = new Set(
  ('their his her my your our someone somebody anyone people person they them you me him she he it its ' +
    'and or but to at in on with for from by about into is are was be being been get getting got gets ' +
    'too very really just so that this one when like do doing does go going have having has').split(' '),
);

/** The meaningful words of a phrase, normalized (plurals and articles already gone). */
export function keyWords(s: string): string[] {
  return normalize(s)
    .split(' ')
    .filter((w) => w.length >= 3 && !FILLER.has(w));
}

const wordHit = (w: string, guess: string[], fuzzy: boolean) =>
  guess.some((g) => g === w || (fuzzy && w.length >= 7 && levenshtein(g, w) <= 1));

/**
 * Index of the board answer a guess hits, or -1.
 *
 * 1. The whole guess matches an answer or synonym exactly, then with typos forgiven. Exact
 *    wins first, so "weight" never lands on "height" and "father's day" never lands on
 *    "mother's day" when both are on the board.
 * 2. Otherwise, word by word: an answer counts if every key word of one of its phrasings is in
 *    the guess. "Kiss somebody" hits "Kiss", "family fight" hits "fight", "feeling sick" hits
 *    "Sick", "their age" hits "Age". Whole words only, exact words before typo-forgiven ones,
 *    and the most specific phrasing wins (then the more popular answer).
 */
export function matchSurvey(q: Pick<SurveyQuestion, 'answers'>, guess: string): number {
  const g = normalize(guess);
  if (!g) return -1;
  const terms = (a: SurveyQuestion['answers'][number]) => [a.text, ...(a.accept ?? [])];
  const exact = q.answers.findIndex((a) => terms(a).some((t) => normalize(t) === g));
  if (exact >= 0) return exact;
  const typo = q.answers.findIndex((a) => terms(a).some((t) => textMatches(guess, t)));
  if (typo >= 0) return typo;

  const gw = keyWords(guess);
  if (!gw.length) return -1;
  for (const fuzzy of [false, true]) {
    let best = -1;
    let bestLen = 0;
    q.answers.forEach((a, i) => {
      for (const t of terms(a)) {
        const tw = keyWords(t);
        if (!tw.length || !tw.every((w) => wordHit(w, gw, fuzzy))) continue;
        const len = tw.join('').length;
        if (len > bestLen) {
          best = i;
          bestLen = len;
        }
      }
    });
    if (best >= 0) return best;
  }
  return -1;
}

export function scoreSurvey(q: Pick<SurveyQuestion, 'answers'>, guesses: string[] | undefined) {
  const hit = new Set<number>();
  for (const g of guesses ?? []) {
    const i = matchSurvey(q, g);
    if (i >= 0) hit.add(i);
  }
  const points = [...hit].reduce((sum, i) => sum + q.answers[i].points * POINTS.surveyMultiplier, 0);
  return { points, hit: [...hit].sort((a, b) => a - b) };
}

// ---------- Speed Round ----------

/** Max amount a phone's reported press time may precede the server receipt time. */
export const MAX_LATENCY_CREDIT_MS = 1000;

/**
 * Fair buzz order. Each phone reports when it was pressed in server time (local clock
 * corrected by its measured offset), so a slow network doesn't cost a team the buzz.
 * That claim is only trusted within MAX_LATENCY_CREDIT_MS of when the server got it.
 */
export function buzzOrder(buzzes: Partial<Record<TeamId, Buzz>>): { team: TeamId; buzz: Buzz; t: number }[] {
  return (Object.entries(buzzes) as [TeamId, Buzz][])
    .filter(([, b]) => b && typeof b.at === 'number')
    .map(([team, buzz]) => {
      const claimed = typeof buzz.pressedAt === 'number' ? buzz.pressedAt : buzz.at;
      const t = Math.min(buzz.at, Math.max(claimed, buzz.at - MAX_LATENCY_CREDIT_MS));
      return { team, buzz, t };
    })
    .sort((a, b) => a.t - b.t || a.buzz.at - b.buzz.at);
}

/**
 * Points on the line in the Speed Round: 1000 when the first word appears, draining to 100
 * a few seconds after the last word. Rounded to tens so the TV number ticks cleanly.
 */
export function speedPoints(typedMs: number, totalTypingMs: number, tailMs = 4000) {
  const f = Math.min(1, Math.max(0, typedMs / Math.max(1, totalTypingMs + tailMs)));
  return Math.round((1000 - 900 * f) / 10) * 10;
}

// ---------- Final Wager ----------

/** Most a team may wager: its score, or 500 if it has less than that. */
export function maxWager(score: number) {
  return Math.max(score, 500);
}
