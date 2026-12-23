import { describe, expect, it } from 'vitest';
import { KOI } from '../src/fishbowl/characters';
import * as g from '../src/fishbowl/game';

const players = (n = 6): g.Players => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, { name: `P${i}`, joinedAt: i, team: (i % 2) as g.TeamIdx, online: true, n: 2 }]));
const start = (ps = players()) => g.startGame({ ...g.NEW_STATE, phase: 'write' }, ps, 0, () => 0.1);
/** Into the turn, past the countdown. */
const begin = (s: g.State, now = 0) => g.startTurn(s, now);

describe('starting', () => {
  it('needs two people on each team', () => {
    expect(g.startProblem(players(3))).toBeTruthy();
    expect(g.startProblem(players(4))).toBeNull();
    expect(start(players(3)).phase).toBe('write');
  });
  it('puts every word in the bowl once', () => {
    const s = start();
    expect(s.bowl.slice().sort()).toEqual(g.wordIds(players()).sort());
    expect(s.bowl).toHaveLength(12);
  });
  it('new players join the smaller team', () => {
    expect(g.smallerTeam({})).toBe(0);
    expect(g.smallerTeam(players(3))).toBe(1);
  });
});

describe('mixing up the teams', () => {
  it('is always even and always changes who is with whom, from 2 to 12 players', () => {
    for (let n = 2; n <= 12; n++) {
      let now = Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, { name: `P${i}`, team: i % 2, joinedAt: i }])) as unknown as g.Players;
      for (let k = 0; k < 200; k++) {
        const next = g.mixTeams(now);
        const ids = Object.keys(now);
        const moved = ids.filter((u) => next[u] !== now[u].team).length;
        const ones = ids.filter((u) => next[u] === 1).length;
        expect(Math.abs(n - 2 * ones)).toBeLessThanOrEqual(1);
        expect(moved).toBeGreaterThan(0);
        if (n > 2) expect(moved).toBeLessThan(n);
        now = Object.fromEntries(ids.map((u) => [u, { ...now[u], team: next[u] }])) as g.Players;
      }
    }
  });
});

describe('a turn', () => {
  it('counts down before the clock and ignores taps until then', () => {
    const s = begin(start(), 1000);
    expect(s.turn!.deadline).toBe(1000 + g.LEAD_MS + 60_000);
    expect(g.gotIt(s, 'x', 2000)).toBe(s);
  });
  it('scores a word and draws the next', () => {
    const s = begin(start());
    const n = g.gotIt(s, 'Moonwalk', 5000);
    expect(n.scores[s.turn!.team]).toBe(1);
    expect(g.wordsLeft(n)).toBe(11);
    expect(n.turn!.word).toBe(s.bowl[0]);
  });
  it('skipping keeps the word in the bowl, and the last word cannot be skipped', () => {
    const s = begin(start());
    const n = g.skip(s, 5000);
    expect(n.bowl.at(-1)).toBe(s.turn!.word);
    expect(g.wordsLeft(n)).toBe(12);
    const one = { ...s, bowl: [] };
    expect(g.skip(one, 5000)).toBe(one);
  });
  it('undo restores the word and the point', () => {
    const s = begin(start());
    expect(g.undo(g.gotIt(s, 'x', 5000), 6000)).toEqual(s);
  });
  it('cannot be ended before the deadline', () => {
    const s = begin(start());
    expect(g.endTurn(s, players(), null, 10_000)).toBe(s);
  });
  it('hands over to the other team with every unguessed word back', () => {
    const s = g.gotIt(begin(start()), 'Moonwalk', 5000);
    const n = g.endTurn(s, players(), null, 70_000);
    expect(n.phase).toBe('ready');
    expect(n.turn!.team).not.toBe(s.turn!.team);
    expect(n.bowl).toHaveLength(11);
    expect(n.last!.got).toEqual(['Moonwalk']);
  });
  it('counts a word guessed on the buzzer', () => {
    const s = begin(start());
    const n = g.endTurn(s, players(), 'Hot tub', 70_000);
    expect(n.scores[s.turn!.team]).toBe(1);
    expect(n.bowl).toHaveLength(11);
  });
});

describe('clue givers', () => {
  it('rotate through the team and pass over phones that dropped off', () => {
    const ps = players();
    expect(g.nextGiver(ps, 0, '')).toBe('p0');
    expect(g.nextGiver(ps, 0, 'p0')).toBe('p2');
    expect(g.nextGiver(ps, 0, 'p4')).toBe('p0');
    ps.p2.online = false;
    expect(g.nextGiver(ps, 0, 'p0')).toBe('p4');
  });
  it('the host can pass a turn to a teammate without losing the word', () => {
    const s = begin(start());
    const n = g.skipGiver(s, players(), 5000);
    expect(n.turn!.team).toBe(s.turn!.team);
    expect(n.turn!.giver).not.toBe(s.turn!.giver);
    expect(n.bowl).toHaveLength(12);
  });
});

describe('rounds', () => {
  const empty = (s: g.State, now: number) => {
    while (s.phase === 'turn') s = g.gotIt(s, 'w', now);
    return s;
  };
  it('emptying the bowl ends the round and carries the time over', () => {
    const s = empty(begin(start()), 23_000);
    expect(s.phase).toBe('roundEnd');
    expect(s.carry).toBe(40_000);
    const n = g.nextRound(s, players(), 30_000);
    expect(n.round).toBe(2);
    expect(n.bowl).toHaveLength(12);
    expect(n.turn!.giver).toBe(s.turn!.giver);
    expect(n.turn!.ms).toBe(40_000);
  });
  it('a sliver of time is not carried over', () => {
    const s = empty(begin(start()), 60_000);
    const n = g.nextRound(s, players(), 61_000);
    expect(n.turn!.team).not.toBe(s.turn!.team);
    expect(n.turn!.ms).toBe(60_000);
  });
  it('undo works on the word that ended the round', () => {
    const s = g.undo(empty(begin(start()), 23_000), 25_000);
    expect(s.phase).toBe('turn');
    expect(s.turn!.deadline! - 25_000).toBe(40_000);
    expect(g.wordsLeft(s)).toBe(1);
  });
  it('plays three rounds and every word scores three times', () => {
    let s = start();
    const ps = players();
    let now = 0;
    for (let guard = 0; s.phase !== 'over' && guard < 200; guard++) {
      if (s.phase === 'ready') s = g.startTurn(s, (now += 1000));
      else if (s.phase === 'roundEnd') s = g.nextRound(s, ps, (now += 1000));
      else {
        now += g.LEAD_MS;
        for (let i = 0; i < 5 && s.phase === 'turn'; i++) s = g.gotIt(s, 'w', (now += 1000));
        if (s.phase === 'turn') s = g.endTurn(s, ps, null, (now = s.turn!.deadline!));
      }
    }
    expect(s.phase).toBe('over');
    expect(s.scores[0] + s.scores[1]).toBe(36);
    expect(s.byRound.map(([a, b]) => a + b)).toEqual([12, 12, 12]);
  });
});

describe('koi', () => {
  it('has 20 different ones (the database rules allow 0 to 19)', () => {
    expect(KOI).toHaveLength(20);
    expect(new Set(KOI.map((k) => k.name)).size).toBe(20);
  });
  it('gives a new player one nobody has', () => {
    const ps = Object.fromEntries(Array.from({ length: 19 }, (_, i) => [`p${i}`, { name: 'x', joinedAt: i, team: 0 as const, koi: i }]));
    expect(g.freeKoi(ps, 20)).toBe(19);
  });
});

describe('words', () => {
  it('treats small differences as the same word', () => {
    expect(g.wordKey('The Moon-walk!')).toBe(g.wordKey('moonwalk'));
    expect(g.wordKey('Beyoncé')).toBe(g.wordKey('beyonce'));
    expect(g.wordKey('The')).toBe('the');
    expect(g.wordKey(' .#$[]/ ')).toBe('');
  });
  it('restores what the database drops', () => {
    const s = begin(start());
    const { got: _g, ...turn } = s.turn!;
    const { bowl: _b, ...rest } = s;
    expect(g.fromDb({ ...rest, turn })).toMatchObject({ bowl: [], turn: { got: [] } });
  });
});
