import { describe, expect, it } from "vitest";
import { cleanText, decodeText, isPageNumberLine, stripGutenbergBoilerplate } from "./clean";

describe("decodeText", () => {
  it("reads UTF-8 with and without a BOM", () => {
    expect(decodeText(new TextEncoder().encode("café"))).toBe("café");
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x68, 0x69]))).toBe("hi");
  });
  it("reads UTF-16 LE and BE", () => {
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x68, 0x00, 0x69, 0x00]))).toBe("hi");
    expect(decodeText(new Uint8Array([0xfe, 0xff, 0x00, 0x68, 0x00, 0x69]))).toBe("hi");
  });
  it("falls back to windows-1252 for invalid UTF-8", () => {
    expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toBe("café");
  });
});

describe("stripGutenbergBoilerplate", () => {
  it("keeps only text between the markers and reads the header", () => {
    const raw = "Title: Foo Bar\nAuthor: Jane Doe\nLanguage: English\n\n*** START OF THE PROJECT GUTENBERG EBOOK FOO ***\n\nBody here.\n\n*** END OF THE PROJECT GUTENBERG EBOOK FOO ***\nLicense text";
    expect(stripGutenbergBoilerplate(raw)).toEqual({ text: "Body here.", title: "Foo Bar", author: "Jane Doe", language: "en" });
  });
  it("leaves text without markers unchanged", () => {
    expect(stripGutenbergBoilerplate("Just text")).toEqual({ text: "Just text" });
  });
  it("handles the older end marker", () => {
    const out = stripGutenbergBoilerplate("*** START OF THIS PROJECT GUTENBERG EBOOK X ***\nBody\nEnd of the Project Gutenberg EBook of X\nlicence");
    expect(out.text).toBe("Body");
  });
});

describe("cleanText", () => {
  it("joins hard-wrapped lines and separates paragraphs with one blank line", () => {
    expect(cleanText("one two\nthree\r\n\r\n\r\nfour\u00AD five", "plain")).toBe("one two three\n\nfour five");
  });
  it("expands ligatures and strips zero-width characters", () => {
    expect(cleanText("\uFB01nd o\uFB03ce\u200B", "plain")).toBe("find office");
  });
  it("keeps real hyphens at line ends for plain text", () => {
    expect(cleanText("a waistcoat-\npocket", "gutenberg")).toBe("a waistcoat-pocket");
  });
  it("removes illustrations and italic underscores for gutenberg", () => {
    expect(cleanText("[Illustration: a rabbit]\n\nA _very_ odd _took a\nwatch_ day", "gutenberg")).toBe("A very odd took a watch day");
  });
  it("de-hyphenates OCR and PDF text but keeps compounds", () => {
    expect(cleanText("an exam-\nple of mother-\nin-law", "ocr")).toBe("an example of mother-in-law");
    expect(cleanText("a well-\nknown fact", "pdf")).toBe("a well-known fact");
  });
  it("drops page-number lines and noise, fixes punctuation spacing", () => {
    const out = cleanText("Hello , world .\n\n12\n\n- 13 -\n\nPage 14\n\nxiv\n\n|\n\nNext 15 of 300\n\n15 of 300", "pdf");
    expect(out).toBe("Hello, world.\n\nNext 15 of 300");
  });
  it("treats each long line as a paragraph when there are no blank lines", () => {
    const line = "x".repeat(100);
    expect(cleanText(`${line}\n${line}`, "plain")).toBe(`${line}\n\n${line}`);
  });
});

describe("isPageNumberLine", () => {
  it("recognises common page-number forms", () => {
    for (const s of ["12", "Page 12", "- 12 -", "12 of 300", "xiv", "IV"]) expect(isPageNumberLine(s)).toBe(true);
    for (const s of ["I", "mix", "Chapter 1", "1984 was"]) expect(isPageNumberLine(s)).toBe(false);
  });
});
