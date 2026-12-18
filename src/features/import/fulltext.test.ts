import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadFullText, findFullText, pickGutenbergTextFile } from "./fulltext";

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

function route(handlers: Record<string, () => Response>): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const match = Object.keys(handlers).find((k) => url.includes(k));
      if (!match) throw new Error(`unexpected url ${url}`);
      return handlers[match]();
    }),
  );
}

const alice = { title: "Alice's Adventures in Wonderland", authors: ["Lewis Carroll"] };

const gutenbergSearch = {
  response: {
    docs: [
      { identifier: "alicesadventures00011gut", title: "Alice's Adventures in Wonderland", creator: "Carroll, Lewis" },
      { identifier: "throughlookingglass12gut", title: "Through the Looking-Glass", creator: "Carroll, Lewis" },
      { identifier: "aliceother99gut", title: "Alice's Adventures in Wonderland", creator: "Someone Else" },
    ],
  },
};
const gutenbergMeta = {
  files: [
    { name: "alice.epub", format: "EPUB" },
    { name: "alicesadventures00011gut_djvu.txt", format: "DjVuTXT" },
    { name: "11.txt", format: "Text", size: "170000" },
    { name: "11-0.txt", format: "Text", size: "174000" },
    { name: "11-8.txt", format: "Text", size: "172000" },
  ],
};

describe("pickGutenbergTextFile", () => {
  it("prefers -0.txt, then -8.txt, then .txt and never _djvu.txt", () => {
    expect(pickGutenbergTextFile(gutenbergMeta.files)?.name).toBe("11-0.txt");
    expect(pickGutenbergTextFile(gutenbergMeta.files.filter((f) => f.name !== "11-0.txt"))?.name).toBe("11-8.txt");
    expect(pickGutenbergTextFile([{ name: "x_djvu.txt" }])).toBeUndefined();
  });
});

describe("findFullText", () => {
  it("returns the clean Gutenberg e-text and filters out other books", async () => {
    route({
      "advancedsearch.php": () => json(gutenbergSearch),
      "archive.org/metadata/alicesadventures00011gut": () => json(gutenbergMeta),
      "search.json": () => json({ docs: [] }),
    });
    const result = await findFullText(alice);
    expect(result).toEqual([
      {
        id: "archive-gutenberg:alicesadventures00011gut",
        provider: "archive-gutenberg",
        label: "Project Gutenberg e-text (via Internet Archive)",
        url: "https://archive.org/download/alicesadventures00011gut/11-0.txt",
        kind: "download",
        quality: "clean",
        sizeBytes: 174000,
      },
    ]);
  });

  it("offers _djvu.txt only for public, non-lending scans", async () => {
    route({
      "advancedsearch.php": () => json({ response: { docs: [] } }),
      "search.json": () =>
        json({
          docs: [
            {
              key: "/works/OL1W",
              title: "The Time Machine",
              author_name: ["H. G. Wells"],
              ebook_access: "public",
              ia: ["timemachine00well", "timemachinelend00well"],
            },
            { key: "/works/OL2W", title: "The Time Machine", author_name: ["Someone Else"], ebook_access: "public", ia: ["wrongbook"] },
          ],
        }),
      "metadata/timemachine00well": () =>
        json({ metadata: { collection: ["americana"] }, files: [{ name: "timemachine00well_djvu.txt", size: "99000" }] }),
      "metadata/timemachinelend00well": () =>
        json({ metadata: { collection: ["inlibrary", "printdisabled"] }, files: [{ name: "timemachinelend00well_djvu.txt" }] }),
    });
    const result = await findFullText({ title: "The Time Machine", authors: ["H. G. Wells"] });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      provider: "archive-scan",
      quality: "ocr",
      kind: "download",
      url: "https://archive.org/download/timemachine00well/timemachine00well_djvu.txt",
    });
  });

  it("returns a link candidate when only a Gutenberg id is known", async () => {
    route({
      "advancedsearch.php": () => json({ response: { docs: [] } }),
      "search.json": () =>
        json({ docs: [{ key: "/works/OL3W", title: "Persuasion", author_name: ["Jane Austen"], id_project_gutenberg: ["105"] }] }),
    });
    const result = await findFullText({ title: "Persuasion", authors: ["Jane Austen"] });
    expect(result).toEqual([
      expect.objectContaining({ provider: "gutenberg-link", kind: "link", url: "https://www.gutenberg.org/ebooks/105" }),
    ]);
  });

  it("returns an empty array for books still in copyright", async () => {
    route({
      "advancedsearch.php": () => json({ response: { docs: [] } }),
      "search.json": () => json({ docs: [{ key: "/works/OL4W", title: "Some Novel", author_name: ["A. Writer"], ebook_access: "borrowable", ia: ["somenovel"] }] }),
    });
    await expect(findFullText({ title: "Some Novel", authors: ["A. Writer"] })).resolves.toEqual([]);
  });

  it("throws offline when every lookup failed", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    vi.stubGlobal("fetch", vi.fn());
    await expect(findFullText(alice)).rejects.toMatchObject({ code: "offline" });
  });
});

describe("downloadFullText", () => {
  const candidate = {
    id: "a",
    provider: "archive-gutenberg" as const,
    label: "x",
    url: "https://archive.org/download/a/a.txt",
    kind: "download" as const,
    quality: "clean" as const,
  };

  it("downloads text, reporting progress", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Down the rabbit hole", { headers: { "content-length": "20" } })));
    const progress = vi.fn();
    const result = await downloadFullText(candidate, { onProgress: progress });
    expect(result).toEqual({ text: "Down the rabbit hole", source: "gutenberg", sourceUrl: candidate.url });
    expect(progress).toHaveBeenLastCalledWith({ stage: "Downloading", fraction: 1 });
  });

  it("labels scans as ocr and refuses link candidates", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("scanned")));
    expect((await downloadFullText({ ...candidate, quality: "ocr" })).source).toBe("ocr");
    await expect(downloadFullText({ ...candidate, kind: "link" })).rejects.toBeInstanceOf(Error);
  });
});
