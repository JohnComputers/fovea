import type { Chapter } from "./types";

/**
 * The single definition of a "word" in the app. The reader, word counts and saved
 * positions all depend on it, so never split paragraphs any other way.
 */
export function splitWords(paragraph: string): string[] {
  return paragraph.split(/\s+/).filter(Boolean);
}

export function countWords(chapters: readonly Chapter[]): number {
  let total = 0;
  for (const chapter of chapters) {
    for (const paragraph of chapter.paragraphs) total += splitWords(paragraph).length;
  }
  return total;
}

/** cyrb53: fast 53-bit string hash (public domain). Works without crypto.subtle (insecure origins). */
export function hashString(input: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Fingerprint of a book's words (ignores case, punctuation and chapter layout). */
export function contentHash(chapters: readonly Chapter[]): string {
  const words: string[] = [];
  for (const chapter of chapters) {
    for (const paragraph of chapter.paragraphs) {
      for (const word of splitWords(paragraph)) {
        const normalized = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
        if (normalized) words.push(normalized);
      }
    }
  }
  return `${words.length}-${hashString(words.join(" "))}`;
}

/** Lower-case, accent-free, punctuation-free form used for search and duplicate checks. */
export function normalizeForSearch(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function normalizeTitle(title: string): string {
  return normalizeForSearch(title).replace(/^(the|a|an) /, "");
}

export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // randomUUID needs a secure context; getRandomValues does not (e.g. testing over LAN http).
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
