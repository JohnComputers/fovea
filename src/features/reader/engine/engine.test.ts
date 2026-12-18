import { describe, expect, it } from "vitest";
import { RsvpEngine, type EngineClock } from "./engine";
import type { TimingOptions } from "./timing";

const NO_PAUSES: TimingOptions = {
  pauseOnPunctuation: false,
  pauseOnParagraph: false,
  pauseOnChapter: false,
  adaptiveLongWords: false,
};

/** Deterministic display: frames every `frameMs`, driven manually. */
class FakeClock implements EngineClock {
  time = 0;
  private callbacks = new Map<number, (t: number) => void>();
  private nextId = 1;
  constructor(private readonly frameMs = 1000 / 60) {}
  now = () => this.time;
  requestFrame = (callback: (t: number) => void) => {
    const id = this.nextId++;
    this.callbacks.set(id, callback);
    return id;
  };
  cancelFrame = (id: number) => {
    this.callbacks.delete(id);
  };
  /** Advances time frame by frame for `ms`. */
  run(ms: number) {
    const end = this.time + ms;
    while (this.time + this.frameMs <= end + 1e-9) {
      this.time += this.frameMs;
      const pending = [...this.callbacks.values()];
      this.callbacks.clear();
      for (const callback of pending) callback(this.time);
    }
  }
}

function makeEngine(wordCount: number, wpm: number, clock: FakeClock, timing: TimingOptions = NO_PAUSES) {
  const words = Array.from({ length: wordCount }, (_, i) => `word${i}`);
  const shown: number[] = [];
  const statuses: string[] = [];
  const engine = new RsvpEngine({
    words,
    flags: new Uint8Array(wordCount),
    wpm,
    timing,
    clock,
    onWord: (index) => shown.push(index),
    onStatus: (status) => statuses.push(status),
  });
  return { engine, shown, statuses };
}

describe("RsvpEngine timing", () => {
  it.each([100, 300, 600, 1000, 1500])("shows the right number of words per minute at %i WPM on a 60 Hz screen", (wpm) => {
    const clock = new FakeClock();
    const { engine } = makeEngine(5000, wpm, clock);
    engine.play();
    clock.run(30_000);
    const expected = (wpm / 60) * 30;
    // Within one word of perfect after 30 seconds: no drift from frame rounding.
    expect(Math.abs(engine.currentIndex - expected)).toBeLessThanOrEqual(1);
  });

  it("stays accurate on a 120 Hz screen", () => {
    const clock = new FakeClock(1000 / 120);
    const { engine } = makeEngine(5000, 900, clock);
    engine.play();
    clock.run(20_000);
    expect(Math.abs(engine.currentIndex - 300)).toBeLessThanOrEqual(1);
  });

  it("never skips a word, even at 1500 WPM", () => {
    const clock = new FakeClock();
    const { engine, shown } = makeEngine(300, 1500, clock);
    engine.play();
    clock.run(5_000);
    for (let i = 1; i < shown.length; i++) expect(shown[i] - shown[i - 1]).toBe(1);
  });

  it("applies a WPM change immediately", () => {
    const clock = new FakeClock();
    const { engine } = makeEngine(5000, 300, clock);
    engine.play();
    clock.run(10_000); // 50 words
    engine.setWpm(600);
    clock.run(10_000); // +100 words
    expect(Math.abs(engine.currentIndex - 150)).toBeLessThanOrEqual(2);
  });

  it("re-anchors after a stall instead of rushing through words", () => {
    const clock = new FakeClock();
    const { engine, shown } = makeEngine(1000, 600, clock);
    engine.play();
    clock.run(1_000);
    const before = engine.currentIndex;
    clock.time += 2_000; // main thread blocked for 2 s, no frames
    clock.run(100);
    // Only one word advanced right after the stall, not twenty.
    expect(engine.currentIndex - before).toBeLessThanOrEqual(2);
    expect(shown.length).toBeGreaterThan(0);
  });
});

describe("RsvpEngine controls", () => {
  it("pauses, resumes and reports played time", () => {
    const clock = new FakeClock();
    const { engine, statuses } = makeEngine(1000, 600, clock);
    engine.play();
    clock.run(2_000);
    engine.pause();
    const pausedAt = engine.currentIndex;
    clock.run(5_000);
    expect(engine.currentIndex).toBe(pausedAt);
    expect(Math.round(engine.takePlayedMs() / 100)).toBe(20);
    engine.play();
    clock.run(1_000);
    expect(engine.currentIndex).toBeGreaterThan(pausedAt);
    expect(statuses).toEqual(["playing", "paused", "playing"]);
  });

  it("counts only words advanced by playback", () => {
    const clock = new FakeClock();
    const { engine } = makeEngine(1000, 600, clock);
    engine.play();
    clock.run(1_000);
    engine.seek(500);
    clock.run(1_000);
    expect(engine.takeAdvancedWords()).toBe(20);
  });

  it("finishes at the last word", () => {
    const clock = new FakeClock();
    const { engine, statuses } = makeEngine(10, 600, clock);
    engine.play();
    clock.run(5_000);
    expect(engine.currentIndex).toBe(9);
    expect(engine.currentStatus).toBe("finished");
    expect(statuses.at(-1)).toBe("finished");
    engine.seek(3);
    expect(engine.currentStatus).toBe("paused");
  });

  it("skips by reading time in both directions", () => {
    const clock = new FakeClock();
    const { engine } = makeEngine(1000, 300, clock); // 5 words per second
    engine.seek(200);
    engine.skipTime(-10_000);
    expect(engine.currentIndex).toBe(150);
    engine.skipTime(10_000);
    expect(engine.currentIndex).toBe(200);
    engine.skipTime(-1_000_000);
    expect(engine.currentIndex).toBe(0);
    engine.skipTime(1_000_000);
    expect(engine.currentIndex).toBe(999);
  });

  it("clamps WPM to the supported range", () => {
    const clock = new FakeClock();
    const { engine } = makeEngine(10, 300, clock);
    engine.setWpm(5000);
    expect(engine.currentWpm).toBe(1500);
    engine.setWpm(10);
    expect(engine.currentWpm).toBe(50);
  });

  it("does nothing for an empty book", () => {
    const clock = new FakeClock();
    const { engine, statuses } = makeEngine(0, 300, clock);
    engine.play();
    clock.run(1_000);
    expect(statuses).toEqual([]);
  });
});
