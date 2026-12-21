import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN } from '../src/lib/bank';
import { matchSurvey } from '../src/lib/scoring';
import type { Question, QuestionBank } from '../src/lib/types';

// Content rules for the real question bank, on top of the schema checks in bank.test.ts.
const bank = JSON.parse(readFileSync(new URL('../public/questions.json', import.meta.url), 'utf8')) as QuestionBank;
const qs = bank.questions as (Question & { verified?: string })[];
const of = <M extends Question['mechanic']>(m: M) => qs.filter((q) => q.mechanic === m) as Extract<Question, { mechanic: M }>[];

describe('question bank content', () => {
  it('has at least three full games of every round, plus the final', () => {
    for (const r of DEFAULT_PLAN) expect(of(r.mechanic).length, r.mechanic).toBeGreaterThanOrEqual(r.count * 3);
    expect(of('final').length).toBeGreaterThanOrEqual(3);
  });

  it('every answer that is not a survey estimate cites a source', () => {
    const missing = qs.filter((q) => q.verified !== 'estimate' && !q.source?.trim()).map((q) => q.id);
    expect(missing).toEqual([]);
  });

  it('marks every survey board as a real poll or an estimate', () => {
    const bad = of('survey').filter((q) => !['source', 'estimate'].includes((q as { verified?: string }).verified ?? '')).map((q) => q.id);
    expect(bad).toEqual([]);
  });

  it('closest answers are whole, positive numbers', () => {
    const bad = of('closest').filter((q) => !Number.isInteger(q.answer) || q.answer <= 0).map((q) => q.id);
    expect(bad).toEqual([]);
  });

  it('ranked items all have a detail to show at the reveal', () => {
    const bad = of('ranked').filter((q) => q.items.some((i) => !i.detail?.trim())).map((q) => q.id);
    expect(bad).toEqual([]);
  });

  it('speed prompts are a sensible length to type out word by word', () => {
    const bad = of('speed').map((q) => [q.id, q.prompt.split(/\s+/).length] as const).filter(([, n]) => n < 6 || n > 30);
    expect(bad).toEqual([]);
  });

  it('speed prompts do not contain the answer', () => {
    const bad = of('speed').filter((q) => q.prompt.toLowerCase().includes(q.answer.toLowerCase()) && q.answer.length > 3).map((q) => q.id);
    expect(bad).toEqual([]);
  });

  it('survey answer texts and accepts do not collide across slots', () => {
    const bad: string[] = [];
    for (const q of of('survey')) {
      const seen = new Map<string, number>();
      q.answers.forEach((a, i) =>
        [a.text, ...(a.accept ?? [])].forEach((t) => {
          const k = t.toLowerCase().trim();
          if (seen.has(k) && seen.get(k) !== i) bad.push(`${q.id}: "${t}"`);
          seen.set(k, i);
        }),
      );
    }
    expect(bad).toEqual([]);
  });

  it('every survey answer and synonym is scored to its own slot by the real matcher', () => {
    const bad: string[] = [];
    for (const q of of('survey'))
      q.answers.forEach((a, i) =>
        [a.text, ...(a.accept ?? [])].forEach((t) => {
          const hit = matchSurvey(q, t);
          if (hit !== i) bad.push(`${q.id}: "${t}" hits slot ${hit}, not ${i}`);
        }),
      );
    expect(bad).toEqual([]);
  });
});
