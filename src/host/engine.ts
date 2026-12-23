import { get, onDisconnect, onValue, ref, set, update, type Unsubscribe } from 'firebase/database';
import { closestTiming, RANKED_TIMING } from '../lib/timing';
import { DEFAULT_FINALE, DEFAULT_PLAN, freshCount, packsIn, questionsForRound, TIMERS, topicOf } from '../lib/bank';
import { loadHistory, saveHistory, type PlayHistory } from '../lib/history';
import { db, ensureUser, serverNow } from '../lib/firebase';
import { ClimbRound } from './climb';
import {
  buzzOrder,
  maxWager,
  POINTS,
  scoreClosest,
  speedPoints,
  scoreRanked,
  matchSurvey,
  scoreSurvey,
  textMatches,
} from '../lib/scoring';
import { isRobot } from '../lib/robots';
import { Robots } from './robots';
import { balanceTeams, roomCode, shuffle } from '../lib/teams';
import {
  TEAM_IDS,
  TEAM_STYLE,
  type Buzz,
  type Finale,
  type GameState,
  type Mechanic,
  type Player,
  type PublicQuestion,
  type Question,
  type Reveal,
  type Team,
  type TeamAnswer,
  type TeamId,
} from '../lib/types';

/** Private to the host (rules: host-only). Lets a reloaded host tab pick up where it was. */
export interface HostPrivate {
  used: Record<string, true>;
  roundQs: string[];
  qIdx: number;
  finalId: string | null;
  /** The pack this game plays, or null to draw from every question (the /climb playtest). */
  pack: number | null;
  /** This game's number in the TV's play history (0 before the game starts). */
  game: number;
  /** Ranked: secret correct order of public item ids for the live question. */
  rankedCorrect: string[] | null;
  /** Speed round: the right choice for the live question. */
  speedAnswer: string | null;
  /** Final: host's right/wrong call per team, before confirming. */
  finalMarks: Partial<Record<TeamId, boolean>>;
}

export const INITIAL_STATE: GameState = {
  phase: 'lobby',
  phaseAt: 0,
  prevScores: null,
  round: 0,
  plan: DEFAULT_PLAN,
  deadline: null,
  question: null,
  reveal: null,
  lockedOut: null,
  judging: null,
  judgePts: null,
  typing: null,
  wrongPicks: null,
  finalCategory: null,
  finale: DEFAULT_FINALE,
  climb: null,
};

export interface HostOptions {
  finale?: Finale;
  /** A whole game with its own questions and history, and robots on any team nobody joined. */
  practice?: boolean;
  /** Straight to Push Your Luck, with robots on any team nobody joined. */
  playtest?: boolean;
}

const WAGER_SECONDS = 40;
/** After the first buzz, wait this long so near-simultaneous buzzes on slow phones are ordered fairly. */
const BUZZ_SETTLE_MS = 350;

export const SPEED = {
  msPerWord: 320,
  leadInMs: 1500,
  /** After the last word, how long teams still have to buzz. */
  graceMs: 5000,
  /** The team's time to pick from the 4 choices. */
  choiceMs: 5000,
  /** Network slack on top of choiceMs before the host calls time. */
  choiceGraceMs: 600,
  resumeMs: 1200,
};

export function typingMs(q: Pick<PublicQuestion, 'words' | 'msPerWord'>) {
  return (q.words ?? 0) * (q.msPerWord ?? SPEED.msPerWord);
}

const BLOCKED_CODES = /^(ANUS|ARSE|CUNT|DAMN|DICK|DYKE|FAGS|FUCK|FUKK|HELL|JIZZ|KUNT|NAZI|PISS|PORN|PUSY|SHAT|SHIT|SLUT|TITS|TWAT|WANK|WHOR)$/;

export type Listener = () => void;

/** How long a captain can be offline mid-game before a teammate takes over. */
export const CAPTAIN_HANDOFF_MS = 15_000;
/** Survey Says: how long after closing early the host can undo it (if no answer is flipped yet). */
export const UNDO_MS = 20_000;
/** When the host closes answers early, the reveal waits this long first (time to undo). */
export const UNDO_HOLD_MS = 2500;

export class HostEngine {
  readonly code: string;
  /** Every question loaded. Rounds pick from `playable()`. */
  readonly pool: Question[];
  /** A practice game: its own questions and history, and robots on empty teams. */
  readonly practice: boolean;
  readonly robots = new Robots(this);
  state: GameState = { ...INITIAL_STATE };
  teams: Partial<Record<TeamId, Team>> = {};
  players: Record<string, Player> = {};
  priv: HostPrivate = emptyPrivate();
  /** Questions this TV has played in earlier games (see lib/history). */
  private history: PlayHistory;
  /** Live data the host reads for the current question. */
  answers: Partial<Record<TeamId, TeamAnswer>> = {};
  buzzes: Partial<Record<TeamId, Buzz>> = {};
  /** When this TV first saw each team's answer locked. */
  lockedAt: Partial<Record<TeamId, number>> = {};
  wagers: Partial<Record<TeamId, number>> = {};

  readonly climb = new ClimbRound(this);
  readonly playtest: boolean;

  private subs: Unsubscribe[] = [];
  private qSubs: Unsubscribe[] = [];
  private listeners = new Set<Listener>();
  private tick: ReturnType<typeof setInterval> | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private busy = false;

  private constructor(code: string, pool: Question[], opts: HostOptions) {
    this.code = code;
    this.pool = pool;
    this.practice = !!opts.practice;
    this.playtest = !!opts.playtest;
    this.history = loadHistory(this.practice);
  }

  // ---------- Lifecycle ----------

  /** Claims a fresh room code and sets up an empty lobby. */
  static async create(pool: Question[], opts: HostOptions = {}): Promise<HostEngine> {
    const user = await ensureUser();
    for (let attempt = 0; attempt < 20; attempt++) {
      const code = roomCode();
      if (BLOCKED_CODES.test(code)) continue;
      try {
        await set(ref(db, `rooms/${code}/meta`), { hostUid: user.uid, createdAt: serverNow() });
      } catch {
        continue; // taken by a live room
      }
      const e = new HostEngine(code, pool, opts);
      e.state = { ...INITIAL_STATE, finale: opts.finale ?? DEFAULT_FINALE };
      e.priv = { ...emptyPrivate(), pack: e.nextPack() };
      await update(ref(db, `rooms/${code}`), {
        state: e.state,
        teams: null,
        players: null,
        host: e.priv,
        suggestions: null,
        remoteKey: null,
        remotes: null,
        remoteCmds: null,
        remoteView: null,
        answers: null,
        buzzes: null,
        wagers: null,
        choices: null,
      });
      await e.setTeamCount(e.playtest ? 4 : 2);
      e.attach();
      return e;
    }
    throw new Error('Could not find a free room code. Try again.');
  }

  /** Reconnects to a room this browser is hosting (after a reload). */
  static async resume(code: string, pool: Question[], opts: HostOptions = {}): Promise<HostEngine | null> {
    const user = await ensureUser();
    const meta = await get(ref(db, `rooms/${code}/meta`));
    if (meta.val()?.hostUid !== user.uid) return null;
    const e = new HostEngine(code, pool, opts);
    const [st, pv] = await Promise.all([get(ref(db, `rooms/${code}/state`)), get(ref(db, `rooms/${code}/host`))]);
    e.state = { ...INITIAL_STATE, ...(st.val() ?? {}) };
    e.priv = { ...emptyPrivate(), ...(pv.val() ?? {}) };
    if (e.state.phase === 'lobby') e.priv.pack ??= e.nextPack(); // a room opened before there were packs
    e.attach();
    if (e.state.question) e.watchQuestion(e.state.question.key);
    // A game opened before an update still gets the current final round, unless it is already in one.
    const finale = opts.finale ?? DEFAULT_FINALE;
    if (e.state.finale !== finale && !e.state.climb && !['wager', 'final', 'finalReveal', 'over'].includes(e.state.phase)) await e.setState({ finale });
    e.climb.resume();
    return e;
  }

  /**
   * Sends everyone in this TV's previous room here: phones still on it follow, and phones paired
   * as the host's remote stay paired. Best effort, since players can always scan the new code.
   */
  async bringFrom(old: string) {
    if (old === this.code) return;
    const paired = Object.keys((await get(ref(db, `rooms/${old}/remotes`))).val() ?? {});
    if (paired.length) {
      const key = (await get(ref(db, `rooms/${old}/remoteKey`))).val() as string;
      await this.write({ remoteKey: key, ...Object.fromEntries(paired.map((u) => [`remotes/${u}`, key])) });
    }
    await update(ref(db, `rooms/${old}/state`), { next: { code: this.code, at: serverNow() } });
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  dispose() {
    this.subs.forEach((u) => u());
    this.qSubs.forEach((u) => u());
    this.climb.stop();
    if (this.tick) clearInterval(this.tick);
    if (this.settleTimer) clearTimeout(this.settleTimer);
    Object.values(this.captainTimers).forEach((h) => clearTimeout(h));
    this.listeners.clear();
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  private attach() {
    const r = (p: string) => ref(db, `rooms/${this.code}/${p}`);
    this.subs.push(
      onValue(r('teams'), (s) => {
        this.teams = s.val() ?? {};
        this.watchCaptains();
        this.emit();
      }),
      onValue(r('players'), (s) => {
        this.players = s.val() ?? {};
        this.dropPlayersWhoLeft();
        this.autoAssignNewPlayers();
        this.watchCaptains();
        this.emit();
      }),
      onValue(r('wagers'), (s) => {
        this.wagers = s.val() ?? {};
        this.emit();
        // Everyone has wagered: no need to wait out the clock.
        const ids = this.activeTeamIds();
        if (this.state.phase === 'wager' && ids.length && ids.every((t) => this.wagers[t] != null)) {
          void this.setState({ deadline: Math.min(this.state.deadline ?? Infinity, serverNow() + 1500) });
        }
      }),
      onValue(r('state'), (s) => {
        if (s.exists()) this.state = { ...INITIAL_STATE, ...s.val() };
        this.watchCaptains();
        this.emit();
      }),
    );
    // If the host tab closes, nothing breaks: the room waits for it to come back.
    onDisconnect(r('state/hostOnline')).set(false);
    this.tick = setInterval(() => void this.onTick(), 250);
  }

  watchQuestion(key: string) {
    this.qSubs.forEach((u) => u());
    this.answers = {};
    this.buzzes = {};
    this.lockedAt = {};
    const r = (p: string) => ref(db, `rooms/${this.code}/${p}`);
    this.qSubs = [
      onValue(r(`answers/${key}`), (s) => {
        this.answers = s.val() ?? {};
        for (const t of TEAM_IDS) if (this.answers[t]?.locked) this.lockedAt[t] ??= serverNow();
        this.emit();
        void this.maybeCloseEarly();
        const j = this.state.judging;
        if (j && this.answers[j]?.locked) void this.resolveJudging(String(this.answers[j]!.value));
      }),
      onValue(r(`buzzes/${key}`), (s) => {
        this.buzzes = s.val() ?? {};
        this.onBuzzes();
        this.emit();
      }),
    ];
  }

  // ---------- Writes ----------

  async write(paths: Record<string, unknown>) {
    const full: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(paths)) full[`rooms/${this.code}/${k}`] = v === undefined ? null : v;
    await update(ref(db), full);
  }

  async setState(patch: Partial<GameState>, extra: Record<string, unknown> = {}) {
    if (patch.phase && patch.phase !== this.state.phase) patch = { phaseAt: serverNow(), ...patch };
    else if (patch.phase === 'question' && patch.question?.key !== this.state.question?.key) patch = { ...patch, phaseAt: serverNow() };
    this.state = { ...this.state, ...patch };
    const paths: Record<string, unknown> = { ...extra };
    for (const [k, v] of Object.entries(patch)) paths[`state/${k}`] = v;
    this.emit();
    await this.write(paths);
  }

  async savePrivate() {
    await set(ref(db, `rooms/${this.code}/host`), this.priv);
  }

  /** Runs one state transition at a time so double key presses can't skip steps. */
  async exclusive(fn: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    try {
      await fn();
    } finally {
      this.busy = false;
    }
  }

  // ---------- Lobby & teams ----------

  activeTeamIds(): TeamId[] {
    return TEAM_IDS.filter((t) => this.teams[t]);
  }

  teamOf(uid: string): TeamId | null {
    return this.activeTeamIds().find((t) => this.teams[t]?.members?.[uid]) ?? null;
  }

  async setTeamCount(n: number) {
    const uids = Object.keys(this.players);
    const dealt = balanceTeams(uids, n);
    const teams: Partial<Record<TeamId, Team>> = {};
    for (const [t, members] of Object.entries(dealt) as [TeamId, string[]][]) {
      teams[t] = {
        name: TEAM_STYLE[t].name,
        color: TEAM_STYLE[t].color,
        captain: members[0] ?? null,
        score: 0,
        members: Object.fromEntries(members.map((u) => [u, true])),
      };
    }
    this.teams = teams;
    this.emit();
    await set(ref(db, `rooms/${this.code}/teams`), teams);
  }

  shuffleTeams() {
    return this.setTeamCount(this.activeTeamIds().length || 2);
  }

  async movePlayer(uid: string, to: TeamId) {
    const from = this.teamOf(uid);
    if (from === to || !this.teams[to]) return;
    const paths: Record<string, unknown> = { [`teams/${to}/members/${uid}`]: true };
    if (!this.teams[to]!.captain) paths[`teams/${to}/captain`] = uid;
    if (from) {
      paths[`teams/${from}/members/${uid}`] = null;
      if (this.teams[from]!.captain === uid) {
        const next = Object.keys(this.teams[from]!.members ?? {}).find((u) => u !== uid) ?? null;
        paths[`teams/${from}/captain`] = next;
      }
    }
    await this.write(paths);
  }

  async setCaptain(uid: string) {
    const t = this.teamOf(uid);
    if (t) await this.write({ [`teams/${t}/captain`]: uid });
  }

  async kick(uid: string) {
    const t = this.teamOf(uid);
    const paths: Record<string, unknown> = { [`players/${uid}`]: null };
    if (t) {
      paths[`teams/${t}/members/${uid}`] = null;
      if (this.teams[t]!.captain === uid) {
        paths[`teams/${t}/captain`] = Object.keys(this.teams[t]!.members ?? {}).find((u) => u !== uid) ?? null;
      }
    }
    await this.write(paths);
  }

  async renameTeam(t: TeamId, name: string) {
    const clean = name.trim().slice(0, 20);
    if (clean) await this.write({ [`teams/${t}/name`]: clean });
  }

  /** Late joiners go to the smallest team, so the host never has to place them. */
  /**
   * Mid-game, a team can only answer through its captain. If the captain's phone drops (battery,
   * closed tab) and stays gone for a while, hand the captain's role to a teammate who is online,
   * so the team isn't stuck. A captain who just reloads is back within seconds and keeps it.
   */
  /** The last question the host closed early, for "Undo: reopen". */
  private undo: { key: string; left: number; at: number; points: Partial<Record<TeamId, number>> } | null = null;

  /** True while the host can still take back closing the current question early. */
  canUndo() {
    const u = this.undo;
    const s = this.state;
    if (!u || s.phase !== 'reveal' || s.question?.key !== u.key) return false;
    // Only until the reveal starts giving the answer away, or reopening would let teams cheat.
    const since = serverNow() - s.phaseAt;
    switch (s.question.mechanic) {
      case 'closest':
        return since < closestTiming(Object.keys(s.reveal?.values ?? {}).length).answer - 400;
      case 'ranked':
        return since < RANKED_TIMING.slot[3]! - 200;
      case 'survey':
        return since < UNDO_MS && !(s.reveal?.board ?? []).some((b) => b.shown);
      default:
        return false;
    }
  }

  /** Reopens a question the host closed by accident: scores go back and the clock gets its time back. */
  async reopenQuestion() {
    await this.exclusive(async () => {
      if (!this.canUndo()) return;
      const u = this.undo!;
      this.undo = null;
      const paths: Record<string, unknown> = {};
      for (const [t, p] of Object.entries(u.points) as [TeamId, number][]) {
        if (p) paths[`teams/${t}/score`] = (this.teams[t]?.score ?? 0) - p;
      }
      await this.setState({ phase: 'question', reveal: null, deadline: serverNow() + Math.max(u.left, 10_000) }, paths);
    });
  }

  private captainTimers: Partial<Record<TeamId, ReturnType<typeof setTimeout>>> = {};
  private watchCaptains() {
    for (const t of this.activeTeamIds()) {
      const cap = this.teams[t]!.captain;
      const gone = !!cap && this.state.phase !== 'lobby' && this.state.phase !== 'over' && (!this.players[cap] || this.players[cap]!.online === false);
      if (!gone) {
        clearTimeout(this.captainTimers[t]);
        delete this.captainTimers[t];
        continue;
      }
      if (this.captainTimers[t]) continue;
      this.captainTimers[t] = setTimeout(() => {
        delete this.captainTimers[t];
        const team = this.teams[t];
        const now = team?.captain;
        if (!team || !now || this.state.phase === 'lobby' || (this.players[now] && this.players[now]!.online !== false)) return;
        const next = Object.keys(team.members ?? {})
          .filter((u) => u !== now && this.players[u] && this.players[u]!.online !== false)
          .sort((a, b) => this.players[a]!.joinedAt - this.players[b]!.joinedAt)[0];
        if (next) void this.write({ [`teams/${t}/captain`]: next });
      }, CAPTAIN_HANDOFF_MS);
    }
  }

  /** A phone that tapped Leave game removes only itself; its place on the team is ours to clear. */
  private dropPlayersWhoLeft() {
    const paths: Record<string, unknown> = {};
    for (const t of this.activeTeamIds()) {
      const team = this.teams[t]!;
      const uids = Object.keys(team.members ?? {});
      const gone = uids.filter((u) => !this.players[u] && !isRobot(u));
      if (!gone.length) continue;
      for (const u of gone) paths[`teams/${t}/members/${u}`] = null;
      const stay = uids.filter((u) => this.players[u]);
      const captain = team.captain && gone.includes(team.captain) ? (stay.find((u) => this.players[u]!.online !== false) ?? stay[0] ?? null) : team.captain;
      if (captain !== team.captain) paths[`teams/${t}/captain`] = captain;
      this.teams[t] = { ...team, captain, members: Object.fromEntries(stay.map((u) => [u, true])) };
    }
    if (Object.keys(paths).length) void this.write(paths);
  }

  private autoAssignNewPlayers() {
    const ids = this.activeTeamIds();
    if (!ids.length) return;
    const unplaced = Object.keys(this.players).filter((u) => !this.teamOf(u) && !isRobot(u));
    if (!unplaced.length) return;
    const paths: Record<string, unknown> = {};
    const sizes = Object.fromEntries(ids.map((t) => [t, Object.keys(this.teams[t]!.members ?? {}).filter((u) => !isRobot(u)).length])) as Record<TeamId, number>;
    for (const uid of unplaced) {
      const t = ids.reduce((a, b) => (sizes[b] < sizes[a] ? b : a));
      sizes[t]++;
      paths[`teams/${t}/members/${uid}`] = true;
      if (isRobot(this.teams[t]!.captain)) {
        // A person takes over from the robot, score and all.
        Object.assign(paths, this.robots.removeFrom(t), { [`teams/${t}/captain`]: uid });
        this.teams[t] = { ...this.teams[t]!, captain: uid, members: {} };
      }
      if (!this.teams[t]!.captain && !Object.keys(paths).some((p) => p === `teams/${t}/captain`)) paths[`teams/${t}/captain`] = uid;
      // Optimistic, so a burst of joins doesn't stack everyone on one team.
      this.teams[t] = { ...this.teams[t]!, members: { ...(this.teams[t]!.members ?? {}), [uid]: true } };
    }
    void this.write(paths);
  }

  // ---------- Game flow ----------

  scores(): Partial<Record<TeamId, number>> {
    return Object.fromEntries(this.activeTeamIds().map((t) => [t, this.teams[t]!.score ?? 0]));
  }

  canStart() {
    const ids = this.activeTeamIds();
    if (this.playtest) return ids.length >= 2;
    if (this.practice) return ids.length >= 2 && ids.some((t) => this.teams[t]!.captain);
    return ids.length >= 2 && ids.every((t) => this.teams[t]!.captain);
  }

  /** Host edits a round's question count in the lobby (0 skips the round). */
  async setRoundCount(i: number, count: number) {
    if (this.state.phase !== 'lobby' || !this.state.plan[i]) return;
    const plan = this.state.plan.map((r, j) => (j === i ? { ...r, count: Math.max(0, Math.min(20, Math.round(count))) } : r));
    await this.setState({ plan });
  }

  /** The questions this game can use: the chosen pack, plus the Final Wager ones, which belong to no pack. */
  playable(): Question[] {
    const { pack } = this.priv;
    return pack == null ? this.pool : this.pool.filter((q) => q.pack === pack || q.mechanic === 'final');
  }

  /** The packs, and whether this TV has started a game with each. Empty in the playtest. */
  packs() {
    if (this.playtest) return [];
    return packsIn(this.pool).map((n) => ({ n, played: !!this.history.packs?.[n] }));
  }

  /** The unplayed pack with the fewest questions seen here, or once all are played, the one played longest ago. */
  private nextPack(): number | null {
    if (this.playtest) return null;
    const last = (n: number) => this.history.packs?.[n] ?? 0;
    const seen = (n: number) => this.pool.filter((q) => q.pack === n && this.lastPlayed(q.id)).length;
    return packsIn(this.pool).sort((a, b) => last(a) - last(b) || seen(a) - seen(b) || a - b)[0] ?? null;
  }

  async setPack(n: number) {
    if (this.state.phase !== 'lobby' || !packsIn(this.pool).includes(n)) return;
    this.priv.pack = n;
    this.emit();
    await this.savePrivate();
  }

  /** Never-played questions per mechanic, so the lobby can warn before repeats. */
  available(mechanic: Mechanic) {
    return freshCount(this.playable(), mechanic, new Set(Object.keys(this.priv.used)), this.lastPlayed);
  }

  /** Forget which questions earlier games used (the lobby offers this once repeats loom). */
  resetHistory() {
    this.history = { games: 0, seen: {} };
    saveHistory(this.history, this.practice);
    this.emit();
  }

  lastPlayed = (id: string) => this.history.seen[id] ?? 0;

  /** Records a question as played the moment it's shown, so an abandoned game only burns what people saw. */
  markPlayed(id: string) {
    this.history = loadHistory(this.practice); // another tab may have played since
    this.history.seen[id] = Math.max(this.priv.game, 1);
    if (this.priv.pack != null) this.history.packs = { ...this.history.packs, [this.priv.pack]: this.history.seen[id] };
    this.history.games = Math.max(this.history.games, this.priv.game);
    saveHistory(this.history, this.practice);
  }

  private pickOptions() {
    const exclude = new Set(Object.keys(this.priv.used));
    const topicCounts: Record<string, number> = {};
    for (const id of exclude) {
      const q = this.pool.find((x) => x.id === id);
      if (q) topicCounts[topicOf(q.category)] = (topicCounts[topicOf(q.category)] ?? 0) + 1;
    }
    return { exclude, topicCounts, lastPlayed: this.lastPlayed };
  }

  async start() {
    if (this.playtest) return this.climb.startPlaytest();
    await this.exclusive(async () => {
      if (this.state.phase !== 'lobby' || !this.canStart()) return;
      const paths: Record<string, unknown> = this.practice ? this.robots.fill() : {};
      for (const t of this.activeTeamIds()) paths[`teams/${t}/score`] = 0;
      await this.write(paths);
      this.history = loadHistory(this.practice);
      this.priv.game = this.history.games + 1;
      this.history.games = this.priv.game;
      saveHistory(this.history, this.practice);
      // Finals from earlier games are avoided for as long as the bank has fresh ones.
      this.priv.finalId = questionsForRound(this.playable(), 'final', 1, { lastPlayed: this.lastPlayed })[0]?.id ?? null;
      await this.beginRound(1);
    });
  }

  /** Title card for round `n`, then its first question. Skips empty rounds. */
  private async beginRound(n: number): Promise<void> {
    const plan = this.state.plan;
    let i = n;
    while (i <= plan.length && plan[i - 1].count <= 0) i++;
    if (i > plan.length) return this.state.finale === 'climb' ? this.climb.begin() : this.beginWager();
    const r = plan[i - 1];
    const qs = questionsForRound(this.playable(), r.mechanic, r.count, this.pickOptions());
    if (!qs.length) return this.beginRound(i + 1);
    this.priv.roundQs = qs.map((q) => q.id);
    this.priv.qIdx = 0;
    qs.forEach((q) => (this.priv.used[q.id] = true));
    await this.savePrivate();
    await this.setState({ phase: 'intro', round: i, question: null, reveal: null, deadline: null, lockedOut: null, judging: null, prevScores: this.scores() });
  }

  private multiplier() {
    return this.state.plan[this.state.round - 1]?.multiplier ?? 1;
  }

  current(): Question | null {
    const id = this.state.phase === 'final' || this.state.phase === 'finalReveal' || this.state.phase === 'wager'
      ? this.priv.finalId
      : this.priv.roundQs[this.priv.qIdx];
    return this.pool.find((q) => q.id === id) ?? null;
  }

  private async openQuestion() {
    const q = this.current();
    if (!q) return this.endRound();
    const key = `r${this.state.round}q${this.priv.qIdx + 1}`;
    this.markPlayed(q.id);
    const pub: PublicQuestion = {
      key,
      mechanic: q.mechanic,
      category: q.category,
      prompt: q.prompt,
      number: this.priv.qIdx + 1,
      of: this.priv.roundQs.length,
    };
    this.priv.rankedCorrect = null;
    if (q.mechanic === 'closest') {
      if (q.unit) pub.unit = q.unit;
      if (q.format) pub.format = q.format;
    }
    if (q.mechanic === 'ranked') {
      const items = q.items.map((it, i) => ({ id: `i${i}`, label: it.label }));
      let shuffled = shuffle(items);
      // No item starts in its right place, so a team that never touches the list scores nothing.
      while (shuffled.some((it, i) => it.id === `i${i}`)) shuffled = shuffle(items);
      pub.items = shuffled;
      pub.orderLabel = q.orderLabel;
      this.priv.rankedCorrect = items.map((it) => it.id);
    }
    if (q.mechanic === 'survey') {
      pub.slots = q.answers.length;
      pub.guesses = 3;
    }
    let typing: GameState['typing'] = null;
    let deadline = serverNow() + TIMERS[q.mechanic] * 1000;
    if (q.mechanic === 'speed') {
      pub.words = q.prompt.split(/\s+/).length;
      pub.msPerWord = SPEED.msPerWord;
      typing = { elapsed: 0, since: serverNow() + SPEED.leadInMs };
      deadline = typing.since! + typingMs(pub) + SPEED.graceMs;
    }
    this.priv.speedAnswer = q.mechanic === 'speed' ? q.answer : null;
    await this.savePrivate();
    this.watchQuestion(key);
    await this.setState({
      phase: 'question',
      question: pub,
      reveal: null,
      lockedOut: null,
      judging: null,
      judgePts: null,
      wrongPicks: null,
      typing,
      deadline,
    }, { choices: null });
  }

  private async onTick() {
    if (this.practice) this.robots.tick();
    const s = this.state;
    if (s.deadline == null || serverNow() < s.deadline) return;
    if (this.climb.active()) {
      await this.climb.timeUp();
    } else if (s.phase === 'question' && s.judging) {
      await this.resolveJudging(null); // the 5 seconds ran out: counts as wrong
    } else if (s.phase === 'question' && s.question?.mechanic === 'speed') {
      await this.exclusive(() => this.forceReveal());
    } else if (s.phase === 'question') {
      await this.closeQuestion();
    } else if (s.phase === 'wager') {
      await this.openFinal();
    } else if (s.phase === 'final') {
      await this.closeFinal();
    }
  }

  /** Ends the timer early once every team has locked. */
  private async maybeCloseEarly() {
    const s = this.state;
    if (s.phase !== 'question' && s.phase !== 'final') return;
    if (s.question?.mechanic === 'speed') return;
    const ids = s.question?.stage === 'tie' ? (s.climb?.tie?.teams ?? []) : this.activeTeamIds();
    if (ids.length && ids.every((t) => this.answers[t]?.locked)) {
      if (s.question?.stage && (s.deadline ?? 0) - serverNow() < 800) return;
      await this.setState({ deadline: serverNow() + 800 });
    }
  }

  /** Time's up (or the host skipped): score and show the answer. */
  async closeQuestion(hold = 0) {
    await this.exclusive(async () => {
      if (this.state.phase !== 'question') return;
      const q = this.current();
      if (!q) return;
      const reveal = this.buildReveal(q);
      const mult = this.multiplier();
      if (mult !== 1) for (const t of Object.keys(reveal.points) as TeamId[]) reveal.points[t] = (reveal.points[t] ?? 0) * mult;
      const paths: Record<string, unknown> = {};
      for (const [t, p] of Object.entries(reveal.points) as [TeamId, number][]) {
        if (p) paths[`teams/${t}/score`] = (this.teams[t]?.score ?? 0) + p;
      }
      // hold: the reveal waits this long before it starts, so the host can undo an early close.
      await this.setState({ phase: 'reveal', phaseAt: serverNow() + hold, reveal, deadline: null, judging: null }, paths);
    });
  }

  private given(t: TeamId) {
    return this.answers[t]?.value;
  }

  private buildReveal(q: Question): Reveal {
    const ids = this.activeTeamIds();
    const reveal: Reveal = { points: {}, notes: {}, given: {}, fact: q.fact ?? '' };
    switch (q.mechanic) {
      case 'closest': {
        const guesses: Partial<Record<TeamId, number>> = {};
        for (const t of ids) {
          const v = Number(this.given(t));
          guesses[t] = this.given(t) === undefined || this.given(t) === '' || Number.isNaN(v) ? NaN : v;
          reveal.given[t] = Number.isNaN(guesses[t]!) ? '—' : formatNumber(guesses[t]!, q.format);
        }
        const r = scoreClosest(q.answer, guesses);
        reveal.points = r.points;
        reveal.notes = r.notes;
        reveal.answer = formatNumber(q.answer, q.format) + (q.unit ? ` ${q.unit}` : '');
        reveal.answerValue = q.answer;
        reveal.values = Object.fromEntries(Object.entries(guesses).filter(([, v]) => Number.isFinite(v))) as Partial<Record<TeamId, number>>;
        break;
      }
      case 'ranked': {
        const correct = this.priv.rankedCorrect ?? q.items.map((_, i) => `i${i}`);
        reveal.order = q.items.map((it) => ({ label: it.label, detail: it.detail ?? '' }));
        for (const t of ids) {
          const chosen = this.given(t);
          const r = scoreRanked(correct, Array.isArray(chosen) ? chosen : undefined);
          reveal.points[t] = r.points;
          reveal.notes[t] = Array.isArray(chosen) ? `${r.hits} of ${correct.length} in place` : 'No answer';
          reveal.given[t] = Array.isArray(chosen)
            ? chosen.map((id) => q.items[Number(id.slice(1))]?.label ?? '?').join('|')
            : '';
        }
        break;
      }
      case 'survey': {
        const board = q.answers.map((a) => ({ text: a.text, points: a.points, shown: false, teams: [] as TeamId[] }));
        for (const t of ids) {
          const g = this.given(t);
          const guesses = Array.isArray(g) ? g.filter(Boolean).slice(0, 3) : [];
          const r = scoreSurvey(q, guesses);
          r.hit.forEach((i) => board[i].teams.push(t));
          reveal.points[t] = r.points;
          reveal.notes[t] = `${r.hit.length} of ${guesses.length || 3} on the board`;
          reveal.given[t] = guesses.join('|');
          reveal.guesses = { ...reveal.guesses, [t]: guesses.map((text) => ({ text, slot: matchSurvey(q, text) })) };
        }
        reveal.board = board;
        break;
      }
      case 'speed': {
        reveal.answer = q.answer;
        for (const t of ids) reveal.points[t] = 0;
        break;
      }
      default:
        break;
    }
    return reveal;
  }

  /** Survey: flip the next hidden answer on the board. Returns false when all are shown. */
  async revealNextSlot(): Promise<boolean> {
    const board = this.state.reveal?.board;
    if (this.state.phase !== 'reveal' || !board) return false;
    // Flip from the bottom of the board up, so the top answer lands last.
    let i = -1;
    for (let k = board.length - 1; k >= 0; k--) if (!board[k].shown) { i = k; break; }
    if (i < 0) return false;
    await this.write({ [`state/reveal/board/${i}/shown`]: true, [`state/reveal/board/${i}/shownAt`]: serverNow() });
    return true;
  }

  /**
   * Survey Says host override: count a team's guess as a board answer the matcher missed (or
   * take back an override). Points and the team's score move with it.
   */
  async creditSurvey(t: TeamId, guess: number, slot: number) {
    await this.exclusive(async () => {
      const rv = this.state.reveal;
      const list = rv?.guesses?.[t];
      if (this.state.phase !== 'reveal' || this.state.question?.mechanic !== 'survey' || !rv?.board || !list?.[guess]) return;
      if (slot < 0 || slot >= rv.board.length) return;
      const guesses = list.map((g) => ({ ...g }));
      const g = guesses[guess]!;
      if (g.slot === slot && g.host) {
        g.slot = -1; // undo the override
        delete g.host;
      } else {
        g.slot = slot;
        g.host = true;
      }
      const before = new Set(list.map((x) => x.slot).filter((x) => x >= 0));
      const after = new Set(guesses.map((x) => x.slot).filter((x) => x >= 0));
      const value = (slots: Set<number>) => [...slots].reduce((n, i) => n + rv.board![i]!.points * POINTS.surveyMultiplier, 0) * this.multiplier();
      const delta = value(after) - value(before);
      const paths: Record<string, unknown> = { [`state/reveal/guesses/${t}`]: guesses };
      rv.board.forEach((b, i) => {
        const has = (b.teams ?? []).includes(t);
        if (after.has(i) !== has) paths[`state/reveal/board/${i}/teams`] = after.has(i) ? [...(b.teams ?? []), t] : (b.teams ?? []).filter((x) => x !== t);
      });
      paths[`state/reveal/points/${t}`] = (rv.points[t] ?? 0) + delta;
      paths[`state/reveal/notes/${t}`] = `${after.size} of ${list.length || 3} on the board`;
      paths[`teams/${t}/score`] = (this.teams[t]?.score ?? 0) + delta;
      await this.write(paths);
    });
  }

  // ---------- Speed round ----------
  //
  // The question types out word by word on the TV while the points on offer drain. The first
  // team to buzz freezes it; every phone on that team gets 4 choices (first tap counts) and 5 seconds. Right:
  // they bank the points shown at the moment they buzzed. Wrong (or out of time): that team is
  // locked out and typing resumes for everyone else. No host judging.

  /** Time (ms) the live question takes to type out in full. */
  typingTotal() {
    return this.state.question ? typingMs(this.state.question) : 0;
  }

  /** Typing time (ms) elapsed at server time `at`. */
  typedAt(at: number) {
    const ty = this.state.typing;
    if (!ty) return 0;
    return ty.elapsed + (ty.since == null ? 0 : Math.max(0, at - ty.since));
  }

  private onBuzzes() {
    const s = this.state;
    if (s.phase !== 'question' || s.question?.mechanic !== 'speed' || s.judging) return;
    if (!buzzOrder(this.buzzes).some(({ team }) => !s.lockedOut?.[team])) return;
    if (this.settleTimer) return;
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      void this.exclusive(async () => {
        await this.judgeNext();
      });
    }, BUZZ_SETTLE_MS);
  }

  /** Hands the question to the earliest buzz that isn't locked out. Returns false if none. */
  private async judgeNext(lockedOut = this.state.lockedOut): Promise<boolean> {
    const s = this.state;
    if (s.phase !== 'question' || !s.question) return false;
    const next = buzzOrder(this.buzzes).find(({ team }) => !lockedOut?.[team]);
    if (!next) return false;
    const q = this.current();
    if (!q || q.mechanic !== 'speed') return false;
    const now = serverNow();
    // Points are what was on the line when they pressed, not when the host noticed.
    const pts = speedPoints(this.typedAt(Math.min(next.t, now)), typingMs(s.question));
    const choices = shuffle([q.answer, ...q.choices.slice(0, 3)]);
    await this.setState(
      {
        lockedOut: lockedOut ?? null,
        judging: next.team,
        judgePts: pts,
        typing: { elapsed: this.typedAt(now), since: null },
        deadline: now + SPEED.choiceMs + SPEED.choiceGraceMs,
      },
      { [`choices/${s.question.key}/${next.team}`]: choices },
    );
    return true;
  }

  /** The judged team's pick arrived (or `null`: time ran out). */
  private async resolveJudging(pick: string | null) {
    await this.exclusive(async () => {
      const s = this.state;
      const team = s.judging;
      if (s.phase !== 'question' || !team || !s.question) return;
      const correct = pick != null && pick === this.priv.speedAnswer;
      await this.settleSpeed(team, correct, pick);
    });
  }

  /** Host override if something goes wrong at the party. */
  async judge(correct: boolean) {
    await this.exclusive(async () => {
      const team = this.state.judging;
      if (this.state.phase === 'question' && team) await this.settleSpeed(team, correct, null);
    });
  }

  private async settleSpeed(team: TeamId, correct: boolean, pick: string | null) {
    const s = this.state;
    const q = this.current();
    if (!q || !s.question) return;
    if (correct) {
      const pts = (s.judgePts ?? POINTS.speedCorrect) * this.multiplier();
      const reveal = this.buildReveal(q);
      reveal.points[team] = pts;
      reveal.notes[team] = `${this.buzzes[team]?.name ?? 'Team'} buzzed on word ${this.wordAt(team)}`;
      for (const t of this.activeTeamIds()) if (s.lockedOut?.[t]) reveal.notes[t] = 'Wrong · locked out';
      await this.setState(
        { phase: 'reveal', reveal, judging: null, deadline: null, typing: { elapsed: typingMs(s.question), since: null } },
        { [`teams/${team}/score`]: (this.teams[team]?.score ?? 0) + pts },
      );
      return;
    }
    const lockedOut = { ...(s.lockedOut ?? {}), [team]: true as const };
    const wrong = { ...(s.wrongPicks ?? {}), [team]: pick ?? 'Out of time' };
    await this.setState({ wrongPicks: wrong });
    if (this.activeTeamIds().every((t) => lockedOut[t])) {
      await this.setState({ lockedOut, judging: null });
      await this.forceReveal();
      return;
    }
    await this.setState({ lockedOut, judging: null, judgePts: null });
    if (await this.judgeNext(lockedOut)) return;
    // Nobody else in the queue: resume typing for everyone still in.
    const now = serverNow();
    const left = Math.max(0, typingMs(s.question) - (s.typing?.elapsed ?? 0));
    await this.setState({
      typing: { elapsed: s.typing?.elapsed ?? 0, since: now + SPEED.resumeMs },
      deadline: now + SPEED.resumeMs + left + SPEED.graceMs,
    });
  }

  private wordAt(team: TeamId) {
    const b = buzzOrder(this.buzzes).find((x) => x.team === team);
    const per = this.state.question?.msPerWord ?? SPEED.msPerWord;
    return b ? Math.max(1, Math.ceil(this.typedAt(b.t) / per)) : '?';
  }

  /** Speed round: nobody got it. */
  private async forceReveal() {
    const q = this.current();
    const s = this.state;
    if (!q || !s.question) return;
    const reveal = this.buildReveal(q);
    for (const t of this.activeTeamIds()) reveal.notes[t] = s.lockedOut?.[t] ? `Picked ${s.wrongPicks?.[t] ?? 'wrong'}` : 'No buzz';
    await this.setState({
      phase: 'reveal', reveal, judging: null, deadline: null,
      typing: { elapsed: typingMs(s.question), since: null },
    });
  }

  // ---------- Advancing ----------

  /** The host's "next" button: does the obvious next thing for the current phase. */
  async next() {
    const s = this.state;
    if (this.climb.active()) return this.climb.next();
    if (s.phase === 'question') {
      if (s.question?.mechanic === 'speed' && !s.judging) await this.exclusive(() => this.forceReveal());
      else if (s.question?.mechanic !== 'speed') {
        // Closed early by hand: remember enough to undo it.
        const left = (s.deadline ?? 0) - serverNow();
        const key = s.question?.key;
        await this.closeQuestion(left > 1500 ? UNDO_HOLD_MS : 0);
        if (key && left > 1500 && this.state.phase === 'reveal' && this.state.question?.key === key) {
          this.undo = { key, left, at: serverNow(), points: { ...(this.state.reveal?.points ?? {}) } };
          this.emit();
        }
      }
      return;
    }
    if (s.phase === 'reveal') {
      if (await this.revealNextSlot()) return;
      await this.exclusive(async () => {
        this.priv.qIdx++;
        await this.savePrivate();
        if (this.priv.qIdx < this.priv.roundQs.length) await this.openQuestion();
        else await this.endRound();
      });
      return;
    }
    if (s.phase === 'intro') return this.exclusive(() => this.openQuestion());
    if (s.phase === 'standings') return this.exclusive(() => this.beginRound(s.round + 1));
    if (s.phase === 'wager') return this.openFinal();
    if (s.phase === 'final') return this.closeFinal();
  }

  private async endRound() {
    await this.setState({ phase: 'standings', question: null, reveal: null, deadline: null });
  }

  // ---------- Final wager ----------

  private async beginWager() {
    const q = this.pool.find((x) => x.id === this.priv.finalId);
    if (!q) {
      await this.setState({ phase: 'over', deadline: null });
      return;
    }
    await this.setState({
      phase: 'wager',
      finalCategory: q.category,
      question: null,
      reveal: null,
      deadline: serverNow() + WAGER_SECONDS * 1000,
    });
  }

  private async openFinal() {
    await this.exclusive(async () => {
      if (this.state.phase !== 'wager') return;
      const q = this.pool.find((x) => x.id === this.priv.finalId);
      if (!q) return;
      const key = 'final';
      this.markPlayed(q.id);
      this.watchQuestion(key);
      await this.setState({
        phase: 'final',
        question: { key, mechanic: 'final', category: q.category, prompt: q.prompt, number: 1, of: 1 },
        deadline: serverNow() + TIMERS.final * 1000,
      });
    });
  }

  private async closeFinal() {
    await this.exclusive(async () => {
      if (this.state.phase !== 'final') return;
      const q = this.pool.find((x) => x.id === this.priv.finalId);
      if (!q || q.mechanic !== 'final') return;
      const wagers = (await get(ref(db, `rooms/${this.code}/wagers`))).val() ?? {};
      const reveal: Reveal = { answer: q.answer, fact: q.fact ?? '', points: {}, notes: {}, given: {} };
      const marks: Partial<Record<TeamId, boolean>> = {};
      for (const t of this.activeTeamIds()) {
        const g = String(this.given(t) ?? '').trim();
        const w = Math.min(Number(wagers[t] ?? 0) || 0, maxWager(this.teams[t]?.score ?? 0));
        reveal.given[t] = g || '—';
        marks[t] = !!g && [q.answer, ...(q.accept ?? [])].some((a) => textMatches(g, a));
        reveal.points[t] = marks[t] ? w : -w;
        reveal.notes[t] = `Wagered ${w.toLocaleString('en-US')}`;
      }
      this.priv.finalMarks = marks;
      await this.savePrivate();
      await this.setState({ phase: 'finalReveal', reveal, deadline: null });
    });
  }

  /** Host flips the auto-marking for a team's final answer (e.g. a fair synonym). */
  async toggleFinalMark(t: TeamId) {
    if (this.state.phase !== 'finalReveal' || !this.state.reveal) return;
    const now = !this.priv.finalMarks[t];
    this.priv.finalMarks[t] = now;
    const pts = Math.abs(this.state.reveal.points[t] ?? 0);
    await this.savePrivate();
    await this.write({ [`state/reveal/points/${t}`]: now ? pts : -pts });
  }

  finalMark(t: TeamId) {
    return !!this.priv.finalMarks[t];
  }

  async confirmFinal() {
    await this.exclusive(async () => {
      if (this.state.phase !== 'finalReveal' || !this.state.reveal) return;
      const paths: Record<string, unknown> = {};
      for (const t of this.activeTeamIds()) {
        paths[`teams/${t}/score`] = (this.teams[t]?.score ?? 0) + (this.state.reveal.points[t] ?? 0);
      }
      await this.setState({ phase: 'over' }, paths);
    });
  }

  /** Back to the lobby with the same players and teams, scores reset. */
  async playAgain() {
    await this.exclusive(async () => {
      this.climb.stop();
      this.priv = { ...emptyPrivate(), pack: this.nextPack() };
      const paths: Record<string, unknown> = { host: this.priv, suggestions: null, answers: null, buzzes: null, wagers: null, choices: null, ...this.robots.clear() };
      for (const t of this.activeTeamIds()) paths[`teams/${t}/score`] = 0;
      await this.setState({ ...INITIAL_STATE, plan: this.state.plan, finale: this.state.finale }, paths);
    });
  }
}

function emptyPrivate(): HostPrivate {
  return {
    used: {},
    roundQs: [],
    qIdx: 0,
    finalId: null,
    pack: null,
    game: 0,
    rankedCorrect: null,
    speedAnswer: null,
    finalMarks: {},
  };
}

export function formatNumber(n: number, format?: 'number' | 'year' | 'currency') {
  if (format === 'year') return String(n);
  if (format === 'currency') return '$' + n.toLocaleString('en-US');
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}
