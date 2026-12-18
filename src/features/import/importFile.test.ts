import { describe, expect, it } from "vitest";
import { importFile } from "./importFile";

const file = (parts: BlobPart[], name: string, type = ""): File => new File(parts, name, { type });

describe("importFile", () => {
  it("imports a txt file, filling title and source from the file name", async () => {
    const book = await importFile(file(["Some readable words here."], "my_great-book.txt", "text/plain"));
    expect(book.metadata).toMatchObject({ title: "my great book", source: "txt", sourceDetail: "my_great-book.txt" });
    expect(book.chapters[0].paragraphs).toEqual(["Some readable words here."]);
  });

  it("rejects unsupported formats with Kindle advice", async () => {
    for (const name of ["a.mobi", "a.azw3", "a.docx", "a.jpg"]) {
      const err = await importFile(file([new Uint8Array([1, 2, 0, 3])], name)).catch((e: unknown) => e);
      expect(err).toMatchObject({ code: "unsupported-file" });
      expect((err as Error).message).toMatch(/Calibre/);
    }
  });

  it("rejects empty files and files with no words", async () => {
    await expect(importFile(file([], "a.txt"))).rejects.toMatchObject({ code: "invalid-file" });
    await expect(importFile(file(["   \n  "], "a.txt"))).rejects.toMatchObject({ code: "no-text" });
  });

  it("routes by content: a .txt that is really a zip or PDF goes to that parser", async () => {
    await expect(importFile(file([new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])], "a.txt"))).rejects.toMatchObject({ code: "invalid-file" });
    const err = await importFile(file(["%PDF-1.4 garbage"], "a.txt")).catch((e: unknown) => e);
    expect(err).toBeDefined();
    expect(err).not.toMatchObject({ code: "unsupported-file" });
  });

  it("rejects oversized files", async () => {
    const big = file(["x"], "big.txt");
    Object.defineProperty(big, "size", { value: 201 * 1024 * 1024 });
    await expect(importFile(big)).rejects.toMatchObject({ code: "invalid-file" });
  });
});
