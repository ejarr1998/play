import { get, ref } from 'firebase/database';
import {
  ANSWER_SECONDS, botChoice, botRight, CHOICES_TIMING, CHOOSE_SECONDS, climbValues, CLIMB_STEPS, defaultChoice, HOW_TIMING, majority, pickClimb,
  resolveClimb, TIE_BONUS, TIE_SECONDS, tieWinner,
} from '../lib/climb';
import { questionsForRound } from '../lib/bank';
import { db, serverNow } from '../lib/firebase';
import { shuffle } from '../lib/teams';
import type { AnswerValue, ClimbChoice, ClimbQuestion, ClimbState, Suggestion, TeamId } from '../lib/types';
import type { HostEngine } from './engine';

/** Where the playtest starts everyone. The first team with a real player takes the first score. */
export const PLAYTEST_STARTS = {
  close: { label: 'Close game', scores: [4900, 5300, 4600, 5100] },
  behind: { label: "You're last", scores: [3100, 6200, 5200, 4300] },
  ahead: { label: "You're first", scores: [6200, 5200, 4300, 3100] },
} as const;
export type PlaytestStart = keyof typeof PLAYTEST_STARTS;

const BOT_NAMES: Record<TeamId, string> = { t0: 'Robot Dasher', t1: 'Robot Comet', t2: 'Robot Blitzen', t3: 'Robot Vixen' };
const botUid = (t: TeamId) => `bot-${t}`;

type Votes = Record<string, Suggestion> | null;

/**
 * Runs Push Your Luck on the TV. Phones write to the same `answers` and `suggestions` paths as
 * every other round (choices included, so rivals can't read them), which means the round needs
 * no database rule of its own.
 */
export class ClimbRound {
  start: PlaytestStart = 'close';
  private readonly engine: HostEngine;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(engine: HostEngine) {
    this.engine = engine;
  }

  /** True while the round (not the final scoreboard) is on screen. */
  active() {
    const s = this.engine.state;
    return !!s.climb && s.phase !== 'over' && s.phase !== 'lobby';
  }

  private get climb(): ClimbState {
    return this.engine.state.climb!;
  }

  private question(): ClimbQuestion | null {
    const e = this.engine;
    const q = e.pool.find((x) => x.id === e.priv.roundQs[this.climb.step - 1]);
    return q?.mechanic === 'climb' ? q : null;
  }

  // ---------- Flow ----------

  /** Playtest: robots take any team nobody joined, everyone gets a score, and the round begins. */
  async startPlaytest() {
    const e = this.engine;
    await e.exclusive(async () => {
      if (e.state.phase !== 'lobby') return;
      const ids = e.activeTeamIds();
      const isHuman = (t: TeamId) => Object.keys(e.teams[t]?.members ?? {}).some((u) => e.players[u]);
      const bots = ids.filter((t) => !isHuman(t));
      const paths: Record<string, unknown> = {};
      for (const t of bots) {
        paths[`players/${botUid(t)}`] = { name: BOT_NAMES[t], joinedAt: serverNow(), online: true };
        paths[`teams/${t}/members`] = { [botUid(t)]: true };
        paths[`teams/${t}/captain`] = botUid(t);
      }
      const order = [...ids.filter(isHuman), ...bots];
      const scores: Partial<Record<TeamId, number>> = {};
      order.forEach((t, i) => {
        scores[t] = PLAYTEST_STARTS[this.start].scores[i]!;
        paths[`teams/${t}/score`] = scores[t];
      });
      e.priv.bots = bots;
      e.priv.game = 1;
      await e.write(paths);
      await this.begin(scores);
    });
  }

  removeBot(t: TeamId) {
    return { [`players/${botUid(t)}`]: null, [`teams/${t}/members/${botUid(t)}`]: null, [`teams/${t}/captain`]: null };
  }

  /** The title card. Called with the scores from the rest of the night. */
  async begin(scores = this.engine.scores()) {
    const e = this.engine;
    const pool = e.pool.filter((q): q is ClimbQuestion => q.mechanic === 'climb' && !(e.playtest && q.reserve));
    const qs = pickClimb(pool, e.lastPlayed);
    if (qs.length < CLIMB_STEPS) {
      await e.setState({ phase: 'over', deadline: null });
      return;
    }
    e.priv.roundQs = qs.map((q) => q.id);
    await e.savePrivate();
    const zero = Object.fromEntries(Object.keys(scores).map((t) => [t, 0]));
    await e.setState({
      phase: 'climbIntro',
      question: null,
      reveal: null,
      deadline: null,
      lockedOut: null,
      judging: null,
      prevScores: scores,
      climb: { step: 1, values: climbValues(Object.values(scores) as number[]), start: scores, safe: scores, pot: zero },
    });
  }

  async next() {
    const e = this.engine;
    const s = e.state;
    switch (s.phase) {
      case 'climbIntro':
        return this.showHow();
      case 'climbHow':
        return this.timeUp();
      case 'climbReady':
        // Nobody has anything to lose yet, so the first question has no choice: everyone climbs.
        return e.exclusive(() => this.openAnswer());
      case 'climbReveal':
        return e.exclusive(async () => {
          if (this.climb.step < this.climb.values.length) await this.openChoose();
          else await this.finish();
        });
      case 'tieReveal':
        return e.exclusive(async () => {
          const w = this.climb.tie?.winner;
          if (w) await this.end({ [w]: TIE_BONUS });
          else await this.openTie(this.climb.tie?.teams ?? []);
        });
      default:
        return this.timeUp();
    }
  }

  /** Plays the how-to-play, or plays it again from the rules card. It moves on by itself. */
  async showHow() {
    const e = this.engine;
    await e.exclusive(async () => {
      if (e.state.phase !== 'climbIntro' && e.state.phase !== 'climbReady') return;
      await e.setState({ phase: 'climbHow', deadline: serverNow() + HOW_TIMING.done });
    });
  }

  /** The clock ran out, everyone locked, or the host moved it along. */
  async timeUp() {
    const e = this.engine;
    await e.exclusive(async () => {
      const s = e.state;
      if (s.phase === 'climbHow') await e.setState({ phase: 'climbReady', deadline: null });
      else if (s.phase === 'climbChoices') await this.openAnswer();
      else if (s.phase === 'question' && s.question?.stage === 'choose') await this.closeChoose();
      else if (s.phase === 'question' && s.question?.stage === 'answer') await this.closeAnswer();
      else if (s.phase === 'question' && s.question?.stage === 'tie') await this.closeTie();
    });
  }

  private async openChoose() {
    const e = this.engine;
    const climb: ClimbState = { ...this.climb, step: this.climb.step + 1, choice: null, late: null, result: null };
    e.state = { ...e.state, climb };
    const q = this.question();
    if (!q) return this.finish();
    const key = `climb${climb.step}pick`;
    e.watchQuestion(key);
    await e.setState(
      {
        phase: 'question',
        climb,
        reveal: null,
        question: { key, mechanic: 'climb', stage: 'choose', category: q.category, prompt: '', number: climb.step, of: climb.values.length, value: climb.values[climb.step - 1] },
        deadline: serverNow() + CHOOSE_SECONDS * 1000,
      },
      this.settledScores(),
    );
    this.runBots();
  }

  private async closeChoose() {
    const e = this.engine;
    const key = e.state.question!.key;
    const choice: ClimbState['choice'] = {};
    const late: ClimbState['late'] = {};
    for (const t of e.activeTeamIds()) {
      const v = e.answers[t]?.value;
      if (v === 'climb' || v === 'bank') choice[t] = v;
      else {
        choice[t] = ((await this.teamVote(key, t)) as ClimbChoice | null) ?? defaultChoice(this.climb.pot[t] ?? 0);
        late[t] = true;
      }
    }
    await e.setState({ phase: 'climbChoices', climb: { ...this.climb, choice, late }, deadline: serverNow() + CHOICES_TIMING.done });
  }

  private async openAnswer() {
    const e = this.engine;
    const q = this.question();
    if (!q) return this.finish();
    const step = this.climb.step;
    e.markPlayed(q.id);
    const climb = step === 1 ? { ...this.climb, choice: Object.fromEntries(e.activeTeamIds().map((t) => [t, 'climb' as const])) } : this.climb;
    const key = `climb${step}`;
    e.watchQuestion(key);
    await e.setState({
      phase: 'question',
      climb,
      question: {
        key, mechanic: 'climb', stage: 'answer', category: q.category, prompt: q.prompt, number: step, of: climb.values.length,
        value: climb.values[step - 1], choices: shuffle([q.answer, ...q.choices]),
      },
      deadline: serverNow() + ANSWER_SECONDS * 1000,
    });
    this.runBots();
  }

  private async closeAnswer() {
    const e = this.engine;
    const q = this.question();
    if (!q) return;
    const c = this.climb;
    const key = e.state.question!.key;
    const value = c.values[c.step - 1]!;
    const safe = { ...c.safe };
    const pot = { ...c.pot };
    const result: NonNullable<ClimbState['result']> = {};
    for (const t of e.activeTeamIds()) {
      const given = String(e.answers[t]?.value ?? (await this.teamVote(key, t)) ?? '');
      const right = given === q.answer;
      const at = { safe: safe[t] ?? 0, pot: pot[t] ?? 0 };
      result[t] = { right, given, from: at.safe + at.pot, fromSafe: at.safe };
      const to = resolveClimb(at, c.choice?.[t] ?? 'climb', right, value);
      safe[t] = to.safe;
      pot[t] = to.pot;
    }
    await e.setState({
      phase: 'climbReveal',
      climb: { ...c, safe, pot, result },
      reveal: { answer: q.answer, fact: q.fact ?? '', points: {}, notes: {}, given: {} },
      deadline: null,
    });
  }

  private total(t: TeamId) {
    return (this.climb.safe[t] ?? 0) + (this.climb.pot[t] ?? 0);
  }

  /** Scores move once a reveal has played out, so phones never give away the result early. */
  private settledScores() {
    return Object.fromEntries(this.engine.activeTeamIds().map((t) => [`teams/${t}/score`, this.total(t)]));
  }

  private async finish() {
    const ids = this.engine.activeTeamIds();
    const best = Math.max(...ids.map((t) => this.total(t)));
    const top = ids.filter((t) => this.total(t) === best);
    if (top.length > 1) await this.openTie(top);
    else await this.end();
  }

  private async openTie(teams: TeamId[]) {
    const e = this.engine;
    const q = questionsForRound(e.pool, 'closest', 1, { exclude: new Set(Object.keys(e.priv.used)), lastPlayed: e.lastPlayed })[0];
    if (!q || q.mechanic !== 'closest') return this.end();
    e.priv.used[q.id] = true;
    e.priv.finalId = q.id;
    await e.savePrivate();
    e.markPlayed(q.id);
    const n = (this.climb.tie?.n ?? 0) + 1;
    const key = `climbtie${n}`;
    e.watchQuestion(key);
    await e.setState(
      {
        phase: 'question',
        climb: { ...this.climb, tie: { teams, n } },
        reveal: null,
        question: {
          key, mechanic: 'climb', stage: 'tie', category: q.category, prompt: q.prompt, number: n, of: n,
          ...(q.unit ? { unit: q.unit } : {}), ...(q.format ? { format: q.format } : {}),
        },
        deadline: serverNow() + TIE_SECONDS * 1000,
      },
      this.settledScores(),
    );
    this.runBots();
  }

  private tieQuestion() {
    const q = this.engine.pool.find((x) => x.id === this.engine.priv.finalId);
    return q?.mechanic === 'closest' ? q : null;
  }

  private async closeTie() {
    const e = this.engine;
    const q = this.tieQuestion();
    const tie = this.climb.tie;
    if (!q || !tie) return;
    const values: Partial<Record<TeamId, number>> = {};
    const guesses = tie.teams.flatMap((t) => {
      const v = e.answers[t]?.value;
      if (typeof v !== 'number') return [];
      values[t] = v;
      return [{ team: t, value: v, at: e.lockedAt[t] ?? Infinity }];
    });
    await e.setState({
      phase: 'tieReveal',
      climb: { ...this.climb, tie: { ...tie, values, winner: tieWinner(q.answer, guesses) } },
      reveal: { answer: q.answer.toLocaleString('en-US', { useGrouping: q.format !== 'year' }) + (q.unit ? ` ${q.unit}` : ''), answerValue: q.answer, fact: q.fact ?? '', points: {}, notes: {}, given: {} },
      deadline: null,
    });
  }

  private async end(bonus: Partial<Record<TeamId, number>> = {}) {
    const e = this.engine;
    const points: Partial<Record<TeamId, number>> = {};
    const paths: Record<string, unknown> = {};
    for (const t of e.activeTeamIds()) {
      const score = this.total(t) + (bonus[t] ?? 0);
      paths[`teams/${t}/score`] = score;
      points[t] = score - (this.climb.start[t] ?? 0);
    }
    await e.setState({ phase: 'over', question: null, reveal: { points, notes: {}, given: {} }, deadline: null }, paths);
  }

  /** What a team's phones agreed on, for a captain who never tapped. */
  private async teamVote(key: string, t: TeamId) {
    try {
      const v = (await get(ref(db, `rooms/${this.engine.code}/suggestions/${key}/${t}`))).val() as Votes;
      return majority(Object.values(v ?? {}).map((x) => String(x.value)));
    } catch {
      return null;
    }
  }

  // ---------- Robots ----------

  stop() {
    this.timers.forEach((h) => clearTimeout(h));
    this.timers = [];
  }

  /** After a TV reload, robots that hadn't answered yet still do. */
  resume() {
    if (this.active() && this.engine.state.phase === 'question') this.runBots();
  }

  private runBots() {
    this.stop();
    const e = this.engine;
    const s = e.state;
    const pq = s.question;
    if (!pq?.stage) return;
    const best = Math.max(...e.activeTeamIds().map((t) => this.total(t)));
    for (const t of e.priv.bots ?? []) {
      if (pq.stage === 'tie' && !this.climb.tie?.teams.includes(t)) continue;
      let value: AnswerValue;
      if (pq.stage === 'choose') value = botChoice({ step: pq.number, pot: this.climb.pot[t] ?? 0, total: this.total(t), best, value: pq.value ?? 0 });
      else if (pq.stage === 'answer') {
        const q = this.question()!;
        value = botRight(pq.number) ? q.answer : shuffle(q.choices)[0]!;
      } else {
        const a = this.tieQuestion()?.answer ?? 0;
        value = Math.round(a * (1 + (Math.random() - 0.5) * (pq.format === 'year' ? 0.03 : 0.5)));
      }
      const wait = 2500 + Math.random() * 6500;
      this.timers.push(
        setTimeout(() => {
          if (e.state.question?.key !== pq.key || e.state.phase !== 'question' || e.answers[t]?.locked) return;
          void e.write({ [`answers/${pq.key}/${t}`]: { value, by: botUid(t), locked: true, at: serverNow() } });
        }, wait),
      );
    }
  }
}
