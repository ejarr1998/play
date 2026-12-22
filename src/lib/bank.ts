import { shuffle } from './teams';
import type { Finale, Mechanic, Question, QuestionBank, RoundPlan } from './types';

/** The night's running order. The host can change counts in the lobby. */
export const DEFAULT_PLAN: RoundPlan[] = [
  { mechanic: 'closest', count: 5, multiplier: 1 },
  { mechanic: 'ranked', count: 4, multiplier: 1 },
  { mechanic: 'speed', count: 8, multiplier: 1 },
  { mechanic: 'survey', count: 4, multiplier: 2 },
];

/** Seconds to answer, by mechanic. (Speed is paced by its typing instead.) */
export const TIMERS: Record<Mechanic, number> = {
  closest: 36,
  speed: 20,
  ranked: 48,
  survey: 54,
  final: 54,
  climb: 25,
};

export const MECHANIC_LABEL: Record<Mechanic, string> = {
  closest: 'Closest Wins',
  speed: 'Speed Round',
  ranked: 'Ranked',
  survey: 'Survey Says',
  final: 'Final Wager',
  climb: 'Push Your Luck',
};

/** The final the game ends with: 'climb' is Push Your Luck, 'wager' the older Final Wager. */
export const DEFAULT_FINALE: Finale = 'climb';
export const finaleLabel = (f: Finale | undefined) => MECHANIC_LABEL[f === 'climb' ? 'climb' : 'final'];

/** Returns a list of problems; empty when the question is playable. */
export function validateQuestion(q: Question): string[] {
  const errs: string[] = [];
  if (!q.id) errs.push('missing id');
  if (!q.prompt?.trim()) errs.push('missing prompt');
  if (!q.category?.trim()) errs.push('missing category');
  if (![1, 2, 3].includes(q.difficulty)) errs.push('difficulty must be 1, 2 or 3');
  switch (q.mechanic) {
    case 'closest':
      if (typeof q.answer !== 'number' || !Number.isFinite(q.answer)) errs.push('answer must be a number');
      break;
    case 'speed':
      if (!q.answer?.trim()) errs.push('missing answer');
      if (!Array.isArray(q.choices) || q.choices.length !== 3) errs.push('speed needs exactly 3 wrong choices');
      else if (new Set([q.answer, ...q.choices].map((c) => c.trim().toLowerCase())).size !== 4) errs.push('choices must differ from each other and the answer');
      break;
    case 'climb':
      if (!q.answer?.trim()) errs.push('missing answer');
      if (!(q.step >= 1 && q.step <= 6)) errs.push('step must be 1 to 6');
      if (q.choices?.length !== 3 || new Set([q.answer, ...q.choices].map((c) => c.trim().toLowerCase())).size !== 4) errs.push('climb needs 3 different wrong choices');
      break;
    case 'final':
      if (!q.answer?.trim()) errs.push('missing answer');
      break;
    case 'ranked':
      if (!q.orderLabel?.trim()) errs.push('missing orderLabel');
      if (q.items?.length !== 4) errs.push('ranked needs exactly 4 items');
      if (new Set(q.items?.map((i) => i.label)).size !== q.items?.length) errs.push('duplicate items');
      break;
    case 'survey':
      if (!q.answers || q.answers.length < 4 || q.answers.length > 8) errs.push('survey needs 4 to 8 answers');
      else if (q.answers.some((a, i) => i > 0 && a.points > q.answers[i - 1].points)) errs.push('survey answers must be best first');
      break;
    default:
      errs.push(`unknown mechanic ${(q as Question).mechanic}`);
  }
  return errs;
}

export async function loadBank(url = '/questions.json'): Promise<Question[]> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load questions (${res.status})`);
  const bank = (await res.json()) as QuestionBank;
  const seen = new Set<string>();
  return bank.questions.filter((q) => {
    const errs = validateQuestion(q);
    if (seen.has(q.id)) errs.push('duplicate id');
    seen.add(q.id);
    if (errs.length) console.warn(`Skipping question ${q.id}: ${errs.join(', ')}`);
    return errs.length === 0;
  });
}

/**
 * Broad topic of a category, for mixing. Categories in the bank are fine-grained ("Christmas
 * Movies", "Indiana Sports"); a good game spreads these families, not just the labels.
 */
export function topicOf(category: string): string {
  const c = category.toLowerCase();
  if (c.startsWith('indiana')) return 'indiana';
  if (c.startsWith('christmas') || ['holidays', 'new year', 'winter', 'gifts', 'parties'].includes(c)) return 'christmas';
  if (c === 'sports') return 'sports';
  if (['tv', 'movies', 'music', 'video games', 'pop culture', 'celebrities'].includes(c)) return 'pop culture';
  if (['history', 'geography', 'science', 'tech', 'business'].includes(c)) return 'knowledge';
  if (c.startsWith('food')) return 'food';
  return c;
}

export interface PickOptions {
  /** Already played this game: never picked again. */
  exclude?: Set<string>;
  /** The game a question was last played in (higher = more recent), 0 if never. */
  lastPlayed?: (id: string) => number;
  /** Topics already played this game, so later rounds lean toward the others. */
  topicCounts?: Record<string, number>;
  rnd?: () => number;
}

/**
 * Picks `count` questions for a round.
 * 1. Never-played questions first; once those run out, the ones played longest ago.
 * 2. Within that, the topic played least so far this game, so every round mixes Christmas,
 *    Indiana, sports, pop culture, history and science instead of a run of one.
 * 3. Ordered easier to harder, never the same topic twice in a row when avoidable.
 */
export function questionsForRound(pool: Question[], mechanic: Mechanic, count: number, opts: PickOptions = {}): Question[] {
  const { exclude = new Set(), lastPlayed = () => 0, rnd = Math.random } = opts;
  const counts: Record<string, number> = { ...(opts.topicCounts ?? {}) };
  const left = shuffle(pool.filter((q) => q.mechanic === mechanic && !exclude.has(q.id)), rnd);
  const picked: Question[] = [];
  while (picked.length < count && left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++) {
      const a = left[i];
      const b = left[best];
      const ka = lastPlayed(a.id);
      const kb = lastPlayed(b.id);
      if (ka < kb || (ka === kb && (counts[topicOf(a.category)] ?? 0) < (counts[topicOf(b.category)] ?? 0))) best = i;
    }
    const [q] = left.splice(best, 1);
    picked.push(q);
    const t = topicOf(q.category);
    counts[t] = (counts[t] ?? 0) + 1;
  }
  picked.sort((a, b) => a.difficulty - b.difficulty);
  // Take the easiest question whose topic differs from the last one shown, unless one topic
  // has so many left that it must go now to avoid a back-to-back pair later.
  const out: Question[] = [];
  while (picked.length) {
    const last = out.length ? topicOf(out[out.length - 1].category) : null;
    const left: Record<string, number> = {};
    for (const q of picked) left[topicOf(q.category)] = (left[topicOf(q.category)] ?? 0) + 1;
    const crowded = Object.keys(left).find((t) => t !== last && left[t] > Math.ceil((picked.length - 1) / 2));
    let i = crowded ? picked.findIndex((q) => topicOf(q.category) === crowded) : picked.findIndex((q) => topicOf(q.category) !== last);
    if (i < 0) i = 0;
    out.push(picked.splice(i, 1)[0]);
  }
  return out;
}

/** The practice packs in a pool, in order. Empty for the real bank, which isn't split up. */
export function packsIn(pool: Question[]): number[] {
  return [...new Set(pool.flatMap((q) => q.pack ?? []))].sort((a, b) => a - b);
}

/** How many questions of a mechanic have never been played (and aren't in this game). */
export function freshCount(pool: Question[], mechanic: Mechanic, exclude: Set<string>, lastPlayed: (id: string) => number) {
  return pool.filter((q) => q.mechanic === mechanic && !exclude.has(q.id) && !lastPlayed(q.id)).length;
}
