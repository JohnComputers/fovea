import { describe, expect, it } from "vitest";
import { splitWords } from "@/lib/text";
import { PASSAGES } from "./passages";

describe("passages", () => {
  it("has 12 passages with unique ids", () => {
    expect(PASSAGES).toHaveLength(12);
    expect(new Set(PASSAGES.map((p) => p.id)).size).toBe(12);
  });

  it.each(PASSAGES.map((p) => [p.id, p] as const))("%s has 190-250 words in 2-3 paragraphs", (_id, passage) => {
    const words = splitWords(passage.text).length;
    expect(words).toBeGreaterThanOrEqual(190);
    expect(words).toBeLessThanOrEqual(250);
    const paragraphs = passage.text.split("\n\n");
    expect(paragraphs.length).toBeGreaterThanOrEqual(2);
    expect(paragraphs.length).toBeLessThanOrEqual(3);
  });

  it.each(PASSAGES.map((p) => [p.id, p] as const))("%s has 5 valid questions", (_id, passage) => {
    expect(passage.questions).toHaveLength(5);
    for (const question of passage.questions) {
      expect(question.options).toHaveLength(4);
      expect(new Set(question.options).size).toBe(4);
      expect([0, 1, 2, 3]).toContain(question.answer);
      expect(question.prompt.trim().length).toBeGreaterThan(5);
    }
  });

  it("spreads correct answers across all four positions", () => {
    const counts = [0, 0, 0, 0];
    for (const passage of PASSAGES) for (const question of passage.questions) counts[question.answer] += 1;
    for (const count of counts) expect(count).toBeGreaterThanOrEqual(10);
  });
});
