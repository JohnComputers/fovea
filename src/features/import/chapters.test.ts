import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { splitIntoChapters } from "./chapters";
import { cleanText, decodeText, stripGutenbergBoilerplate } from "./clean";

const filler = (n: number): string => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

describe("splitIntoChapters", () => {
  it("builds titles from heading plus following title paragraph", () => {
    const text = `CHAPTER I.\n\nDown the Rabbit-Hole.\n\n${filler(60)}\n\nCHAPTER II. THE POOL OF TEARS\n\n${filler(60)}`;
    const chapters = splitIntoChapters(text);
    expect(chapters.map((c) => c.title)).toEqual(["Chapter I: Down the Rabbit-Hole", "Chapter II: The Pool of Tears"]);
  });

  it("drops a table of contents and short front matter", () => {
    const toc = ["Contents", "CHAPTER I. One", "CHAPTER II. Two", "Chapter 3"].join("\n\n");
    const chapters = splitIntoChapters(`Title page\n\n${toc}\n\nCHAPTER I. One\n\n${filler(80)}\n\nCHAPTER II. Two\n\n${filler(80)}`);
    expect(chapters.map((c) => c.title)).toEqual(["Chapter I: One", "Chapter II: Two"]);
  });

  it("keeps long front matter as Opening and recognises standalone headings", () => {
    const chapters = splitIntoChapters(`${filler(200)}\n\nPROLOGUE\n\n${filler(50)}\n\nXII.\n\n${filler(50)}`);
    expect(chapters.map((c) => c.title)).toEqual(["Opening", "Prologue", "XII"]);
  });

  it("returns one chapter with the fallback title when there are no headings", () => {
    expect(splitIntoChapters("Some text.\n\nMore text.", { fallbackTitle: "Mine" })).toEqual([
      { title: "Mine", paragraphs: ["Some text.", "More text."] },
    ]);
    expect(splitIntoChapters("Some text.")[0].title).toBe("Text");
  });

  it("splits long headingless text into Part sections without losing words", () => {
    const paragraphs = Array.from({ length: 300 }, () => filler(100)); // 30,000 words
    const chapters = splitIntoChapters(paragraphs.join("\n\n"));
    expect(chapters.length).toBe(6);
    expect(chapters[0].title).toBe("Part 1");
    expect(chapters.flatMap((c) => c.paragraphs)).toHaveLength(300);
  });

  it("does not treat prose as a heading", () => {
    const chapters = splitIntoChapters(`Part one of the plan was simple and short.\n\n${filler(30)}`);
    expect(chapters).toHaveLength(1);
  });
});

describe("Alice's Adventures in Wonderland (Project Gutenberg #11)", () => {
  const raw = decodeText(readFileSync(join(process.cwd(), "public/samples/alice.txt")));
  const stripped = stripGutenbergBoilerplate(raw);
  const chapters = splitIntoChapters(cleanText(stripped.text, "gutenberg"));

  it("reads the Gutenberg header", () => {
    expect(stripped.title).toBe("Alice's Adventures in Wonderland");
    expect(stripped.author).toBe("Lewis Carroll");
    expect(stripped.language).toBe("en");
  });

  it("finds exactly 12 chapters with correct titles", () => {
    expect(chapters).toHaveLength(12);
    expect(chapters[0].title).toBe("Chapter I: Down the Rabbit-Hole");
    expect(chapters[11].title.startsWith("Chapter XII: Alice")).toBe(true);
    expect(chapters[10].title).toBe("Chapter XI: Who Stole the Tarts?");
  });

  it("starts chapter 1 with the story and contains no licence text", () => {
    expect(chapters[0].paragraphs[0].startsWith("Alice was beginning to get very tired")).toBe(true);
    const all = chapters.flatMap((c) => c.paragraphs).join("\n");
    expect(all).not.toMatch(/Project Gutenberg/i);
    expect(all).not.toMatch(/\[Illustration/);
    expect(all).not.toMatch(/_very_/);
  });
});
