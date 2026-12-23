import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { robotAnswer, robotWager } from '../src/lib/robots';
import { maxWager } from '../src/lib/scoring';
import type { QuestionBank } from '../src/lib/types';

const pool = (JSON.parse(readFileSync(new URL('../public/practice.json', import.meta.url), 'utf8')) as QuestionBank).questions;

describe('practice robots', () => {
  it('always give an answer the round accepts', () => {
    for (const q of pool) {
      for (let n = 0; n < 200; n++) {
        const a = robotAnswer(q, pool, null);
        if (q.mechanic === 'closest') expect(Number.isInteger(a) && (a as number) >= 0).toBe(true);
        else if (q.mechanic === 'ranked') expect([...(a as string[])].sort()).toEqual(['i0', 'i1', 'i2', 'i3']);
        else if (q.mechanic === 'survey') expect(new Set(a as string[]).size).toBe(3);
        else if (q.mechanic === 'speed') expect([q.answer, ...q.choices]).toContain(a);
        else expect(a).toBeTruthy();
      }
    }
  });

  it('are beatable: sometimes right, sometimes wrong', () => {
    const q = pool.find((x) => x.mechanic === 'speed')!;
    const right = Array.from({ length: 1000 }, () => robotAnswer(q, pool, null)).filter((a) => q.mechanic === 'speed' && a === q.answer).length;
    expect(right).toBeGreaterThan(500);
    expect(right).toBeLessThan(900);
  });

  it('never bet more than the rules allow', () => {
    for (const score of [0, 90, 500, 730, 4210, 12000])
      for (let n = 0; n < 200; n++) {
        const w = robotWager(score);
        expect(w).toBeGreaterThan(0);
        expect(w).toBeLessThanOrEqual(maxWager(score));
      }
  });
});
