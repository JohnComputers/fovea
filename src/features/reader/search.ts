import { normalizeForSearch } from "@/lib/text";

export interface SearchIndex {
  /** Normalised terms in reading order; a word like "rabbit-hole" gives two. */
  terms: string[];
  /** The word index each term came from. */
  termWords: Uint32Array;
}

export interface SearchResult {
  /** Word indices of matches, in reading order. */
  hits: number[];
  isTruncated: boolean;
}

const cache = new WeakMap<readonly string[], SearchIndex>();

export function buildSearchIndex(words: readonly string[]): SearchIndex {
  const terms: string[] = [];
  const owners: number[] = [];
  words.forEach((word, index) => {
    const normalized = normalizeForSearch(word);
    if (!normalized) return;
    for (const term of normalized.split(" ")) {
      terms.push(term);
      owners.push(index);
    }
  });
  return { terms, termWords: Uint32Array.from(owners) };
}

/** Builds the index on first use and keeps it while the book's words are in memory. */
export function getSearchIndex(words: readonly string[]): SearchIndex {
  const existing = cache.get(words);
  if (existing) return existing;
  const index = buildSearchIndex(words);
  cache.set(words, index);
  return index;
}

/**
 * Finds the query as a phrase, ignoring case, accents and punctuation.
 * The last query word may be unfinished, so results appear while typing.
 */
export function searchBook(index: SearchIndex, query: string, limit = 200): SearchResult {
  const needle = normalizeForSearch(query).split(" ").filter(Boolean);
  if (needle.length === 0) return { hits: [], isTruncated: false };
  const last = needle.length - 1;
  const { terms, termWords } = index;
  const hits: number[] = [];
  for (let i = 0; i + last < terms.length; i++) {
    let isMatch = true;
    for (let k = 0; k < last && isMatch; k++) isMatch = terms[i + k] === needle[k];
    if (!isMatch || !terms[i + last].startsWith(needle[last])) continue;
    const word = termWords[i];
    if (hits[hits.length - 1] === word) continue;
    if (hits.length === limit) return { hits, isTruncated: true };
    hits.push(word);
  }
  return { hits, isTruncated: false };
}
