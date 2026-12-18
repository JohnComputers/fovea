import { beforeEach, describe, expect, it, vi } from "vitest";

const recognize = vi.fn();
const terminate = vi.fn(async () => undefined);
vi.mock("tesseract.js", () => ({
  createWorker: vi.fn(async () => ({ recognize, terminate })),
}));

import { createOcrEngine, ocrPagesToBook } from "./ocr";

beforeEach(() => {
  recognize.mockReset();
  terminate.mockClear();
});

describe("ocrPagesToBook", () => {
  it("removes headers and page numbers, joins across pages and warns about hard pages", () => {
    const pages = [
      { text: "THE BOOK\n\nCHAPTER I.\nThe Start\n\nIt was a dark and sto-\nrmy night and the\n\n1", confidence: 90 },
      { text: "THE BOOK\n\nrain fell in torrents.\n\nA new paragraph begins here.\n\n2", confidence: 40 },
      { text: "THE BOOK\n\nMore words follow on this page.\n\n3", confidence: 30 },
    ];
    const book = ocrPagesToBook(pages, { title: "T", authors: ["A"] });
    const text = book.chapters.flatMap((c) => c.paragraphs).join("|");
    expect(text).not.toContain("THE BOOK");
    expect(text).toContain("It was a dark and stormy night and the rain fell in torrents.");
    expect(book.chapters[0].title).toBe("Chapter I: The Start");
    expect(book.metadata).toMatchObject({ title: "T", authors: ["A"] });
    expect(book.warnings.some((w) => w === "Pages 2 and 3 were hard to read; check them for errors.")).toBe(true);
    expect(book.warnings[0]).toMatch(/machine-read/);
  });

  it("keeps the end of the previous chapter when pages are added to a book", () => {
    const pages = [{ text: "the last lines of chapter four end here.\n\nCHAPTER V.\nThe Storm\n\nThe wind rose over the harbour at dusk.", confidence: 90 }];
    const [first, second] = ocrPagesToBook(pages, { title: "My Book", continuesBook: true }).chapters;
    expect(first).toEqual({ title: "My Book", paragraphs: ["the last lines of chapter four end here."] });
    expect(second.title).toBe("Chapter V: The Storm");
    // A new book still drops a short title page before the first heading.
    expect(ocrPagesToBook(pages, { title: "My Book" }).chapters[0].title).toBe("Chapter V: The Storm");
  });

  it("skips blank pages without losing the others, and says which were skipped", () => {
    const pages = [
      { text: "", confidence: 0 },
      { text: "The first real page of the story begins here.", confidence: 90 },
      { text: "", confidence: 0 },
      { text: "And the story carries on after a picture.", confidence: 90 },
    ];
    const book = ocrPagesToBook(pages);
    const text = book.chapters.flatMap((c) => c.paragraphs).join(" ");
    expect(text).toContain("The first real page of the story begins here.");
    expect(text).toContain("And the story carries on after a picture.");
    expect(book.warnings).toContain("No text was found on pages 1 and 3, so they were skipped. That's normal for blank pages and pictures.");
    expect(book.warnings.some((w) => w.includes("hard to read"))).toBe(false);
  });
});

describe("createOcrEngine", () => {
  it("returns text and confidence", async () => {
    recognize.mockResolvedValue({ data: { text: " one two three four ", confidence: 88 } });
    const engine = await createOcrEngine();
    await expect(engine.recognize(new Blob(["x"]))).resolves.toEqual({ text: "one two three four", confidence: 88 });
    await engine.terminate();
    expect(terminate).toHaveBeenCalledTimes(1);
  });

  it("treats a page with too little text as blank, and fails with ocr-failed on an error", async () => {
    const engine = await createOcrEngine();
    recognize.mockResolvedValueOnce({ data: { text: "hi", confidence: 90 } });
    await expect(engine.recognize(new Blob(["x"]))).resolves.toEqual({ text: "", confidence: 0 });
    recognize.mockRejectedValueOnce(new Error("boom"));
    await expect(engine.recognize(new Blob(["x"]))).rejects.toMatchObject({ code: "ocr-failed" });
  });

  it("terminates the worker and throws aborted on abort", async () => {
    recognize.mockReturnValue(new Promise(() => undefined));
    const engine = await createOcrEngine();
    const controller = new AbortController();
    const pending = engine.recognize(new Blob(["x"]), controller.signal);
    await new Promise((r) => setTimeout(r, 0));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "aborted" });
    expect(terminate).toHaveBeenCalled();
  });
});
