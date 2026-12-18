import { WPM_MAX, WPM_MIN, clamp } from "@/lib/settings";
import { buildTimingTable, indexAfterTime, msPerWord, type TimingOptions, type TimingTable } from "./timing";

export type EngineStatus = "idle" | "playing" | "paused" | "finished";

export interface EngineClock {
  now(): number;
  requestFrame(callback: (time: number) => void): number;
  cancelFrame(id: number): void;
}

const browserClock: EngineClock = {
  now: () => performance.now(),
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (id) => cancelAnimationFrame(id),
};

export interface RsvpEngineOptions {
  words: readonly string[];
  flags: Uint8Array;
  wpm: number;
  timing: TimingOptions;
  startIndex?: number;
  clock?: EngineClock;
  /** Fires on every word change. Keep it cheap: update the DOM directly, not React state. */
  onWord?: (index: number) => void;
  onStatus?: (status: EngineStatus) => void;
}

/**
 * Plays words one at a time on animation frames.
 *
 * Timing: each word has a scheduled end time. Words switch on the frame closest to that
 * time and the next schedule is anchored to the planned time, not the frame time, so
 * frame rounding never accumulates into drift (1500 WPM = 40 ms per word averages out
 * exactly on a 60 Hz screen). At most one word advances per frame, so no word is ever
 * skipped; after a stall (busy main thread) the schedule re-anchors instead of rushing.
 */
export class RsvpEngine {
  private readonly words: readonly string[];
  private readonly flags: Uint8Array;
  private readonly clock: EngineClock;
  private table: TimingTable;
  private index: number;
  private wpm: number;
  private status: EngineStatus = "idle";
  private frameId: number | null = null;
  private wordStartedAt = 0;
  private nextAt = 0;
  private frameInterval = 1000 / 60;
  private lastFrameAt: number | null = null;
  private segmentStartedAt = 0;
  private playedMs = 0;
  private advancedWords = 0;
  private onWord?: (index: number) => void;
  private onStatus?: (status: EngineStatus) => void;

  constructor(options: RsvpEngineOptions) {
    this.words = options.words;
    this.flags = options.flags;
    this.clock = options.clock ?? browserClock;
    this.table = buildTimingTable(options.words, options.flags, options.timing);
    this.wpm = clamp(options.wpm, WPM_MIN, WPM_MAX);
    this.index = this.clampIndex(options.startIndex ?? 0);
    this.onWord = options.onWord;
    this.onStatus = options.onStatus;
  }

  get length(): number {
    return this.words.length;
  }

  get currentIndex(): number {
    return this.index;
  }

  get currentStatus(): EngineStatus {
    return this.status;
  }

  get currentWpm(): number {
    return this.wpm;
  }

  get timingTable(): TimingTable {
    return this.table;
  }

  play(): void {
    if (this.length === 0 || this.status === "playing") return;
    if (this.status === "finished") return;
    const now = this.clock.now();
    this.status = "playing";
    this.segmentStartedAt = now;
    this.wordStartedAt = now;
    this.nextAt = now + this.durationOf(this.index);
    this.lastFrameAt = null;
    this.onWord?.(this.index);
    this.onStatus?.(this.status);
    this.frameId = this.clock.requestFrame(this.tick);
  }

  pause(): void {
    if (this.status !== "playing") return;
    this.stopLoop();
    this.closeSegment();
    this.status = "paused";
    this.onStatus?.(this.status);
  }

  toggle(): void {
    if (this.status === "playing") this.pause();
    else this.play();
  }

  /** Jumps to a word. Keeps playing if playing; a finished book becomes paused again. */
  seek(index: number): void {
    this.index = this.clampIndex(index);
    if (this.status === "finished") {
      this.status = "paused";
      this.onStatus?.(this.status);
    }
    if (this.status === "playing") {
      this.wordStartedAt = this.clock.now();
      this.nextAt = this.wordStartedAt + this.durationOf(this.index);
    }
    this.onWord?.(this.index);
  }

  /** Moves by reading time at the current speed: -10000 rewinds 10 seconds. */
  skipTime(deltaMs: number): void {
    this.seek(indexAfterTime(this.table, this.index, deltaMs, this.wpm));
  }

  /** Takes effect on the word currently on screen. */
  setWpm(wpm: number): void {
    this.wpm = clamp(Math.round(wpm), WPM_MIN, WPM_MAX);
    if (this.status === "playing") this.nextAt = this.wordStartedAt + this.durationOf(this.index);
  }

  setTiming(options: TimingOptions): void {
    this.table = buildTimingTable(this.words, this.flags, options);
    if (this.status === "playing") this.nextAt = this.wordStartedAt + this.durationOf(this.index);
  }

  /** Reading time (ms) spent playing since the last call; for statistics. */
  takePlayedMs(): number {
    if (this.status === "playing") {
      const now = this.clock.now();
      this.playedMs += now - this.segmentStartedAt;
      this.segmentStartedAt = now;
    }
    const played = this.playedMs;
    this.playedMs = 0;
    return played;
  }

  /** Words shown by playback (not by seeking) since the last call; for statistics. */
  takeAdvancedWords(): number {
    const advanced = this.advancedWords;
    this.advancedWords = 0;
    return advanced;
  }

  destroy(): void {
    this.stopLoop();
    if (this.status === "playing") this.closeSegment();
    this.status = "idle";
    this.onWord = undefined;
    this.onStatus = undefined;
  }

  private readonly tick = (now: number): void => {
    this.frameId = null;
    if (this.status !== "playing") return;
    if (this.lastFrameAt !== null) {
      const delta = now - this.lastFrameAt;
      if (delta > 4 && delta < 100) this.frameInterval = this.frameInterval * 0.9 + delta * 0.1;
    }
    this.lastFrameAt = now;

    if (now + this.frameInterval / 2 >= this.nextAt) {
      if (this.index >= this.length - 1) {
        this.finish();
        return;
      }
      const lag = now - this.nextAt;
      const stalled = lag > Math.max(50, this.frameInterval * 3);
      this.index += 1;
      this.advancedWords += 1;
      this.wordStartedAt = stalled ? now : this.nextAt;
      this.nextAt = this.wordStartedAt + this.durationOf(this.index);
      this.onWord?.(this.index);
    }
    this.frameId = this.clock.requestFrame(this.tick);
  };

  private finish(): void {
    this.closeSegment();
    this.status = "finished";
    this.onStatus?.(this.status);
  }

  private durationOf(index: number): number {
    return (this.table.weights[index] ?? 1) * msPerWord(this.wpm);
  }

  private closeSegment(): void {
    this.playedMs += Math.max(0, this.clock.now() - this.segmentStartedAt);
  }

  private stopLoop(): void {
    if (this.frameId !== null) this.clock.cancelFrame(this.frameId);
    this.frameId = null;
  }

  private clampIndex(index: number): number {
    if (this.length === 0) return 0;
    return Math.min(Math.max(Math.floor(index), 0), this.length - 1);
  }
}
