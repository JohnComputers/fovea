import { describe, expect, it } from "vitest";
import type { SpeedTestRound } from "@/lib/types";
import { computeResult, createTest, nextWpm, recordRound, type TestState } from "./staircase";

function round(wpm: number, passed: boolean, kind: SpeedTestRound["kind"] = "rsvp", correct = passed ? 5 : 2): SpeedTestRound {
  return { passageId: `p${wpm}`, kind, wpm, correct, total: 5, passed };
}

/** Plays a whole test where `passes(wpm)` decides each round. Returns the speeds visited. */
function play(passes: (wpm: number) => boolean): { speeds: number[]; state: TestState } {
  let state = createTest();
  const speeds: number[] = [];
  for (let wpm = nextWpm(state); wpm !== null; wpm = nextWpm(state)) {
    speeds.push(wpm);
    state = recordRound(state, round(wpm, passes(wpm)));
  }
  return { speeds, state };
}

describe("staircase", () => {
  it("starts at 200 WPM", () => {
    expect(nextWpm(createTest())).toBe(200);
  });

  it("recordRound does not mutate the old state", () => {
    const before = createTest();
    recordRound(before, round(200, true));
    expect(before.rounds).toHaveLength(0);
  });

  it("climbs by 100 to 1500 when everything passes, then stops (capped at 8 rounds)", () => {
    const { speeds } = play(() => true);
    expect(speeds).toEqual([200, 300, 400, 500, 600, 700, 800, 900]);
  });

  it("goes to 1500 at most and stops after a pass there", () => {
    const state = recordRound(recordRound(createTest(), round(200, true)), round(1400, true));
    expect(nextWpm(state)).toBe(1500);
    expect(nextWpm(recordRound(state, round(1500, true)))).toBeNull();
  });

  it("bisects after the first failure and stops within 50 WPM", () => {
    const { speeds, state } = play((wpm) => wpm < 600);
    expect(speeds).toEqual([200, 300, 400, 500, 600, 550]);
    const result = computeResult(state.rounds);
    expect(result.recommendedWpm).toBe(550);
    expect(result.maxTestedWpm).toBe(600);
  });

  it("bisect rounds to the nearest 25 and stays strictly inside the gap", () => {
    const state = [round(200, true), round(300, true), round(400, false)].reduce(recordRound, createTest());
    expect(nextWpm(state)).toBe(350);
    const wide = [round(200, true), round(500, false)].reduce(recordRound, createTest());
    expect(nextWpm(wide)).toBe(350);
    const narrow = [round(200, true), round(275, false)].reduce(recordRound, createTest());
    const next = nextWpm(narrow);
    expect(next).not.toBeNull();
    expect(next).toBeGreaterThan(200);
    expect(next).toBeLessThan(275);
  });

  it("descends by 50 when the 200 round fails and stops at the first pass", () => {
    const { speeds, state } = play((wpm) => wpm <= 100);
    expect(speeds).toEqual([200, 150, 100]);
    expect(computeResult(state.rounds).recommendedWpm).toBe(100);
  });

  it("recommends nothing when even 50 fails", () => {
    const { speeds, state } = play(() => false);
    expect(speeds).toEqual([200, 150, 100, 50]);
    const result = computeResult(state.rounds);
    expect(result.recommendedWpm).toBe(0);
    expect(result.maxTestedWpm).toBe(200);
    expect(result.comfortableMin).toBe(0);
    expect(result.comfortableMax).toBe(0);
    expect(result.accuracy).toBeCloseTo(0.4);
  });

  it("never exceeds 8 RSVP rounds", () => {
    const { speeds } = play((wpm) => wpm < 5000);
    expect(speeds.length).toBeLessThanOrEqual(8);
  });

  it("ignores baseline rounds when choosing the next speed", () => {
    const state = recordRound(createTest(), round(300, false, "baseline"));
    expect(nextWpm(state)).toBe(200);
  });
});

describe("computeResult", () => {
  it("computes accuracy and the comfortable range", () => {
    const rounds = [round(200, true), round(300, true), round(400, true), round(500, false, "rsvp", 3)];
    const result = computeResult(rounds);
    expect(result.recommendedWpm).toBe(400);
    expect(result.maxTestedWpm).toBe(500);
    expect(result.accuracy).toBeCloseTo((5 + 5 + 5 + 3) / 20);
    expect(result.comfortableMin).toBe(325);
    expect(result.comfortableMax).toBe(400);
  });

  it("reports the baseline only with at least 3 of 5 correct and keeps it out of accuracy", () => {
    const good = round(240, false, "baseline", 3);
    const poor = round(240, false, "baseline", 2);
    expect(computeResult([good, round(200, true)]).baselineWpm).toBe(240);
    expect(computeResult([poor, round(200, true)]).baselineWpm).toBeUndefined();
    expect(computeResult([good, round(200, true)]).accuracy).toBe(1);
  });
});
