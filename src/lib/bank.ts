import { shuffle } from './teams';
import type { Mechanic, Question, QuestionBank, RoundMechanic, RoundPlan } from './types';

/** The night's running order. The host can change counts in the lobby. */
export const DEFAULT_PLAN: RoundPlan[] = [
  { mechanic: 'closest', count: 5, multiplier: 1 },
  { mechanic: 'ranked', count: 4, multiplier: 1 },
  { mechanic: 'speed', count: 8, multiplier: 1 },
  { mechanic: 'survey', count: 4, multiplier: 2 },
];

/** Seconds to answer, by mechanic. */
export const TIMERS: Record<Mechanic, number> = {
  closest: 30,
  speed: 20,
  ranked: 40,
  survey: 45,
  final: 45,
};

export const MECHANIC_LABEL: Record<Mechanic, string> = {
  closest: 'Closest Wins',
  speed: 'Speed Round',
  ranked: 'Ranked',
  survey: 'Survey Says',
  final: 'Final Wager',
};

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

/** How many unused questions of a mechanic are left. */
export function remaining(pool: Question[], used: Set<string>, mechanic: Mechanic) {
  return pool.filter((q) => q.mechanic === mechanic && !used.has(q.id)).length;
}

/**
 * Picks `count` unused questions for a round. Mixes categories (no category twice in a row
 * when avoidable) and builds from easier to harder.
 */
export function questionsForRound(
  pool: Question[],
  used: Set<string>,
  mechanic: RoundMechanic,
  count: number,
  rnd: () => number = Math.random,
): Question[] {
  const picked = shuffle(pool.filter((q) => q.mechanic === mechanic && !used.has(q.id)), rnd)
    .slice(0, count)
    .sort((a, b) => a.difficulty - b.difficulty);
  // Spread categories: greedily take the next question whose category differs from the last.
  const out: Question[] = [];
  const left = picked.slice();
  while (left.length) {
    const last = out[out.length - 1]?.category;
    const i = left.findIndex((q) => q.category !== last);
    out.push(left.splice(i < 0 ? 0 : i, 1)[0]);
  }
  return out;
}
