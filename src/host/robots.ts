import { serverTimestamp } from 'firebase/database';
import { serverNow } from '../lib/firebase';
import { isRobot, ROBOT, robotAnswer, robotName, robotUid, robotWager } from '../lib/robots';
import type { TeamId } from '../lib/types';
import type { HostEngine } from './engine';

const between = (a: number, b: number) => a + Math.random() * (b - a);

/** Seconds a robot takes to lock in, by round. */
const THINK: Record<string, [number, number]> = { closest: [6, 14], ranked: [10, 20], survey: [10, 22], final: [8, 16] };

/**
 * Practice games: robots captain any team without a person on it, so one person can play a whole
 * game. They answer through the same database paths as phones, so the rest of the engine can't
 * tell the difference. A person who joins mid-game takes a robot's place (see autoAssignNewPlayers).
 */
export class Robots {
  private readonly engine: HostEngine;
  /** When each robot makes its next move, by question and team. Made up on first sight. */
  private plans = new Map<string, number>();

  constructor(engine: HostEngine) {
    this.engine = engine;
  }

  /** Puts a robot on every empty team. Returns the paths to write. */
  fill(): Record<string, unknown> {
    const e = this.engine;
    const paths: Record<string, unknown> = {};
    for (const t of e.activeTeamIds()) {
      if (Object.keys(e.teams[t]!.members ?? {}).length) continue;
      const uid = robotUid(t);
      paths[`players/${uid}`] = { name: robotName(t), joinedAt: serverNow(), online: true };
      paths[`teams/${t}/members/${uid}`] = true;
      paths[`teams/${t}/captain`] = uid;
    }
    return paths;
  }

  /** Paths that take every robot back out (return to the lobby). */
  clear(): Record<string, unknown> {
    const e = this.engine;
    this.plans.clear();
    const paths: Record<string, unknown> = {};
    for (const t of e.activeTeamIds()) {
      const uid = robotUid(t);
      if (!e.teams[t]!.members?.[uid]) continue;
      Object.assign(paths, this.removeFrom(t));
      paths[`teams/${t}/captain`] = null;
    }
    return paths;
  }

  removeFrom(t: TeamId): Record<string, unknown> {
    return { [`players/${robotUid(t)}`]: null, [`teams/${t}/members/${robotUid(t)}`]: null };
  }

  private plan(key: string, make: () => number) {
    if (!this.plans.has(key)) this.plans.set(key, make());
    return this.plans.get(key)!;
  }

  /** Called on every engine tick: makes any move that is due. */
  tick() {
    const s = this.engine.state;
    if (s.question?.mechanic === 'climb') return; // Push Your Luck moves its own robots
    for (const t of this.engine.activeTeamIds()) {
      if (!isRobot(this.engine.teams[t]!.captain)) continue;
      if (s.phase === 'wager') this.wager(t);
      else if (s.phase === 'question' && s.question?.mechanic === 'speed') this.speed(t);
      else if (s.phase === 'question' || s.phase === 'final') this.answer(t);
    }
  }

  private wager(t: TeamId) {
    const e = this.engine;
    if (e.wagers[t] != null) return;
    const due = this.plan(`${e.state.phaseAt}:wager:${t}`, () => serverNow() + between(4000, 10_000));
    if (serverNow() >= due) void e.write({ [`wagers/${t}`]: robotWager(e.teams[t]!.score ?? 0) });
  }

  private answer(t: TeamId) {
    const e = this.engine;
    const q = e.current();
    if (!q || e.answers[t]?.locked) return;
    const [a, b] = THINK[q.mechanic]!;
    const due = this.plan(`${e.state.phaseAt}:${t}`, () => serverNow() + between(a, b) * 1000);
    if (serverNow() >= due) this.lock(t);
  }

  private speed(t: TeamId) {
    const e = this.engine;
    const s = e.state;
    const id = `${s.phaseAt}:${t}`;
    if (s.judging === t) {
      if (e.answers[t]?.locked) return;
      const due = this.plan(`${id}:pick`, () => serverNow() + between(1200, 2800));
      if (serverNow() >= due) this.lock(t);
      return;
    }
    if (s.judging || s.lockedOut?.[t] || e.buzzes[t] || s.typing?.since == null) return;
    // The point in the typed question where this robot knows it, or never.
    const at = this.plan(`${id}:buzz`, () => (Math.random() < ROBOT.speedBuzz ? between(0.55, 1.25) * e.typingTotal() : Infinity));
    if (e.typedAt(serverNow()) >= at) {
      void e.write({ [`buzzes/${s.question!.key}/${t}`]: { uid: robotUid(t), name: robotName(t), at: serverTimestamp(), pressedAt: serverNow() } });
    }
  }

  private lock(t: TeamId) {
    const e = this.engine;
    const value = robotAnswer(e.current()!, e.pool, e.priv.rankedCorrect);
    void e.write({ [`answers/${e.state.question!.key}/${t}`]: { value, by: robotUid(t), locked: true, at: serverNow() } });
  }
}
