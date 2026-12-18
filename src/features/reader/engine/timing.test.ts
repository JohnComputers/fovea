import { describe, expect, it } from "vitest";
import { orpIndex, splitAtOrp } from "./orp";
import { buildTimingTable, indexAfterTime, PAUSE_MULTIPLIER, remainingMs, wordWeight, type TimingOptions } from "./timing";
import { FLAG_CHAPTER_END, FLAG_PARAGRAPH_END } from "./tokenize";

const ALL: TimingOptions = { pauseOnPunctuation: true, pauseOnParagraph: true, pauseOnChapter: true, adaptiveLongWords: true };
const NONE: TimingOptions = { pauseOnPunctuation: false, pauseOnParagraph: false, pauseOnChapter: false, adaptiveLongWords: false };

describe("wordWeight", () => {
  it("gives plain short words one unit", () => {
    expect(wordWeight("cat", 0, ALL)).toBe(1);
  });

  it("pauses after punctuation, including closing quotes", () => {
    expect(wordWeight("end.", 0, ALL)).toBe(PAUSE_MULTIPLIER.sentence);
    expect(wordWeight("done!”", 0, ALL)).toBe(PAUSE_MULTIPLIER.sentence);
    expect(wordWeight("well,", 0, ALL)).toBe(PAUSE_MULTIPLIER.clause);
    expect(wordWeight("so--", 0, ALL)).toBe(PAUSE_MULTIPLIER.clause);
    expect(wordWeight("end.", 0, NONE)).toBe(1);
  });

  it("uses the longest applicable pause, not the product", () => {
    expect(wordWeight("end.", FLAG_PARAGRAPH_END, ALL)).toBe(PAUSE_MULTIPLIER.paragraph);
    expect(wordWeight("end.", FLAG_PARAGRAPH_END | FLAG_CHAPTER_END, ALL)).toBe(PAUSE_MULTIPLIER.chapter);
    expect(wordWeight("end.", FLAG_CHAPTER_END, { ...ALL, pauseOnChapter: false })).toBe(PAUSE_MULTIPLIER.sentence);
  });

  it("adds time for long words, capped", () => {
    expect(wordWeight("elephant", 0, ALL)).toBe(1); // 8 letters
    expect(wordWeight("elephants", 0, ALL)).toBeCloseTo(1.08);
    expect(wordWeight("antidisestablishmentarianism", 0, ALL)).toBeCloseTo(1.8);
    expect(wordWeight("antidisestablishmentarianism", 0, NONE)).toBe(1);
  });
});

describe("timing table", () => {
  const words = ["One", "two,", "three.", "four", "five"];
  const flags = new Uint8Array([0, 0, FLAG_PARAGRAPH_END, 0, FLAG_PARAGRAPH_END | FLAG_CHAPTER_END]);
  const table = buildTimingTable(words, flags, ALL);

  it("estimates remaining time including pauses", () => {
    // weights: 1 + 1.5 + 2.6 + 1 + 4 = 10.1 units; 600 WPM = 100 ms per unit
    expect(remainingMs(table, 0, 600)).toBeCloseTo(1010);
    expect(remainingMs(table, 3, 600)).toBeCloseTo(500);
  });

  it("finds the word a given reading time away", () => {
    expect(indexAfterTime(table, 4, -100, 600)).toBe(3);
    expect(indexAfterTime(table, 0, 249, 600)).toBe(1);
    expect(indexAfterTime(table, 0, 250, 600)).toBe(2); // word 1 ends exactly at 250 ms
    expect(indexAfterTime(table, 2, -100_000, 600)).toBe(0);
    expect(indexAfterTime(table, 2, 100_000, 600)).toBe(4);
  });
});

describe("optimal recognition point", () => {
  it.each([
    ["a", 0],
    ["is", 1],
    ["house", 1],
    ["houses", 2],
    ["beautiful", 2],
    ["understanding", 3],
    ["internationally", 4],
    ["quoted", 2],
    ["“quoted", 3],
  ])("%s → %i", (word, index) => {
    expect(orpIndex(word as string)).toBe(index);
  });

  it("splits around the focus letter and survives punctuation-only tokens", () => {
    expect(splitAtOrp("reading")).toEqual(["re", "a", "ding"]);
    expect(splitAtOrp("—")).toEqual(["", "—", ""]);
    expect(splitAtOrp("naïve")).toEqual(["n", "a", "ïve"]);
  });
});
