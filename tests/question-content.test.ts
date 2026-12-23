import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN, packsIn, validateQuestion } from '../src/lib/bank';
import { matchSurvey, normalize } from '../src/lib/scoring';
import type { Question, QuestionBank } from '../src/lib/types';

// Content rules for the question banks, on top of the schema checks in bank.test.ts.
const load = (file: string) => (JSON.parse(readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8')) as QuestionBank).questions;

describe.each([
  { file: 'questions.json', games: 3 },
  { file: 'practice.json', games: 3 },
])('question content: $file', ({ file, games }) => {
  const qs = load(file);
  const of = <M extends Question['mechanic']>(m: M) => qs.filter((q) => q.mechanic === m) as Extract<Question, { mechanic: M }>[];

  it(`has at least ${games} full games of every round`, () => {
    for (const r of DEFAULT_PLAN) expect(of(r.mechanic).length, r.mechanic).toBeGreaterThanOrEqual(r.count * games);
  });

  it.runIf(file === 'questions.json')('has at least three questions for the older Final Wager', () => {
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

describe('packs in the real game', () => {
  const main = load('questions.json');
  const all = [...main, ...load('climb.json')];

  it('there are seven, each a whole game with a spare for a tie-break', () => {
    expect(packsIn(all)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const n of packsIn(all)) {
      const pack = all.filter((q) => q.pack === n);
      const count = (m: Question['mechanic']) => pack.filter((q) => q.mechanic === m).length;
      expect(count('closest'), `pack ${n} closest`).toBe(6);
      expect(count('ranked'), `pack ${n} ranked`).toBe(4);
      expect(count('survey'), `pack ${n} survey`).toBe(4);
      expect(count('speed'), `pack ${n} speed`).toBeGreaterThanOrEqual(8); // extras make a replay fresher
      expect(pack.flatMap((q) => (q.mechanic === 'climb' ? q.step : [])).sort(), `pack ${n} final`).toEqual([1, 2, 3, 4, 5, 6]);
    }
  });

  it('no question gives away an answer to another one in its pack', () => {
    const bare = (s: string) => normalize(s.toLowerCase().replace(/^(the|an?) /, ''));
    const text = (q: Question) => ` ${normalize(JSON.stringify({ ...q, id: '', source: '', clash: '' }).replace(/(\d),(?=\d{3})/g, '$1'))} `;
    const leaks = all.flatMap((q) => {
      if (!q.pack || !('answer' in q)) return [];
      const a = bare(String(q.answer));
      return a.length < 3 ? [] : all.filter((o) => o !== q && o.pack === q.pack && o.mechanic !== 'survey' && text(o).includes(` ${a} `)).map((o) => `${o.id} mentions "${a}" (${q.id})`);
    });
    expect(leaks).toEqual([]);
  });

  it('the final never asks what an earlier round of any pack asks', () => {
    const answer = (q: Question) => ('answer' in q ? normalize(String(q.answer).toLowerCase()) : '');
    const packed = new Map(main.filter((q) => q.pack).map((q) => [q.id, q]));
    // Same answer, but a different question.
    const fine = ['cb-poinsettia', 'cb-croissant', 'cb-twinkie'];
    expect(all.filter((q) => q.mechanic === 'climb' && q.clash && packed.has(q.clash) && !fine.includes(q.id)).map((q) => `${q.id} ${answer(q)}`)).toEqual([]);
  });
});

describe('practice questions', () => {
  const real = [...load('questions.json'), ...load('climb.json')];
  const practice = load('practice.json');

  it('are all playable, with unique ids', () => {
    expect(practice.map((q) => [q.id, validateQuestion(q)] as const).filter(([, e]) => e.length)).toEqual([]);
    expect(new Set(practice.map((q) => q.id)).size).toBe(practice.length);
  });

  it('come in three packs, each exactly one whole game with a spare for a tie-break', () => {
    expect(packsIn(practice)).toEqual([1, 2, 3]);
    for (const n of packsIn(practice)) {
      const pack = practice.filter((q) => q.pack === n);
      const count = (m: Question['mechanic']) => pack.filter((q) => q.mechanic === m).length;
      for (const r of DEFAULT_PLAN) expect(count(r.mechanic), `pack ${n} ${r.mechanic}`).toBe(r.count + (r.mechanic === 'closest' ? 1 : 0));
      expect(pack.flatMap((q) => (q.mechanic === 'climb' ? q.step : [])), `pack ${n} final`).toEqual([1, 2, 3, 4, 5, 6]);
    }
    expect(practice.every((q) => q.pack)).toBe(true);
  });

  it('share nothing with the real game', () => {
    const ids = new Set(real.map((q) => q.id));
    const prompts = new Set(real.map((q) => normalize(q.prompt)));
    expect(practice.filter((q) => ids.has(q.id) || prompts.has(normalize(q.prompt))).map((q) => q.id)).toEqual([]);
  });

  it('do not give away a typed or picked answer from the real game', () => {
    // Survey boards only list everyday words. These pairs share a word and nothing else, such as
    // gold medals and the chemical symbol for gold.
    const harmless = new Set(['p3-cl-phelps sp-gold', 'p2-rk-marvel sp-mariah-no1', 'p3-rk-newer-xmas sp-mariah-no1', 'p2-rk-marvel sp-polar-skin', 'p2-rk-marvel cb-polar-bear']);
    const text = practice.filter((q) => q.mechanic !== 'survey').map((q) => ({ id: q.id, words: ` ${normalize(JSON.stringify({ ...q, source: '', id: '' }))} ` }));
    const leaks = real.flatMap((r) =>
      (r.mechanic === 'speed' || r.mechanic === 'final' || r.mechanic === 'climb') && r.answer.length > 3
        ? text.filter((p) => p.words.includes(` ${normalize(r.answer)} `) && !harmless.has(`${p.id} ${r.id}`)).map((p) => `${p.id} mentions "${r.answer}" (${r.id})`)
        : [],
    );
    expect(leaks).toEqual([]);
  });
});
