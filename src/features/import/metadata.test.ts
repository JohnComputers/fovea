import { afterEach, describe, expect, it, vi } from "vitest";
import { lookupIsbn, searchBooks, stripHtml } from "./metadata";

afterEach(() => vi.unstubAllGlobals());

const ISBN = "9780141439518";

const googleVolume = {
  items: [
    {
      volumeInfo: {
        title: "Pride and Prejudice",
        authors: ["Jane Austen"],
        publisher: "Penguin",
        publishedDate: "2002-12-31",
        description: "<p>A short <b>blurb</b>.</p>",
        pageCount: 480,
        industryIdentifiers: [
          { type: "ISBN_13", identifier: ISBN },
          { type: "ISBN_10", identifier: "0141439513" },
        ],
        imageLinks: {
          smallThumbnail: "http://books.google.com/small&edge=curl",
          thumbnail: "http://books.google.com/thumb&edge=curl&zoom=1",
        },
        language: "en",
        categories: ["Fiction"],
      },
      accessInfo: { viewability: "PARTIAL", publicDomain: false },
    },
  ],
};

const olData = {
  [`ISBN:${ISBN}`]: {
    title: "Pride and Prejudice",
    authors: [{ name: "Jane Austen" }],
    publish_date: "December 31, 2002",
    number_of_pages: 400,
    cover: { large: "https://covers.openlibrary.org/b/id/1-L.jpg" },
    publishers: [{ name: "Penguin Classics" }],
    subjects: [{ name: "Love stories" }, { name: "England" }],
  },
};
const olEdition = {
  works: [{ key: "/works/OL66554W" }],
  description: { value: "A much longer description of the novel that is clearly the longest of the two available." },
};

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
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

describe("stripHtml", () => {
  it("removes tags and decodes entities", () => {
    expect(stripHtml("<p>Tom &amp; Jerry<br/>rock</p>")).toBe("Tom & Jerry rock");
  });
});

describe("lookupIsbn", () => {
  it("merges both sources", async () => {
    route({
      "googleapis.com": () => json(googleVolume),
      "api/books": () => json(olData),
      [`isbn/${ISBN}.json`]: () => json(olEdition),
    });
    const result = await lookupIsbn(ISBN);
    expect(result?.metadata).toMatchObject({
      title: "Pride and Prejudice",
      authors: ["Jane Austen"],
      isbn13: ISBN,
      isbn10: "0141439513",
      pageCount: 480,
      publisher: "Penguin",
      language: "en",
      source: "manual",
      coverUrl: "https://books.google.com/thumb&zoom=1",
    });
    expect(result?.metadata.description).toMatch(/much longer/);
    expect(result?.metadata.subjects).toEqual(["Fiction", "Love stories", "England"]);
    expect(result?.openLibraryWorkKey).toBe("/works/OL66554W");
    expect(result?.sources).toEqual(["google", "openlibrary"]);
    expect(result?.mayHaveFullText).toBe(false);
  });

  it("falls back to Open Library silently when Google answers 429", async () => {
    route({
      "googleapis.com": () => new Response("", { status: 429 }),
      "api/books": () => json(olData),
      [`isbn/${ISBN}.json`]: () => new Response("", { status: 404 }),
    });
    const result = await lookupIsbn(ISBN);
    expect(result?.sources).toEqual(["openlibrary"]);
    expect(result?.metadata.pageCount).toBe(400);
    expect(result?.metadata.publishedDate).toBe("2002");
  });

  it("surfaces rate-limited only when every source failed", async () => {
    route({ "googleapis.com": () => new Response("", { status: 429 }), "api/books": () => new Response("", { status: 429 }) });
    await expect(lookupIsbn(ISBN)).rejects.toMatchObject({ code: "rate-limited" });
  });

  it("returns null when no source knows the ISBN", async () => {
    route({ "googleapis.com": () => json({ totalItems: 0 }), "api/books": () => json({}) });
    await expect(lookupIsbn(ISBN)).resolves.toBeNull();
  });

  it("throws offline when the device is offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    vi.stubGlobal("fetch", vi.fn());
    await expect(lookupIsbn(ISBN)).rejects.toMatchObject({ code: "offline" });
  });
});

describe("searchBooks", () => {
  it("interleaves and merges duplicates by ISBN or title plus surname", async () => {
    route({
      "googleapis.com": () =>
        json({
          items: [
            googleVolume.items[0],
            { volumeInfo: { title: "Emma", authors: ["Jane Austen"] } },
          ],
        }),
      "search.json": () =>
        json({
          docs: [
            { key: "/works/OL1W", title: "Pride & Prejudice", author_name: ["Jane Austen"], isbn: [ISBN], ebook_access: "public" },
            { key: "/works/OL2W", title: "Emma", author_name: ["Austen, Jane"], cover_i: 7 },
            { key: "/works/OL3W", title: "Persuasion", author_name: ["Jane Austen"], id_project_gutenberg: ["105"] },
          ],
        }),
    });
    const results = await searchBooks("austen");
    expect(results.map((r) => r.metadata.title)).toEqual(["Pride and Prejudice", "Emma", "Persuasion"]);
    expect(results[0].sources).toEqual(["google", "openlibrary"]);
    expect(results[0].mayHaveFullText).toBe(true);
    expect(results[0].openLibraryWorkKey).toBe("/works/OL1W");
    expect(results[1].metadata.coverUrl).toBe("https://covers.openlibrary.org/b/id/7-L.jpg");
    expect(results[2].mayHaveFullText).toBe(true);
  });

  it("respects the limit and works with one source down", async () => {
    route({
      "googleapis.com": () => new Response("", { status: 403 }),
      "search.json": () =>
        json({ docs: [1, 2, 3].map((n) => ({ key: `/works/OL${n}W`, title: `Book ${n}`, author_name: [`Author${n}`] })) }),
    });
    expect(await searchBooks("book", { limit: 2 })).toHaveLength(2);
  });
});
