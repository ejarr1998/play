import type { ClimbChoice, ClimbQuestion, TeamId } from './types';

/**
 * Push Your Luck, the final round. All teams climb one tree. Their score from the night is the
 * branch they start on, and it can never be lost.
 *
 * Before each question every team secretly picks:
 *  - climb: right adds the full value (still at risk), wrong drops you to your last banked branch
 *  - bank: everything so far is safe, and this question can only add a quarter of its value (also safe)
 * After the last question, whatever is still at risk is kept.
 */
export const CLIMB_STEPS = 6;
const BASE_VALUES = [400, 800, 1200, 1600, 2000, 3000];

export const CHOOSE_SECONDS = 20;
export const ANSWER_SECONDS = 25;
export const TIE_SECONDS = 30;
/** Added to the tiebreak winner's score, so every scoreboard shows one winner. */
export const TIE_BONUS = 50;

/** When things land, in ms after the phase starts. The TV and the phones both read these. */
export const CHOICES_TIMING = { flip: 1600, done: 5200 };
export const CLIMB_REVEAL = { answer: 1700, move: 3000, done: 4800 };
/** The how-to-play on the TV. One example team climbs, falls, then replays the same spot and banks. */
export const HOW_TIMING = { right1: 1500, right2: 3300, risk: 5200, third: 8600, fall: 10400, rewind: 14000, bank: 16200, answer: 19600, quarter: 21200, choose: 24600, done: 29000 };
export const TIE_REVEAL = { answer: 1700, win: 3000, done: 4500 };

/**
 * What each question is worth. The further apart first and last place are, the more the tree is
 * worth, so last place always has a real way back. Rounded so a quarter is a clean number.
 */
export function climbValues(scores: number[]): number[] {
  const gap = scores.length ? Math.max(...scores) - Math.min(...scores) : 0;
  const k = Math.min(2.5, Math.max(1, gap / 2000));
  return BASE_VALUES.map((v) => Math.round((v * k) / 100) * 100);
}

export const bankValue = (value: number) => value / 4;

export interface Perch {
  safe: number;
  pot: number;
}

/** Where a team ends up after one question. */
export function resolveClimb(at: Perch, choice: ClimbChoice, right: boolean, value: number): Perch {
  if (choice === 'bank') return { safe: at.safe + at.pot + (right ? bankValue(value) : 0), pot: 0 };
  return right ? { safe: at.safe, pot: at.pot + value } : { safe: at.safe, pot: 0 };
}

/** Out of time with nothing picked: protect points if there are any to protect. */
export const defaultChoice = (pot: number): ClimbChoice => (pot > 0 ? 'bank' : 'climb');

/** The option most teammates sent, or null on a tie or no votes. */
export function majority(votes: string[]): string | null {
  const n = new Map<string, number>();
  for (const v of votes) n.set(v, (n.get(v) ?? 0) + 1);
  const top = [...n].sort((a, b) => b[1] - a[1]);
  if (!top.length || (top[1] && top[1][1] === top[0][1])) return null;
  return top[0][0];
}

/**
 * One question per step, easiest first. Prefers questions not played before, then the oldest. A
 * question also counts as played once its twin from the earlier rounds (`clash`) has been.
 */
export function pickClimb(pool: ClimbQuestion[], lastPlayed: (id: string) => number, rnd = Math.random): ClimbQuestion[] {
  const out: ClimbQuestion[] = [];
  for (let step = 1; step <= CLIMB_STEPS; step++) {
    const fit = pool.filter((q) => q.step === step).map((q) => ({ q, seen: Math.max(lastPlayed(q.id), q.clash ? lastPlayed(q.clash) : 0), r: rnd(), same: out.some((o) => o.category === q.category) ? 1 : 0 }));
    fit.sort((a, b) => a.seen - b.seen || a.same - b.same || a.r - b.r);
    if (fit[0]) out.push(fit[0].q);
  }
  return out;
}

/** Tiebreak: nearest number wins, over or under. Equally near: whoever locked first. Null if nobody answered. */
export function tieWinner(answer: number, guesses: { team: TeamId; value: number; at: number }[]): TeamId | null {
  const ok = guesses.filter((g) => Number.isFinite(g.value));
  ok.sort((a, b) => Math.abs(a.value - answer) - Math.abs(b.value - answer) || a.at - b.at);
  return ok[0]?.team ?? null;
}

// ---------- Robot teams (playtest only) ----------

/** How often a robot team knows the answer, by step. */
const BOT_SKILL = [0.85, 0.75, 0.65, 0.55, 0.5, 0.42];
export const botRight = (step: number, rnd = Math.random) => rnd() < (BOT_SKILL[step - 1] ?? 0.5);

/** Robots play like people: braver when behind, careful when a lead is on the line. */
export function botChoice(o: { step: number; pot: number; total: number; best: number; value: number; rnd?: () => number }): ClimbChoice {
  const rnd = o.rnd ?? Math.random;
  if (o.pot <= 0) return 'climb';
  const p = BOT_SKILL[o.step - 1] ?? 0.5;
  const risk = (1 - p) * o.pot;
  const gain = p * o.value * 0.75;
  let brave = gain / (gain + risk);
  if (o.total < o.best) brave += Math.min(0.35, (o.best - o.total) / (o.value * 4));
  else brave -= 0.12;
  return rnd() < brave ? 'climb' : 'bank';
}
