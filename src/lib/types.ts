// ---------- Question bank (public/questions.json) ----------

export type Mechanic = 'closest' | 'speed' | 'ranked' | 'survey' | 'final' | 'climb';

interface QuestionBase {
  id: string;
  mechanic: Mechanic;
  category: string;
  /** 1 = easy, 2 = medium, 3 = hard */
  difficulty: 1 | 2 | 3;
  /** Which pack it belongs to. A pack is one whole game. Without one, normal games never ask it. */
  pack?: number;
  prompt: string;
  /** Shown on the TV after the reveal. Keep it short. */
  fact?: string;
  /** Where the answer was checked. Not shown to players. */
  source?: string;
  /** "estimate" marks survey shares that are not from a real poll. */
  verified?: 'source' | 'estimate';
}

export interface ClosestQuestion extends QuestionBase {
  mechanic: 'closest';
  answer: number;
  /** Label after the number on the reveal, e.g. "years", "mph". */
  unit?: string;
  /** Formats the number on screen. "year" prints without separators. */
  format?: 'number' | 'year' | 'currency';
}

export interface SpeedQuestion extends QuestionBase {
  mechanic: 'speed';
  answer: string;
  /** Three wrong answers. The buzzing captain picks from these plus the answer. Keep them plausible and short. */
  choices: string[];
}

export interface RankedQuestion extends QuestionBase {
  mechanic: 'ranked';
  /** e.g. "highest first", "oldest first" */
  orderLabel: string;
  /** Exactly 4 items in the CORRECT order. The game shuffles them. */
  items: { label: string; detail?: string }[];
}

export interface SurveyQuestion extends QuestionBase {
  mechanic: 'survey';
  /** Best first. 4 to 8 answers; points are the share of people who said it. */
  answers: { text: string; points: number; accept?: string[] }[];
}

export interface FinalQuestion extends QuestionBase {
  mechanic: 'final';
  answer: string;
  accept?: string[];
}

/** Push Your Luck (public/climb.json). */
export interface ClimbQuestion extends QuestionBase {
  mechanic: 'climb';
  /** 1 to 6: which rung of the final it is written for. Harder as it goes. */
  step: number;
  answer: string;
  /** Three wrong answers. */
  choices: string[];
  /** Kept out of playtests, so party night has questions nobody has seen. */
  reserve?: boolean;
  /** Id of a question from the earlier rounds that asks, or gives away, the same thing. */
  clash?: string;
}

export type Question =
  | ClimbQuestion
  | ClosestQuestion
  | SpeedQuestion
  | RankedQuestion
  | SurveyQuestion
  | FinalQuestion;

export interface QuestionBank {
  version: 1;
  questions: Question[];
}

// ---------- Live game (Realtime Database) ----------

export type TeamId = 't0' | 't1' | 't2' | 't3';

export interface Team {
  name: string;
  color: string;
  captain: string | null;
  score: number;
  members: Record<string, true>;
}

export interface Player {
  name: string;
  joinedAt: number;
  online: boolean;
}

export type Phase =
  | 'lobby'
  | 'intro' // round title card
  | 'question' // answering is open
  | 'reveal' // answers shown, points awarded
  | 'standings'
  | 'wager' // final category shown, captains wager
  | 'final' // final question open
  | 'finalReveal'
  | 'climbIntro' // Push Your Luck: the title card
  | 'climbHow' // the animated how-to-play
  | 'climbReady' // the rules in short, held until the host starts
  | 'climbChoices' // everyone's climb-or-bank flips over
  | 'climbReveal' // the answer, then teams climb or fall
  | 'tieReveal'
  | 'over';

export type ClimbChoice = 'climb' | 'bank';

/** Push Your Luck, as every screen sees it. Choices appear only once they are revealed. */
export interface ClimbState {
  step: number; // 1-based
  values: number[];
  /** Scores when the round began: the bottom branch for each team. */
  start: Partial<Record<TeamId, number>>;
  /** Points that can't be lost, and points still at risk on top of them. */
  safe: Partial<Record<TeamId, number>>;
  pot: Partial<Record<TeamId, number>>;
  choice?: Partial<Record<TeamId, ClimbChoice>> | null;
  /** Teams whose clock ran out, so the choice was made for them. */
  late?: Partial<Record<TeamId, true>> | null;
  /** This question's outcome; `from` is the total before it. */
  result?: Partial<Record<TeamId, { right: boolean; given: string; from: number; fromSafe: number }>> | null;
  tie?: { teams: TeamId[]; n: number; winner?: TeamId | null; values?: Partial<Record<TeamId, number>> } | null;
}

export type Finale = 'wager' | 'climb';

export type RoundMechanic = Exclude<Mechanic, 'final'>;

/** One round of the night: a mechanic, how many questions, and a points multiplier. */
export interface RoundPlan {
  mechanic: RoundMechanic;
  count: number;
  multiplier: number;
}

/** What every phone and the TV can see about the current question. No answers. */
export interface PublicQuestion {
  key: string; // unique per question in this game, used as the answers path
  mechanic: Mechanic;
  category: string;
  prompt: string;
  number: number; // 1-based within the round
  of: number;
  /** Ranked: items in shuffled order. ids index the correct order secretly held by the host. */
  items?: { id: string; label: string }[];
  orderLabel?: string;
  unit?: string;
  format?: ClosestQuestion['format'];
  /** Survey: number of slots on the board. */
  slots?: number;
  guesses?: number;
  /** Push Your Luck: which part of the question this is, the options, and what it is worth. */
  stage?: 'choose' | 'answer' | 'tie';
  choices?: string[];
  value?: number;
  /** Speed: the TV types the prompt out at this pace. */
  words?: number;
  msPerWord?: number;
}

export interface Reveal {
  /** Closest / speed / final: the answer as text. */
  answer?: string;
  /** Closest: the answer and each team's guess as numbers, for the number line. */
  answerValue?: number;
  values?: Partial<Record<TeamId, number>>;
  fact?: string;
  /** Ranked: correct order of item labels with details. */
  order?: { label: string; detail?: string }[];
  /** Survey: board slots, revealed progressively. */
  board?: { text: string; points: number; shown: boolean; shownAt?: number; teams: TeamId[] }[];
  /** Points each team won on this question. */
  points: Partial<Record<TeamId, number>>;
  /** Per-team notes for the TV, e.g. "7 under", "bust", "3 of 4". */
  notes: Partial<Record<TeamId, string>>;
  /** What each team answered, as display text. */
  given: Partial<Record<TeamId, string>>;
  /** Survey: each team's guesses and the board slot each landed on (-1 = missed). host = the host counted it by hand. */
  guesses?: Partial<Record<TeamId, { text: string; slot: number; host?: boolean }[]>>;
}

export interface GameState {
  phase: Phase;
  /** Server time the current phase began. Every TV animation and phone effect is timed from it. */
  phaseAt: number;
  /** Team scores when the current round began, for the standings race. */
  prevScores: Partial<Record<TeamId, number>> | null;
  round: number; // 1-based index into plan
  plan: RoundPlan[];
  /** Server time (ms) when the current timer ends. */
  deadline: number | null;
  question: PublicQuestion | null;
  reveal: Reveal | null;
  /** Speed round: teams who answered wrong on this question. */
  lockedOut: Partial<Record<TeamId, true>> | null;
  /** Speed round: team that is picking from the 4 choices. */
  judging: TeamId | null;
  /** Speed round: points the judged team wins if right (what was on the line when they buzzed). */
  judgePts: number | null;
  /** Speed round: typing progress. elapsed ms typed before `since`; `since` is server time typing resumed, null while frozen. */
  typing: { elapsed: number; since: number | null } | null;
  /** Speed round: what locked-out teams picked. */
  wrongPicks: Partial<Record<TeamId, string>> | null;
  finalCategory: string | null;
  /** Which final this game ends with. */
  finale?: Finale;
  climb?: ClimbState | null;
  /** The host opened another room: phones still here follow it. `at` is server time. */
  next?: { code: string; at: number } | null;
}

/** A captain's team answer. Value shape depends on the mechanic. */
export interface TeamAnswer {
  value: AnswerValue;
  by: string;
  locked: boolean;
  at: number;
}

/**
 * closest: number; ranked: item ids in chosen order; survey: up to N strings;
 * final: string.
 */
export type AnswerValue = number | string | string[];

export interface Suggestion {
  value: AnswerValue;
  name: string;
  at: number;
}

export interface Buzz {
  uid: string;
  name: string;
  /** Server receipt time (ServerValue.TIMESTAMP). */
  at: number;
  /** Press time on the phone, corrected to server time with its clock offset. */
  pressedAt: number;
}

export const TEAM_IDS: TeamId[] = ['t0', 't1', 't2', 't3'];

export const TEAM_STYLE: Record<TeamId, { name: string; color: string }> = {
  t0: { name: 'Tinsel', color: '#F0B941' },
  t1: { name: 'Krampus', color: '#E5566A' },
  t2: { name: 'Frost', color: '#7CC4F0' },
  t3: { name: 'Mistletoe', color: '#8EDDB0' },
};
