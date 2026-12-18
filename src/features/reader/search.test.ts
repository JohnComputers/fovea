import { describe, expect, test } from "vitest";
import { buildSearchIndex, getSearchIndex, searchBook } from "./search";

const words = "The White Rabbit ran down the rabbit-hole. Alice followed the Rabbit; “Café” au lait!".split(" ");

describe("searchBook", () => {
  test("finds words ignoring case and punctuation", () => {
    const index = buildSearchIndex(words);
    expect(searchBook(index, "rabbit").hits).toEqual([2, 6, 10]);
  });

  test("matches phrases across hyphenated words", () => {
    const index = buildSearchIndex(words);
    expect(searchBook(index, "rabbit hole").hits).toEqual([6]);
    expect(searchBook(index, "the rabbit-hole").hits).toEqual([5]);
  });

  test("treats the last word as a prefix while typing", () => {
    const index = buildSearchIndex(words);
    expect(searchBook(index, "white rab").hits).toEqual([1]);
    expect(searchBook(index, "foll").hits).toEqual([8]);
  });

  test("ignores accents", () => {
    expect(searchBook(buildSearchIndex(words), "cafe").hits).toEqual([11]);
  });

  test("returns nothing for empty or punctuation-only queries", () => {
    const index = buildSearchIndex(words);
    expect(searchBook(index, "  ").hits).toEqual([]);
    expect(searchBook(index, "?!").hits).toEqual([]);
  });

  test("stops at the limit and says so", () => {
    const result = searchBook(buildSearchIndex(words), "the", 2);
    expect(result.hits).toEqual([0, 5]);
    expect(result.isTruncated).toBe(true);
  });

  test("caches the index per word list", () => {
    expect(getSearchIndex(words)).toBe(getSearchIndex(words));
  });
});
