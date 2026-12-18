import { describe, expect, it } from "vitest";
import { cleanText } from "./clean";
import {
  dominantLeftMargin,
  itemsToLines,
  linesToParagraphs,
  medianLineSpacing,
  mergePageParagraphs,
  removeRunningLines,
  removeRunningTextLines,
  type PdfLine,
  type PdfTextItem,
} from "./pdf-layout";

const item = (str: string, x: number, y: number, width = str.length * 5, height = 10): PdfTextItem => ({ str, x, y, width, height });
const line = (text: string, y: number, x = 50): PdfLine => ({ text, x, y, height: 10 });

describe("itemsToLines", () => {
  it("groups by y, sorts by x and inserts spaces at gaps", () => {
    const lines = itemsToLines([
      item("world", 40, 700.5),
      item("Hello", 0, 700),
      item("Second", 0, 686),
      item("ing", 30, 686), // no gap: same word
    ]);
    expect(lines.map((l) => l.text)).toEqual(["Hello world", "Secondng".replace("ng", "ing")]);
    expect(lines[0].y).toBeGreaterThan(lines[1].y);
  });
});

describe("linesToParagraphs", () => {
  it("splits on large vertical gaps and indented first lines", () => {
    const lines = [line("a1", 700), line("a2", 688), line("b1", 664), line("b2.", 652), line("c1", 640, 70)];
    const spacing = medianLineSpacing([lines]);
    const margin = dominantLeftMargin([lines]);
    expect(spacing).toBe(12);
    expect(linesToParagraphs(lines, spacing, margin)).toEqual(["a1\na2", "b1\nb2.", "c1"]);
  });
});

describe("removeRunningLines", () => {
  it("removes repeated headers, footers and page numbers", () => {
    const words = ["alpha", "bravo", "charlie", "delta", "echo"];
    const pages = words.map((w, n) => [
      line("My Book Title", 780),
      line(`First ${w} line.`, 700),
      line(`Second ${w} line.`, 688),
      line(`Third ${w} line.`, 676),
      line(`Fourth ${w} line.`, 664),
      line(`${n + 1}`, 40),
    ]);
    const cleaned = removeRunningLines(pages);
    expect(cleaned[0].map((l) => l.text)).toEqual([
      "First alpha line.",
      "Second alpha line.",
      "Third alpha line.",
      "Fourth alpha line.",
    ]);
  });
});

describe("removeRunningTextLines", () => {
  it("drops repeating first and last lines of OCR pages", () => {
    const pages = [1, 2, 3].map((n) => `Chapter Header ${n}\nbody ${n}\n- ${n} -`);
    expect(removeRunningTextLines(pages)).toEqual(["body 1", "body 2", "body 3"]);
  });
});

describe("mergePageParagraphs", () => {
  it("continues a paragraph across pages and repairs hyphenation after cleaning", () => {
    const merged = mergePageParagraphs([["Para one.", "The cat sat on the exam-"], ["ple mat today.", "Next para."]], true);
    expect(merged).toEqual(["Para one.", "The cat sat on the exam-\nple mat today.", "Next para."]);
    expect(cleanText(merged.join("\n\n"), "pdf")).toContain("the example mat today.");
  });
  it("does not join after sentence end or into a heading", () => {
    expect(mergePageParagraphs([["Ends here."], ["starts lower"]], true)).toHaveLength(2);
    expect(mergePageParagraphs([["no end"], ["CHAPTER II. Next"]], false)).toHaveLength(2);
    expect(mergePageParagraphs([["no end"], ["Capital start"]], true)).toHaveLength(2);
    expect(mergePageParagraphs([["no end"], ["Capital start"]], false)).toHaveLength(1);
  });
});
