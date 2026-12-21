import { describe, expect, it } from 'vitest';
import { balanceTeams } from '../src/lib/teams';
import { buzzOrder, matchSurvey, speedPoints, scoreClosest, scoreRanked, scoreSurvey, textMatches } from '../src/lib/scoring';
import type { Buzz } from '../src/lib/types';

describe('closest wins', () => {
  it('ranks closest under, busts over, shares ties', () => {
    const r = scoreClosest(1857, { t0: 1850, t1: 1871, t2: 1820, t3: 1820 });
    expect(r.points).toEqual({ t0: 500, t1: 0, t2: 250, t3: 250 });
    expect(r.notes.t1).toMatch(/bust/);
  });
  it('gives an exact bonus', () => {
    expect(scoreClosest(10, { t0: 10 }).points.t0).toBe(750);
  });
  it('handles missing answers', () => {
    expect(scoreClosest(10, { t0: NaN }).points.t0).toBe(0);
  });
});

describe('ranked', () => {
  it('scores per position with perfect bonus', () => {
    expect(scoreRanked(['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd'])).toEqual({ points: 600, hits: 4 });
    expect(scoreRanked(['a', 'b', 'c', 'd'], ['b', 'a', 'c', 'd'])).toEqual({ points: 200, hits: 2 });
    expect(scoreRanked(['a', 'b', 'c', 'd'], undefined).points).toBe(0);
  });
});

describe('survey matching', () => {
  const q = { answers: [{ text: 'Cookies', points: 41 }, { text: 'Milk', points: 28 }, { text: 'Carrots', points: 12, accept: ['reindeer food'] }, { text: 'A letter', points: 7 }] };
  it('forgives case, plurals, articles and typos', () => {
    expect(matchSurvey(q, 'cookie')).toBe(0);
    expect(matchSurvey(q, 'COOKEIS')).toBe(0);
    expect(matchSurvey(q, 'the milk')).toBe(1);
    expect(matchSurvey(q, 'Reindeer Food')).toBe(2);
    expect(matchSurvey(q, 'letter')).toBe(3);
    expect(matchSurvey(q, 'beer')).toBe(-1);
  });
  it('counts each answer once', () => {
    expect(scoreSurvey(q, ['cookies', 'cookie', 'milk'])).toEqual({ points: 690, hit: [0, 1] });
  });
  it('does not accept short near-misses', () => {
    expect(textMatches('cat', 'car')).toBe(false);
  });
});

describe('buzz order', () => {
  const b = (at: number, pressedAt: number): Buzz => ({ uid: 'u', name: 'n', at, pressedAt });
  it('credits latency but only up to the cap', () => {
    const order = buzzOrder({ t0: b(1000, 990), t1: b(1100, 900), t2: b(5000, 0) });
    expect(order.map((o) => o.team)).toEqual(['t1', 't0', 't2']);
    expect(order[2].t).toBe(4000);
  });
  it('ignores press times in the future', () => {
    expect(buzzOrder({ t0: b(1000, 9999) })[0].t).toBe(1000);
  });
});

describe('teams', () => {
  it('balances within one and caps at four teams', () => {
    const t = balanceTeams(['a', 'b', 'c', 'd', 'e', 'f', 'g'], 9);
    const sizes = Object.values(t).map((x) => x.length);
    expect(sizes.length).toBe(4);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
  });
});

describe('speed points', () => {
  it('drain from 1000 to 100 in tens', () => {
    expect(speedPoints(0, 6000)).toBe(1000);
    expect(speedPoints(10_000, 6000)).toBe(100);
    expect(speedPoints(5000, 6000) % 10).toBe(0);
  });
});
