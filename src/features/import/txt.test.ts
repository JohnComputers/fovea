import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { parseText, parseTxt } from "./txt";

describe("parseText", () => {
  it("uses hints before the Gutenberg header", () => {
    const raw = "Title: Header Title\nAuthor: Header Author\n\n*** START OF THE PROJECT GUTENBERG EBOOK X ***\nHello there world.\n*** END OF THE PROJECT GUTENBERG EBOOK X ***";
    const fromHeader = parseText(raw, "plain");
    expect(fromHeader.metadata).toMatchObject({ title: "Header Title", authors: ["Header Author"] });
    const hinted = parseText(raw, "plain", { title: "Mine", authors: ["Me"] });
    expect(hinted.metadata).toMatchObject({ title: "Mine", authors: ["Me"] });
    expect(hinted.chapters[0].paragraphs).toEqual(["Hello there world."]);
  });

  it("warns for OCR text only", () => {
    expect(parseText("Some words here.", "ocr").warnings[0]).toMatch(/machine-read/);
    expect(parseText("Some words here.", "plain").warnings).toEqual([]);
  });
});

describe("parseTxt", () => {
  it("parses a text blob", async () => {
    const book = await parseTxt(new Blob(["Line one\nline two\n\nSecond paragraph."]));
    expect(book.chapters[0].paragraphs).toEqual(["Line one line two", "Second paragraph."]);
  });
  it("throws no-text for blank files", async () => {
    await expect(parseTxt(new Blob(["  \n\n "]))).rejects.toMatchObject({ code: "no-text" });
    await expect(parseTxt(new Blob(["  "]))).rejects.toBeInstanceOf(AppError);
  });
});
