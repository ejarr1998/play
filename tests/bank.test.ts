import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { questionsForRound, validateQuestion } from '../src/lib/bank';
import type { QuestionBank } from '../src/lib/types';

const bank = JSON.parse(readFileSync(new URL('../public/questions.json', import.meta.url), 'utf8')) as QuestionBank;

describe('question bank', () => {
  it('every question is valid', () => {
    const bad = bank.questions.map((q) => [q.id, validateQuestion(q)] as const).filter(([, e]) => e.length);
    expect(bad).toEqual([]);
  });
  it('ids are unique', () => {
    const ids = bank.questions.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('rounds never repeat a question and mix categories', () => {
    const used = new Set<string>();
    const qs = questionsForRound(bank.questions, used, 'speed', 8);
    expect(new Set(qs.map((q) => q.id)).size).toBe(qs.length);
    expect(qs.every((q) => q.mechanic === 'speed')).toBe(true);
  });
});
