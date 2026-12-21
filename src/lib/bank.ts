import { shuffle } from './teams';
import type { Mechanic, Question, QuestionBank, RoundOption } from './types';

/** Questions played per round, by mechanic. */
export const PER_ROUND: Record<Exclude<Mechanic, 'final'>, number> = {
  closest: 3,
  speed: 5,
  ranked: 3,
  survey: 2,
};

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

const optionKey = (category: string, mechanic: string) => `${mechanic}:${category}`;

/** Every category+mechanic pairing that still has a full round of unused questions. */
export function availableOptions(pool: Question[], used: Set<string>): RoundOption[] {
  const counts = new Map<string, RoundOption & { n: number }>();
  for (const q of pool) {
    if (q.mechanic === 'final' || used.has(q.id)) continue;
    const key = optionKey(q.category, q.mechanic);
    const o = counts.get(key) ?? { key, category: q.category, mechanic: q.mechanic, n: 0 };
    o.n++;
    counts.set(key, o);
  }
  return [...counts.values()].filter((o) => o.n >= PER_ROUND[o.mechanic]).map(({ key, category, mechanic }) => ({ key, category, mechanic }));
}

/**
 * Pick up to `n` options for a team to choose from. Prefers variety: distinct mechanics
 * first, and mechanics played less so far.
 */
export function offerOptions(
  pool: Question[],
  used: Set<string>,
  playedMechanics: Mechanic[],
  n = 3,
  rnd: () => number = Math.random,
): RoundOption[] {
  const all = shuffle(availableOptions(pool, used), rnd);
  const plays = (m: Mechanic) => playedMechanics.filter((x) => x === m).length;
  all.sort((a, b) => plays(a.mechanic) - plays(b.mechanic));
  const out: RoundOption[] = [];
  for (const o of all) if (out.length < n && !out.some((x) => x.mechanic === o.mechanic)) out.push(o);
  for (const o of all) if (out.length < n && !out.includes(o)) out.push(o);
  return out;
}

/** The questions for a picked option, easiest first so rounds build. */
export function questionsFor(pool: Question[], used: Set<string>, option: RoundOption, rnd: () => number = Math.random): Question[] {
  const fits = shuffle(
    pool.filter((q) => !used.has(q.id) && q.category === option.category && q.mechanic === option.mechanic),
    rnd,
  ).slice(0, PER_ROUND[option.mechanic]);
  return fits.sort((a, b) => a.difficulty - b.difficulty);
}
