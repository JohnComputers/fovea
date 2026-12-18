import type { SpeedTestRound } from "@/lib/types";

export const PASS_THRESHOLD = 0.8;
export const START_WPM = 200;
export const MIN_TEST_WPM = 50;
export const MAX_TEST_WPM = 1500;
export const MAX_RSVP_ROUNDS = 8;
const CLIMB_STEP = 100;
const DESCEND_STEP = 50;
const STOP_GAP = 50;
const ROUND_TO = 25;
const MIN_BASELINE_CORRECT = 3;

export interface TestState {
  readonly rounds: readonly SpeedTestRound[];
}

export interface TestOutcome {
  recommendedWpm: number;
  maxTestedWpm: number;
  accuracy: number;
  comfortableMin: number;
  comfortableMax: number;
  baselineWpm?: number;
}

export function createTest(): TestState {
  return { rounds: [] };
}

export function recordRound(state: TestState, round: SpeedTestRound): TestState {
  return { rounds: [...state.rounds, round] };
}

export function isPassing(correct: number, total: number): boolean {
  return total > 0 && correct / total >= PASS_THRESHOLD;
}

const roundTo25 = (value: number): number => Math.round(value / ROUND_TO) * ROUND_TO;

function rsvpRounds(state: TestState): SpeedTestRound[] {
  return state.rounds.filter((round) => round.kind === "rsvp");
}

/** Speed for the next RSVP round, or null when the test is finished. */
export function nextWpm(state: TestState): number | null {
  const rounds = rsvpRounds(state);
  if (rounds.length === 0) return START_WPM;
  if (rounds.length >= MAX_RSVP_ROUNDS) return null;

  const last = rounds[rounds.length - 1];
  const firstRoundFailed = !rounds[0].passed;

  if (firstRoundFailed) {
    // Walking down: stop at the first pass, or after a failure at the floor.
    if (last.passed || last.wpm <= MIN_TEST_WPM) return null;
    return Math.max(MIN_TEST_WPM, last.wpm - DESCEND_STEP);
  }

  const failedSpeeds = rounds.filter((r) => !r.passed).map((r) => r.wpm);
  if (failedSpeeds.length === 0) {
    const highest = Math.max(...rounds.map((r) => r.wpm));
    return highest >= MAX_TEST_WPM ? null : Math.min(MAX_TEST_WPM, highest + CLIMB_STEP);
  }

  const lowestFail = Math.min(...failedSpeeds);
  const highestPass = Math.max(...rounds.filter((r) => r.passed && r.wpm < lowestFail).map((r) => r.wpm));
  if (lowestFail - highestPass <= STOP_GAP) return null;
  const middle = roundTo25((highestPass + lowestFail) / 2);
  // A gap above 50 always leaves room for a multiple of 25 strictly between the two.
  return Math.min(lowestFail - ROUND_TO, Math.max(highestPass + ROUND_TO, middle));
}

export function computeResult(rounds: readonly SpeedTestRound[]): TestOutcome {
  const rsvp = rounds.filter((round) => round.kind === "rsvp");
  const passedSpeeds = rsvp.filter((round) => round.passed).map((round) => round.wpm);
  // 0 = no speed passed: there is nothing honest to recommend.
  const recommendedWpm = passedSpeeds.length > 0 ? Math.max(...passedSpeeds) : 0;
  const maxTestedWpm = rsvp.length > 0 ? Math.max(...rsvp.map((round) => round.wpm)) : 0;
  const total = rsvp.reduce((sum, round) => sum + round.total, 0);
  const correct = rsvp.reduce((sum, round) => sum + round.correct, 0);
  const baseline = rounds.find((round) => round.kind === "baseline" && round.correct >= MIN_BASELINE_CORRECT);

  return {
    recommendedWpm,
    maxTestedWpm,
    accuracy: total > 0 ? correct / total : 0,
    comfortableMin: recommendedWpm ? Math.max(MIN_TEST_WPM, roundTo25(0.8 * recommendedWpm)) : 0,
    comfortableMax: recommendedWpm,
    ...(baseline ? { baselineWpm: baseline.wpm } : {}),
  };
}
