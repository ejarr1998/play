import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateQuestion } from '../src/lib/bank';
import { bankValue, botChoice, CLIMB_STEPS, climbValues, defaultChoice, majority, pickClimb, resolveClimb, tieWinner } from '../src/lib/climb';
import { TEAM_STYLE, type ClimbQuestion, type Question } from '../src/lib/types';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8')).questions as Question[];
const qs = load('climb.json') as ClimbQuestion[];

describe('push your luck rules', () => {
  it('climbing puts the points at risk; a miss drops to the last banked spot', () => {
    let at = { safe: 5000, pot: 0 };
    at = resolveClimb(at, 'climb', true, 400);
    at = resolveClimb(at, 'climb', true, 800);
    expect(at).toEqual({ safe: 5000, pot: 1200 });
    expect(resolveClimb(at, 'climb', false, 1200)).toEqual({ safe: 5000, pot: 0 });
  });
  it('banking keeps the points even on a miss, and pays a quarter when right', () => {
    const at = { safe: 5000, pot: 1200 };
    expect(resolveClimb(at, 'bank', false, 1200)).toEqual({ safe: 6200, pot: 0 });
    expect(resolveClimb(at, 'bank', true, 1200)).toEqual({ safe: 6500, pot: 0 });
  });
  it('values rise every question, grow with the gap, and quarter cleanly', () => {
    for (const gap of [0, 1500, 2900, 3333, 9000]) {
      const v = climbValues([5000, 5000 + gap]);
      expect(v).toHaveLength(CLIMB_STEPS);
      v.forEach((x, i) => {
        if (i) expect(x).toBeGreaterThan(v[i - 1]!);
        expect(Number.isInteger(bankValue(x))).toBe(true);
      });
      if (gap <= 5000) expect(v.reduce((a, b) => a + b)).toBeGreaterThan(gap * 2);
    }
  });
  it('a team that never chooses keeps its points', () => {
    expect(defaultChoice(500)).toBe('bank');
    expect(defaultChoice(0)).toBe('climb');
    expect(majority(['climb', 'climb', 'bank'])).toBe('climb');
    expect(majority(['climb', 'bank'])).toBeNull();
    expect(majority([])).toBeNull();
  });
  it('tiebreak: nearest either way, then first to lock', () => {
    expect(tieWinner(100, [{ team: 't0', value: 90, at: 1 }, { team: 't1', value: 105, at: 2 }])).toBe('t1');
    expect(tieWinner(100, [{ team: 't0', value: 95, at: 9 }, { team: 't1', value: 105, at: 2 }])).toBe('t1');
    expect(tieWinner(100, [])).toBeNull();
  });
  it('robots never bank nothing', () => expect(botChoice({ step: 3, pot: 0, total: 5000, best: 6000, value: 1200 })).toBe('climb'));
});

describe('push your luck questions', () => {
  it('are valid, sourced, and unique', () => {
    expect(qs.map((q) => [q.id, validateQuestion(q)]).filter(([, e]) => e!.length)).toEqual([]);
    expect(qs.filter((q) => !q.source)).toEqual([]);
    const all = [...qs, ...load('questions.json')].map((q) => q.id);
    expect(new Set(all).size).toBe(all.length);
  });
  it('fill every step, with three of each held back from playtests', () => {
    for (let s = 1; s <= CLIMB_STEPS; s++) {
      expect(qs.filter((q) => q.step === s && !q.reserve).length).toBeGreaterThanOrEqual(4);
      expect(qs.filter((q) => q.step === s && q.reserve)).toHaveLength(3);
    }
  });
  it('never use a team name as an answer option', () => {
    const names = Object.values(TEAM_STYLE).map((t) => t.name.toLowerCase());
    expect(qs.flatMap((q) => [q.answer, ...q.choices]).filter((o) => names.some((n) => o.toLowerCase().includes(n)))).toEqual([]);
  });
  it('a game goes easiest to hardest, and four games in a row never repeat', () => {
    const seen: Record<string, number> = {};
    for (let g = 1; g <= 4; g++) {
      const picked = pickClimb(qs.filter((q) => !q.reserve), (id) => seen[id] ?? 0);
      expect(picked.map((q) => q.step)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(picked.filter((q) => seen[q.id])).toEqual([]);
      picked.forEach((q) => (seen[q.id] = g));
    }
  });

  it('never repeats a question the earlier rounds already asked that night', () => {
    const twins = qs.filter((q) => q.clash);
    const seen = new Set(twins.map((q) => q.clash!));
    for (let n = 0; n < 200; n++) expect(pickClimb(qs, (id) => (seen.has(id) ? 1 : 0)).filter((q) => q.clash)).toEqual([]);
  });

  it('every question with the same answer or prompt as an earlier-round question is linked to it', () => {
    const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/^(the|an?) /, '').trim();
    const main = load('questions.json');
    const answerOf = (q: Question) => ('answer' in q ? norm(q.answer) : '');
    for (const q of qs) {
      const twins = main.filter((m) => norm(m.prompt) === norm(q.prompt) || answerOf(m) === norm(q.answer));
      if (twins.length) expect(twins.map((m) => m.id), q.id).toContain(q.clash);
      if (q.clash) expect(main.some((m) => m.id === q.clash), q.id).toBe(true);
    }
  });
});
