import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { freshCount, questionsForRound, topicOf, validateQuestion } from '../src/lib/bank';
import type { Mechanic, Question } from '../src/lib/types';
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
  it('a round never repeats a question and mixes topics', () => {
    const qs = questionsForRound(bank.questions, 'speed', 8);
    expect(qs).toHaveLength(8);
    expect(new Set(qs.map((q) => q.id)).size).toBe(qs.length);
    expect(qs.every((q) => q.mechanic === 'speed')).toBe(true);
    // 8 speed questions across 6 topic families: no family more than twice.
    const per = count(qs.map((q) => topicOf(q.category)));
    expect(Math.max(...Object.values(per))).toBeLessThanOrEqual(2);
    // and never the same family twice in a row when avoidable
    for (let i = 1; i < qs.length; i++) expect(topicOf(qs[i].category)).not.toBe(topicOf(qs[i - 1].category));
  });

  it('back-to-back games use no repeats until the bank runs out, then the oldest first', () => {
    const plan: [Mechanic, number][] = [['closest', 5], ['ranked', 4], ['speed', 8], ['survey', 4], ['final', 1]];
    const seen: Record<string, number> = {};
    const lastPlayed = (id: string) => seen[id] ?? 0;
    const perGame = (m: Mechanic) => plan.find(([x]) => x === m)![1];
    const total = (m: Mechanic) => bank.questions.filter((q) => q.mechanic === m).length;
    for (let game = 1; game <= 12; game++) {
      const exclude = new Set<string>();
      for (const [m, n] of plan) {
        const fresh = freshCount(bank.questions, m, exclude, lastPlayed);
        const qs = questionsForRound(bank.questions, m, n, { exclude, lastPlayed });
        // Every fresh question is used before any repeat.
        const repeats = qs.filter((q) => seen[q.id]);
        expect(repeats.length).toBe(Math.max(0, Math.min(n, total(m)) - fresh));
        // Repeats come from the oldest game available.
        if (repeats.length) {
          const oldestLeft = Math.min(...bank.questions.filter((q) => q.mechanic === m && seen[q.id]).map((q) => seen[q.id]));
          expect(Math.min(...repeats.map((q) => seen[q.id]))).toBe(oldestLeft);
        }
        qs.forEach((q) => exclude.add(q.id));
      }
      exclude.forEach((id) => (seen[id] = game));
      void perGame;
    }
  });

  it('later rounds lean toward topics the game has not had yet', () => {
    const pool: Question[] = [
      ...['a', 'b', 'c', 'd'].map((x) => q(`x${x}`, 'Christmas Movies')),
      ...['a', 'b', 'c', 'd'].map((x) => q(`y${x}`, 'Sports')),
    ];
    const qs = questionsForRound(pool, 'closest', 2, { topicCounts: { christmas: 5 } });
    expect(qs.every((x) => x.category === 'Sports')).toBe(true);
  });
});

function count(xs: string[]) {
  const out: Record<string, number> = {};
  for (const x of xs) out[x] = (out[x] ?? 0) + 1;
  return out;
}

function q(id: string, category: string): Question {
  return { id, mechanic: 'closest', category, difficulty: 1, prompt: id, answer: 1 };
}
