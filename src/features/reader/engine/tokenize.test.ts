import { describe, expect, it } from "vitest";
import { countWords } from "@/lib/text";
import {
  chapterAt,
  chapterRange,
  FLAG_CHAPTER_END,
  FLAG_PARAGRAPH_END,
  paragraphAt,
  snippetAt,
  tokenizeChapters,
} from "./tokenize";

const chapters = [
  { title: "One", paragraphs: ["The cat sat.", "It   purred  loudly."] },
  { title: "Empty", paragraphs: [] },
  { title: "Three", paragraphs: ["", "Dogs bark."] },
];

describe("tokenizeChapters", () => {
  const book = tokenizeChapters(chapters);

  it("splits on whitespace and matches the shared word count", () => {
    expect(book.words).toEqual(["The", "cat", "sat.", "It", "purred", "loudly.", "Dogs", "bark."]);
    expect(book.words.length).toBe(countWords(chapters));
  });

  it("marks paragraph and chapter ends", () => {
    expect(book.flags[2]).toBe(FLAG_PARAGRAPH_END);
    expect(book.flags[5]).toBe(FLAG_PARAGRAPH_END | FLAG_CHAPTER_END);
    expect(book.flags[7]).toBe(FLAG_PARAGRAPH_END | FLAG_CHAPTER_END);
    expect(book.flags[0]).toBe(0);
  });

  it("maps word positions to chapters, skipping empty chapters", () => {
    expect(book.chapterStarts).toEqual([0, 6, 6]);
    expect(chapterAt(book, 0)).toBe(0);
    expect(chapterAt(book, 5)).toBe(0);
    expect(chapterAt(book, 6)).toBe(2);
    expect(chapterRange(book, 0)).toEqual([0, 6]);
    expect(chapterRange(book, 2)).toEqual([6, 8]);
  });

  it("indexes paragraphs", () => {
    expect(book.paragraphStarts).toEqual([0, 3, 6]);
    expect(book.paragraphChapters).toEqual([0, 0, 2]);
    expect(paragraphAt(book, 4)).toBe(1);
  });

  it("builds snippets with ellipses", () => {
    expect(snippetAt(book, 4, 1, 2)).toBe("…It purred loudly.…");
    expect(snippetAt(book, 0, 0, 3)).toBe("The cat sat.…");
  });
});
