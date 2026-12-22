import type { AnswerValue, Question, SurveyQuestion, TeamId } from './types';

/** How often a robot gets it right: good enough to pressure a person playing alone, beatable. */
export const ROBOT = {
  speedBuzz: 0.65,
  speedRight: 0.7,
  finalRight: 0.5,
  surveyHit: 0.7,
  closestBust: 0.25,
  rankedPerfect: 0.3,
};

const NAMES: Record<TeamId, string> = { t0: 'Robot Dasher', t1: 'Robot Comet', t2: 'Robot Blitzen', t3: 'Robot Vixen' };
const PREFIX = 'bot-';

export const robotUid = (t: TeamId) => PREFIX + t;
export const robotName = (t: TeamId) => NAMES[t];
export const isRobot = (uid: string | null | undefined) => !!uid?.startsWith(PREFIX);

type Rnd = () => number;
const pick = <T,>(xs: T[], rnd: Rnd) => xs[Math.floor(rnd() * xs.length)]!;

/** A guess at a number: close most of the time, sometimes over (a bust). */
function closestGuess(answer: number, isYear: boolean, rnd: Rnd) {
  // Years are guessed by decades, everything else by proportion.
  const spread = isYear ? 30 : Math.max(2, answer * 0.35);
  const off = Math.ceil(rnd() * rnd() * spread);
  return Math.max(0, Math.round(rnd() < ROBOT.closestBust ? answer + off : answer - off));
}

/** The right order, or one with two or three items out of place. */
function rankedGuess(correct: string[], rnd: Rnd) {
  const out = [...correct];
  if (rnd() < ROBOT.rankedPerfect) return out;
  const swaps = rnd() < 0.5 ? 1 : 2;
  for (let n = 0; n < swaps; n++) {
    const i = Math.floor(rnd() * (out.length - 1));
    [out[i], out[i + 1]] = [out[i + 1]!, out[i]!];
  }
  return out;
}

/** Three different guesses, popular answers likelier; a miss is an answer from some other board. */
function surveyGuess(q: SurveyQuestion, pool: Question[], rnd: Rnd) {
  const left = [...q.answers];
  const own = new Set(q.answers.map((a) => a.text));
  const other = pool.filter((x): x is SurveyQuestion => x.mechanic === 'survey' && x.id !== q.id).flatMap((x) => x.answers.map((a) => a.text)).filter((t) => !own.has(t));
  const out: string[] = [];
  while (out.length < 3) {
    if (other.length && rnd() >= ROBOT.surveyHit) {
      const miss = pick(other, rnd);
      if (!out.includes(miss)) out.push(miss);
      continue;
    }
    let roll = rnd() * left.reduce((n, a) => n + a.points, 0);
    let i = 0;
    while (i < left.length - 1 && (roll -= left[i]!.points) > 0) i++;
    out.push(left.splice(i, 1)[0]!.text);
  }
  return out;
}

/** What a robot captain locks in. `rankedCorrect` is the secret order of the live item ids. */
export function robotAnswer(q: Question, pool: Question[], rankedCorrect: string[] | null, rnd: Rnd = Math.random): AnswerValue {
  switch (q.mechanic) {
    case 'closest':
      return closestGuess(q.answer, q.format === 'year', rnd);
    case 'ranked':
      return rankedGuess(rankedCorrect ?? q.items.map((_, i) => `i${i}`), rnd);
    case 'survey':
      return surveyGuess(q, pool, rnd);
    case 'speed':
      return rnd() < ROBOT.speedRight ? q.answer : pick(q.choices, rnd);
    case 'climb': // Push Your Luck has its own, by step (lib/climb.ts)
    case 'final':
      return rnd() < ROBOT.finalRight ? q.answer : 'No idea';
  }
}

/** A bet of a quarter to three quarters of the score, in round hundreds. */
export function robotWager(score: number, rnd: Rnd = Math.random) {
  return Math.min(Math.max(score, 500), Math.max(100, Math.round((score * (0.25 + rnd() * 0.5)) / 100) * 100));
}
