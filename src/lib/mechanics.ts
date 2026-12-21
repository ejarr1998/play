import type { Mechanic } from './types';

export const MECHANIC_COLOR: Record<Mechanic, string> = {
  closest: 'var(--gold)',
  ranked: 'var(--ice)',
  speed: 'var(--red)',
  survey: 'var(--mint)',
  final: 'var(--gold)',
  climb: 'var(--gold)',
};

export const MECHANIC_RULE: Record<Mechanic, string> = {
  closest: "Guess the number. Closest without going over wins. Go over and you bust.",
  ranked: 'Put four things in order. Points for every one in the right spot, bonus for all four.',
  speed: 'The question types itself out and the points drain. Buzz early, then pick from four choices.',
  survey: 'We asked people. Name the most popular answers. Three guesses per team.',
  climb: 'Climb for more, or bank what you have. A miss drops you to your last banked branch.',
  final: 'See the category. Bet any of your points. Then the question.',
};

